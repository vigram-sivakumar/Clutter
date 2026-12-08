import type { TagDisplayStyle } from '../../vault/models/Tag';
import {
  mergeAndWriteWorkspaceStateFile,
  readWorkspaceStateFileText,
} from '../../vault/initialize/workspaceStateFile';
import { importManagedSpaceAvatar, removeReplacedManagedAvatar } from './managedSpaceAvatar';
import type { VaultFileSystem } from '../../vault/providers/VaultFileSystem';
import { UuidGenerator } from '../../shared/identity/UuidGenerator';

/**
 * The avatar a Space carries. An image is a *vault-relative* reference to a file inside the Space
 * (`.clutter/media/…` for new avatars, legacy `Assets/…` still supported), so it travels with the folder.
 */
export type SpaceProfileAvatar =
  | { readonly type: 'emoji'; readonly emoji: string }
  | { readonly type: 'image'; readonly src: string };

/**
 * What a Space knows about itself, durably: a stable identity (the folder path is only its location)
 * and its own configuration. Stored in the Space, in the `space` key of `.clutter/workspace.json`.
 */
export interface SpaceProfile {
  readonly id: string;
  readonly avatar?: SpaceProfileAvatar;
  /**
   * The folder (by id, so a rename or move keeps it) where a new note is created when nothing says otherwise.
   * Absent means Inbox, the default. Whoever reads it checks it is still a valid destination.
   */
  readonly defaultNoteFolderId?: string;
  /**
   * Where a cover image goes on a note of this Space that has no saved position: `'side'` (Right) or `'above'`
   * (Top). Stored explicitly when chosen — Right included — so "chose the default" can be told from "never chose"
   * (a Space that never chose may still be seeded from the old app-wide setting, once).
   */
  readonly defaultCoverPosition?: 'side' | 'above';
  /** Whether this Space deletes archived items after 30 days. Present only when on; absent is off, the default. */
  readonly autoDeleteArchived?: true;
  /**
   * Whether this Space removes the definitions of tags that no note uses any more. Present only when on; absent is off,
   * the default — nothing is removed unless this was turned on.
   */
  readonly autoDeleteUnusedTags?: true;
  /** Presentation only; absent means original casing. */
  readonly tagDisplayStyle?: Exclude<TagDisplayStyle, 'original'>;
  /**
   * Whether assets and asset folders may be moved out of Assets into the Space's ordinary folders. Present only when on;
   * absent is off, the default: they move only within Assets.
   */
  readonly allowMovingAssetsToFolders?: true;
  readonly autoRecoverMisplacedNotes?: true;
  readonly autoRecoverMisplacedAssets?: true;
}

const SPACE_KEY = 'space';
const CURRENT_VERSION = 1;

function parseAvatar(value: unknown): SpaceProfileAvatar | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { type, emoji, src } = value as { type?: unknown; emoji?: unknown; src?: unknown };
  if (type === 'emoji' && typeof emoji === 'string' && emoji !== '') return { type, emoji };
  if (type === 'image' && typeof src === 'string' && src !== '') return { type, src };
  return undefined;
}

/**
 * Tolerant parse of a `.clutter/workspace.json` text: a profile exists only when it has an id. Anything
 * missing, malformed, or written by a newer version is "no profile" — never an error, never a write.
 */
