// @vitest-environment jsdom
import { toggleMediaSource } from '../media-presentation/mediaPresentationCommit';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo } from '@codemirror/commands';

import { markdownLanguageExtension } from '../markdownLanguage';
import { imageLivePreview } from './imageLivePreview';
import { imageQualityRegistry } from '@shared/image/imageQualityRegistry';
import { cancelPendingDimensionTransitions, flipDimensionTransition } from '../media-presentation/mediaLayoutStyle';
import { getImageUiState, presentationOnlyEdit, setImageUiState, type ImageDisplayMode } from './imageUiState';
import { getImagePresentation, computeImagePresentationUpdate } from '../media-presentation/mediaPresentationUpdate';

/**
 * Regression coverage for the presentation-update flicker fix: switching
 * Fill↔Fit (or changing width/alignment) must patch the *existing* mounted
 * widget/`<img>` in place (`ImageWidget.updateDOM`, CM6's own "lightweight
 * DOM update" pattern) rather than tearing the widget down and rebuilding
 * it — and must never route through `imageUiState.ts`'s pessimistic
 * `broken`-forcing block (`presentationOnlyEdit`), which is the actual
 * root cause the reported flicker traced back to. Same `new Image()`-
 * capturing pattern established elsewhere in this file family.
 */
let capturedProbes: HTMLImageElement[] = [];
let OriginalImage: typeof Image;

beforeEach(() => {
  capturedProbes = [];
  OriginalImage = window.Image;
  class CapturingImage extends OriginalImage {
    constructor(width?: number, height?: number) {
      super(width, height);
      capturedProbes.push(this);
    }
  }
  vi.stubGlobal('Image', CapturingImage);
});

afterEach(() => {
  vi.stubGlobal('Image', OriginalImage);
});

class NoopResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
vi.stubGlobal('ResizeObserver', NoopResizeObserver);

function settleAllProbes(): void {
  for (const probe of capturedProbes) {
    probe.dispatchEvent(new Event('load'));
  }
}

function mountView(doc: string, settle = true): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    extensions: [history(), markdownLanguageExtension(), imageLivePreview(() => () => {}, () => () => {})],
  });
  const view = new EditorView({ state, parent });
  if (settle) settleAllProbes();
  return view;
}

function getContainer(view: EditorView): HTMLElement {
  const el = view.dom.querySelector<HTMLElement>('.cm-image-container');
  if (!el) throw new Error('image container not found');
  return el;
}

function getImg(view: EditorView): HTMLImageElement {
  const el = view.dom.querySelector<HTMLImageElement>('img.tok-image');
  if (!el) throw new Error('img not found');
  return el;
}

/**
 * Replicates exactly what `MarkdownEditor.tsx`'s
 * `handleSelectImageDisplayMode` dispatches — the real integration this
 * test exercises, not a simplified stand-in. `pos`/`to` are mapped
 * through the same `changes` this transaction also carries (via
 * `view.state.changes(...)`) before building the effect — see that
 * function's own doc comment for why: `setImageUiState`'s `pos`/`to`
 * must be given in the transaction's *post*-change coordinate space,
 * and `changes` rewrites the node's own pipe segment, which almost
 * always shifts its length. Passing pre-change positions unmapped here
 * reproduced the exact same `RangeError: Position N is out of range for
 * changeset of length M` crash that bug fix addressed at the real call
 * site — confirmed directly while adding the container-height FLIP
 * tests below, not merely inferred.
 */
function selectMode(view: EditorView, pos: number, to: number, mode: ImageDisplayMode, settle = true): void {
  const ui = getImageUiState(view.state, pos, to);
  const current = getImagePresentation(view.state, to);
  const changes = computeImagePresentationUpdate(view.state, to, { ...current, mode });
  const mappedChanges = view.state.changes(changes);
  view.dispatch({
    effects: [
      setImageUiState.of({ pos: mappedChanges.mapPos(pos), to: mappedChanges.mapPos(to, 1), state: { ...ui, displayMode: mode } }),
      presentationOnlyEdit.of(null),
    ],
    changes,
  });
  if (settle) settleAllProbes();
}

const IMAGE_MD = '![Photo](https://example.com/a.jpg)';

