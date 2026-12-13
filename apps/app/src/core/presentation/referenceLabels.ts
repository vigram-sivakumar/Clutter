import { splitTargetFragment } from '../vault/ingest/grammar/targetFragment';
import { VaultPath } from '../vault/ingest/VaultPath';

/** One display separator for reference hierarchy. Labels and fragments are
 * already chosen by the caller; a slash inside a heading is literal. */
export function formatReferenceLabel(parts: readonly string[]): string {
  return parts.join(' › ');
}

/** Display a written target, never use the result for lookup or mutation.
 * Only relative file paths are breadcrumb-formatted: URL schemes, rooted
 * paths and protocol-relative URLs retain their literal representation.
 * Note targets use the existing fragment grammar, unlike filenames. */
export function formatReferenceTarget(target: string, kind: 'note' | 'file'): string {
  if (kind === 'file' && /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(target)) return target;
  const { pagePart, fragment } = kind === 'note'
    ? splitTargetFragment(target)
    : { pagePart: target, fragment: null };
  const parts = VaultPath.literalSegments(pagePart);
  if (fragment !== null) parts.push(fragment.trim());
  return formatReferenceLabel(parts);
}
