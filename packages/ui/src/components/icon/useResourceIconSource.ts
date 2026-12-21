import { useMediaSource } from '../image-picker/useMediaSource';
import { useCallback } from 'react';
import type { SpaceAvatar } from '@clutter/core';

/** Resolve a persisted image reference once for its visible owner; the caller
 * supplies the scoped read. Blob URLs never become persisted metadata. */
export function useResourceIconSource(
  id: string | null | undefined,
  icon: SpaceAvatar | null | undefined,
  read?: (id: string, hash: string) => Promise<Blob | undefined>
): string | null | undefined {
  const hash = icon && 'hash' in icon ? icon.hash : undefined;
  const load = useCallback(() => read!(id!, hash!), [read, id, hash]);
  const loaded = useMediaSource(read, id, hash, load, hash);
  if (icon && 'src' in icon) return icon.src;
  return loaded.status === 'failed' ? null : loaded.src;
}
