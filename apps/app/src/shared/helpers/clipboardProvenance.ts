/** Session-local compatibility evidence, not proof of clipboard origin.
 * CM6's native output filter also runs for drag and runs before the
 * platform write. Do not use equality for security or authorization.
 * Keep a bounded last value only, never persist or log copied content. */
export type ClipboardTextKind = 'source' | 'grid' | 'plain';
const MAX_REMEMBERED_LENGTH = 1_000_000;
let last: { readonly text: string; readonly kind: ClipboardTextKind } | null = null;
export function recordClipboardText(text: string, kind: ClipboardTextKind): void {
  last = text.length <= MAX_REMEMBERED_LENGTH && text !== ''
    ? { text: text.replace(/\r\n?/g, '\n'), kind } : null;
}
export function clearClipboardTextEvidence(): void { last = null; }
export function matchingClipboardTextKind(text: string): ClipboardTextKind | null {
  return last && text.replace(/\r\n?/g, '\n') === last.text ? last.kind : null;
}
export function preservesClipboardText(text: string): boolean {
  const kind = matchingClipboardTextKind(text);
  return kind === 'source' || kind === 'grid';
}
