/**
 * Reserved resources owned by Clutter.
 *
 * These resources define the filesystem structure Clutter's own features
 * use — but definition is not existence. Nothing eagerly materializes
 * these on disk at startup; a missing reserved folder is a valid, ordinary
 * state (deleted externally, or simply never needed yet). Each feature
 * that actually requires a given reserved Vault folder ensures it,
 * immediately before the operation that needs it, via
 * FolderOperations.ensureReservedFolder() (Daily Notes, Archive today) or
 * PagePersistenceCoordinator.ensureReservedFolderForOperation() (the same
 * mechanism, called directly by Gate-layer code that can't depend upward
 * on FolderOperations). `.clutter` is the one exception: it is never a
 * Vault Folder (VaultScanner excludes it from every scan — see
 * isClutterInternalPath below), so it follows the same lazy-ensure
 * principle through a separate, filesystem-only primitive instead
 * (ensureClutterDirectory.ts).
 *
 * User content belongs in the vault.
 * Application infrastructure belongs in reserved resources.
 *
 * Reserved resources are owned and managed by Clutter. They represent application infrastructure rather than user-created organizational structure and provide stable locations for system features.
 */

import { VaultPath } from '../ingest/VaultPath';
import { DailyNotePath } from '../ingest/DailyNotePath';
import { ASSETS_DIRECTORY_NAME } from './ensureAssetsDirectory';

export interface ReservedFolder {
  readonly type: 'folder';
  readonly path: string;
}

export interface ReservedFile {
  readonly type: 'file';
  readonly path: string;
  readonly contents: string;
}

export type ReservedResource = ReservedFolder | ReservedFile;

/**
 * Relative path of the tag presentation-metadata file, reused by
 * application bootstrap (initial load) and TagOperations (the only writer)
 * so the two don't each carry their own copy of this literal.
 */
export const TAG_METADATA_RELATIVE_PATH = '.clutter/tags.json';

/**
 * The file's shape when no tag has metadata yet — the seed contents below,
 * and the fallback both bootstrap and TagOperations read when the file is
 * missing (e.g. mid-scaffolding, or a vault predating this reserved file).
 * One literal, three readers, instead of three copies of the same string.
 */
export const EMPTY_TAG_METADATA_FILE_CONTENTS = '{"tags":{}}';

/**
 * Relative path of the persisted workspace-state file (ADR-033: fold state
 * is its first real reader/writer — see FoldStateStore). Reused by
 * application bootstrap (initial load) and FoldStateStore (the only writer)
 * so the two don't each carry their own copy of this literal, the same
 * pattern TAG_METADATA_RELATIVE_PATH already establishes.
 */
export const WORKSPACE_STATE_RELATIVE_PATH = '.clutter/workspace.json';

/**
 * The file's shape when no workspace state has been persisted yet — mirrors
 * EMPTY_TAG_METADATA_FILE_CONTENTS's role exactly, one literal for every
 * reader (bootstrap's fallback, FoldStateStore's missing-file fallback).
 */
export const EMPTY_WORKSPACE_STATE_FILE_CONTENTS = '{}';

/**
 * Relative path of the resource archive-provenance file — the VaultResource
 * counterpart to TAG_METADATA_RELATIVE_PATH, owned end-to-end by
 * ResourceArchiveMetadataStore (the only reader/writer), the same way
 * TagOperations owns tags.json. Records, for each currently-archived
 * VaultResource (keyed by its current path inside Archive/), the original
 * path Restore should return it to — the resource-scoped equivalent of the
 * `originalPath` a Page/Folder already carries in its own frontmatter/
 * .folder.md, needed here because a VaultResource has neither.
 */
export const RESOURCE_ARCHIVE_METADATA_RELATIVE_PATH = '.clutter/resource-archive.json';

/**
 * The file's shape when no resource is archived yet — mirrors
 * EMPTY_TAG_METADATA_FILE_CONTENTS exactly, one literal for every reader.
 */
export const EMPTY_RESOURCE_ARCHIVE_METADATA_FILE_CONTENTS = '{"resources":{}}';

export const RESERVED_RESOURCES: readonly ReservedResource[] = [
  {
    type: 'folder',
    path: '.clutter',
  },
  {
    type: 'folder',
    path: 'Daily Notes',
  },
  {
    type: 'folder',
    path: 'Archive',
  },
  {
    type: 'folder',
    path: 'Inbox',
  },
  {
    type: 'folder',
    path: 'Templates',
  },
  { type: 'folder', path: 'Attachments' },
  {
    type: 'file',
    path: WORKSPACE_STATE_RELATIVE_PATH,
    contents: EMPTY_WORKSPACE_STATE_FILE_CONTENTS,
  },
  {
    type: 'file',
    path: TAG_METADATA_RELATIVE_PATH,
    contents: EMPTY_TAG_METADATA_FILE_CONTENTS,
  },
  {
    type: 'file',
    path: RESOURCE_ARCHIVE_METADATA_RELATIVE_PATH,
    contents: EMPTY_RESOURCE_ARCHIVE_METADATA_FILE_CONTENTS,
  },
];

