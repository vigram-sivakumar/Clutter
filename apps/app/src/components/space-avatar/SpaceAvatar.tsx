import './SpaceAvatar.css';
import { AppThumbnail } from '@shared/thumbnail';
import { useImagePresentation } from '@shared/image/useImagePresentation';
import { AppIcon } from '@shared/icon';

/**
 * How a Space is represented. `initial` derives its letter from the vault
 * folder's name; `image` carries a vault-relative asset path or an http(s) URL
 * (resolved by `resolveImageUrl`); `emoji` is shown as chosen.
 */
export type SpaceAvatarValue =
  | { readonly type: 'initial' }
  | { readonly type: 'image'; readonly src: string }
  | { readonly type: 'emoji'; readonly emoji: string };

/** An avatar the user chose (emoji or image); `initial` is what a Space has when nothing is chosen. */
export type SpaceAvatarChoice = Exclude<SpaceAvatarValue, { readonly type: 'initial' }>;

export interface SpaceAvatarProps {
  avatar: SpaceAvatarValue;
  /** The vault folder's name — the source of the `initial` variant, and the fallback for the other two. */
  folderName: string;
  /** Stable identity of the registered Space. Unscoped previews never retain another image. */
  spaceKey?: string;
  /** Only the large editable Settings presentation shows delayed replacement feedback. */
  showReplacementSpinner?: boolean;
  /**
   * Turns an `image` avatar's `src` into a loadable URL; `null` means there is
   * nothing to load (the initial is shown instead). Defaults to using `src` as-is.
   */
  resolveImageUrl?(src: string): string | null;
  /**
   * A status mark over the avatar's top-right corner. `error` is the red exclamation badge: something is
   * wrong with the Space itself (its folder is missing), not with the avatar. Absent: the avatar is drawn
   * exactly as before, with no wrapper around it.
   */
  badge?: 'error';
  /** What the badge means, for assistive technology and hover (e.g. "Folder not found"). */
  badgeLabel?: string;
}

const identity = (src: string): string => src;

function firstLetter(name: string): string {
  // Array.from keeps a leading surrogate pair (e.g. an astral letter) whole.
  return Array.from(name.trim())[0]?.toUpperCase() ?? '';
}

function Initial({ folderName }: { folderName: string }) {
  return <div className="space__initial">{firstLetter(folderName)}</div>;
}

function Avatar({ avatar, folderName, resolveImageUrl = identity, spaceKey, showReplacementSpinner = false }: SpaceAvatarProps) {
  const reference = avatar.type === 'image' && avatar.src.trim() ? avatar.src : undefined;
  const url = reference ? resolveImageUrl(reference) : null;
  const state = useImagePresentation(url ?? '', spaceKey === undefined ? undefined : {
    scope: spaceKey,
    reference,
    fallback: avatar.type === 'emoji' ? avatar.emoji : undefined,
    silent: !showReplacementSpinner,
    retainOnFailure: false,
  });
  switch (avatar.type) {
    case 'emoji':
      return avatar.emoji ? <AppIcon emoji={avatar.emoji} /> : <Initial folderName={folderName} />;
    case 'image': {
      if (!reference || (!url && !state.retainedImage && !state.retainedFallback)) {
        return <Initial folderName={folderName} />;
      }
      // A replaced private avatar may already have been deleted on disk.
      // A failure uses the existing initial fallback, not the retired file.
      return (
        <AppThumbnail
          loadState={state}
          className="space__avatar"
          fallback={state.retainedFallback
            ? <AppIcon emoji={state.retainedFallback} />
            : <Initial folderName={folderName} />}
          showFallbackWhileLoading
        />
      );
    }
    case 'initial':
      return <Initial folderName={folderName} />;
  }
}

export function SpaceAvatar({ badge, badgeLabel, ...avatarProps }: SpaceAvatarProps) {
  if (!badge) {
    return <Avatar {...avatarProps} />;
  }

  return (
    <span className="space__badged">
      <Avatar {...avatarProps} />
      <span
        className={`space__badge space__badge--${badge}`}
        role="img"
        aria-label={badgeLabel}
        title={badgeLabel}
      >
        <AppIcon icon="exclamationMark" size={10} strokeWidth={1.6} />
      </span>
    </span>
  );
}
