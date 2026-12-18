import { isImageMime } from '@clutter/core';

// A native picker may leave File.type empty for less common image formats.
// Use its extension as a MIME hint, without a format allowlist or conversion.
export function imageFileMime(file) {
  if (isImageMime(file.type?.toLowerCase())) return file.type.toLowerCase();
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  const alias = { jpg: 'jpeg', jpe: 'jpeg', tif: 'tiff', svg: 'svg+xml', ico: 'vnd.microsoft.icon' };
  const candidate = 'image/' + (alias[extension] ?? extension);
  return isImageMime(candidate) ? candidate : 'image/x-unknown';
}