/**
 * Stable identifiers for reserved top-level folders.
 *
 * Use these with Vault.getReservedFolder() — do not hardcode folder names or
 * paths in navigation or application code.
 */
export const RESERVED_FOLDER_IDS = {
  clutter: '.clutter',
  'daily-notes': 'Daily Notes',
  archive: 'Archive',
  inbox: 'Inbox',
  templates: 'Templates',
  attachments: 'Attachments',
} as const;

export type ReservedFolderId = keyof typeof RESERVED_FOLDER_IDS;

export function isManagedAttachmentPath(root: string, path: string): boolean {
  const directory = `${root}/${RESERVED_FOLDER_IDS.attachments}`;
  return path === directory || VaultPath.isDescendantOf(path, directory);
}

export function reservedFolderRelativePath(id: ReservedFolderId): string {
  return RESERVED_FOLDER_IDS[id];
}

/**
 * The inverse of reservedFolderRelativePath: which reserved id (if any) a
 * top-level folder's name corresponds to. Name-only, deliberately not
 * vault-root/path-aware — callers that need to confirm a folder is
 * actually reserved (not just named the same thing) go through
 * MembershipSelector.isSystemFolder()/isWorkspaceFolder() (ADR-023) —
 * which itself calls Vault.isReservedFolder(), the one path/parentId-aware
 * check — rather than this function reimplementing that check itself.
 */
export function reservedFolderIdForName(name: string): ReservedFolderId | undefined {
  return (Object.entries(RESERVED_FOLDER_IDS) as [ReservedFolderId, string][]).find(
    ([, folderName]) => folderName === name
  )?.[0];
}

/**
 * Whether `path` is a descendant of the reserved Daily Notes folder.
 * Location only — does not imply a valid Daily Note filename. Any depth
 * counts, same descendant semantics used for Archive membership elsewhere
 * (VaultPath.isDescendantOf). String-only (vaultRoot, not a Vault
 * instance) so this can be called before a Vault exists yet, during the
 * initial scan.
 *
 * Not the classification rule by itself — see isDailyNotePath(), which
 * additionally requires the canonical filename convention. Exported
 * separately because it's still useful on its own (e.g. Archive
 * reconciliation asking "did this used to live under Daily Notes" without
 * caring whether the name was ever valid).
 */
export function isInsideDailyNotesFolder(vaultRoot: string, path: string): boolean {
  return VaultPath.isDescendantOf(
    path,
    `${vaultRoot}/${RESERVED_FOLDER_IDS['daily-notes']}`
  );
}

/**
 * Whether `path` is the reserved Daily Notes folder itself, or anything
 * inside it. Move's entire contract for Daily Notes ("the subtree is
 * opaque to Move, in both directions") is expressed through this one
 * predicate — MoveService.resolveMoveDestination and
 * FolderPathResolver.resolveMoveDestination both call it rather than each
 * reimplementing "is this Daily Notes or a descendant" against
 * isInsideDailyNotesFolder plus their own equality check.
 */
export function isDailyNotesFolderOrDescendant(vaultRoot: string, path: string): boolean {
  return (
    path === `${vaultRoot}/${RESERVED_FOLDER_IDS['daily-notes']}` ||
    isInsideDailyNotesFolder(vaultRoot, path)
  );
}

/**
 * Which hierarchy a path belongs to for Move (ADR-049, amended). The Assets storage folder is a
 * sealed hierarchy: what lives in it stays in it, and nothing else moves in. Everything else (the
 * vault root, the Inbox, Templates, ordinary folders) is the workspace: Templates is an ordinary
 * move destination, and an item's template status simply follows where it now lives (ADR-041).
 */
export type MoveZone = 'workspace' | 'assets';

/** The hierarchies that have their own Move picker root. */
export type MovePickerZone = MoveZone;

/** Creation policy for the managed root Assets hierarchy (case-insensitive
 * to avoid aliasing it on case-insensitive filesystems). Not a scan filter. */
export const ASSETS_NOTE_CREATION_MESSAGE = 'Notes cannot be created in Assets';

export class AssetsNoteCreationError extends Error {
  constructor() {
    super(ASSETS_NOTE_CREATION_MESSAGE);
    this.name = 'AssetsNoteCreationError';
  }
}

export function isAssetsRelativePath(relativePath: string): boolean {
  const first = VaultPath.normalizeForMatch(relativePath.trim()).split('/')[0];
  return VaultPath.equalsCaseInsensitive(first ?? '', ASSETS_DIRECTORY_NAME);
}

export function isAssetsStoragePath(vaultRoot: string, absolutePath: string): boolean {
  const root = VaultPath.normalizeForMatch(vaultRoot);
  const path = VaultPath.normalizeForMatch(absolutePath);
  return VaultPath.isDescendantOf(path, root) && isAssetsRelativePath(VaultPath.relativeTo(path, root));
}

export function assertNoteCreationAllowed(vaultRoot: string, absolutePath: string): void {
  if (isAssetsStoragePath(vaultRoot, absolutePath)) throw new AssetsNoteCreationError();
}

