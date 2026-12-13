// Same timing as the Markdown editor's own reveal-highlight lifecycle
// (editorRevealHighlight.ts's REVEAL_HIGHLIGHT_MS/REVEAL_FADE_MS) — kept
// in sync deliberately so a sidebar-row flash (e.g. "Reveal in Clutter")
// reads as the same visual language as the editor's line reveal, even
// though the mechanism here is plain DOM class toggles rather than a
// CodeMirror StateField/decoration (there is no CM6 document to decorate
// a sidebar row with).
const REVEAL_HIGHLIGHT_MS = 2500;
const REVEAL_FADE_MS = 400;

/**
 * Temporarily flashes `node` using the shared data-reveal-highlight
 * presentation marker, then fades and clears it —
 * the sidebar-row counterpart to the editor's `cm-reveal-line`/
 * `cm-reveal-line--visible` toggle, reimplemented with a DOM attribute
 * calls (no React state) since this targets an arbitrary DOM node by id,
 * not a component this caller necessarily re-renders.
 */
export function flashRevealHighlight(node: HTMLElement): void {
  node.setAttribute('data-reveal-highlight', 'visible');

  window.setTimeout(() => {
    node.setAttribute('data-reveal-highlight', 'fading');

    window.setTimeout(() => {
      node.removeAttribute('data-reveal-highlight');
    }, REVEAL_FADE_MS);
  }, REVEAL_HIGHLIGHT_MS);
}
