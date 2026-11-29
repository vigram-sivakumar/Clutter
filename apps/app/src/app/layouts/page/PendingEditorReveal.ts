import type { BodySnapshot, EffectivePageState } from '@core/application/page/EffectivePageState';
import { normalizeLineEndings } from '@core/application/search/visibleText';

/**
 * A single pending "land on this content" request — the generalized form
 * of what was originally Tasks sidebar's own "Show in note" request
 * (`PendingTaskReveal`, since folded into this). Set by any navigation
 * source that wants to open a note and immediately scroll to/highlight
 * specific content in it — Tasks sidebar's "Show in note" (today, always
 * one range) and Tag collection's "Open note" (today, one range per
 * occurrence of the clicked tag in that note) — lifted to AppLayout (the
 * confirmed common ancestor of Sidebar and PageHost, the same shape
 * AppLayout's own `resourceOverlay`/`tasksViewConfig` state already uses
 * for cross-sibling UI coordination), consumed once by PageHost via
 * `MarkdownEditor`'s own `pendingReveal` prop.
 *
 * `ranges` are each occurrence's exact `startOffset`/`endOffset` (its
 * character range in `pageId`'s current source Markdown) at the moment the
 * request was made — the positional identity that lets a textually-
 * identical occurrence be targeted correctly, instead of a `rawText`
 * search that can't distinguish them, same as `PendingTaskReveal`'s
 * original single-range version already established. `MarkdownEditor`
 * resolves every range to its own containing editor line and highlights
 * all of them at once (`editorRevealHighlight.ts`) — this type itself
 * stays source-position-only, never pre-resolved to lines, so it has no
 * dependency on CodeMirror or any editor-internal concept.
 *
 * Any future navigation source (search, backlinks, mentions) that wants
 * this same "open note → scroll → highlight" behavior is meant to reuse
 * this exact type and the same `onRequestReveal` callback, not introduce
 * a parallel one.
 */
export interface PendingEditorReveal {
  readonly pageId: string;
  /** Exact source used to calculate these positions (ADR-081). */
  readonly snapshot: BodySnapshot;
  /** Search snippets already use CM6-normalized offsets. Other producers use raw source offsets. */
  readonly rangeSpace?: 'editor';
  readonly ranges: readonly { readonly from: number; readonly to: number }[];
}

/**
 * The single application-to-editor positional reveal boundary. The source
 * identity check and the normalized editor text check are independent: equal
 * text alone is not evidence of identity. Convert source offsets only here;
 * search snippets already refer to CM6's normalized document.
 */
export function toEditorReveal(
  request: PendingEditorReveal,
  effective: Pick<EffectivePageState, 'isBodySnapshotCurrent'>
): { ranges: PendingEditorReveal['ranges']; validate: (markdown: string) => boolean } {
  const snapshot = request.snapshot;
  // Defensive refusal for malformed requests even if a JS caller bypasses types.
  if (!snapshot || snapshot.pageId !== request.pageId || snapshot.markdown !== snapshot.source.markdown) {
    return { ranges: [], validate: () => false };
  }
  const normalized = normalizeLineEndings(snapshot.markdown);
  const raw = request.rangeSpace !== 'editor';
  const length = raw ? snapshot.markdown.length : normalized.length;
  const validRanges = request.ranges.length > 0 && request.ranges.every(({ from, to }) =>
    Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to > from && to <= length);
  if (!validRanges) return { ranges: [], validate: () => false };
  let ranges = request.ranges;
  if (raw && normalized !== snapshot.markdown) {
    // Each CRLF removes one code unit. Index the removed units once rather
    // than repeatedly slicing a potentially large source for every tag.
    const removed: number[] = [];
    for (let index = snapshot.markdown.indexOf('\r\n'); index !== -1;
         index = snapshot.markdown.indexOf('\r\n', index + 2)) {
      removed.push(index + 1);
    }
    const offset = (position: number): number => {
      let low = 0;
      let high = removed.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (removed[mid]! < position) low = mid + 1;
        else high = mid;
      }
      return position - low;
    };
    ranges = ranges.map(({ from, to }) => ({ from: offset(from), to: offset(to) }));
  }
  return {
    ranges,
    validate: markdown => effective.isBodySnapshotCurrent(snapshot) && markdown === normalized,
  };
}