export function moveZoneOfPath(vaultRoot: string, path: string): MoveZone {
  return isAssetsStoragePath(vaultRoot, path) ? 'assets' : 'workspace';
}

/**
 * The one rule behind "a Template stays in Templates, an Asset stays in Assets, nothing else moves
 * in": the destination must lie in the zone the thing being moved belongs to. Called by every
 * Move destination resolver (MoveService, FolderPathResolver), next to the Daily Notes guard.
 */
export function assertMoveWithinZone(
  vaultRoot: string,
  requiredZone: MoveZone,
  destinationPath: string
): void {
  if (moveZoneOfPath(vaultRoot, destinationPath) !== requiredZone) {
    throw new Error(
      `Cannot move into ${destinationPath}: this item can only be moved within ${requiredZone}`
    );
  }
}

/**
 * The sole classification rule for a page's Daily Note vs. Note role (that
 * role is derived from the current path, never persisted frontmatter —
 * frontmatter.type, if present on disk, is inert legacy data, see
 * FrontmatterSerializer). A page is a Daily Note only if it is both
 * located under Daily Notes/ AND its path is the exact canonical Daily
 * Note path for some date (DailyNotePath.matchesCanonicalPath) — a
 * malformed/external Markdown file placed inside Daily Notes (wrong
 * filename, non-canonical folder names, extra nesting) classifies as an
 * ordinary Note instead, so no Daily Note consumer ever has to guard
 * against treating a non-date string as a date.
 */
export function isDailyNotePath(vaultRoot: string, path: string): boolean {
  return (
    isInsideDailyNotesFolder(vaultRoot, path) &&
    DailyNotePath.matchesCanonicalPath(vaultRoot, path)
  );
}

/**
 * The one rule for a page's type (Daily Note vs. Note), shared by PageBuilder (initial scan) and
 * every Vault mutation that recomputes it. A page is a Daily Note when its current path is a Daily
 * Note path — or when it is in the Archive (`status: 'archived'`) and its `originalPath`, the place
 * it will be restored to, was one. A Daily Note keeps its identity (so its date title, its
 * read-only title) while it waits in the Archive; the moment it leaves the Archive, `originalPath` is
 * cleared and the current path alone decides again — a Daily Note restored anywhere but Daily
 * Notes (the Inbox fallback) is an ordinary Note. See ADR-042.
 */
export function resolvePageType(
  vaultRoot: string,
  path: string,
  metadata: { readonly status: string; readonly originalPath: string | null }
): 'note' | 'daily-note' {
  if (isDailyNotePath(vaultRoot, path)) {
    return 'daily-note';
  }

  return metadata.status === 'archived' &&
    metadata.originalPath !== null &&
    isDailyNotePath(vaultRoot, metadata.originalPath)
    ? 'daily-note'
    : 'note';
}

/**
 * Whether `path` is `.clutter` itself or something nested inside it —
 * Clutter's own application-infrastructure directory, never user content.
 * This is the one path the vault/filesystem discovery pipeline (initial
 * scan and incremental sync alike) excludes by name; every other
 * dot-prefixed file or folder (`.git`, `.obsidian`, a user's own
 * `.Project`, etc.) is ordinary vault content and must be discovered like
 * anything else — the vault stays a normal, portable Markdown filesystem.
 */
export function isClutterInternalPath(vaultRoot: string, path: string): boolean {
  const clutterPath = `${vaultRoot}/${RESERVED_FOLDER_IDS.clutter}`;
  return path === clutterPath || path.startsWith(`${clutterPath}/`);
}

/**
 * Top-level folder names owned by Clutter as application infrastructure.
 * These are real Folder entities in the vault, but they are not generic
 * user content and should not surface in generic folder navigation
 * (e.g. the Notes sidebar tab) — reserved folders get their own dedicated
 * surface (e.g. Daily Notes has its own tab) or none yet.
 *
 * Reserved folders:
 * - .clutter
 *   Internal application data.
 * - Daily Notes
 *   Stores daily notes managed by Clutter.
 * - Archive
 *   Reserved storage location for archived pages. Archiving is expressed
 *   through page metadata (`status: archived`); residing in Archive/ alone
 *   does not imply archived lifecycle state.
 * - Inbox
 *   Default capture location for newly created content.
 * - Templates
 *   Reusable note templates managed by Clutter.
 */
export const RESERVED_FOLDER_NAMES: ReadonlySet<string> = new Set(
  RESERVED_RESOURCES.filter(
    (resource): resource is ReservedFolder => resource.type === 'folder'
  ).map((resource) => resource.path)
);

/** The sole Markdown content source inside the otherwise private .clutter directory. */
export const TASK_INBOX_RELATIVE_PATH = '.clutter/inbox.md';
export function taskInboxPath(root: string): string {
  return `${root}/${TASK_INBOX_RELATIVE_PATH}`;
}
export function isTaskInboxPath(root: string, path: string): boolean {
  return path === taskInboxPath(root);
}
