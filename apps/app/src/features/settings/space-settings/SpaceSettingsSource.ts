import type { TagDisplayStyle } from '@core/vault/models/Tag';

/**
 * What the Settings pages need from the open Space for the settings that belong to a Space (saved in its
 * `.clutter/workspace.json`, so they follow the Space when its folder is moved or copied): supplied by whoever
 * renders Settings (the sidebar footer), read from the Space that is open at that moment — so switching Space shows
 * that Space's own values.
 */
export interface SpaceSettingsSource {
  /** Where covers go on notes with no saved position. */
  getCoverPosition(): 'side' | 'above';
  setCoverPosition(position: 'side' | 'above'): void;
  /** Whether archived items are deleted after 30 days. Off until turned on. */
  getAutoDeleteArchived(): boolean;
  setAutoDeleteArchived(enabled: boolean): void;
  /** Whether tags that no note uses any more are removed. Off until turned on. */
  getAutoDeleteUnusedTags(): boolean;
  setAutoDeleteUnusedTags(enabled: boolean): void;
  /** Whether assets and asset folders may be moved out of Assets into ordinary folders. Off until turned on. */
  getAllowMovingAssetsToFolders(): boolean;
  setAllowMovingAssetsToFolders(enabled: boolean): void;
  getAutoRecoverMisplacedNotes(): boolean;
  setAutoRecoverMisplacedNotes(enabled: boolean): void;
  getAutoRecoverMisplacedAssets(): boolean;
  setAutoRecoverMisplacedAssets(enabled: boolean): void;
  /** Presentation only, persisted with the Space. */
  getTagDisplayStyle(): TagDisplayStyle;
  setTagDisplayStyle(style: TagDisplayStyle): void;
  /** Called when any value changes, here or anywhere else. */
  subscribe(listener: () => void): () => void;
}

/** The values a Space has before anything is chosen; what the controls show when no Space is supplied. */
export const DEFAULT_SPACE_SETTINGS = { coverPosition: 'side', autoDeleteArchived: false, autoDeleteUnusedTags: false,
  allowMovingAssetsToFolders: false,
  autoRecoverMisplacedNotes: false,
  autoRecoverMisplacedAssets: false,
  tagDisplayStyle: 'original',
} as const;