export function parseSpaceProfile(contents: string): SpaceProfile | null {
  try {
    const file: unknown = JSON.parse(contents);
    if (typeof file !== 'object' || file === null || Array.isArray(file)) return null;
    const raw = (file as Record<string, unknown>)[SPACE_KEY];
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
    const { version, id, avatar, defaultNoteFolderId, defaultCoverPosition, autoDeleteArchived, autoDeleteUnusedTags, allowMovingAssetsToFolders, tagDisplayStyle, autoRecoverMisplacedNotes, autoRecoverMisplacedAssets } = raw as {
      version?: unknown;
      id?: unknown;
      avatar?: unknown;
      defaultNoteFolderId?: unknown;
      defaultCoverPosition?: unknown;
      autoDeleteArchived?: unknown;
      autoDeleteUnusedTags?: unknown;
      tagDisplayStyle?: unknown;
      allowMovingAssetsToFolders?: unknown;
      autoRecoverMisplacedNotes?: unknown;
      autoRecoverMisplacedAssets?: unknown;
    };
    if (typeof version === 'number' && version > CURRENT_VERSION) return null;
    if (typeof id !== 'string' || id === '') return null;
    const parsedAvatar = parseAvatar(avatar);
    return {
      id,
      ...(parsedAvatar && { avatar: parsedAvatar }),
      ...(typeof defaultNoteFolderId === 'string' &&
        defaultNoteFolderId !== '' && { defaultNoteFolderId }),
      // Anything but a known value is "never chose" (a hand-edited or newer file never changes behaviour), and
      // only a literal `true` turns the destructive cleanup on.
      ...((defaultCoverPosition === 'side' || defaultCoverPosition === 'above') && { defaultCoverPosition }),
      ...(autoDeleteArchived === true && { autoDeleteArchived: true as const }),
      // Same rule: only a literal `true` turns the cleanup on; anything else is the default, off.
      ...(autoDeleteUnusedTags === true && { autoDeleteUnusedTags: true as const }),
      ...((tagDisplayStyle === 'lowercase' || tagDisplayStyle === 'sentence' || tagDisplayStyle === 'title') && { tagDisplayStyle }),
      ...(allowMovingAssetsToFolders === true && { allowMovingAssetsToFolders: true as const }),
      ...(autoRecoverMisplacedNotes === true && { autoRecoverMisplacedNotes: true as const }),
      ...(autoRecoverMisplacedAssets === true && { autoRecoverMisplacedAssets: true as const }),
    };
  } catch {
    return null;
  }
}

/**
 * The profile with every setting taken out, leaving what a Space IS rather than how it is configured: its identity
 * and its avatar. What "Reset settings to defaults" writes back — never the id or the avatar.
 */
function withoutSettings(profile: SpaceProfile): SpaceProfile {
  const {
    defaultNoteFolderId: _defaultNoteFolderId,
    defaultCoverPosition: _defaultCoverPosition,
    autoDeleteArchived: _autoDeleteArchived,
    autoDeleteUnusedTags: _autoDeleteUnusedTags,
    tagDisplayStyle: _tagDisplayStyle,
    allowMovingAssetsToFolders: _allowMovingAssetsToFolders,
    autoRecoverMisplacedNotes: _autoRecoverMisplacedNotes,
    autoRecoverMisplacedAssets: _autoRecoverMisplacedAssets,
    ...rest
  } = profile;
  return rest;
}

function hasSettings(profile: SpaceProfile): boolean {
  return (
    profile.defaultNoteFolderId !== undefined ||
    profile.defaultCoverPosition !== undefined ||
    profile.autoDeleteArchived !== undefined ||
    profile.autoDeleteUnusedTags !== undefined ||
    profile.tagDisplayStyle !== undefined ||
    profile.allowMovingAssetsToFolders !== undefined ||
    profile.autoRecoverMisplacedNotes !== undefined ||
    profile.autoRecoverMisplacedAssets !== undefined
  );
}

/**
 * Takes every setting out of the profile of a Space that is NOT open, directly in its file — for "Reset settings to
 * defaults", which covers every Space, not just the open one (the open Space resets through its own store,
 * `resetSettings`, which is the one writer of its `space` key while it is open). Reads first and writes only when
 * there is something to take out: a Space with no profile, or with no settings in it, is never written, and a
 * folder with no `.clutter` never gets one. A file that cannot be read rejects, so the caller can say which Space
 * was not reset. Resolves `true` when it changed the file.
 */
