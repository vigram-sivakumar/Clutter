import type { ReferenceMutationGuard } from '../../vault/persistence/PagePersistenceCoordinator';
import type { Vault } from '../../vault/models/Vault';
import type { Page } from '../../vault/models/Page';
import type { VaultResource } from '../../vault/models/VaultResource';
import type { VaultFileSystem } from '../../vault/providers/VaultFileSystem';
import type { InFlightPaths } from '../../vault/providers/InFlightPaths';
import type { VaultSyncService } from '../../vault/sync/VaultSyncService';
import type { DocumentRegistry } from '../../engine/DocumentRegistry';
import type { FolderOperations } from '../folder/FolderOperations';
import type { PageOperations } from '../page/PageOperations';
import type { MembershipSelector } from '../membership/MembershipSelector';
import { importAsset, importAssetBytes, pastedAssetFileName } from '../../vault/asset/importAsset';
import { importRemoteAsset, remoteAssetStem, validateFetchedRemoteAsset } from '../../vault/asset/importRemoteAsset';
import { parseWebUrl } from '@shared/helpers/parseWebUrl';
import { fetchRemoteAsset } from '../../vault/providers/fetchRemoteAsset';
import { ASSETS_DIRECTORY_NAME } from '../../vault/initialize/ensureAssetsDirectory';
import { findRemoteImageDisplayName } from './remoteImageDisplayName';
import { rewriteRemoteAssetReferences } from './rewriteRemoteAssetReferences';
import { saveRemoteImage, type SaveToVaultResult } from './saveRemoteImage';

/** The registered image and its admitted dependency proof travel together until the metadata write. */
export interface ImportedIconAsset {
  readonly reference: string;
  readonly guard: ReferenceMutationGuard;
}

/** Owns media allocation, registration and remote-reference replacement. Space lifecycle
 * admission and draining are supplied by the composition root. */
export class MediaImports {
  private readonly remoteImageSaves = new Map<string, Promise<SaveToVaultResult>>();

  constructor(
    private readonly vault: Vault,
    private readonly fileSystem: VaultFileSystem,
    private readonly getRootPath: () => string,
    private readonly inFlightPaths: InFlightPaths,
    private readonly vaultSyncService: Pick<VaultSyncService, 'reconcileKnownPath'>,
    private readonly documentRegistry: Pick<DocumentRegistry, 'get'>,
    private readonly folderOperations: Pick<FolderOperations, 'ensureReservedFolder' | 'updateMetadata'>,
    private readonly pageOperations: Pick<PageOperations, 'updateMetadata' | 'mutateBody'>,
    private readonly membershipSelector: Pick<MembershipSelector, 'isEffectivelyArchived'>,
    private readonly assertNotSealed: () => void,
    private readonly assertRemoteAdmission: () => void,
    private readonly trackRemoteWrite: (run: Promise<SaveToVaultResult>) => void,
    private readonly unsplashDownloadLocation: (url: string) => string | undefined,
    private readonly reportUnsplashDownload: (url: string, knownLocation?: string) => void
  ) {}

  public importAsset(sourceAbsolutePath: string, destinationFolderPath?: string): Promise<string> {
    return this.runImportAsset(sourceAbsolutePath, destinationFolderPath);
  }

  private async runImportAsset(sourceAbsolutePath: string, destinationFolderPath?: string, expectedDestinationId?: string): Promise<string> {
    const { value } = await this.importLocalAsset(sourceAbsolutePath, destinationFolderPath, expectedDestinationId);
    return value.reference;
  }

  private importLocalAsset(sourceAbsolutePath: string, destinationFolderPath?: string, expectedDestinationId?: string) {
    return this.admitMediaImport(destinationFolderPath, async () => ({
      reference: await importAsset(this.fileSystem, this.getRootPath(), sourceAbsolutePath, destinationFolderPath),
    }), expectedDestinationId);
  }

  /**
   * Stores note media in Attachments/ unless an explicit Assets destination is supplied and registers it with the
   * Vault like any imported asset. Returns the vault-relative reference a Markdown embed uses.
   */
  public importPastedAsset(name: string, mimeType: string, bytes: Uint8Array, destinationFolderPath?: string): Promise<string> {
    return this.runImportPastedAsset(name, mimeType, bytes, destinationFolderPath);
  }

