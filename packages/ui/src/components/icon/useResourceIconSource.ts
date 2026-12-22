import type { SpaceAvatar } from '@clutter/core';
import { useMediaUrl } from '../image-picker/mediaUrl';

type IconOwner =
  | { readonly kind: 'page-icon'; readonly pageId: string | null | undefined; readonly spaceId?: string }
  | { readonly kind: 'folder-icon'; readonly folderId: string | null | undefined; readonly spaceId?: string };

/** Display source for a resource icon: a linked image keeps its URL; an
 * uploaded image resolves through the shared media URL owner. */
export function useResourceIconSource(
  icon: SpaceAvatar | null | undefined,
  owner: IconOwner
): string | undefined {
  const hash = icon && 'hash' in icon ? icon.hash : undefined;
  const id = owner.kind === 'page-icon' ? owner.pageId : owner.folderId;
  const url = useMediaUrl(hash && id
    ? owner.kind === 'page-icon'
      ? { kind: 'page-icon', pageId: id, hash, spaceId: owner.spaceId }
      : { kind: 'folder-icon', folderId: id, hash, spaceId: owner.spaceId }
    : null);
  if (icon && 'src' in icon) return icon.src;
  return url;
}
