import { Annotation } from '@codemirror/state';

/** Host-authoritative body sync; never an editor mutation or undo step.
 * Kept independent of createEditorView to avoid a dependency cycle
 * between the host dispatcher and semantic transaction filters. */
export const externalSync = Annotation.define<boolean>();

/** A snapshot diff has no persistent occurrence IDs. If the common
 * prefix and suffix overlap, several equally minimal edits could
 * account for repeated source. The greedy diff still owns text/history
 * mapping, but this union of possible original edit positions must not
 * be used as evidence of surviving selected identity. */
export const externalSyncAmbiguousRange = Annotation.define<{ from: number; to: number }>();

export function ambiguousSyncRange(current: string, next: string,
  change: { from: number; to: number }): { from: number; to: number } | null {
  const limit = Math.min(current.length, next.length);
  let suffix = 0;
  while (suffix < limit && current[current.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  const earliest = limit - suffix;
  return earliest < change.from ? { from: earliest, to: change.to } : null;
}