describe('presentation-update flicker fix', () => {
  it('Fill → Fit reuses the same mounted <img> element (no unmount/remount)', () => {
    const view = mountView(IMAGE_MD);
    const imgBefore = getImg(view);
    const containerBefore = getContainer(view);

    selectMode(view, 0, IMAGE_MD.length, 'fit');

    expect(getImg(view)).toBe(imgBefore);
    expect(getContainer(view)).toBe(containerBefore);
  });

  it('Fit → Fill reuses the same mounted <img> element', () => {
    const view = mountView('![Photo|fit](https://example.com/a.jpg)');
    const imgBefore = getImg(view);

    selectMode(view, 0, view.state.doc.length, 'fill');

    expect(getImg(view)).toBe(imgBefore);
  });

  it('a width change does not re-probe or reload the image source', () => {
    const view = mountView(IMAGE_MD);
    const probesBefore = capturedProbes.length;
    const srcBefore = getImg(view).src;

    const to = view.state.doc.length;
    const current = getImagePresentation(view.state, to);
    view.dispatch({
      changes: computeImagePresentationUpdate(view.state, to, { ...current, width: 6 }),
      effects: presentationOnlyEdit.of(null),
    });
    settleAllProbes();

    expect(capturedProbes.length).toBe(probesBefore); // no new probe created
    expect(getImg(view).src).toBe(srcBefore); // <img src> never touched
  });

  it('an alignment change does not re-probe or reload the image source', () => {
    const view = mountView(IMAGE_MD);
    const probesBefore = capturedProbes.length;
    const imgBefore = getImg(view);

    const to = view.state.doc.length;
    const current = getImagePresentation(view.state, to);
    view.dispatch({
      changes: computeImagePresentationUpdate(view.state, to, { ...current, alignment: 'center' }),
      effects: presentationOnlyEdit.of(null),
    });
    settleAllProbes();

    expect(capturedProbes.length).toBe(probesBefore);
    expect(getImg(view)).toBe(imgBefore);
    expect(getContainer(view).dataset.align).toBe('center');
  });

  it('mode changes never surface the broken card — the presentation-only marker keeps the pessimistic broken-forcing block from firing', () => {
    const view = mountView(IMAGE_MD);
    selectMode(view, 0, IMAGE_MD.length, 'fit');
    selectMode(view, 0, view.state.doc.length, 'fill');

    expect(view.dom.querySelector('.cm-invalid-embed__content')).toBeNull();
    expect(getImg(view)).not.toBeNull();
  });

  it('restores the stored mode from native Markdown image history on undo and redo', () => {
    const prefix = 'Before.\n\n';
    const source = prefix + IMAGE_MD;
    const fit = prefix + '![Photo|fit](https://example.com/a.jpg)';
    const view = mountView(source);
    try {
      selectMode(view, prefix.length, view.state.doc.length, 'fit');
      expect(view.state.doc.toString()).toBe(fit);
      expect(getImageUiState(view.state, prefix.length).displayMode).toBe('fit');
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(getImageUiState(view.state, prefix.length).displayMode).toBe('fill');
      expect(getImageUiState(view.state, prefix.length, view.state.doc.length).displayMode).toBe('fill');
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(fit);
      expect(getImageUiState(view.state, prefix.length).displayMode).toBe('fit');
      expect(getImageUiState(view.state, prefix.length, view.state.doc.length).displayMode).toBe('fit');
    } finally {
      view.destroy();
    }
  });

  it('Markdown is updated in place — no duplicate metadata is appended', () => {
    const view = mountView('![Photo|695,center,fit](https://example.com/a.jpg)');
    selectMode(view, 0, view.state.doc.length, 'fill');

    // Fill is the default mode, so it is omitted from the canonical form.
    expect(view.state.doc.toString()).toBe('![Photo|695,center](https://example.com/a.jpg)');
    expect(view.state.doc.toString().match(/\|/g)?.length).toBe(1);
  });

  it('a genuine content edit (URL change) still rebuilds the widget normally — the flicker fix does not suppress real broken-state detection', () => {
    // Surrounding content + caret parked elsewhere so the image starts
    // genuinely at rest (not "freshly typed this transaction") before the
    // content edit — matching a real already-rendered image being edited,
    // not a construct still in its own creation window.
    const prefix = 'Before.\n\n';
    const view = mountView(prefix + IMAGE_MD);
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.dom.querySelector('.cm-image-container')).not.toBeNull(); // at rest, concealed

    const urlStart = prefix.length + 9;
    const urlEnd = prefix.length + IMAGE_MD.length - 1;
    // Edit the URL itself (the text strictly inside the parens) — a real
    // content change, no presentationOnlyEdit marker.
    view.dispatch({
      changes: { from: urlStart, to: urlEnd, insert: 'https://example.com/broken.jpg' },
      selection: { anchor: 0 },
    });
    expect(view.dom.querySelector('.cm-invalid-embed__content')).not.toBeNull();
  });
});