export async function clearSpaceProfileSettings(
  fileSystem: VaultFileSystem,
  rootPath: string
): Promise<boolean> {
  const profile = parseSpaceProfile(await readWorkspaceStateFileText(fileSystem, rootPath));
  if (!profile || !hasSettings(profile)) return false;

  await mergeAndWriteWorkspaceStateFile(fileSystem, rootPath, {
    [SPACE_KEY]: { version: CURRENT_VERSION, ...withoutSettings(profile) },
  });
  return true;
}

/** What `setSpaceProfileAvatar` is asked to make the avatar: an emoji, an image file outside the Space or a web image URL, or none. */
export type SpaceAvatarChange =
  | { readonly type: 'emoji'; readonly emoji: string }
  | { readonly type: 'image'; /** Native file path or explicit web image URL. */ readonly sourcePath: string }
  | null;

/** The Space's `space` key was written by a newer Clutter: this version does not understand it, so it does not rewrite it. */
export class SpaceProfileNotUnderstoodError extends Error {
  constructor() {
    super('The space profile was written by a newer version of Clutter');
    this.name = 'SpaceProfileNotUnderstoodError';
  }
}

function writtenByNewerVersion(contents: string): boolean {
  try {
    const file: unknown = JSON.parse(contents);
    if (typeof file !== 'object' || file === null || Array.isArray(file)) return false;
    const raw = (file as Record<string, unknown>)[SPACE_KEY];
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
    const { version } = raw as { version?: unknown };
    return typeof version === 'number' && version > CURRENT_VERSION;
  } catch {
    return false;
  }
}

/**
 * Sets, or with `null` removes, the avatar of a Space that is NOT open, directly in its own file — the inactive
 * counterpart of `SpaceProfileStore.setAvatar` (ADR-064). While a Space is open its store is the one writer of its
 * `space` key; this is the one writer while it is closed, and the caller (`changeInactiveSpaceAvatar`) holds the
 * lifecycle guard so the Space cannot open in between. It never touches another Space: every path it writes is
 * under `rootPath`, and the reference it stores is the one it just created, never a value from the caller.
 *
 *   image → copy into this Space's `.clutter/media/` (collision-free name, existing assets untouched)
 *         → read the profile as it is NOW → write it with the new reference (identity first, if the Space had none)
 *   a failed write after the copy deletes the file this call created, and nothing else; an earlier avatar's asset is
 *   never deleted if it is a legacy library asset (it may be used by notes). Managed avatars are removed only after the new assignment is saved.
 *
 * Rejects, with the profile file unchanged, when the image cannot be stored, the profile cannot be read as an object
 * or was written by a newer version, or the write fails. Resolves the profile it wrote.
 */
export async function setSpaceProfileAvatar(
  fileSystem: VaultFileSystem,
  rootPath: string,
  change: SpaceAvatarChange
): Promise<SpaceProfile> {
  if (change?.type === 'emoji' && change.emoji === '') throw new Error('An avatar emoji cannot be empty');
  if (change?.type === 'image' && change.sourcePath === '') throw new Error('An avatar image needs a file');

  let createdAsset: string | undefined;
  let avatar: SpaceProfileAvatar | undefined;

  if (change?.type === 'emoji') {
    avatar = change;
  } else if (change?.type === 'image') {
    const image = await importManagedSpaceAvatar(fileSystem, rootPath, change.sourcePath);
    createdAsset = `${rootPath}/${image.src}`;
    avatar = image;
  }

  try {
    // Read after the copy, immediately before the write: the profile this builds on is as fresh as it can be.
    const contents = await readWorkspaceStateFileText(fileSystem, rootPath);
    if (writtenByNewerVersion(contents)) throw new SpaceProfileNotUnderstoodError();

    const { avatar: previous, ...rest } = parseSpaceProfile(contents) ?? { id: new UuidGenerator().generate() };
    const next: SpaceProfile = avatar ? { ...rest, avatar } : rest;

    await mergeAndWriteWorkspaceStateFile(fileSystem, rootPath, {
      [SPACE_KEY]: { version: CURRENT_VERSION, ...next },
    });

    const saved = parseSpaceProfile(await readWorkspaceStateFileText(fileSystem, rootPath));
    if (!saved || JSON.stringify(saved.avatar) !== JSON.stringify(avatar)) throw new Error('The avatar was not saved');
    await removeReplacedManagedAvatar(fileSystem, rootPath, previous, avatar);
    return next;
  } catch (error) {
    if (createdAsset !== undefined) {
      // A failed durability check may mean the new reference reached disk. Never delete in that case.
      try {
        const saved = parseSpaceProfile(await readWorkspaceStateFileText(fileSystem, rootPath));
        if (saved?.avatar?.type !== 'image' || `${rootPath}/${saved.avatar.src}` !== createdAsset) {
          await fileSystem.deleteFile(createdAsset);
        }
      } catch (cleanupError) {
        console.warn('Could not verify or remove the new avatar after a failed save', cleanupError);
      }
    }
    throw error;
  }
}

