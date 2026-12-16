// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { createInlineLivePreviewParticipants } from '../highlight/inlineLivePreviewParticipants';
import { inlineLivePreviewRegion } from '../highlight/inlineLivePreviewRegion';
import { markdownLanguageExtension } from '../markdownLanguage';
import { handleRenderedTokenPress } from '../semantic-token/tokenMouseHandlers';
import { handleTagClick } from './tagMouseHandlers';
import type { ResolveTag } from './tagResolution';

/** Exercises handleTagClick directly with an explicit position — jsdom has no posAtCoords geometry, same rationale as wikiLinkMouseHandlers.test.ts. */
function mountView(doc: string, resolver?: ResolveTag): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    extensions: [
      markdownLanguageExtension(),
      inlineLivePreviewRegion(
        createInlineLivePreviewParticipants({
          resolveWikiLink: () => undefined,
          resolveTag: () => resolver,
          resolveDate: () => undefined,
        })
      ),
    ],
  });
  return new EditorView({ state, parent });
}

describe('handleTagClick', () => {
  it('a plain click on an at-rest Tag activates it', () => {
    const activate = vi.fn();
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate });
    const view = mountView('Text before #project', resolver);
    const nodeFrom = 'Text before '.length;

    const handled = handleTagClick(view, nodeFrom + 3, () => resolver);

    expect(handled).toBe(true);
    expect(activate).toHaveBeenCalledTimes(1);
  });

  it('Alt-click on an at-rest Tag activates it the same as a plain click — no special engage behavior', () => {
    const activate = vi.fn();
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate });
    const view = mountView('Text before #project', resolver);
    const nodeFrom = 'Text before '.length;

    const handled = handleRenderedTokenPress(new MouseEvent('mousedown', { button: 0, altKey: true, cancelable: true }), () => handleTagClick(view, nodeFrom + 3, () => resolver));

    expect(handled).toBe(true);
    expect(activate).toHaveBeenCalledTimes(1);
  });

  it('a click that is not on any Tag is not handled, letting CM6 fall through to default behavior', () => {
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate: vi.fn() });
    const view = mountView('Text before #project', resolver);

    const handled = handleTagClick(view, 2, () => resolver);

    expect(handled).toBe(false);
  });

  it('clicking an already-engaged Tag is not handled — it is just ordinary text at that point', () => {
    const activate = vi.fn();
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate });
    const view = mountView('Text before #project', resolver);
    const nodeFrom = 'Text before '.length;

    view.dispatch({ selection: { anchor: nodeFrom + 3 } }); // engage it first
    const handled = handleTagClick(view, nodeFrom + 3, () => resolver);

    expect(handled).toBe(false);
    expect(activate).not.toHaveBeenCalled();
  });

  it('falls back to unresolved when no resolver is provided, still activates without throwing', () => {
    const view = mountView('Text before #project');
    const nodeFrom = 'Text before '.length;

    expect(() => handleTagClick(view, nodeFrom + 2, () => undefined)).not.toThrow();
  });
});

// CORRECTED 2026-09-26 (nested-inline-rendering generic fix — see
// docs/decisions/editor-decision-log.md's correction of that name and
// tokenEngagement.ts's `widenThroughFlushAncestors`). Previously this block
// asserted a Tag nested inside an enclosing delimited-mark construct must
// decline to activate whenever the cursor merely engaged that enclosing
// construct, anywhere — the click-side symptom of the same generic bug the
// decoration-side fix removes. A Tag that is a genuine *sibling* of other
// content inside the enclosing construct (real text — "x " — sits between
// the `**` and the `#`, breaking the flush chain) now correctly activates
// regardless of where else the cursor sits in that construct, matching
// what `inlineLivePreviewRegion.test.ts`'s own corrected sibling-Tag tests
// now render: the Tag stays a normal, clickable widget.
describe('handleTagClick — cursor elsewhere in an enclosing formatting construct, outside the Tag itself (a genuine sibling)', () => {
  // "x " keeps a valid tag-preceding context (a `#` must be preceded by
  // whitespace/line-start, isValidTagPrecedingContext) while also keeping
  // "**" left-flanking (CommonMark requires the character right after an
  // opening "**" to be non-whitespace) — same doc shape
  // inlineLivePreviewRegion.test.ts's own Tag/StrongEmphasis composition
  // tests already use for the identical reason.
  it('still activates a click on the Tag even while the selection sits between the ** and the # — the Tag is a sibling, not flush, so it is unaffected by the enclosing construct\'s own engagement', () => {
    const activate = vi.fn();
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate });
    const doc = '**x #project**';
    const view = mountView(doc, resolver);

    view.dispatch({ selection: { anchor: 1 } }); // inside "**x ", outside the Tag
    const clickPos = doc.indexOf('project') + 2;
    const handled = handleTagClick(view, clickPos, () => resolver);

    expect(handled).toBe(true);
    expect(activate).toHaveBeenCalledTimes(1);
  });

  it('does not activate a click on a zero-gap sole-content Tag (**#project**) while the selection engages the enclosing StrongEmphasis — the pre-existing zero-gap invariant is unaffected', () => {
    const activate = vi.fn();
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate });
    const doc = '**#project**';
    const view = mountView(doc, resolver);

    view.dispatch({ selection: { anchor: 1 } }); // inside the outer "**", flush against the Tag on both sides
    const clickPos = doc.indexOf('project') + 2;
    const handled = handleTagClick(view, clickPos, () => resolver);

    expect(handled).toBe(false);
    expect(activate).not.toHaveBeenCalled();
  });

  it('still activates when the selection is elsewhere entirely', () => {
    const activate = vi.fn();
    const resolver: ResolveTag = () => ({ status: 'resolved', displayLabel: 'project', activate });
    const doc = 'Before **x #project** after';
    const view = mountView(doc, resolver);

    view.dispatch({ selection: { anchor: 0 } });
    const clickPos = doc.indexOf('project') + 2;
    const handled = handleTagClick(view, clickPos, () => resolver);

    expect(handled).toBe(true);
    expect(activate).toHaveBeenCalledTimes(1);
  });
});
