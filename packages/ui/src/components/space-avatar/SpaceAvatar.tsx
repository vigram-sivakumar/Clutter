import React from 'react';
import { useMediaUrl } from '../image-picker/mediaUrl';
import { AppIcon } from '../icon/AppIcon.jsx';
import { AppThumbnail } from '../icon/AppThumbnail.jsx';

export type SpaceAvatarChoice =
  | { readonly type: 'image'; readonly src: string }
  | { readonly type: 'emoji'; readonly emoji: string };

type StoredImage = { readonly type: 'image'; readonly hash: string };

function firstLetter(name: string): string {
  // Array.from keeps a leading surrogate pair whole.
  return Array.from(name.trim())[0]?.toUpperCase() ?? '';
}

export function SpaceAvatar({ avatar, name, spaceId }: {
  avatar?: SpaceAvatarChoice | StoredImage;
  name: string;
  spaceId?: string;
}) {
  const hash = avatar && 'hash' in avatar ? avatar.hash : undefined;
  const stored = useMediaUrl(hash && spaceId ? { kind: 'space-avatar', spaceId, hash } : null);
  const src = avatar && 'src' in avatar ? avatar.src : stored;
  const initial = <span className="space__initial">{firstLetter(name)}</span>;
  if (avatar?.type === 'emoji' && avatar.emoji) return <AppIcon emoji={avatar.emoji} />;
  if (avatar?.type === 'image') {
    return (
      <AppThumbnail
        src={src}
        pending={Boolean(hash) && src === undefined}
        className="space__avatar"
        fallback={initial}
        referrerPolicy="no-referrer"
      />
    );
  }
  return initial;
}