/**
 * Reads a Space's profile without opening it — what "Select a folder" uses to recognize a Space. Strictly
 * read-only: it never creates `.clutter`, never writes, and never throws (an unreadable folder is "no profile").
 */
export async function readSpaceProfile(
  fileSystem: VaultFileSystem,
  rootPath: string
): Promise<SpaceProfile | null> {
  try {
    return parseSpaceProfile(await readWorkspaceStateFileText(fileSystem, rootPath));
  } catch {
    return null;
  }
}

/**
 * The persistence boundary for a Space's own profile: owns the `space` key of `.clutter/workspace.json`
 * end-to-end (one reader, one writer) alongside the file's other owners, the sibling-store shape ADR-033 and
 * ADR-035 set out. Not Gate-backed — `.clutter/*` is application infrastructure (ARCHITECTURE_RULES.md rule 2).
 *
 * Nothing here writes on its own: loading is read-only, and a profile is only ever written when the caller
 * asks — to give an identity to a Space that has none (`ensureIdentity`, the deliberate, lazy migration of
 * a Space that predates identities), to change its avatar (`setAvatar`) or to choose where new notes go
 * (`setDefaultNoteFolder`).
 */
export class SpaceProfileStore {
  private readonly listeners = new Set<() => void>();

  private constructor(
    private readonly fileSystem: VaultFileSystem,
    private readonly rootPath: string,
    private current: SpaceProfile | null
  ) {}

  /** An empty store — `Application`'s constructor default, for tests that construct it directly. */
  static empty(fileSystem: VaultFileSystem, rootPath: string): SpaceProfileStore {
    return new SpaceProfileStore(fileSystem, rootPath, null);
  }

  static async load(fileSystem: VaultFileSystem, rootPath: string): Promise<SpaceProfileStore> {
    return new SpaceProfileStore(fileSystem, rootPath, await readSpaceProfile(fileSystem, rootPath));
  }

  /** `null` for a Space that has no identity yet. */
  get profile(): SpaceProfile | null {
    return this.current;
  }

  /** Gives the Space an identity if it has none; a no-op (no write) when it already has one. */
  async ensureIdentity(): Promise<SpaceProfile> {
    if (this.current) return this.current;
    return this.write({ id: new UuidGenerator().generate() });
  }

  private avatarChangeQueue: Promise<unknown> = Promise.resolve();

