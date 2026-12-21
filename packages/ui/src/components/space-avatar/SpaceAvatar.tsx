import React, { useCallback } from 'react';
import { useMediaSource } from '../image-picker/useMediaSource';
import { AppIcon } from '../icon/AppIcon.jsx';
import { AppThumbnail } from '../icon/AppThumbnail.jsx';

export type SpaceAvatarChoice =
  | { readonly type: 'image'; readonly src: string }
  | { readonly type: 'emoji'; readonly emoji: string };

type StoredImage = { readonly type: 'image'; readonly hash: string };
export type ReadSpaceAvatar = (spaceId: string, hash: string) => Promise<Blob | undefined>;

function firstLetter(name: string): string {
  // Array.from keeps a leading surrogate pair whole.
  return Array.from(name.trim())[0]?.toUpperCase() ?? '';
}

export function SpaceAvatar({ avatar, name, spaceId, readImage }: {
  avatar?: SpaceAvatarChoice | StoredImage;
  name: string;
  spaceId?: string;
  readImage?: ReadSpaceAvatar;
}) {
  const hash = avatar && 'hash' in avatar ? avatar.hash : undefined;
  const load = useCallback(() => readImage!(spaceId!, hash!), [readImage, spaceId, hash]);
  const loaded = useMediaSource(readImage, spaceId, hash, load, hash);

  const src = avatar && 'src' in avatar ? avatar.src
    : loaded.src;
  const initial = <span className="space__initial">{firstLetter(name)}</span>;
  if (avatar?.type === 'emoji' && avatar.emoji) return <AppIcon emoji={avatar.emoji} />;
  if (avatar?.type === 'image') {
    return (
      <AppThumbnail
        src={src}
        pending={Boolean(hash) && loaded.status === 'loading'}
        className="space__avatar"
        fallback={initial}
        referrerPolicy="no-referrer"
      />
    );
  }
  return initial;
}
