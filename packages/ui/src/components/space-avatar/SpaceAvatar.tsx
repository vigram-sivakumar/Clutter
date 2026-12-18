import React, { useEffect, useState } from 'react';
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
  const [loaded, setLoaded] = useState<{ spaceId: string; hash: string; url: string }>();
  useEffect(() => {
    if (!hash || !spaceId || !readImage) return;
    let active = true;
    let url: string | undefined;
    void readImage(spaceId, hash).then((image) => {
      if (!active || !image) return;
      url = URL.createObjectURL(image);
      setLoaded({ spaceId, hash, url });
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [hash, spaceId, readImage]);

  const src = avatar && 'src' in avatar ? avatar.src
    : loaded?.hash === hash && loaded?.spaceId === spaceId ? loaded?.url : undefined;
  const initial = <span className="space__initial">{firstLetter(name)}</span>;
  if (avatar?.type === 'emoji' && avatar.emoji) return <AppIcon emoji={avatar.emoji} />;
  if (avatar?.type === 'image' && src?.trim()) {
    return (
      <AppThumbnail
        src={src}
        className="space__avatar"
        fallback={initial}
        referrerPolicy="no-referrer"
        showFallbackWhileLoading
      />
    );
  }
  return initial;
}