  /** User-selected avatar changes, serialized so replacement cannot race cleanup. */
  changeAvatar(change: SpaceAvatarChange): Promise<SpaceProfile> {
    const result = this.avatarChangeQueue.then(async () => {
      const previous = this.current?.avatar;
      const avatar = change?.type === 'image'
        ? await importManagedSpaceAvatar(this.fileSystem, this.rootPath, change.sourcePath)
        : change ?? undefined;
      try {
        const next = await this.setAvatar(avatar);
        const saved = parseSpaceProfile(await readWorkspaceStateFileText(this.fileSystem, this.rootPath));
        if (!saved || JSON.stringify(saved.avatar) !== JSON.stringify(avatar)) throw new Error('The avatar was not saved');
        await removeReplacedManagedAvatar(this.fileSystem, this.rootPath, previous, avatar);
        return next;
      } catch (error) {
        // Preserve the old file; only remove a newly copied image when disk confirms it is not assigned.
        if (this.current && JSON.stringify(this.current.avatar) === JSON.stringify(avatar)) {
          const { avatar: _discarded, ...rest } = this.current;
          this.current = previous ? { ...rest, avatar: previous } : rest;
          this.listeners.forEach((listener) => listener());
        }
        if (change?.type === 'image') {
          try {
            const saved = parseSpaceProfile(await readWorkspaceStateFileText(this.fileSystem, this.rootPath));
            await removeReplacedManagedAvatar(this.fileSystem, this.rootPath, avatar, saved?.avatar);
          } catch (cleanupError) {
            console.warn('Could not verify or remove the new avatar after a failed save', cleanupError);
          }
        }
        throw error;
      }
    });
    this.avatarChangeQueue = result.catch(() => undefined);
    return result;
  }

  /** Sets, or with `undefined` removes, the Space's avatar. Gives the Space an identity first if needed. */
  async setAvatar(avatar: SpaceProfileAvatar | undefined, stillApplicable?: (current: SpaceProfileAvatar | undefined) => boolean): Promise<SpaceProfile> {
    await this.ensureIdentity();
    // The profile as it is NOW, not as ensureIdentity returned it: a setting changed while the identity was being
    // written is already in `current`, and building on the older copy would write over it.
    if (stillApplicable && !stillApplicable(this.current?.avatar)) return this.current!;
    const { avatar: _previous, ...rest } = this.current!;
    return this.write(avatar ? { ...rest, avatar } : rest);
  }

  /**
   * Chooses where new notes are created — a folder id, or `undefined` for Inbox, the default. Takes effect (and
   * notifies subscribers) at once; the file follows. Choosing Inbox in a Space with no profile changes nothing
   * and writes nothing: it would not give the Space an identity just to say "the default".
   */
  setDefaultNoteFolder(folderId: string | undefined): Promise<SpaceProfile | null> {
    if (!this.current && folderId === undefined) {
      return Promise.resolve(null);
    }

    const { defaultNoteFolderId: _previous, ...rest } = this.current ?? { id: new UuidGenerator().generate() };
    const next = folderId === undefined ? rest : { ...rest, defaultNoteFolderId: folderId };

    return this.persistSetting(next).then(() => next);
  }

  /**
   * Chooses where covers go on notes of this Space with no saved position. Always written explicitly, `'side'`
   * too: removing the value would make a chosen Right look like a Space that never chose.
   */
  setDefaultCoverPosition(position: 'side' | 'above'): Promise<void> {
    if (this.current?.defaultCoverPosition === position) {
      return Promise.resolve();
    }

    const base = this.current ?? { id: new UuidGenerator().generate() };
    return this.persistSetting({ ...base, defaultCoverPosition: position });
  }

  /**
   * Turns this Space's automatic cleanup of archived items on or off. Off removes the value, which is also what
   * a Space that never chose has: off is the default, and nothing is ever deleted unless this was set to on.
   */
  setAutoDeleteArchived(enabled: boolean): Promise<void> {
    // Already as asked — on, or off (which is also what a Space with no value has): nothing to change or write.
    if (enabled === (this.current?.autoDeleteArchived === true)) {
      return Promise.resolve();
    }

    const { autoDeleteArchived: _previous, ...rest } = this.current ?? { id: new UuidGenerator().generate() };
    return this.persistSetting(enabled ? { ...rest, autoDeleteArchived: true } : rest);
  }

  /**
   * Turns this Space's automatic removal of unused tag definitions on or off. Off removes the value, which is also what
   * a Space that never chose has.
   */
  setAutoDeleteUnusedTags(enabled: boolean): Promise<void> {
    if (enabled === (this.current?.autoDeleteUnusedTags === true)) {
      return Promise.resolve();
    }

    const { autoDeleteUnusedTags: _previous, ...rest } = this.current ?? { id: new UuidGenerator().generate() };
    return this.persistSetting(enabled ? { ...rest, autoDeleteUnusedTags: true } : rest);
  }

