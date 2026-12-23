import type { Command } from './contracts.ts';

/**
 * A stored image a client wants to display: its kind, the scoped identities
 * Core authorizes, and the immutable content hash. Every display host shares
 * this one vocabulary, so a new media consumer adds no new read rule.
 */
export type MediaReference =
  | { readonly kind: 'page-icon'; readonly spaceId: string; readonly pageId: string; readonly hash: string }
  | { readonly kind: 'folder-icon'; readonly spaceId: string; readonly folderId: string; readonly hash: string }
  | { readonly kind: 'folder-cover'; readonly spaceId: string; readonly folderId: string; readonly hash: string }
  | { readonly kind: 'space-avatar'; readonly spaceId: string; readonly hash: string }
  | {
      readonly kind: 'page-attachment';
      readonly spaceId: string;
      readonly pageId: string;
      readonly attachmentId: string;
      readonly hash: string;
    };

export type MediaReferenceKind = MediaReference['kind'];

export const MEDIA_PATH_PREFIX = '/media/v1/';

const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const HASH = /^[a-f0-9]{64}$/;

function identities(reference: MediaReference): string[] {
  switch (reference.kind) {
    case 'page-icon':
      return [reference.spaceId, reference.pageId];
    case 'folder-icon':
    case 'folder-cover':
      return [reference.spaceId, reference.folderId];
    case 'space-avatar':
      return [reference.spaceId];
    case 'page-attachment':
      return [reference.spaceId, reference.pageId, reference.attachmentId];
  }
}

/** Transport-neutral path for a reference. The hash is the last segment, so
 * different content always has a different address. */
export function mediaReferencePath(reference: MediaReference): string {
  const parts = identities(reference);
  if (!parts.every((part) => ID.test(part)) || !HASH.test(reference.hash))
    throw Error('INVALID_MEDIA_REFERENCE');
  return MEDIA_PATH_PREFIX + [reference.kind, ...parts, reference.hash].join('/');
}

/** The inverse of mediaReferencePath; anything else is not a media reference. */
export function parseMediaReferencePath(pathname: string): MediaReference | null {
  if (!pathname.startsWith(MEDIA_PATH_PREFIX)) return null;
  const [kind, ...rest] = pathname.slice(MEDIA_PATH_PREFIX.length).split('/');
  const hash = rest.pop();
  if (!hash || !HASH.test(hash) || !rest.every((part) => ID.test(part))) return null;
  if (kind === 'page-icon' && rest.length === 2)
    return { kind, spaceId: rest[0], pageId: rest[1], hash };
  if ((kind === 'folder-icon' || kind === 'folder-cover') && rest.length === 2)
    return { kind, spaceId: rest[0], folderId: rest[1], hash };
  if (kind === 'space-avatar' && rest.length === 1)
    return { kind, spaceId: rest[0], hash };
  if (kind === 'page-attachment' && rest.length === 3)
    return { kind, spaceId: rest[0], pageId: rest[1], attachmentId: rest[2], hash };
  return null;
}

/** The existing scoped Core read that authorizes a reference. `payload: false`
 * authorizes without transferring bytes. */
export function mediaReadCommand(reference: MediaReference, { payload }: { payload: boolean }): Command {
  const mode = payload ? {} : { payload: false as const };
  switch (reference.kind) {
    case 'page-icon':
      return { apiVersion: 1, method: 'page.icon.read', spaceId: reference.spaceId, pageId: reference.pageId, hash: reference.hash, ...mode };
    case 'folder-icon':
      return { apiVersion: 1, method: 'folder.icon.read', spaceId: reference.spaceId, folderId: reference.folderId, hash: reference.hash, ...mode };
    case 'folder-cover':
      return { apiVersion: 1, method: 'folder.cover.read', spaceId: reference.spaceId, folderId: reference.folderId, hash: reference.hash, ...mode };
    case 'space-avatar':
      return { apiVersion: 1, method: 'space.avatar.read', spaceId: reference.spaceId, hash: reference.hash, ...mode };
    case 'page-attachment':
      return { apiVersion: 1, method: 'media.read', spaceId: reference.spaceId, pageId: reference.pageId, attachmentId: reference.attachmentId, ...mode };
  }
}

/** Whether an accepted read reply describes the referenced content. `media.read`
 * addresses an attachment, so its hash is compared here. */
export function mediaReplyMatches(reference: MediaReference, value: { hash: string; mime: string }): boolean {
  return value.hash === reference.hash && /^image\//.test(value.mime);
}