  /**
   * Media allocation scans the whole public Space for names. Reserve that
   * real read/write footprint and keep it until Sync has registered the
   * result. The caller has already fetched remote bytes/ensured dependencies.
   * Never await a nested Gate operation or a separately admitted Sync lane.
   */
  private async admitMediaImport<T extends { readonly reference: string }>(
    destinationFolderPath: string | undefined,
    write: () => Promise<T>,
    expectedDestinationId?: string
  ): Promise<{ value: T; resource: VaultResource }> {
    const destination = destinationFolderPath ?? `${this.getRootPath()}/${ASSETS_DIRECTORY_NAME}`;
    const intendedId = expectedDestinationId ?? this.vault.getFolderByPath(destination)?.id;
    const { scope, release } = await this.inFlightPaths.acquireScope([this.getRootPath()]);
    try {
      this.assertNotSealed();
      const current = this.vault.getFolderByPath(destination);
      if (intendedId !== undefined && current?.id !== intendedId) {
        throw new Error(`Import destination changed: ${destination}`);
      }
      if (current && this.vault.isFolderEffectivelyArchived(current.id)) {
        throw new Error(`Cannot add to an archived folder: ${current.id}`);
      }
      const value = await write();
      const path = `${this.getRootPath()}/${value.reference}`;
      try {
        await this.vaultSyncService.reconcileKnownPath(path, scope);
      } catch (error) {
        throw new Error(`Asset written but not registered: ${path}`, { cause: error });
      }
      const resource = this.vault.getResourceByPath(path);
      if (!resource) throw new Error('The file was saved, but the vault did not pick it up, so no references were changed.');
      return { value, resource };
    } finally {
      release();
    }
  }

  private async runImportPastedAsset(name: string, mimeType: string, bytes: Uint8Array, destinationFolderPath?: string): Promise<string> {
    const ensured = destinationFolderPath === undefined
      ? await this.folderOperations.ensureReservedFolder('attachments')
      : undefined;
    const destination = destinationFolderPath ?? ensured!.path;
    const { value } = await this.admitMediaImport(destination, async () => ({
      reference: await importAssetBytes(this.fileSystem, this.getRootPath(), pastedAssetFileName(name, mimeType), bytes, destination),
    }), ensured?.id);
    return value.reference;
  }

  public importCoverAsset(sourceAbsolutePath: string): Promise<string> {
    return this.runImportCoverAsset(sourceAbsolutePath);
  }

  private async runImportCoverAsset(sourceAbsolutePath: string): Promise<string> {
    const { value } = await this.importAttachment(sourceAbsolutePath);
    return value.reference;
  }

  private async importAttachment(sourceAbsolutePath: string) {
    const destination = await this.folderOperations.ensureReservedFolder('attachments');
    return this.importLocalAsset(sourceAbsolutePath, destination.path, destination.id);
  }

  /** Capture the registered resource from the import lease, not a later lookup of a reusable pathname. */
  public async importIconAsset(source: string): Promise<ImportedIconAsset> {
    const url = parseWebUrl(source);
    // Fetch and validate before reserving paths. Use the same attachment
    // allocator and registration admission as the local upload.
    const { value, resource } = url
      ? await this.importRemoteIconAttachment(url.href)
      : await this.importAttachment(source);
    if (resource.kind !== 'image') throw new Error('The imported image is not available');
    return {
      reference: value.reference,
      guard: {
        paths: [resource.path],
        assertCurrent: () => {
          const current = this.vault.getResource(resource.id);
          if (!current || current.kind !== 'image' || current.path !== resource.path || this.vault.isResourceEffectivelyArchived(current)) {
            throw new Error('The imported image location is no longer current');
          }
        },
      },
    };
  }

