import { useEffect, useState } from 'react';
import type { SpaceAvatar } from '@clutter/core';

/** Resolve a persisted image reference once for its visible owner; the caller
 * supplies the scoped read. Blob URLs never become persisted metadata. */
export function useResourceIconSource(
  id: string | null | undefined,
  icon: SpaceAvatar | null | undefined,
  read?: (id: string, hash: string) => Promise<Blob | undefined>
): string | undefined {
  const hash = icon && 'hash' in icon ? icon.hash : undefined;
  const [loaded, setLoaded] = useState<{ id: string; hash: string; url: string; read: typeof read }>();
  useEffect(() => {
    if (!id || !hash || !read) return;
    let active = true;
    let url: string | undefined;
    void read(id, hash).then(blob => {
      if (!active || !blob) return;
      url = URL.createObjectURL(blob);
      setLoaded({ id, hash, url, read });
    }).catch(() => {});
    return () => {
      active = false;
      if (url) {
        URL.revokeObjectURL(url);
        setLoaded(previous => previous?.url === url ? undefined : previous);
      }
    };
  }, [id, hash, read]);
  if (icon && 'src' in icon) return icon.src;
  return loaded?.id === id && loaded?.hash === hash && loaded?.read === read ? loaded?.url : undefined;
}
