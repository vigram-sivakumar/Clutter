import type { Vault } from '../../vault/models/Vault';
import type { Folder } from '../../vault/models/Folder';
import type { VaultResource } from '../../vault/models/VaultResource';
import type { DocumentRegistry } from '../../engine/DocumentRegistry';
import type { ResourceArchiveMetadataStore } from '../../vault/persistence/ResourceArchiveMetadataStore';
import type { PageOperations } from '../page/PageOperations';
import type { FolderOperations } from '../folder/FolderOperations';
import type { ResourceOperations } from '../resource/ResourceOperations';
import type { SpaceProfileStore } from '../space/SpaceProfileStore';
import { VaultRootMissingError } from '../../vault/providers/VaultRootMissingError';
import { isArchiveRetentionElapsed } from './archiveRetention';
import { collectAssetReferences, collectMarkdownReferences, isArchivedAssetReferenced, type ArchivedAsset } from './archivedAssetReferences';

/** Cross-aggregate retention policy. Lifecycle admission and draining remain with Application;
 * all mutations remain with the existing capability facades. */
export class ArchiveCleanup {
  constructor(
    private readonly vault: Vault,
    private readonly documentRegistry: Pick<DocumentRegistry, 'getAll'>,
    private readonly spaceProfileStore: Pick<SpaceProfileStore, 'profile'>,
    private readonly resourceArchiveStore: Pick<ResourceArchiveMetadataStore, 'read'>,
    private readonly folderOperations: Pick<FolderOperations, 'delete'>,
    private readonly pageOperations: Pick<PageOperations, 'delete'>,
    private readonly resourceOperations: Pick<ResourceOperations, 'deleteResource'>,
    private readonly mayProceed: () => boolean
  ) {}

  async run(now: Date): Promise<number> {
    const vault = this.vault;
    const isDue = (path: string, archivedAt: string | null | undefined): boolean =>
      vault.isDirectlyInArchive(path) && isArchiveRetentionElapsed(archivedAt, now);
    let deleted = 0;

    // What still points at a file, worked out once per run and only if something archived has files to check. If it
    // cannot be worked out, nothing that holds a file is deleted: a failure here must never read as "not referenced".
    let context:
      | { references: readonly string[]; staying: ReadonlyMap<string, VaultResource> }
      | undefined;
    const isReferenced = (assets: readonly ArchivedAsset[]): boolean => {
      try {
        context ??= this.buildAssetReferenceContext();
        // The saved notes are read once for the run; what the open notes say is read fresh each time, because a
        // note can be edited while the run is under way and an edit is not saved the moment it is typed.
        const references = [...context.references, ...this.openNoteReferences()];
        const { staying } = context;

        return assets.some((asset) => isArchivedAssetReferenced({ root: vault.root, references, staying, asset }));
      } catch {
        return true;
      }
    };

    const attempt = async (stillDue: () => boolean, remove: () => Promise<void>): Promise<boolean> => {
      // A closed Application (the Space was switched away from, or the app is quitting), or one being prepared for a
      // folder rename, deletes nothing more.
      if (!this.mayProceed()) {
        return false;
      }

      // Looked at again right before deleting: it may have been restored, moved or deleted since the list was made.
      // (The delete itself checks once more when it runs, for a restore that was queued after this look.)
      if (!stillDue()) {
        return true;
      }

      try {
        await remove();
        deleted += 1;
        return true;
      } catch (error) {
        // The vault is gone: stop, and do not touch anything else. Any other failure leaves that one item in place.
        return !(error instanceof VaultRootMissingError);
      }
    };

    try {
      for (const folder of Array.from(vault.folders())) {
        if (!isDue(folder.path, folder.metadata.archivedAt)) continue;
        // Deleting the folder deletes every file inside it: leave it while anything that stays still points at one
        // of them — or while that cannot be settled (see archivedAssetReferences.ts).
        if (isReferenced(this.assetsInsideArchivedFolder(folder))) continue;

        const folderId = folder.id;
        const keepGoing = await attempt(
          () => {
            const current = vault.getFolder(folderId);
            return current !== undefined && isDue(current.path, current.metadata.archivedAt);
          },
          () => this.folderOperations.delete(folderId)
        );

        if (!keepGoing) return deleted;
      }

      for (const page of Array.from(vault.pages())) {
        if (!isDue(page.path, page.metadata.archivedAt)) continue;

        const pageId = page.id;
        const keepGoing = await attempt(
          () => {
            const current = vault.getPage(pageId);
            return current !== undefined && isDue(current.path, current.metadata.archivedAt);
          },
          () => this.pageOperations.delete(pageId)
        );

        if (!keepGoing) return deleted;
      }

      const archivedResources = await this.resourceArchiveStore.read();

      for (const resource of Array.from(vault.resources())) {
        const record = archivedResources.get(resource.path);

        if (!record || !isDue(resource.path, record.archivedAt)) continue;
        if (isReferenced([{ resource, paths: [resource.path, record.originalPath] }])) continue;

        const resourceId = resource.id;
        const keepGoing = await attempt(
          () => {
            const current = vault.getResource(resourceId);
            return current !== undefined && isDue(current.path, archivedResources.get(current.path)?.archivedAt);
          },
          () => this.resourceOperations.deleteResource(resourceId)
        );

        if (!keepGoing) return deleted;
      }
    } catch {
      // Reading the archive records failed: nothing more is deleted this run, and the next run tries again.
    }

    return deleted;
  }

