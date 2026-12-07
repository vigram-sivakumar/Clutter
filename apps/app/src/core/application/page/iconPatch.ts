import { classifySupportedResourceFile } from '../../vault/ingest/SupportedResourceKind';

/** User-set image identities are canonical vault-relative image paths, not URLs,
 * filesystem paths, or a second asset import mechanism. */
export function isIconImageReference(value: string): boolean {
  return value === value.trim() &&
    !/^[a-z][a-z0-9+.-]*:|[\\\u0000-\u001f]/i.test(value) &&
    value.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..') &&
    classifySupportedResourceFile(value) === 'image';
}

/** Both aggregate facades apply this to the admitted metadata patch.
 * Unrelated edits never clear an identity. An explicit remove clears both.
 * Reject conflicting nonempty choices instead of choosing one arbitrarily. */
export function normalizeIconPatch<T extends { readonly icon?: string | null; readonly iconImage?: string | null }>(patch: T, mode: 'selection' | 'reference-rewrite' = 'selection'): T {
  if (mode === 'reference-rewrite') {
    // Relocation is maintenance, not a new choice. In particular, preserve
    // a surviving emoji in externally authored metadata as its fallback.
    if (patch.icon !== undefined || !patch.iconImage || !isIconImageReference(patch.iconImage)) {
      throw new Error('Invalid image icon reference rewrite');
    }
    return patch;
  }
  if (patch.icon === undefined && patch.iconImage === undefined) return patch;
  const emoji = patch.icon || null;
  const image = patch.iconImage || null;
  if (emoji && image) throw new Error('Choose either an emoji or an image icon');
  if (image && !isIconImageReference(image)) throw new Error('Invalid image icon reference');
  return { ...patch, icon: emoji, iconImage: image };
}