/**
 * Regression coverage for a real, reported Fill↔Fit transition asymmetry:
 * Fill→Fit looked smooth, Fit→Fill snapped instantly. Root cause:
 * `.cm-image-container`'s own `height` was never part of the FLIP
 * (measure-pin-release) sequence `updateDOM` already ran for `width` and
 * the `<img>`'s own width/height — only `.cm-image-container--fill`
 * declares an explicit `height` (`400px`) *and* `overflow: hidden`
 * together, and both took effect the instant the class swapped. Going
 * Fit→Fill, if the Fit-mode image was taller than 400px, the container
 * clipped to exactly 400px on the very first frame, before the image's
 * own (still-correctly-animating) height had moved at all — nothing above
 * 400px was ever visible to interpolate, a real snap. Going Fill→Fit
 * happened to look smooth only by accident: Fit's container has no fixed
 * height at all (`auto`), so it continuously re-derived from the
 * `<img>`'s own already-animating height, frame by frame, with no
 * transition of its own needed. Fixed by adding the container's own
 * `height` to the same FLIP call, and a matching `transition: height`
 * declaration on `.cm-image-container` (MarkdownEditor.css) — see both
 * files' own doc comments for the full mechanism.
 */
describe('Fill ↔ Fit container height transition (bidirectional FLIP fix)', () => {
  function stubRect(el: HTMLElement, rects: { fit: DOMRect; fill: DOMRect }): void {
    el.getBoundingClientRect = () =>
      el.classList.contains('cm-image-container--fill') || el.classList.contains('tok-image--fill')
        ? rects.fill
        : rects.fit;
  }

  function rect(width: number, height: number): DOMRect {
    return { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) } as DOMRect;
  }

  it('ImageWidget.css: .cm-image-container transitions height, not just width', () => {
    const css = readFileSync(join(__dirname, 'ImageWidget.css'), 'utf8');
    const match = css.match(/\.cm-editor\s+\.cm-image-container\s*\{([^}]*)\}/);
    expect(match, '.cm-image-container rule not found').not.toBeNull();
    const body = match![1]!;
    expect(body).toMatch(/transition\s*:[^;]*width\s+160ms\s+ease[^;]*;/s);
    expect(body).toMatch(/transition\s*:[^;]*height\s+160ms\s+ease[^;]*;/s);
  });

  it('Fit → Fill: the container\'s own height is FLIP-pinned (an inline height style is applied), not left to snap instantly to the class-driven 400px', () => {
    const view = mountView('![Photo|fit](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    // A Fit-mode image taller than Fill's fixed 400px — the exact shape
    // that produced a real, visible snap before this fix (the container
    // clipping to 400px before the image's own height transition moved).
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    expect(container.style.height).toBe('');

    selectMode(view, 0, view.state.doc.length, 'fill');

    // `flipDimensionTransition` sets the *target* value as the very last
    // step of its own synchronous pin-then-release sequence (see that
    // function's own doc comment) — by the time dispatch returns, the
    // inline style already holds the "to" pixel value, not the
    // transient "from" one; jsdom never fires a real `transitionend`, so
    // it stays pinned rather than being cleaned back up. Its mere
    // presence (a concrete pixel value, not empty/unset) is what proves
    // the container's height is now part of the same FLIP-driven
    // transition path `width` already used — before this fix, this
    // style was never touched at all for `height`.
    expect(container.style.height).toBe('400px');
  });

  it('Fill → Fit: the container\'s own height is also explicitly FLIP-pinned now (previously implicit, via auto tracking the <img>)', () => {
    const view = mountView('![Photo|fill](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    selectMode(view, 0, view.state.doc.length, 'fit');

    expect(container.style.height).toBe('900px');
  });

  it('repeated Fit ↔ Fill ↔ Fit toggling keeps pinning height symmetrically in both directions', () => {
    const view = mountView('![Photo|fit](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    selectMode(view, 0, view.state.doc.length, 'fill');
    expect(container.style.height).toBe('400px');

    selectMode(view, 0, view.state.doc.length, 'fit');
    expect(container.style.height).toBe('900px');

    selectMode(view, 0, view.state.doc.length, 'fill');
    expect(container.style.height).toBe('400px');
  });
});

/**
 * Regression coverage for a real, confirmed bug found *after* the FLIP
 * fix above shipped: `.cm-image-container` retained an inline
 * `height: 400px` permanently after switching Fill → Fit, instead of
 * falling back to Fit's own declarative `height: auto`. Root cause:
 * `flipDimensionTransition`'s cleanup only ever ran on `transitionend` —
 * see `mediaLayoutStyle.ts`'s own doc comment (and its dedicated unit
 * tests, `mediaLayoutStyle.test.ts`) for the full mechanism (an
 * interrupted transition fires `transitioncancel`, never `transitionend`,
 * so a superseded call's own cleanup closure leaked forever, which could
 * poison a later switch's own size measurement into never detecting a
 * genuine change at all). These tests exercise the *same* bug at the
 * `ImageWidget` integration level: simulating the browser actually
 * finishing the transition (`transitionend`) and asserting the inline
 * `height` is gone afterward, in both directions and across repeated
 * toggling.
 */
describe('Fill ↔ Fit — no stale inline height survives after the transition settles', () => {
  function stubRect(el: HTMLElement, rects: { fit: DOMRect; fill: DOMRect }): void {
    el.getBoundingClientRect = () =>
      el.classList.contains('cm-image-container--fill') || el.classList.contains('tok-image--fill')
        ? rects.fill
        : rects.fit;
  }

  function rect(width: number, height: number): DOMRect {
    return { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) } as DOMRect;
  }

  /** Simulates the browser genuinely finishing a CSS transition on `el` for `property` — the event `flipDimensionTransition`'s own cleanup listens for. */
  function settleTransition(el: HTMLElement, property: 'width' | 'height'): void {
    el.dispatchEvent(new TransitionEvent('transitionend', { propertyName: property }));
  }

  it('Fill → Fit: once the transition settles, the container does NOT retain an inline height:400px — it falls back to Fit\'s own height:auto', () => {
    const view = mountView('![Photo|fill](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    selectMode(view, 0, view.state.doc.length, 'fit');
    expect(container.style.height).toBe('900px'); // mid-transition pin, expected

    settleTransition(container, 'height');

    expect(container.style.height).toBe(''); // released — Fit's declarative height:auto governs again
    expect(container.classList.contains('cm-image-container--fit')).toBe(true);
    expect(container.classList.contains('cm-image-container--fill')).toBe(false);
  });

  it('Fit → Fill: once the transition settles, the container does not retain a stale inline height either (it may rely on Fill\'s own declarative height:400px once released)', () => {
    const view = mountView('![Photo|fit](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    selectMode(view, 0, view.state.doc.length, 'fill');
    expect(container.style.height).toBe('400px');

    settleTransition(container, 'height');

    expect(container.style.height).toBe(''); // released — Fill's own declarative height:400px governs again
    expect(container.classList.contains('cm-image-container--fill')).toBe(true);
  });

  it('repeated Fit → Fill → Fit → Fill → Fit, settling each transition in turn, never leaves a stale inline height at any step', () => {
    const view = mountView('![Photo|fit](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    const sequence: Array<ImageDisplayMode> = ['fill', 'fit', 'fill', 'fit'];
    for (const mode of sequence) {
      selectMode(view, 0, view.state.doc.length, mode);
      expect(container.style.height).toBe(mode === 'fill' ? '400px' : '900px');
      settleTransition(container, 'height');
      expect(container.style.height).toBe('');
      expect(container.classList.contains(`cm-image-container--${mode}`)).toBe(true);
    }
  });

  it('repeated toggling WITHOUT ever settling the intermediate transitions (each one interrupted by the next) still ends up clean once the FINAL transition settles — the interrupted-transition/transitioncancel fix, exercised through the real widget', () => {
    const view = mountView('![Photo|fit](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: rect(600, 900), fill: rect(600, 400) });
    stubRect(img, { fit: rect(600, 900), fill: rect(600, 400) });

    // Three rapid toggles, none of them settled in between — each
    // supersedes the previous one's still-pending transition.
    selectMode(view, 0, view.state.doc.length, 'fill');
    selectMode(view, 0, view.state.doc.length, 'fit');
    selectMode(view, 0, view.state.doc.length, 'fill');
    expect(container.style.height).toBe('400px');

    // The browser would fire `transitioncancel` for each interrupted
    // transition and `transitionend` only for the last, real one — the
    // net effect on the DOM is identical either way, since both drive
    // the exact same cleanup (mediaLayoutStyle.ts).
    settleTransition(container, 'height');

    expect(container.style.height).toBe('');
    expect(container.classList.contains('cm-image-container--fill')).toBe(true);
  });
});

/**
 * Regression coverage for the *actual*, confirmed root cause behind a
 * persistent "second Fill → Fit stuck at height: 400px" report — the
 * `transitioncancel` fix above turned out to be real but insufficient.
 * Reproduced live in a real WebKit engine (Playwright's `webkit`,
 * matching this app's own Tauri/WKWebView runtime — never reproducible
 * in Chromium or jsdom's synthetic event dispatch) with a plain,
 * non-rapid Fill → Fit → Fill → Fit sequence and no interruption at all:
 * instrumenting all four CSS transition events directly on the element
 * showed WebKit not reliably firing *either* `transitionend` or
 * `transitioncancel` for `.cm-image-container`'s own `height` transition
 * specifically (the `<img>`'s own height transition on the same tree
 * settled correctly every time; only the container's did not,
 * non-deterministically). Once neither event fires, `flipDimensionTransition`'s
 * cleanup never runs, and the stale inline `height` poisons every later
 * `measureBox` call: since an inline style always wins over the
 * class-driven rule regardless of which class is active, `startContainer`
 * and `endContainer` on the *next* switch both read the same stale
 * number, `|from - to|` reads as "unchanged," and the property is
 * skipped entirely — the value never gets a chance to update again.
 *
 * Fixed in `ImageWidget.ts`'s `updateDOM`: it now unconditionally clears
 * any existing inline `height` on the container *before* measuring
 * anything, every single call, regardless of whether a previous
 * transition's own end/cancel event ever fired — giving `height` the
 * same "authoritative value re-applied every call, no event dependency"
 * property `applyMediaWidth` already gives `width` (which never showed
 * this symptom for exactly that reason).
 *
 * These tests simulate the *confirmed* WebKit failure mode directly:
 * `transitionend`/`transitioncancel` are never fired at all, for any
 * step — the worst case actually observed, not merely a theoretical one.
 */
describe('Fill ↔ Fit — self-heals a stale inline height even when no transition event ever fires (the confirmed WebKit root cause)', () => {
  /**
   * Unlike the simpler `stubRect` helpers elsewhere in this file (which
   * always return a fixed, mode-based rect regardless of inline style),
   * this one models the one real-browser fact the actual bug and its fix
   * both hinge on: **an inline style always wins over the class-driven
   * declarative rule, for whichever dimension it's set on** — reading
   * `el.style.width`/`el.style.height` first, falling back to the
   * mode-based canned rect only when no inline value is set. Without
   * this, a test can never distinguish "the fix correctly ignores/heals
   * a stale inline value" from "the stub itself never modeled the value
   * mattering in the first place" — confirmed directly: the simpler
   * always-class-based stub made every test in this `describe` block
   * pass identically whether or not the real fix (`ImageWidget.ts`'s
   * `container.style.removeProperty('height')`) was present, since it
   * silently discarded the very stale value the bug depends on.
   */
  function stubRect(el: HTMLElement, rects: { fit: { width: number; height: number }; fill: { width: number; height: number } }): void {
    el.getBoundingClientRect = () => {
      const isFill = el.classList.contains('cm-image-container--fill') || el.classList.contains('tok-image--fill');
      const base = isFill ? rects.fill : rects.fit;
      const width = el.style.width ? parseFloat(el.style.width) : base.width;
      const height = el.style.height ? parseFloat(el.style.height) : base.height;
      return { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) } as DOMRect;
    };
  }

  it('a pre-existing stale inline height (simulating an earlier cycle whose transitionend/transitioncancel never fired) does not prevent the very next switch from measuring and animating correctly', () => {
    const view = mountView('![Photo|fill](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: { width: 600, height: 900 }, fill: { width: 600, height: 400 } });
    stubRect(img, { fit: { width: 600, height: 900 }, fill: { width: 600, height: 400 } });

    // Simulate the confirmed bug's own precondition directly: a stale
    // inline height left over from some earlier, never-cleaned-up cycle
    // — set by hand here rather than via a real (unreproducible in
    // jsdom) WebKit transition-event failure.
    container.style.height = '400px';

    selectMode(view, 0, view.state.doc.length, 'fit');

    // Without the fix, `startContainer`/`endContainer` both read the
    // stale 400px (inline always wins over the class rule), measure as
    // "unchanged," and skip the property — leaving it stuck at 400px
    // forever, reproducing the exact reported bug.
    expect(container.style.height).toBe('900px');
  });

  it('Fill → Fit → Fill → Fit, with transitionend/transitioncancel NEVER firing for any step (the actual confirmed WebKit behavior) — every Fit state still measures and animates to its correct natural height, never stuck at Fill\'s 400px', () => {
    const view = mountView('![Photo|fill](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: { width: 600, height: 900 }, fill: { width: 600, height: 400 } });
    stubRect(img, { fit: { width: 600, height: 900 }, fill: { width: 600, height: 400 } });

    selectMode(view, 0, view.state.doc.length, 'fit');
    expect(container.style.height).toBe('900px'); // correct — first Fill→Fit always worked, even pre-fix

    selectMode(view, 0, view.state.doc.length, 'fill');
    expect(container.style.height).toBe('400px'); // Fit→Fill also always worked

    // The exact reported failure point: the SECOND Fill→Fit, with
    // neither prior transition's own event ever having fired.
    selectMode(view, 0, view.state.doc.length, 'fit');
    expect(container.style.height).toBe('900px'); // previously stuck at '400px' — this is the actual regression

    selectMode(view, 0, view.state.doc.length, 'fill');
    expect(container.style.height).toBe('400px');

    selectMode(view, 0, view.state.doc.length, 'fit');
    expect(container.style.height).toBe('900px');
  });

  it('the fix never touches a legitimate custom-width inline style — only height is cleared, width keeps whatever applyMediaWidth already set', () => {
    const view = mountView('![Photo|220,fill](https://example.com/a.jpg)');
    const container = getContainer(view);
    const img = getImg(view);
    stubRect(container, { fit: { width: 220, height: 900 }, fill: { width: 220, height: 400 } });
    stubRect(img, { fit: { width: 220, height: 900 }, fill: { width: 220, height: 400 } });

    container.style.height = '400px'; // simulate the same stale precondition

    selectMode(view, 0, view.state.doc.length, 'fit');

    expect(container.style.width).toBe('220px'); // untouched, correct, persists by design
    expect(container.style.height).toBe('900px'); // healed and correctly animated
  });
});


describe('image load lifetime through presentation updates', () => {
  it.each([true, false])('Edit source preserves the current mode after DOM reuse (initial load settled: %s)', (settled) => {
    const view = mountView(IMAGE_MD, settled);
    try {
      const container = getContainer(view);
      selectMode(view, 0, view.state.doc.length, 'fit', false);
      expect(getContainer(view)).toBe(container);
      const source = view.state.doc.toString();
      expect(toggleMediaSource(view, container)).toBe(true);
      expect(getImageUiState(view.state, 0, source.length)).toMatchObject({ revealed: true, displayMode: 'fit' });
      expect(view.state.doc.toString()).toBe(source);
      expect(view.state.selection.main.head).toBe(source.length);
      settleAllProbes();
      expect(getImg(view).classList.contains('tok-image--fit')).toBe(true);
    } finally { view.destroy(); }
  });


  it('retains a pending probe across mode, width, alignment and height edits', () => {
    const view = mountView(IMAGE_MD, false);
    try {
      const container = getContainer(view);
      const probe = capturedProbes.at(-1)!;
      const count = capturedProbes.length;
      expect(container.querySelector('img')).toBeNull();

      selectMode(view, 0, view.state.doc.length, 'fit', false);
      const to = view.state.doc.length;
      const current = getImagePresentation(view.state, to);
      view.dispatch({
        changes: computeImagePresentationUpdate(view.state, to, { ...current, width: 220, alignment: 'center' }),
        effects: presentationOnlyEdit.of(null),
      });
      selectMode(view, 0, view.state.doc.length, 'fill', false);
      const end = view.state.doc.length;
      view.dispatch({
        changes: computeImagePresentationUpdate(view.state, end, { ...getImagePresentation(view.state, end), height: 300 }),
        effects: presentationOnlyEdit.of(null),
      });
      expect(getContainer(view)).toBe(container);
      expect(capturedProbes).toHaveLength(count);
      expect(container.querySelector('img')).toBeNull();
      expect(container.dataset.align).toBe('center');
      expect(container.style.width).toBe('220px');
      expect(container.style.height).toBe('300px');
      expect(container.dataset.nodeTo).toBe(String(view.state.doc.length));

      selectMode(view, 0, view.state.doc.length, 'fit', false);
      probe.dispatchEvent(new Event('load'));
      expect(getImg(view)).toBe(probe);
      expect(getImg(view).classList.contains('tok-image--fit')).toBe(true);
      expect(container.style.height).toBe('');
      expect(capturedProbes).toHaveLength(count);
    } finally { view.destroy(); }
  });

  it('applies a pending failure to the latest range and mode', () => {
    const view = mountView(IMAGE_MD, false);
    try {
      const probe = capturedProbes.at(-1)!;
      const count = capturedProbes.length;
      selectMode(view, 0, view.state.doc.length, 'fit', false);
      expect(capturedProbes).toHaveLength(count);
      const source = view.state.doc.toString();
      probe.dispatchEvent(new Event('error'));
      expect(getImageUiState(view.state, 0, source.length)).toMatchObject({ broken: true, displayMode: 'fit' });
      expect(view.dom.querySelector('img.tok-image')).toBeNull();
      expect(view.state.doc.toString()).toBe(source);
    } finally { view.destroy(); }
  });


  it('a reused live image error updates the current range and preserves the latest mode', () => {
    const view = mountView(IMAGE_MD);
    try {
      const img = getImg(view);
      selectMode(view, 0, IMAGE_MD.length, 'fit');
      expect(getImg(view)).toBe(img);
      const current = view.state.doc.toString();
      expect(current.length).toBeGreaterThan(IMAGE_MD.length);
      img.dispatchEvent(new Event('error'));
      expect(getImageUiState(view.state, 0, current.length)).toMatchObject({ broken: true, displayMode: 'fit' });
      expect(view.dom.querySelector('.cm-invalid-embed__content')).not.toBeNull();
      expect(view.state.doc.toString()).toBe(current);
      settleAllProbes();
      expect(getImageUiState(view.state, 0, current.length)).toMatchObject({ broken: false, displayMode: 'fit' });
      expect(getImg(view).classList.contains('tok-image--fit')).toBe(true);
    } finally { view.destroy(); }
  });
});

describe('live Unsplash quality promotion', () => {
  const canonical = 'https://images.unsplash.com/photo-a?ixid=1&w=4800';
  const markdown = '![Photo|fit](' + canonical + ')';
  afterEach(() => imageQualityRegistry.forget(canonical, imageQualityRegistry.preferred(canonical, '')));

  function mountRegular() {
    const view = mountView(markdown, false);
    const regular = capturedProbes[0]!;
    expect(regular.src).toBe(canonical.replace('4800', '1080'));
    Object.defineProperties(regular, {
      naturalWidth: { value: 1080 }, naturalHeight: { value: 720 },
    });
    vi.spyOn(regular, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, width: 1700, height: 1133, top: 0, left: 0, right: 1700, bottom: 1133,
      toJSON: () => ({}),
    });
    regular.dispatchEvent(new Event('load'));
    expect(getImg(view)).toBe(regular);
    const upgrade = capturedProbes[1]!;
    expect(upgrade).toBeDefined();
    expect(Number(new URL(upgrade.src).searchParams.get('w'))).toBeGreaterThan(1080);
    expect(upgrade.isConnected).toBe(false);
    return { view, regular, upgrade };
  }

  it.each([true, false])('preserves the block, selection, ratio and source through upgrade (success=%s)', success => {
    const { view, regular, upgrade } = mountRegular();
    try {
      const container = getContainer(view);
      const button = regular.parentElement;
      const doc = view.state.doc;
      const selection = view.state.selection;
      const ratio = regular.style.aspectRatio;
      Object.defineProperties(upgrade, {
        naturalWidth: { value: 2400 }, naturalHeight: { value: 1601 },
      });
      upgrade.dispatchEvent(new Event(success ? 'load' : 'error'));
      expect(getContainer(view)).toBe(container);
      expect(getImg(view)).toBe(success ? upgrade : regular);
      expect(getImg(view).parentElement).toBe(button);
      expect(getImg(view).style.aspectRatio).toBe(ratio);
      expect(view.state.doc).toBe(doc);
      expect(view.state.selection).toBe(selection);
      expect(view.dom.querySelector('.cm-invalid-embed')).toBeNull();
    } finally { view.destroy(); vi.restoreAllMocks(); }
  });

  it.each([800, 1080])('retains the mounted image when the candidate is only %ipx', width => {
    const { view, regular, upgrade } = mountRegular();
    try {
      const before = view.state;
      Object.defineProperties(upgrade, { naturalWidth: { value: width }, naturalHeight: { value: 500 } });
      upgrade.dispatchEvent(new Event('load'));
      expect(getImg(view)).toBe(regular);
      expect(upgrade.isConnected).toBe(false);
      const count = capturedProbes.length;
      window.dispatchEvent(new Event('resize'));
      expect(capturedProbes).toHaveLength(count);
      expect(view.state.doc).toBe(before.doc);
      expect(view.state.selection).toBe(before.selection);
    } finally { view.destroy(); vi.restoreAllMocks(); }
  });

  it('retires contradicted shared quality evidence and tries the distinct useful tier without replacing visible pixels', () => {
    const view = mountView(markdown, false);
    try {
      const regular = capturedProbes[0]!;
      const regularSrc = canonical.replace('4800', '1080');
      expect(regular.src).toBe(regularSrc);
      Object.defineProperties(regular, { naturalWidth: { value: 1080 }, naturalHeight: { value: 1080 } });
      const small = { x: 0, y: 0, width: 100, height: 100, top: 0, left: 0, right: 100, bottom: 100, toJSON: () => ({}) };
      const geometry = vi.spyOn(regular, 'getBoundingClientRect').mockReturnValue(small);
      regular.dispatchEvent(new Event('load'));
      expect(getImg(view)).toBe(regular);
      expect(capturedProbes).toHaveLength(1);

      imageQualityRegistry.remember(canonical, canonical, 4800);
      geometry.mockReturnValue({ ...small, width: 1300, height: 900, right: 1300, bottom: 900 });
      window.dispatchEvent(new Event('resize'));
      const preferred = capturedProbes[1]!;
      expect(preferred?.src).toBe(canonical);
      const before = view.state;
      Object.defineProperties(preferred, { naturalWidth: { value: 800 }, naturalHeight: { value: 800 } });
      preferred.dispatchEvent(new Event('load'));

      expect(getImg(view)).toBe(regular);
      expect(preferred.isConnected).toBe(false);
      expect(imageQualityRegistry.preferred(canonical, regularSrc)).toBe(regularSrc);
      const alternative = capturedProbes[2]!;
      expect(alternative).toBeDefined();
      expect(alternative.src).not.toBe(canonical);
      expect(alternative.src).not.toBe(regularSrc);
      Object.defineProperties(alternative, { naturalWidth: { value: 1600 }, naturalHeight: { value: 1600 } });
      alternative.dispatchEvent(new Event('load'));
      expect(getImg(view)).toBe(alternative);
      expect(imageQualityRegistry.preferred(canonical, regularSrc)).toBe(alternative.src);
      expect(view.state.doc).toBe(before.doc);
      expect(view.state.selection).toBe(before.selection);
      expect(view.dom.querySelector('.cm-invalid-embed')).toBeNull();
    } finally { view.destroy(); vi.restoreAllMocks(); }
  });

  it('holds the decoded upgrade until existing layout transitions settle', async () => {
    const { view, regular, upgrade } = mountRegular();
    const container = getContainer(view);
    try {
      const before = view.state;
      flipDimensionTransition([
        { el: container, property: 'width', from: 300, to: 500 },
        { el: regular, property: 'height', from: 200, to: 333 },
      ]);
      Object.defineProperties(upgrade, { naturalWidth: { value: 2400 }, naturalHeight: { value: 1600 } });
      upgrade.dispatchEvent(new Event('load'));
      expect(getImg(view)).toBe(regular);
      expect(upgrade.isConnected).toBe(false);
      cancelPendingDimensionTransitions(container);
      // Both existing geometry owners must settle.
      expect(getImg(view)).toBe(regular);
      cancelPendingDimensionTransitions(regular);
      await vi.waitFor(() => expect(getImg(view)).toBe(upgrade));
      expect(getContainer(view)).toBe(container);
      expect(view.state.doc).toBe(before.doc);
      expect(view.state.selection).toBe(before.selection);
    } finally {
      cancelPendingDimensionTransitions(container);
      cancelPendingDimensionTransitions(regular);
      view.destroy();
      vi.restoreAllMocks();
    }
  });

  it('tries the original source if the smaller initial candidate fails', () => {
    const view = mountView(markdown, false);
    try {
      capturedProbes[0]!.dispatchEvent(new Event('error'));
      expect(capturedProbes[1]!.src).toBe(canonical);
      capturedProbes[1]!.dispatchEvent(new Event('load'));
      expect(getImg(view)).toBe(capturedProbes[1]);
      expect(view.state.doc.toString()).toBe(markdown);
    } finally { view.destroy(); }
  });

  it('reopens the same Markdown image at its previously promoted quality', () => {
    const { view, upgrade } = mountRegular();
    Object.defineProperties(upgrade, { naturalWidth: { value: 2400 }, naturalHeight: { value: 1600 } });
    upgrade.dispatchEvent(new Event('load'));
    expect(getImg(view)).toBe(upgrade);
    const sharpSrc = upgrade.src;
    view.destroy();
    const start = capturedProbes.length;
    const reopened = mountView(markdown, false);
    try {
      const preferred = capturedProbes[start]!;
      expect(preferred.src).toBe(sharpSrc);
      preferred.dispatchEvent(new Event('error'));
      expect(capturedProbes[start + 1]!.src).toBe(canonical.replace('4800', '1080'));
      capturedProbes[start + 1]!.dispatchEvent(new Event('load'));
      expect(getImg(reopened)).toBe(capturedProbes[start + 1]);
      expect(reopened.state.doc.toString()).toBe(markdown);
    } finally { reopened.destroy(); vi.restoreAllMocks(); }
  });

  it('does not publish a detached candidate after the widget is destroyed', () => {
    const { view, regular, upgrade } = mountRegular();
    const button = regular.parentElement!;
    view.destroy();
    Object.defineProperties(upgrade, { naturalWidth: { value: 2400 }, naturalHeight: { value: 1600 } });
    upgrade.dispatchEvent(new Event('load'));
    expect(button.contains(upgrade)).toBe(false);
    vi.restoreAllMocks();
  });
});
