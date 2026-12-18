/** Pure reveal policy: no DOM, focus, timing or selection ownership. */
export interface RevealBounds {
  readonly start: number;
  readonly end: number;
}
export function centeredRevealDelta(
  viewport: RevealBounds,
  target: RevealBounds
): number {
  return target.start >= viewport.start && target.end <= viewport.end
    ? 0
    : (target.start + target.end - viewport.start - viewport.end) / 2;
}
