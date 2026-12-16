import type { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import type { Folder } from '@core/vault/models/Folder';
import type { VaultResource } from '@core/vault/models/VaultResource';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import { formatDailyNoteTitle } from '@core/presentation/formatDailyNoteTitle';
import { getReferencePageName } from '@core/presentation/getPageDisplayLabel';
import { formatReferenceLabel } from '@core/presentation/referenceLabels';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import { getResourceDisplayName } from '@core/presentation/getResourceDisplayName';
import { getResourceIcon } from '@core/presentation/getResourceIcon';
import { getSystemLocationIconForFolder, SYSTEM_LOCATION_PRESENTATION } from '@core/presentation/systemPresentation';
import { DailyNotePath } from '@core/vault/ingest/DailyNotePath';
import { classifySupportedResourceFile } from '@core/vault/ingest/SupportedResourceKind';
import { ASSETS_DIRECTORY_NAME } from '@core/vault/initialize/ensureAssetsDirectory';
import { AssetsNoteCreationError, isAssetsRelativePath, RESERVED_FOLDER_NAMES } from '@core/vault/initialize/ReservedResources';
import {
  folderLinkPath,
  isFolderLinkSyntax,
  resolveNonPageLinkTarget,
  type LinkableSystemFolderId,
  type NonPageLinkTarget,
} from '@core/vault/knowledge/nonPageLinkTarget';
import { VaultPath } from '@core/vault/ingest/VaultPath';
import {
  extractHeadingOccurrences,
  findFirstHeadingOccurrence,
} from '@core/vault/ingest/extractors/headingSemantics';
import { splitTargetFragment } from '@core/vault/ingest/grammar/targetFragment';
import { BlockReferenceExtractor } from '@core/vault/ingest/extractors/BlockReferenceExtractor';
import type { ResolveWikiLink, WikiLinkResolution } from '@features/markdown/editor/MarkdownEditor';

import { resolvePageIdentityIcon } from './resolvePageIdentityIcon';

/**
 * Composes `Vault` + `PageOperations`/`FolderOperations`/
 * `EffectivePageState` into the editor's injected `ResolveWikiLink`
 * boundary — the editor itself never imports any of them
 * (docs/decisions/editor-decision-log.md, "Editor/persistence boundary").
 * This is presentation-layer glue in the same vein as
 * `buildBreadcrumbs`/`toResourcePageModel` (both already live under
 * `app/layouts/page/` or `core/presentation/`), not a new navigation or
 * filesystem layer: resolution reads `Vault` directly via its own
 * existing `getPageByPath`/`getFolderByPath` (the same methods
 * `Application.openFallbackPage`/`DailyNoteService.ensureFolderChain`
 * already use) plus a linear alias scan over `vault.pages()`, and
 * activation calls the existing `PageOperations.open()`/`.create()` and
 * `FolderOperations.create()` — no new subsystem, no new write path.
 * EffectivePageState supplies the current committed title, icon and body
 * from one read. All production hosts provide it; standalone durable-only
 * fixtures may omit it. Target lookup and local-alias precedence stay durable.
 */
/**
 * The ONE mapping from a system-folder link to navigation, shared by every host that creates a resolver
 * (the page editor and the Notes / Tags / Daily Notes / Tasks sidebars). Assets goes only through `openAssets`;
 * Inbox, Templates and Archive through their existing lazy `open*` methods — no folder is created here.
 */
export function openSystemFolderThrough(
  navigation: Pick<NavigationRouter, 'openAssets' | 'openInbox' | 'openTemplates' | 'openArchive'>
): (id: LinkableSystemFolderId) => void {
  return (id) => {
    if (id === 'assets') navigation.openAssets();
    else if (id === 'inbox') navigation.openInbox();
    else if (id === 'templates') navigation.openTemplates();
    else navigation.openArchive();
  };
}

export function createWikiLinkResolver(
  vault: Vault,
  pageOperations: PageOperations,
  folderOperations: FolderOperations,
  effectivePageState?: EffectivePageState,
  /**
   * `createMissing: false` for a read-only host (an archived note): a link to an EXISTING page still
   * opens it, but activating one that does not exist creates nothing. Default: creates, as always.
   */
  {
    createMissing = true,
    activation = 'interactive',
    openPage,
    openFolder,
    openSystemFolder,
    openResource,
    membershipSelector,
    resolveResourceUrl,
    resolveIconImage,
    onCreateFailed,
  }: {
    readonly createMissing?: boolean;
    /** Passive derived presentation resolves identical facts but cannot activate any target. */
    readonly activation?: 'interactive' | 'none';
    /**
     * Opens a resolved link's note, at its `#heading` when it has one (scroll + highlight). Default: just
     * `pageOperations.open`. Never called with a heading that is not in the note.
     */
    readonly openPage?: (pageId: string, heading?: string | null) => void;
    /**
     * Opens a resolved folder link's folder — the host's own folder navigation (which, for one, sends the
     * physical Assets folder to the Assets collection). Default: `folderOperations.open`.
     */
    readonly openFolder?: (folderId: string) => void;
    /**
     * Opens a link to Inbox, Templates, Archive or Assets whose directory may not exist yet — the host's own
     * navigation for it (`NavigationRouter.openInbox` / `openTemplates` / `openArchive`, which create the directory
     * lazily, and `openAssets`, the Assets collection, which needs none) — build it with `openSystemFolderThrough`.
     * Default: nothing opens (a host with no router).
     */
    readonly openSystemFolder?: (id: LinkableSystemFolderId) => void;
    /**
     * Opens a resolved asset link's file in the host's existing image / PDF preview; `archived` for a file
     * in the Archive, which is shown without its actions. Default: nothing opens (a host with no preview).
     */
    readonly openResource?: (resource: VaultResource, options?: { readonly archived?: boolean }) => void;
    /**
     * Lets a folder link show a reserved folder's own icon (Inbox, Archive, Templates, Daily Notes, Assets) —
     * read through the same `getSystemLocationIconForFolder` the Move picker uses. Without it every folder
     * link shows the generic folder icon.
     */
    readonly membershipSelector?: MembershipSelector;
    /** A loadable URL for an image file (its absolute path), so an image link shows its picture instead of the image icon. */
    readonly resolveResourceUrl?: (path: string) => string;
    readonly resolveIconImage?: (reference: string) => string | null;
    /** Told when creating the note an unresolved link names failed — the caller owns how to say so. Default: logs it. */
    readonly onCreateFailed?: (error: unknown) => void;
  } = {}
): ResolveWikiLink {
  function resolvedTo(page: Page, localAlias: string | null, fragment: string | null): WikiLinkResolution {
    // Display-label precedence: explicit reference label > note filename.
    // Frontmatter aliases are for discovery and resolution, not automatic relabelling.
    // A heading / block reference then reads as
    // `Note › Heading` — the same shape a heading embed's header uses — unless
    // the link carries its own display text.
    // A Daily Note's filename is its ISO date; shown through the shared date formatter so it follows the
    // Date format preference. Display only — the link target and stored Markdown keep the ISO name.
    const effective = effectivePageState?.getPage(page.id);
    const fileLabel = getReferencePageName(page, effective, VaultPath.pageName(page.path));
    const noteLabel = page.type === 'daily-note' ? formatDailyNoteTitle(fileLabel) : fileLabel;
    const displayLabel = localAlias ?? (fragment === null ? noteLabel : formatReferenceLabel([noteLabel, fragment.trim()]));
    // The single shared source of truth for a resolved page's own
    // identity icon/emoji — the exact same computation
    // `resolvePageEmbed.ts`'s own resolved note-embed uses, so the two
    // constructs can never silently diverge on "what icon does this page
    // show." `effectivePageState?.getPage()` is synchronous and side-
    // effect-free (safe to call once per render), same as
    // `resolvePageEmbed.ts`'s own identical call.
    const { icon, emoji, iconImage } = resolvePageIdentityIcon(
      page,
      effective,
      vault.isFolderWithinReservedFolder(page.parentId, 'templates')
    );

    const iconUrl = iconImage && resolveIconImage?.(iconImage);

    // The note resolved, but the heading / block it names is not in it: the same "missing" the index
    // reports for it (`LinkResolver`). Shown as unresolved, yet activating still opens the note that DOES
    // exist — never creates a page named after the whole `Note#Heading` text.
    if (fragment !== null && !fragmentExists(effective?.markdown ?? page.source.markdown, fragment)) {
      return { status: 'unresolved', displayLabel, activate: () => void pageOperations.open(page.id) };
    }

    // A heading reference lands on its heading; a block reference (`^id`) and a plain link just open the note.
    const heading = fragment === null || fragment.trim().startsWith('^') ? null : fragment.trim();

    return {
      status: 'resolved',
      pageId: page.id,
      displayLabel,
      activate: () => (openPage ? openPage(page.id, heading) : void pageOperations.open(page.id)),
      icon,
      emoji,
      ...(iconUrl && { iconUrl }),
    };
  }

  /** A link that names a folder or an asset file: resolved, but with no note behind it. */
  function resolvedToNonPage(target: NonPageLinkTarget, localAlias: string | null): WikiLinkResolution {
    if (target.kind === 'folder') {
      const folder: Folder = target.folder;
      // A reserved folder keeps its system-location icon; any other folder shows its own emoji if it has one,
      // else the generic folder icon — the Move picker's rule.
      const systemIcon = membershipSelector && getSystemLocationIconForFolder(folder, membershipSelector);

      const iconUrl = !systemIcon && folder.metadata.iconImage && resolveIconImage?.(folder.metadata.iconImage);
      return {
        status: 'resolved',
        targetKind: 'folder',
        targetId: folder.id,
        displayLabel: localAlias ?? folder.name,
        activate: () => {
          if (openFolder) {
            openFolder(folder.id);
            return;
          }

          void folderOperations.open(folder.id).catch((error: unknown) => console.error('Opening the linked folder failed', error));
        },
        icon: systemIcon || 'folder',
        emoji: systemIcon ? null : folder.metadata.icon || null,
        ...(iconUrl && { iconUrl }),
      };
    }

    if (target.kind === 'system-folder') {
      // No directory behind it (yet): resolved by name alone, so resolving it reads and writes nothing. Whatever
      // creates the directory does so on activation, through the host's existing navigation.
      return {
        status: 'resolved',
        targetKind: 'folder',
        targetId: `system-folder:${target.id}`,
        displayLabel: localAlias ?? target.name,
        activate: () => {
          openSystemFolder?.(target.id);
        },
        icon: SYSTEM_LOCATION_PRESENTATION[target.id].icon,
        emoji: null,
      };
    }

    const resource = target.resource;

    return {
      status: 'resolved',
      targetKind: resource.kind,
      targetId: resource.id,
      displayLabel: localAlias ?? getResourceDisplayName(resource),
      // The existing preview, never a second one; a file in the Archive opens without its actions.
      activate: () => openResource?.(resource, vault.isResourceEffectivelyArchived(resource) ? { archived: true } : undefined),
      icon: getResourceIcon(resource.kind),
      emoji: null,
      // Only an image shows its own picture; a PDF keeps its icon.
      ...(resource.kind === 'image' && resolveResourceUrl && { previewUrl: resolveResourceUrl(resource.path) }),
    };
  }

  /**
   * Whether `fragment` (the text after `#`) names something in `page`: `^id` a block reference, anything
   * else a heading — the shared matching rules (`BlockReferenceExtractor`, `findFirstHeadingOccurrence`,
   * exact text after trimming, first match), against the page's *effective* markdown so unsaved edits
   * count, as a heading embed's resolution does.
   */
  function fragmentExists(markdown: string, fragment: string): boolean {
    const text = fragment.trim();

    if (text.startsWith('^')) {
      const id = text.slice(1).trim();
      return new BlockReferenceExtractor().extract(markdown).some((block) => block.id === id);
    }

    return findFirstHeadingOccurrence(extractHeadingOccurrences(markdown), text) !== undefined;
  }

  const resolve: ResolveWikiLink = (path, localAlias) => {
    // `Note#Heading` / `Note#^block-id`: the note is looked up by its note part alone — the fragment is
    // never part of a file path (the same split a heading embed makes).
    const { pagePart, fragment } = splitTargetFragment(path);

    // `[[Projects/]]`: a trailing slash names a folder, explicitly — a note of the same name is never
    // consulted, and an unknown folder is just unresolved (a link never creates a folder).
    if (isFolderLinkSyntax(pagePart)) {
      const target = fragment === null ? resolveNonPageLinkTarget(vault, pagePart) : undefined;
      if (target) {
        return resolvedToNonPage(target, localAlias);
      }

      // Not there any more: the folder may have been archived (it sits in Archive/ now, and still exists).
      const archived = fragment === null ? findArchivedReferenceTarget(vault, pagePart) : undefined;
      if (archived === 'ambiguous') {
        return { status: 'ambiguous', displayLabel: localAlias ?? VaultPath.pageName(folderLinkPath(pagePart)), activate: () => {} };
      }
      if (archived?.kind === 'folder') {
        return resolvedToNonPage({ kind: 'folder', folder: archived.folder }, localAlias);
      }

      return {
        status: 'unresolved',
        displayLabel: localAlias ?? VaultPath.pageName(folderLinkPath(pagePart)),
        activate: () => {},
      };
    }

    // WikiLink targets are canonically vault-relative, no extension
    // (docs/decisions/editor-decision-log.md, "Path normalization");
    // Vault.getPageByPath keys on the root-prefixed filesystem path
    // (confirmed against Vault.getFolderByPath's identical
    // `${this.root}/${relativePath}` composition and
    // Application.openFallbackPage's own DailyNotePath.absoluteFrom(root, ...)
    // lookup), so the root and extension are added back here, at the
    // resolution boundary, never stored that way.
    const literal = vault.getPageByPath(`${vault.root}/${pagePart}.md`);
    if (literal) {
      return resolvedTo(literal, localAlias, fragment);
    }

    // A bare title falls back to Inbox after an exact vault-root path, but before aliases.
    // Explicit folder-qualified paths are never redirected.
    const inboxPagePart = pagePart.includes('/') ? null : `Inbox/${pagePart}`;
    const inboxLiteral = inboxPagePart ? vault.getPageByPath(`${vault.root}/${inboxPagePart}.md`) : undefined;
    if (inboxLiteral) {
      return resolvedTo(inboxLiteral, localAlias, fragment);
    }

    // Alias-based resolution is tried only after a literal path match
    // fails, per the locked fallback ordering — never auto-rewritten to
    // the canonical path.
    const aliasMatches = findPagesByAlias(vault, pagePart);
    if (aliasMatches.length === 1) {
      return resolvedTo(aliasMatches[0] as Page, localAlias, fragment);
    }

    if (aliasMatches.length > 1) {
      // Ambiguous alias matches must produce an explicit ambiguous state,
      // never a silent pick. Display label follows the same alias-or-
      // filename rule as every other status (never the raw vault-relative
      // path — VaultPath.pageName strips both directory and extension).
      return { status: 'ambiguous', displayLabel: localAlias ?? VaultPath.pageName(pagePart), activate: () => {} };
    }

    // No note and no alias claims it: it may name a folder (`[[Projects]]`) or an asset file
    // (`[[Assets/hero.png]]`). Tried only now, so a note — or an alias — always wins a shared name.
    // A `#fragment` only means something inside a note, so a link with one never matches these.
    const nonPage = fragment === null ? resolveNonPageLinkTarget(vault, pagePart) : undefined;
    if (nonPage) {
      return resolvedToNonPage(nonPage, localAlias);
    }

    // Nothing active claims it. The item it names may have been archived: it sits in Archive/ now, still exists,
    // and is found by where it was archived from. Opening it never restores it; a reference to an archived item
    // is never a reason to create a new one.
    const archived =
      findArchivedReferenceTarget(vault, pagePart, fragment !== null) ??
      (inboxPagePart ? findArchivedReferenceTarget(vault, inboxPagePart, fragment !== null) : undefined);
    if (archived === 'ambiguous') {
      return { status: 'ambiguous', displayLabel: localAlias ?? VaultPath.pageName(pagePart), activate: () => {} };
    }
    if (archived?.kind === 'page') {
      return resolvedTo(archived.page, localAlias, fragment);
    }
    if (archived?.kind === 'folder') {
      return resolvedToNonPage({ kind: 'folder', folder: archived.folder }, localAlias);
    }
    if (archived?.kind === 'asset') {
      return resolvedToNonPage({ kind: 'asset', resource: archived.resource }, localAlias);
    }

    return {
      status: 'unresolved',
      // Same rule as resolved/ambiguous: local alias, else the bare
      // filename — never the directory-qualified path. Previously fell
      // back to the raw `path` here, which leaked the full
      // "Folder/Subfolder/Name" string into the rendered widget for any
      // unresolved reference.
      displayLabel: localAlias ?? VaultPath.pageName(pagePart),
      // Clicking an unresolved reference creates the referenced page —
      // full path preserved, including any missing intermediate folders
      // — then opens it, through the existing PageOperations.create()/
      // FolderOperations.create() flows (create() already opens what it
      // creates — see PageOperations.create's own implementation) rather
      // than inventing a second creation or navigation path.
      activate: createMissing
        ? () => {
            void createReferencedPage(vault, folderOperations, pageOperations, pagePart).catch((error: unknown) =>
              onCreateFailed ? onCreateFailed(error) : console.error('Creating the linked note failed', error)
            );
          }
        : () => {},
    };
  };
  return activation === 'none'
    ? (path, alias) => ({ ...resolve(path, alias), activate: () => {} })
    : resolve;
}

/** What an archived item named by a reference is, or `ambiguous` when more than one archived item claims the path. */
export type ArchivedReferenceTarget =
  | { readonly kind: 'page'; readonly page: Page }
  | { readonly kind: 'folder'; readonly folder: Folder }
  | { readonly kind: 'asset'; readonly resource: VaultResource };

/**
 * The archived item a reference path names, found by where the item was archived from (full path, never a title):
 * a note first, then an asset, then a folder — the order active targets are tried in. `pageOnly` limits it to
 * notes (a `#fragment` only means something inside a note). A `Name/` link names a folder only. The first level
 * with a unique match wins; a level where several archived items claim the path is `ambiguous`, and nothing is
 * guessed. Undefined when no archived item has that origin (permanently deleted, or never there).
 */
export function findArchivedReferenceTarget(
  vault: Vault,
  path: string,
  pageOnly = false
): ArchivedReferenceTarget | 'ambiguous' | undefined {
  const explicitFolder = isFolderLinkSyntax(path);
  const relative = explicitFolder ? folderLinkPath(path) : path.trim();

  if (relative === '') return undefined;

  const absolute = `${vault.root}/${relative}`;

  if (!explicitFolder) {
    const page = vault.findArchivedPageByOrigin(`${absolute}.md`);
    if (page.status === 'ambiguous') return 'ambiguous';
    if (page.status === 'unique') return { kind: 'page', page: page.item };

    if (pageOnly) return undefined;

    const asset = vault.findArchivedResourceByOrigin(absolute);
    if (asset.status === 'ambiguous') return 'ambiguous';
    if (asset.status === 'unique') return { kind: 'asset', resource: asset.item };
  }

  const folder = vault.findArchivedFolderByOrigin(absolute);
  if (folder.status === 'ambiguous') return 'ambiguous';
  if (folder.status === 'unique') return { kind: 'folder', folder: folder.item };

  return undefined;
}

/**
 * Exported so other resolvers targeting the same `[[path]]`/`![[path]]`
 * syntax (`resolvePageEmbed.ts`'s note-embed resolution) can reuse the
 * exact same alias-lookup rule instead of reimplementing it.
 */
export function findPagesByAlias(vault: Vault, alias: string): Page[] {
  const active: Page[] = [];
  const archived: Page[] = [];
  for (const page of vault.pages()) {
    if (page.analysis.aliases.some((candidate) => candidate.value === alias)) {
      (vault.isPageEffectivelyArchived(page) ? archived : active).push(page);
    }
  }
  // Active notes decide the match, so an archived note never makes a link ambiguous or steals it. A
  // link whose only target is an archived note still resolves to it (opened read-only): explicit
  // access to the archived resource itself stays possible.
  return active.length > 0 ? active : archived;
}

/**
 * Creates the page an unresolved WikiLink refers to, at its exact
 * referenced path, then opens it. The WikiLink's own path is what's
 * preserved, never the local alias: `title` is the path's last segment;
 * any missing intermediate folders are created in order via
 * `ensureFolderChain` below before the note itself is created inside the
 * resulting parent.
 *
 * Re-checks `Vault` immediately before each write (both here and inside
 * `ensureFolderChain`) rather than trusting the caller's already-stale
 * "this was unresolved" snapshot — the resolver closure only runs at
 * render time, `activate()` runs at click time, and the two can be
 * arbitrarily far apart (or, for a repeated activation of the very same
 * reference, run twice against the one `Vault`), so the target may have
 * already been created by the time this actually runs. `Vault` is
 * already the single source of truth this whole feature is built on
 * (docs/decisions/editor-decision-log.md's "one-way pipeline" — nothing
 * here duplicates that state in a second, parallel bookkeeping
 * structure), and `PageOperations.create()`/`FolderOperations.create()`
 * are both known not to be idempotent themselves (they always create
 * something, appending a collision suffix if the name is taken — see
 * `FolderOperations.create`'s own doc comment), so skipping this check
 * would create a duplicate on every repeated activation.
 *
 * Exported so `wikiLinkSuggestions.ts`'s "Create page" autocomplete option
 * can call this exact same implementation — one
 * page-creation-from-a-WikiLink-path mechanism, not two
 * (docs/engineering/implementation-workflow.md rule 4).
 *
 * `activate` (default `true`) gates every navigation this function would
 * otherwise perform — both the "already exists, just open it" early
 * returns and the terminal `pageOperations.create()` call. Callers that
 * reach this from an explicit user activation of a WikiLink (an
 * unresolved reference's own `activate()`, below) want the historical
 * create-and-open behavior; `wikiLinkSuggestions.ts`'s autocomplete
 * acceptance passes `false`, since accepting a completion must only
 * insert/create, never navigate (docs/decisions/editor-decision-log.md's
 * "autocomplete acceptance is insertion-only" invariant).
 */
/**
 * Whether a wiki link may create the note at `path` (vault-relative, no extension). Not inside the
 * Daily Notes folder: that tree holds only the Daily Notes the calendar makes, so a link — typed,
 * accepted from autocomplete, or clicked while unresolved — never creates a regular note (or the
 * year / month folders to hold it) there. Linking to a Daily Note that already exists is unaffected.
 * Nor for a path that names a folder or an asset file, or one of the reserved top-level folders.
 */
export function canCreateReferencedPage(vault: Vault, path: string): boolean {
  // Never a note for what is not a note: a folder link (`Projects/`), an asset file name (`hero.png`),
  // or the name of one of Clutter's own top-level folders (`Inbox`, `Assets`, …) — a note there would
  // take the name from the folder the link means.
  if (isFolderLinkSyntax(path) || classifySupportedResourceFile(VaultPath.filename(path)) !== null) {
    return false;
  }

  const name = path.trim();
  if (isAssetsRelativePath(name)) return false;
  if (name !== path || !VaultPath.hasCanonicalRelativeSegments(name) || name.split('/').some(segment => !segment.trim() || segment !== segment.trim() || /[\\\u0000-\u001f]/.test(segment))) return false;
  const first = name.split('/')[0]?.toLowerCase();
  if (first === '.clutter' || first === 'archive') return false;
  if (!name.includes('/') && (RESERVED_FOLDER_NAMES.has(name) || name === ASSETS_DIRECTORY_NAME)) {
    return false;
  }

  return !DailyNotePath.isWithinRoot(vault.root, `${vault.root}/${path}.md`);
}

// Serialize explicit reference writes within a Space, including different notes sharing a missing parent.
const referenceCreateQueue = new WeakMap<Vault, Promise<void>>();

export function createReferencedPage(
  vault: Vault,
  folderOperations: FolderOperations,
  pageOperations: PageOperations,
  path: string,
  activate = true
): Promise<void> {
  const previous = referenceCreateQueue.get(vault);
  const run = () => createReferencedPageOnce(vault, folderOperations, pageOperations, path, activate);
  const pending = previous ? previous.then(run, run) : run();
  referenceCreateQueue.set(vault, pending);
  const release = () => { if (referenceCreateQueue.get(vault) === pending) referenceCreateQueue.delete(vault); };
  void pending.then(release, release);
  return pending;
}

async function createReferencedPageOnce(
  vault: Vault,
  folderOperations: FolderOperations,
  pageOperations: PageOperations,
  path: string,
  activate = true
): Promise<void> {
  // A bare title defaults to Inbox. A path containing a folder segment is explicit
  // and keeps its requested location (for example, Projects/Plan).
  const destination = path.includes('/') ? path : `Inbox/${path}`;
  const targetPath = `${vault.root}/${destination}.md`;

  const existing = (!path.includes('/') ? vault.getPageByPath(`${vault.root}/${path}.md`) : undefined) ?? vault.getPageByPath(targetPath);
  if (existing) {
    if (activate) {
      void pageOperations.open(existing.id);
    }
    return;
  }

  if (isAssetsRelativePath(path)) throw new AssetsNoteCreationError();
  if (!canCreateReferencedPage(vault, path)) {
    return;
  }

  // The reference may name an item that was archived. It still exists: open it (never restoring it), and never
  // make a replacement — and when several archived items claim the path, make nothing and guess nothing.
  const archived = findArchivedReferenceTarget(vault, destination);
  if (archived !== undefined) {
    if (activate && archived !== 'ambiguous' && archived.kind === 'page') {
      void pageOperations.open(archived.page.id);
    }
    return;
  }

  const title = VaultPath.filename(destination);
  if (vault.getPageByPathCaseInsensitive(targetPath)) throw new Error('A note already exists with different casing at this path');
  const parentDirectory = VaultPath.parentDirectory(destination);
  const folderId = parentDirectory
    ? await ensureFolderChain(vault, folderOperations, parentDirectory)
    : null;

  // The folder chain above may itself have taken a while (one Gate
  // round-trip per missing level) — re-check once more immediately
  // before creating the note itself, for the same reason as the check
  // above.
  const createdMeanwhile = vault.getPageByPath(targetPath);
  if (createdMeanwhile) {
    if (activate) {
      void pageOperations.open(createdMeanwhile.id);
    }
    return;
  }

  // Awaited, so a failed create reaches whoever asked for it instead of being dropped.
  if (vault.getPageByPathCaseInsensitive(targetPath)) throw new Error('A note already exists with different casing at this path');
  await pageOperations.create({ folderId, title, activate });
}

/**
 * Ensures every level of `relativeDirectory` (vault-relative,
 * `/`-separated) exists as a `Folder`, creating only whichever levels are
 * missing, in order — the same check-then-create-per-level shape
 * `DailyNoteService.ensureFolderChain` already uses (`FolderOperations.create()`
 * is not idempotent, so an already-existing level must never be blindly
 * re-created), generalized here to start at the vault root rather than a
 * reserved folder and to walk an arbitrary number of segments rather
 * than a fixed year/month pair. Returns the innermost folder's id, for
 * the caller to use as the new note's `folderId`.
 */
async function ensureFolderChain(
  vault: Vault,
  folderOperations: FolderOperations,
  relativeDirectory: string
): Promise<string> {
  let parentId: string | null = null;
  let parentPath = vault.root;

  for (const segment of relativeDirectory.split('/')) {
    const folderPath = `${parentPath}/${segment}`;
    const existing = vault.getFolderByPath(folderPath);

    if (existing) {
      parentId = existing.id;
      parentPath = existing.path;
      continue;
    }

    if (vault.getFolderByPathCaseInsensitive(folderPath)) throw new Error('A folder already exists with different casing at this path');
    const createdId = await folderOperations.create(segment, parentId);
    const created = vault.getFolder(createdId);

    if (!created) {
      // FolderOperations.create() always calls Vault.addFolder
      // synchronously before resolving (mirrors DailyNoteService.
      // ensureFolderChain's own identical defensive check), so this
      // should be unreachable.
      throw new Error(`Folder not found immediately after creation: ${createdId}`);
    }

    if (created.path !== folderPath) throw new Error('Could not create the exact referenced folder path');
    parentId = created.id;
    parentPath = created.path;
  }

  // relativeDirectory is only ever passed in non-empty (the caller
  // guards on `parentDirectory` truthiness), so the loop above always
  // runs at least once and parentId is always a real id by this point —
  // the `string | null` annotation above exists only because TypeScript
  // can't prove that from the loop shape itself.
  return parentId as string;
}
