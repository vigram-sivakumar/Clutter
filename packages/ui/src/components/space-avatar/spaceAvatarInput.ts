import { MAX_ASSET_BYTES, toBase64, type SpaceAvatarInput } from '@clutter/core';
import { imageFileMime } from '../image-picker/imageFileMime.mjs';
import type { SpaceAvatarChoice } from './SpaceAvatar';

export type AvatarPreview = SpaceAvatarChoice & { readonly file?: File };

export async function avatarInput(avatar: AvatarPreview | null): Promise<SpaceAvatarInput | null> {
  if (!avatar || avatar.type === 'emoji') return avatar;
  if (!avatar.file) return { type: 'image', src: avatar.src };
  if (!avatar.file.size || avatar.file.size > MAX_ASSET_BYTES)
    throw Error('Choose an avatar image up to 20 MiB.');
  const bytes = new Uint8Array(await avatar.file.arrayBuffer());
  return { type: 'image', mime: imageFileMime(avatar.file), payload: toBase64(bytes) };
}