  private async importRemoteIconAttachment(url: string) {
    const { bytes, extension } = validateFetchedRemoteAsset(url, await fetchRemoteAsset(url), true);
    const destination = await this.folderOperations.ensureReservedFolder('attachments');
    return this.admitMediaImport(destination.path, async () => ({
      reference: await importAssetBytes(this.fileSystem, this.getRootPath(), remoteAssetStem(url) + extension, bytes, destination.path),
    }), destination.id);
  }

  /**
   * "Save to vault" for a remote image — the whole pipeline, once per URL at a
   * time (a second click while one is running joins it instead of starting
   * another, and clicking again after it finished just reports zero uses left):
   *
   *   download + write to Assets/  (importRemoteAsset; named after the display
   *   text typed in the notes, and reusing a byte-identical copy already there)
   *     -> reconcile the file into the Vault through Sync (the Vault must know
   *        it before anything points at it, or note images can't resolve)
   *     -> rewrite every use of the URL (rewriteRemoteAssetReferences, through
   *        PageOperations/FolderOperations like any other edit).
   *
   * Rejects without rewriting anything if the download, validation, write or
   * registration fails. A rewrite that fails for some uses does not reject; it
   * is reported in the result (`failed`, `skippedArchived`, `skippedHidden`).
   * There is no undo: the saved file stays whatever the rewrites did, and the
   * result says exactly which uses changed.
   */
  public saveRemoteImageToVault(url: string): Promise<SaveToVaultResult> {
    const inFlight = this.remoteImageSaves.get(url);

    if (inFlight) {
      return inFlight;
    }

    try { this.assertRemoteAdmission(); } catch (error) { return Promise.reject(error); }

    // Looked up before the save: the rewrite step repoints the covers that held this URL at the
    // local copy, after which the credit can no longer be found by it.
    const downloadLocation = this.unsplashDownloadLocation(url);
    const isPageArchived = (page: Page): boolean => this.vault.isPageEffectivelyArchived(page);
    const currentMarkdown = (page: Page): string =>
      this.documentRegistry.get(page.id)?.currentRevision.markdown ?? page.source.markdown;

    let registered: VaultResource | undefined;
    const assertRegistered = (path: string) => {
      const current = registered ? this.vault.getResource(registered.id) : undefined;
      if (!registered || registered.path !== path || !current || current.path !== path ||
          this.vault.isResourceEffectivelyArchived(current)) {
        throw new Error('Saved image location is no longer current');
      }
    };
    const run = saveRemoteImage({
      save: async () => {
        // Fetch before reserving any filesystem path.
        const fetched = await fetchRemoteAsset(url);
        const { value, resource } = await this.admitMediaImport(undefined, () =>
          importRemoteAsset(this.fileSystem, this.getRootPath(), url, async () => fetched, {
            displayName: findRemoteImageDisplayName(url, this.vault.pages(), currentMarkdown, isPageArchived),
          }));
        registered = resource;
        return value;
      },
      register: async path => { assertRegistered(path); },
      rewrite: ({ reference, absolutePath }) => {
        const guard = { paths: [absolutePath], assertCurrent: () => assertRegistered(absolutePath) };
        return rewriteRemoteAssetReferences({
          url,
          reference,
          pages: this.vault.pages(),
          folders: this.vault.folders(),
          currentMarkdown,
          isPageArchived,
          isFolderArchived: (folder) => this.membershipSelector.isEffectivelyArchived(folder.id),
          pageWriter: {
            updateMetadata: (id, patch) => this.pageOperations.updateMetadata(id, patch, { expectedCover: url, referenceGuard: guard }),
            mutateBody: (id, transform) => this.pageOperations.mutateBody(id, transform, { referenceGuard: guard }),
          },
          folderWriter: {
            updateMetadata: (id, patch) => this.folderOperations.updateMetadata(id, patch, { expectedCover: url, guard }),
          },
        });
      },
    })
      .then((result) => {
        // An explicit save is a "download" in Unsplash's terms: reported only once the user's copy
        // exists (ADR-054) — the same report the Download action makes.
        this.reportUnsplashDownload(url, downloadLocation);

        return result;
      })
      .finally(() => this.remoteImageSaves.delete(url));

    this.remoteImageSaves.set(url, run);
    this.trackRemoteWrite(run);

    return run;
  }
}