  /**
   * Lets this Space's assets and asset folders be moved out of Assets into its ordinary folders, or not. Off removes the
   * value, which is also what a Space that never chose has.
   */
  setTagDisplayStyle(style: TagDisplayStyle): Promise<void> {
    if ((this.current?.tagDisplayStyle ?? 'original') === style) return Promise.resolve();
    const { tagDisplayStyle: _previous, ...rest } = this.current ?? { id: new UuidGenerator().generate() };
    return this.persistSetting(style === 'original' ? rest : { ...rest, tagDisplayStyle: style });
  }

  setAutoRecoverMisplacedNotes(enabled: boolean): Promise<void> {
    return this.setRecoverySetting('autoRecoverMisplacedNotes', enabled);
  }

  setAutoRecoverMisplacedAssets(enabled: boolean): Promise<void> {
    return this.setRecoverySetting('autoRecoverMisplacedAssets', enabled);
  }

  private setRecoverySetting(key: 'autoRecoverMisplacedNotes' | 'autoRecoverMisplacedAssets', enabled: boolean): Promise<void> {
    if (enabled === (this.current?.[key] === true)) return Promise.resolve();
    const { [key]: _previous, ...rest } = this.current ?? { id: new UuidGenerator().generate() };
    return this.persistSetting(enabled ? { ...rest, [key]: true as const } : rest);
  }

  setAllowMovingAssetsToFolders(enabled: boolean): Promise<void> {
    if (enabled === (this.current?.allowMovingAssetsToFolders === true)) {
      return Promise.resolve();
    }

    const { allowMovingAssetsToFolders: _previous, ...rest } = this.current ?? { id: new UuidGenerator().generate() };
    return this.persistSetting(enabled ? { ...rest, allowMovingAssetsToFolders: true } : rest);
  }

  /**
   * Puts every setting of this Space back to its default — cover position, default note location, automatic cleanups
   * and moving assets — by taking each out of the profile (absent is the default for all of them). The identity and
   * the avatar stay. In memory at once, so the UI follows; a failed file write puts the settings back as they were and
   * rejects, so memory and file never disagree. A Space with no settings changes nothing and writes nothing.
   */
  async resetSettings(): Promise<void> {
    const previous = this.current;
    if (!previous || !hasSettings(previous)) return;

    try {
      await this.write(withoutSettings(previous));
    } catch (error) {
      this.current = previous;
      this.listeners.forEach((listener) => listener());
      throw error;
    }
  }

  /** Called whenever the profile changes. Returns the unsubscribe. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private readonly writeErrorListeners = new Set<(error: unknown) => void>();

  /**
   * Called when a setting's file write failed. The setting still holds in memory for this session — so the UI is
   * not lied to the other way — but it did not reach the file, and whoever shows messages should say so.
   */
  subscribeWriteError = (listener: (error: unknown) => void): (() => void) => {
    this.writeErrorListeners.add(listener);
    return () => {
      this.writeErrorListeners.delete(listener);
    };
  };

  /**
   * A setting change: in memory at once, the file after, and a failed write reported rather than lost. Never
   * rejects, because every caller is a fire-and-forget settings control; the avatar flows, which do need to hear
   * about a failure, await `write` directly.
   */
  private persistSetting(profile: SpaceProfile): Promise<void> {
    return this.write(profile).then(
      () => undefined,
      (error: unknown) => this.writeErrorListeners.forEach((listener) => listener(error))
    );
  }

  private async write(profile: SpaceProfile): Promise<SpaceProfile> {
    // In memory first, so a change is visible immediately; the file follows.
    this.current = profile;
    this.listeners.forEach((listener) => listener());
    await mergeAndWriteWorkspaceStateFile(this.fileSystem, this.rootPath, {
      [SPACE_KEY]: { version: CURRENT_VERSION, ...profile },
    });
    return profile;
  }
}
