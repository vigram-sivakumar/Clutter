import { StateEffect } from '@codemirror/state';

export interface EmbedObjectRange {
  readonly from: number;
  readonly to: number;
}

/** Exact source provenance, not a persisted selection owner. */
export interface EmbedInsertionSelection extends EmbedObjectRange {
  readonly members?: readonly EmbedObjectRange[];
}

/** Post-change coordinates consumed by canonical selection admission and,
 * where canonical ownership is unavailable, the existing object fallback. */
export const embedInsertionSelection = StateEffect.define<EmbedInsertionSelection | null>();

export function selectInsertedEmbeds(ranges: readonly EmbedObjectRange[]) {
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  return embedInsertionSelection.of(first && last
    ? { from: first.from, to: last.to, ...(ranges.length > 1 && { members: ranges }) }
    : null);
}