  /**
   * Every reference to a vault file that is held by something not archived — active notes (bodies, covers), active
   * folders (covers) and the Space avatar — and every file that is staying, by path. The two halves of
   * `isArchivedAssetReferenced`'s question; see archivedAssetReferences.ts for the rule.
   */
  private buildAssetReferenceContext(): {
    references: readonly string[];
    staying: ReadonlyMap<string, VaultResource>;
  } {
    const vault = this.vault;
    const avatar = this.spaceProfileStore.profile?.avatar;

    return {
      references: collectAssetReferences({
        pages: Array.from(vault.pages()).filter((page) => !vault.isPageEffectivelyArchived(page)),
        folders: Array.from(vault.folders()).filter((folder) => !vault.isFolderEffectivelyArchived(folder.id)),
        avatarSource: avatar?.type === 'image' ? avatar.src : undefined,
      }),
      staying: new Map(
        Array.from(vault.resources())
          .filter((resource) => !vault.isResourceEffectivelyArchived(resource))
          .map((resource) => [resource.path, resource] as const)
      ),
    };
  }

  /**
   * What every open note says right now, unsaved edits included (the open session's committed text). An edit is
   * committed to its session the moment it is typed and written to disk by autosave a moment later — or not at all
   * while saving keeps failing — so a reference added in that window is in no saved note yet. Read through the
   * sessions themselves, with the same extractors as saved notes. An open note that is archived is skipped, like any
   * archived note; an unsaved draft is included.
   */
  private openNoteReferences(): readonly string[] {
    const vault = this.vault;

    return collectMarkdownReferences(
      this.documentRegistry
        .getAll()
        .filter((session) => {
          const page = vault.getPage(session.id);

          return !page || !vault.isPageEffectivelyArchived(page);
        })
        .map((session) => session.currentRevision.markdown)
    );
  }

  /**
   * The files inside an archived folder, each with where it sits now and where it was before the folder was archived
   * (the folder's own recorded original path, plus the file's place inside it) — the places a note may still look.
   */
  private assetsInsideArchivedFolder(folder: Folder): readonly ArchivedAsset[] {
    const original = folder.metadata.originalPath;

    return Array.from(this.vault.resources())
      .filter((resource) => resource.path.startsWith(`${folder.path}/`))
      .map((resource) => ({
        resource,
        paths: original ? [resource.path, `${original}${resource.path.slice(folder.path.length)}`] : [resource.path],
      }));
  }
}
