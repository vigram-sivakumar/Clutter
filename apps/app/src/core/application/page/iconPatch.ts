import { classifySupportedResourceFile } from '../../vault/ingest/SupportedResourceKind';
import { VaultPath } from '../../vault/ingest/VaultPath';
import { isClutterInternalPath } from '../../vault/initialize/ReservedResources';
import type { VaultResource } from '../../vault/models/VaultResource';

/** User-set image identities are canonical vault-relative image paths, not URLs,
 * filesystem paths, or a second asset import mechanism. */
export function isIconImageReference(value: string): boolean {
  return value === value.trim() &&
    !/^[a-z][a-z0-9+.-]*:|[\\\u0000-\u001f]/i.test(value) &&
    VaultPath.hasCanonicalRelativeSegments(value) &&
    classifySupportedResourceFile(value) === 'image';
}

/** Resolve a literal image identity through the caller's existing case-insensitive
 * resource lookup. Unlike Markdown destinations, an identity is not URL-decoded.
 * The resource itself must also be public, including after case folding. */
export function resolveIconImageResource(
  root: string,
  reference: string | null | undefined,
  lookup: (absolutePath: string) => VaultResource | undefined
): VaultResource | undefined {
  if (!reference || !isIconImageReference(reference)) return undefined;
  const path = `${root}/${reference}`;
  if (isClutterInternalPath(root, path)) return undefined;
  const resource = lookup(path);
  return resource?.kind === 'image' && !isClutterInternalPath(root, resource.path) ? resource : undefined;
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
