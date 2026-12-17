// @vitest-environment jsdom

import { createRef } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { undo, undoDepth } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { foldable, foldEffect, foldState, forceParsing } from '@codemirror/language';

import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor';
import { DeferMountFocusContext } from '@shared/interaction/useDeferredMountFocus';
import { __clearAllCachedEditorHistoryForTests } from './codemirror/editorHistoryCache';
import type { ResolveEmbedImage } from './codemirror/embed/embedImageResolution';
import { getImagePresentation } from './codemirror/media-presentation/mediaPresentationUpdate';
import { getImageUiState } from './codemirror/image/imageUiState';
import { inSemanticBlockMode } from './codemirror/semantic-block-selection/semanticBlockMode';
import { FoldStateStore } from '@core/application/editor/FoldStateStore';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';

// Many tests below reuse the same `pageId="test-page"` (and often the same
// markdown text) across independent `it()` blocks. Since a restorable
// cached session now unconditionally focuses the editor on mount (see
// docs/decisions/editor-decision-log.md's "Focus restoration" entry) — not
// gated by any per-test focus action, just "does a matching entry exist"
// — a session left behind by an earlier test would otherwise silently
// autofocus a later, unrelated test's editor. Cleared before every test,
// matching createEditorView.test.ts's own identical `beforeEach`.
beforeEach(() => {
  __clearAllCachedEditorHistoryForTests();
});

afterEach(() => {
  cleanup();
});

// jsdom has no ResizeObserver — needed only by the image-overlay tests
// below (Overlay's own useOverlayCenteredPosition), same stub
// Overlay.test.tsx/Dialog.test.tsx already establish for exactly this gap.
class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('MarkdownEditor page-bottom clicks', () => {
  const below = (view: EditorView) => view.documentTop + view.lineBlockAt(view.state.doc.length).bottom + 100;
  const table = '| A | B |\n| --- | --- |\n| x | y |';

  it.each(['Hello', table, '---'])('creates one final blank line below %s and reuses it on subsequent clicks', source => {
    const ref = createRef<MarkdownEditorHandle>();
    const onEdit = vi.fn();
    const { container } = render(<MarkdownEditor pageId="bottom" ref={ref} markdown={source} onEdit={onEdit} />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    const depth = undoDepth(view.state);

    ref.current!.focusAtPoint(20, below(view));
    expect(view.state.doc.toString()).toBe(source + '\n');
    expect(view.state.selection.main.head).toBe(source.length + 1);
    expect(document.activeElement).toBe(view.contentDOM);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(onEdit).toHaveBeenLastCalledWith(source + '\n');

    ref.current!.focusAtPoint(20, below(view));
    expect(view.state.doc.toString()).toBe(source + '\n');
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each(['', 'Hello\n', table + '\n'])('uses an existing blank final line without editing %s', source => {
    const ref = createRef<MarkdownEditorHandle>();
    const onEdit = vi.fn();
    const { container } = render(<MarkdownEditor pageId="bottom-existing" ref={ref} markdown={source} onEdit={onEdit} />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    const depth = undoDepth(view.state);
    ref.current!.focusAtPoint(20, below(view));
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.main.head).toBe(source.length);
    expect(document.activeElement).toBe(view.contentDOM);
    expect(undoDepth(view.state)).toBe(depth);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('routes bare editor padding to the same final-line command', () => {
    const { container } = render(<MarkdownEditor pageId="bottom-inside" markdown="Hello" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    const point = { button: 0, clientX: 20, clientY: below(view) };
    expect(fireEvent.mouseDown(view.contentDOM, point)).toBe(false);
    // A pending structural gesture must not edit before click-versus-drag is resolved.
    expect(view.state.doc.toString()).toBe('Hello');
    fireEvent.mouseUp(document, point);
    expect(view.state.doc.toString()).toBe('Hello\n');
    expect(view.state.selection.main.head).toBe(6);
    expect(document.activeElement).toBe(view.contentDOM);
  });

  it('does not append a line or take focus in read-only mode', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(<MarkdownEditor pageId="bottom-ro" ref={ref} markdown={table} readOnly />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    ref.current!.focusAtPoint(20, below(view));
    expect(view.state.doc.toString()).toBe(table);
    expect(document.activeElement).not.toBe(view.contentDOM);
  });
});

describe('MarkdownEditor imperative focus handle', () => {
  it('constructs the real editor while covered and applies its existing focus intent on reveal', () => {
    const ui = (deferred: boolean) => (
      <DeferMountFocusContext.Provider value={deferred}>
        <MarkdownEditor pageId="startup-covered-note" markdown="Hello" focusOnOpen />
      </DeferMountFocusContext.Provider>
    );
    const { container, rerender } = render(ui(true));
    const editor = container.querySelector('.cm-content') as HTMLElement;
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expect(editor.textContent).toBe('Hello');
    expect(document.activeElement).not.toBe(editor);
    rerender(ui(false));
    expect(EditorView.findFromDOM(container as unknown as HTMLElement)).toBe(view);
    expect(document.activeElement).toBe(editor);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('lets a caller focus the editor via ref', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown="Hello" />);
    const editor = container.querySelector('[contenteditable]') as HTMLElement;

    expect(document.activeElement).not.toBe(editor);

    ref.current?.focus();

    expect(document.activeElement).toBe(editor);
  });

  // Regression test for the page title's Enter key: the body's fresh
  // selection defaults to end-of-document (see "initial cursor position"
  // below), so a bare focus() from the title landed the cursor at the end
  // of existing body content instead of a new line right below the title.
  it('focusAtNewLineAtStart() inserts a blank line at the top and places the cursor there, not at the end of the document', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(
      <MarkdownEditor pageId="test-page" ref={ref} markdown="Existing body content" />
    );
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    // Fresh-open selection starts at the end of the document (see below) —
    // confirm the buggy starting condition before exercising the fix.
    expect(view.state.selection.main.head).toBe(view.state.doc.length);

    ref.current?.focusAtNewLineAtStart();

    expect(view.state.doc.toString()).toBe('\nExisting body content');
    expect(view.state.selection.main.head).toBe(0);
    expect(view.state.selection.main.empty).toBe(true);
    expect(document.activeElement).toBe(view.contentDOM);
  });

  it('focusAtNewLineAtStart() on an empty body still creates a blank line and places the cursor at its start', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown="" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    ref.current?.focusAtNewLineAtStart();

    expect(view.state.doc.toString()).toBe('\n');
    expect(view.state.selection.main.head).toBe(0);
  });

  // Tasks sidebar "Show in note" navigation (TaskOccurrence.startOffset/
  // endOffset) — see PendingEditorReveal/PageHost's own doc comments. Must
  // never create an EditorSelection over the task text: a selection is
  // live editing state, so typing immediately after navigation would
  // replace the task instead of inserting at the user's real cursor — the
  // original implementation's actual bug (see editorRevealHighlight.ts's
  // own doc comment). The visual cue is a purely-rendering `Decoration.line`
  // instead, asserted here via its `cm-reveal-line` DOM class.
  describe('revealRange()', () => {
    function lineFor(view: EditorView, pos: number): HTMLElement {
      const lineEls = Array.from(view.dom.querySelectorAll<HTMLElement>('.cm-line'));
      const lineIndex = view.state.doc.lineAt(pos).number - 1;
      const lineEl = lineEls[lineIndex];
      if (!lineEl) {
        throw new Error(`expected a .cm-line at index ${lineIndex}`);
      }
      return lineEl;
    }

    it('never selects the task text, and focuses the editor without disturbing the existing selection', () => {
      const ref = createRef<MarkdownEditorHandle>();
      const content = '- [ ] Buy groceries\n- [ ] Finish report\n- [ ] Buy groceries';
      const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown={content} />);
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      // The SECOND "Buy groceries" occurrence — identical rawText to the
      // first, distinguishable only by its offset, which is exactly what
      // this is a regression test for.
      const secondOccurrence = { from: 40, to: 59 };
      expect(content.slice(secondOccurrence.from, secondOccurrence.to)).toBe('- [ ] Buy groceries');

      const selectionBefore = view.state.selection.main;

      ref.current?.revealRange(secondOccurrence.from, secondOccurrence.to);

      // Selection is byte-for-byte unchanged — `revealRange` never
      // dispatches a `selection` field at all.
      expect(view.state.selection.main.from).toBe(selectionBefore.from);
      expect(view.state.selection.main.to).toBe(selectionBefore.to);
      expect(document.activeElement).toBe(view.contentDOM);

      // The second occurrence's own line (not the first, textually
      // identical one) carries the temporary highlight instead.
      expect(lineFor(view, secondOccurrence.from).className).toContain('cm-reveal-line');
      expect(lineFor(view, 0).className).not.toContain('cm-reveal-line');
    });

    it('typing immediately after navigation inserts at the real cursor instead of replacing the task', () => {
      const ref = createRef<MarkdownEditorHandle>();
      const content = '- [ ] Buy groceries\n- [ ] Finish report';
      const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown={content} />);
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      // Cursor starts at the end of the document (fresh-open default).
      const cursorBefore = view.state.selection.main.head;

      ref.current?.revealRange(0, 19);
      view.dispatch({ changes: { from: cursorBefore, insert: 'X' } });

      expect(view.state.doc.toString()).toBe(content.slice(0, cursorBefore) + 'X' + content.slice(cursorBefore));
    });

    it('clamps an out-of-range offset to the document length instead of throwing', () => {
      const ref = createRef<MarkdownEditorHandle>();
      const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown="- [ ] Short" />);
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      expect(() => ref.current?.revealRange(500, 520)).not.toThrow();

      expect(lineFor(view, view.state.doc.length).className).toContain('cm-reveal-line');
    });

    it('is a no-op when the editor is not mounted', () => {
      const ref = createRef<MarkdownEditorHandle>();

      expect(() => ref.current?.revealRange(0, 5)).not.toThrow();
    });
  });

  // Scrolling the real scroll ancestor (not `.cm-scroller` — see
  // `applyTaskReveal`'s own doc comment) toward the task. Exercises the
  // `scrollAncestor.scrollTo(...)` branch directly: jsdom provides no real
  // layout, so `getBoundingClientRect`/`coordsAtPos` are stubbed to
  // describe two scenarios (task above/below the visible area vs. already
  // within it), and `scrollTo` itself is a plain mock since jsdom's
  // `Element` doesn't implement it at all.
  describe('revealRange() smooth scrolling', () => {
    const ancestorRect = { top: 0, bottom: 500, left: 0, right: 800 } as DOMRect;

    function renderWithScrollAncestor(markdown: string) {
      const ref = createRef<MarkdownEditorHandle>();
      const ancestor = document.createElement('div');
      ancestor.style.overflowY = 'auto';
      ancestor.getBoundingClientRect = () => ancestorRect;
      ancestor.scrollTo = vi.fn();
      document.body.appendChild(ancestor);

      const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown={markdown} />, {
        container: ancestor,
      });
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
      return { ref, view, ancestor };
    }

    // A reasonably complete `MediaQueryList` stub, not just `{ matches,
    // media }` — CM6's own `EditorView` construction (`createEditorView`,
    // via `@codemirror/view`'s internal print-detection) calls
    // `window.matchMedia('print').addListener(...)` itself on every mount,
    // so a bare-bones stub without `addListener`/`removeListener` throws
    // during `renderWithScrollAncestor` above, before this describe
    // block's own scroll behavior ever runs.
    function stubMatchMedia(matches: boolean) {
      window.matchMedia = ((query: string) =>
        ({
          matches,
          media: query,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList) as typeof window.matchMedia;
    }

    // A direct `window.matchMedia` assignment, not `vi.stubGlobal` +
    // `vi.unstubAllGlobals()` — the latter would also wipe this file's own
    // top-level `ResizeObserver` stub (`beforeAll`/`afterAll` above),
    // which every other `describe` block in this file still depends on.
    afterEach(() => {
      // @ts-expect-error -- test-only cleanup of a test-only stub
      delete window.matchMedia;
    });

    it('smoothly scrolls the real ancestor (not .cm-scroller) when the task is outside the viewport', () => {
      stubMatchMedia(false);
      const { ref, view, ancestor } = renderWithScrollAncestor('- [ ] Task');
      // Below the ancestor's own visible rect (bottom: 500).
      vi.spyOn(view, 'coordsAtPos').mockReturnValue({ top: 900, bottom: 920, left: 0, right: 100 } as DOMRect);

      ref.current?.revealRange(0, 10);

      expect(ancestor.scrollTo).toHaveBeenCalledTimes(1);
      const call = (ancestor.scrollTo as ReturnType<typeof vi.fn>).mock.calls[0]![0];
      expect(call.behavior).toBe('smooth');
      expect(call.top).toBeGreaterThan(0);
    });

    it('uses an immediate jump ("auto") instead of smooth scrolling when prefers-reduced-motion is set', () => {
      stubMatchMedia(true);
      const { ref, view, ancestor } = renderWithScrollAncestor('- [ ] Task');
      vi.spyOn(view, 'coordsAtPos').mockReturnValue({ top: 900, bottom: 920, left: 0, right: 100 } as DOMRect);

      ref.current?.revealRange(0, 10);

      expect(ancestor.scrollTo).toHaveBeenCalledTimes(1);
      const call = (ancestor.scrollTo as ReturnType<typeof vi.fn>).mock.calls[0]![0];
      expect(call.behavior).toBe('auto');
    });

    it('still scrolls to a target line CM6 has not rendered (coordsAtPos has no answer), using its height map', () => {
      stubMatchMedia(false);
      const { ref, view, ancestor } = renderWithScrollAncestor('- [ ] Task');
      vi.spyOn(view, 'coordsAtPos').mockReturnValue(null);
      vi.spyOn(view, 'lineBlockAt').mockReturnValue({ top: 3000, bottom: 3020 } as ReturnType<EditorView['lineBlockAt']>);
      vi.spyOn(view, 'documentTop', 'get').mockReturnValue(-2500);

      ref.current?.revealRange(0, 10);

      // The line sits at viewport y 500..520 — just below the ancestor's visible rect (0..500) — so it scrolls.
      expect(ancestor.scrollTo).toHaveBeenCalledTimes(1);
      const call = (ancestor.scrollTo as ReturnType<typeof vi.fn>).mock.calls[0]![0];
      expect(call.behavior).toBe('smooth');
      expect(call.top).toBeCloseTo((500 + 520) / 2 - 250, 0);
    });

    it('does not scroll at all when the task line is already within the visible ancestor rect', () => {
      stubMatchMedia(false);
      const { ref, view, ancestor } = renderWithScrollAncestor('- [ ] Task');
      // Within the ancestor's own visible rect (top: 0, bottom: 500).
      vi.spyOn(view, 'coordsAtPos').mockReturnValue({ top: 100, bottom: 120, left: 0, right: 100 } as DOMRect);

      ref.current?.revealRange(0, 10);

      expect(ancestor.scrollTo).not.toHaveBeenCalled();
    });

    it('falls back to a plain scrollTop write when the ancestor has no scrollTo method', () => {
      stubMatchMedia(false);
      const { ref, view, ancestor } = renderWithScrollAncestor('- [ ] Task');
      // @ts-expect-error -- simulating an environment without Element.scrollTo
      delete ancestor.scrollTo;
      vi.spyOn(view, 'coordsAtPos').mockReturnValue({ top: 900, bottom: 920, left: 0, right: 100 } as DOMRect);

      expect(() => ref.current?.revealRange(0, 10)).not.toThrow();
      expect(ancestor.scrollTop).toBeGreaterThan(0);
    });
  });

  // The real navigate-to-content entry point: PageHost.tsx hands a pending
  // reveal request to this prop (not an imperative revealRange()/
  // revealRanges() ref call from its own effect) specifically so the
  // request is applied by this component's *own* post-mount effect —
  // guaranteed by React to run only after the mount effect above has
  // fully constructed the view and finished every synchronous mount-time
  // dispatch. Regression coverage for the bug this fixed: the decoration
  // must be visible immediately, with no click or other interaction
  // required first. Also the integration-level coverage for multi-target
  // reveal (Tag collection "Open note") — `editorRevealHighlight.test.ts`
  // covers the decoration mechanics directly; these tests confirm the
  // prop wiring reaches it correctly end-to-end.
  describe('pendingReveal prop', () => {
    function lineFor(view: EditorView, pos: number): HTMLElement {
      const lineEls = Array.from(view.dom.querySelectorAll<HTMLElement>('.cm-line'));
      const lineIndex = view.state.doc.lineAt(pos).number - 1;
      const lineEl = lineEls[lineIndex];
      if (!lineEl) {
        throw new Error(`expected a .cm-line at index ${lineIndex}`);
      }
      return lineEl;
    }

    it('applies on first mount, with the decoration visible immediately — no click required', () => {
      const content = '- [ ] Buy groceries\n- [ ] Finish report';
      const onRevealApplied = vi.fn();
      const { container } = render(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={{ ranges: [{ from: 21, to: 40 }] }}
          onRevealApplied={onRevealApplied}
        />
      );
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      // No click, no further interaction — the decoration must already be
      // in the DOM right after the component's own effects have run.
      expect(lineFor(view, 21).className).toContain('cm-reveal-line');
      expect(lineFor(view, 0).className).not.toContain('cm-reveal-line');
      expect(onRevealApplied).toHaveBeenCalledTimes(1);
    });

    describe('into a folded section', () => {
      const markdown = '# One\n\nalpha line\n\n# Two\n\nbeta line\n\n# Three\n\ngamma line';

      function foldAllHeadings(view: EditorView): void {
        forceParsing(view);
        for (const heading of ['# One', '# Two', '# Three']) {
          const line = view.state.doc.lineAt(markdown.indexOf(heading));
          const range = foldable(view.state, line.from, line.to)!;
          view.dispatch({ effects: foldEffect.of(range) });
        }
      }

      const folded = (view: EditorView) => {
        const out: Array<{ from: number; to: number }> = [];
        view.state.field(foldState).between(0, view.state.doc.length, (from, to) => {
          out.push({ from, to });
        });
        return out;
      };

      // The text of every highlighted line: hidden (folded) lines have no `.cm-line`, so lines are found by what they say.
      const revealed = (view: EditorView) =>
        Array.from(view.dom.querySelectorAll('.cm-reveal-line--visible')).map((line) => line.textContent);

      const target = (text: string) => {
        const from = markdown.indexOf(text);
        return { ranges: [{ from, to: from + text.length }] };
      };

      it('unfolds the section holding the target, leaves the others folded, and highlights the target line', () => {
        const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown={markdown} />);
        const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
        foldAllHeadings(view);
        expect(folded(view)).toHaveLength(3);

        rerender(<MarkdownEditor pageId="test-page" markdown={markdown} pendingReveal={target('beta line')} />);

        expect(folded(view)).toHaveLength(2);
        expect(folded(view).some((range) => range.from <= markdown.indexOf('beta') && markdown.indexOf('beta') <= range.to)).toBe(false);
        expect(revealed(view)).toEqual(['beta line']);
      });

      it('works repeatedly, one section at a time, never touching the rest', () => {
        const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown={markdown} />);
        const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
        foldAllHeadings(view);

        rerender(<MarkdownEditor pageId="test-page" markdown={markdown} pendingReveal={target('alpha line')} />);
        expect(folded(view)).toHaveLength(2);

        rerender(<MarkdownEditor pageId="test-page" markdown={markdown} pendingReveal={target('gamma line')} />);
        expect(folded(view)).toHaveLength(1);
        expect(revealed(view)).toEqual(['gamma line']);
      });

      it('does not unfold anything for a target on a heading line, which stays visible when folded', () => {
        const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown={markdown} />);
        const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
        foldAllHeadings(view);

        rerender(<MarkdownEditor pageId="test-page" markdown={markdown} pendingReveal={target('# Two')} />);

        expect(folded(view)).toHaveLength(3);
      });
    });

    it('consumes a stale source request without highlighting, selecting or editing the current document', () => {
      const content = 'First #tag\nSecond #tag';
      const onRevealApplied = vi.fn();
      const validate = vi.fn((markdown: string) => markdown === 'Old #tag');
      const { container, rerender } = render(
        <MarkdownEditor pageId="test-page" markdown={content}
          pendingReveal={{ ranges: [{ from: 6, to: 10 }], validate }} onRevealApplied={onRevealApplied} />
      );
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
      expect(validate).toHaveBeenCalledWith(content);
      expect(onRevealApplied).toHaveBeenCalledTimes(1);
      expect(view.state.doc.toString()).toBe(content);
      expect(view.state.selection.main.empty).toBe(true);
      expect(lineFor(view, 0).className).not.toContain('cm-reveal-line');
      rerender(<MarkdownEditor pageId="test-page" markdown={content}
        pendingReveal={{ ranges: [{ from: 6, to: 10 }], validate: markdown => markdown === content }} onRevealApplied={onRevealApplied} />);
      expect(lineFor(view, 0).className).toContain('cm-reveal-line');
      expect(onRevealApplied).toHaveBeenCalledTimes(2);
    });

    it('never selects the target text when applied via the prop', () => {
      const content = '- [ ] Buy groceries\n- [ ] Finish report';
      const { container } = render(
        <MarkdownEditor pageId="test-page" markdown={content} pendingReveal={{ ranges: [{ from: 21, to: 40 }] }} />
      );
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      expect(view.state.selection.main.empty).toBe(true);
    });

    it('does not reapply on a re-render that keeps the same pendingReveal reference', () => {
      const content = '- [ ] Buy groceries\n- [ ] Finish report';
      const onRevealApplied = vi.fn();
      const reveal = { ranges: [{ from: 21, to: 40 }] };
      const { rerender } = render(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={reveal}
          onRevealApplied={onRevealApplied}
        />
      );
      expect(onRevealApplied).toHaveBeenCalledTimes(1);

      rerender(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={reveal}
          onRevealApplied={onRevealApplied}
        />
      );

      expect(onRevealApplied).toHaveBeenCalledTimes(1);
    });

    it('applies again for a second, distinct request on an already-mounted editor (same note, a different target)', () => {
      const content = '- [ ] Buy groceries\n- [ ] Finish report';
      const onRevealApplied = vi.fn();
      const { container, rerender } = render(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={{ ranges: [{ from: 0, to: 19 }] }}
          onRevealApplied={onRevealApplied}
        />
      );
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
      expect(lineFor(view, 0).className).toContain('cm-reveal-line');

      rerender(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={{ ranges: [{ from: 21, to: 40 }] }}
          onRevealApplied={onRevealApplied}
        />
      );

      expect(lineFor(view, 21).className).toContain('cm-reveal-line');
      expect(lineFor(view, 0).className).not.toContain('cm-reveal-line');
      expect(onRevealApplied).toHaveBeenCalledTimes(2);
    });

    it('is inert when the prop is null/omitted', () => {
      const content = '- [ ] Buy groceries';
      const onRevealApplied = vi.fn();
      const { container } = render(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={null}
          onRevealApplied={onRevealApplied}
        />
      );
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      expect(lineFor(view, 0).className).not.toContain('cm-reveal-line');
      expect(onRevealApplied).not.toHaveBeenCalled();
    });

    // Tag collection "Open note": every occurrence of the clicked tag in
    // the note, highlighted at once.
    it('highlights every unique line for a multi-range request (e.g. several tag occurrences in one note)', () => {
      const content = 'one #design\ntwo\nthree #design\nfour';
      const { container } = render(
        <MarkdownEditor
          pageId="test-page"
          markdown={content}
          pendingReveal={{
            ranges: [
              { from: 4, to: 11 },
              { from: 18, to: 25 },
            ],
          }}
        />
      );
      const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

      expect(lineFor(view, 4).className).toContain('cm-reveal-line'); // "one #design"
      expect(lineFor(view, content.indexOf('two')).className).not.toContain('cm-reveal-line');
      expect(lineFor(view, 18).className).toContain('cm-reveal-line'); // "three #design"
      expect(lineFor(view, content.indexOf('four')).className).not.toContain('cm-reveal-line');
    });
  });
});

describe('MarkdownEditor: DOM sync from the markdown prop', () => {
  it('syncs the DOM to the markdown prop on initial render', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello" />);
    const editor = container.querySelector('[contenteditable]') as HTMLElement;

    expect(editor.textContent).toBe('Hello');
  });

  it('syncs an external markdown prop change into the DOM while unfocused', () => {
    const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown="Hello" />);
    const editor = container.querySelector('[contenteditable]') as HTMLElement;
    expect(document.activeElement).not.toBe(editor);

    rerender(<MarkdownEditor pageId="test-page" markdown="Changed externally" />);

    expect(editor.textContent).toBe('Changed externally');
  });

  it('syncs an external markdown prop change even while the editor has focus', () => {
    const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown="Hello" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    view.focus();
    expect(view.hasFocus).toBe(true);

    rerender(<MarkdownEditor pageId="test-page" markdown="Changed externally" />);

    expect(view.state.doc.toString()).toBe('Changed externally');
    expect(view.hasFocus).toBe(true);
  });

  it('an external change while focused keeps the selection mapped and the user\'s undo history intact', () => {
    const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown="one two" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    view.focus();
    // A real user edit (enters history), with the caret after it.
    view.dispatch({
      changes: { from: 7, insert: '!' },
      selection: { anchor: 8 },
      userEvent: 'input.type',
    });
    expect(undoDepth(view.state)).toBe(1);

    // Something else rewrites the start of the document (same length diff: text inserted before the caret).
    rerender(<MarkdownEditor pageId="test-page" markdown="PREFIX one two!" />);

    expect(view.state.doc.toString()).toBe('PREFIX one two!');
    // The caret followed the text it was after, not its numeric position.
    expect(view.state.selection.main.head).toBe('PREFIX one two!'.length);
    // The sync is not an undo step, and the user's own edit still is.
    expect(undoDepth(view.state)).toBe(1);
  });

  it('does not re-apply or re-report the editor\'s own typing when it round-trips through the prop', () => {
    const onEdit = vi.fn();
    const { container, rerender } = render(
      <MarkdownEditor pageId="test-page" markdown="abc" onEdit={onEdit} />
    );
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    view.focus();

    view.dispatch({ changes: { from: 3, insert: 'd' }, selection: { anchor: 4 }, userEvent: 'input.type' });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenLastCalledWith('abcd');

    // The host feeds the committed text back as the prop, as PageHost does through the session.
    rerender(<MarkdownEditor pageId="test-page" markdown="abcd" onEdit={onEdit} />);

    expect(view.state.doc.toString()).toBe('abcd');
    expect(view.state.selection.main.head).toBe(4);
    expect(undoDepth(view.state)).toBe(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('keeps syncing from the prop after focus leaves the editor', () => {
    const { container, rerender } = render(<MarkdownEditor pageId="test-page" markdown="Hello" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    view.focus();
    rerender(<MarkdownEditor pageId="test-page" markdown="While focused" />);
    expect(view.state.doc.toString()).toBe('While focused');

    view.contentDOM.blur();
    rerender(<MarkdownEditor pageId="test-page" markdown="Reconciled value" />);

    expect(view.state.doc.toString()).toBe('Reconciled value');
  });
});

describe('MarkdownEditor: initial cursor position', () => {
  it('places the cursor at the end of the document on open, not position 0', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello, world" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.selection.main.empty).toBe(true);
  });

  it('reflects the end-of-document cursor once focused via the imperative handle', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(<MarkdownEditor pageId="test-page" ref={ref} markdown="Hello, world" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    ref.current?.focus();

    expect(document.activeElement).toBe(view.contentDOM);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('does not fight a subsequent user selection — a later click/selection change is preserved', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello, world" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    view.dispatch({ selection: { anchor: 0 } });

    expect(view.state.selection.main.head).toBe(0);
  });
});

describe('MarkdownEditor: onEdit (per-keystroke commit)', () => {
  // CM6 owns its own model and does not read arbitrary DOM mutations via a
  // generic native 'input' event the way the previous contentEditable +
  // React onInput implementation did — confirmed empirically: mutating
  // .cm-content's textContent and firing a synthetic InputEvent (including
  // 'beforeinput' with inputType/data set) never reaches CM6's update
  // listener under jsdom. Driving a real transaction via view.dispatch is
  // CM6's actual, documented mechanism for state changes, and is exactly
  // what a genuine keystroke becomes internally regardless of how it was
  // produced — so these tests exercise that mechanism directly via
  // EditorView.findFromDOM, a public CM6 lookup API, rather than faking a
  // browser input event jsdom can't fully emulate for a CM6 editor.
  it('calls onEdit with the current content on every document-changing transaction', () => {
    const onEdit = vi.fn();
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello" onEdit={onEdit} />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    view.dispatch({ changes: { from: 5, insert: ', edited' } });

    expect(onEdit).toHaveBeenCalledWith('Hello, edited');
  });

  it('calls onEdit again for a second change, unconditionally (no local diffing)', () => {
    const onEdit = vi.fn();
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="" onEdit={onEdit} />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    view.dispatch({ changes: { from: 0, insert: 'H' } });
    view.dispatch({ changes: { from: 1, insert: 'e' } });

    expect(onEdit).toHaveBeenNthCalledWith(1, 'H');
    expect(onEdit).toHaveBeenNthCalledWith(2, 'He');
  });

  it('does not throw when onEdit is not provided', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    expect(() => view.dispatch({ changes: { from: 5, insert: '!' } })).not.toThrow();
  });
});

describe('MarkdownEditor: onFlush (blur — a payload-free save request)', () => {
  it('calls onFlush with no arguments on blur', () => {
    const onFlush = vi.fn();
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello" onFlush={onFlush} />);
    const editor = container.querySelector('[contenteditable]') as HTMLElement;

    fireEvent.blur(editor);

    expect(onFlush).toHaveBeenCalledWith();
    expect(onFlush).toHaveBeenCalledTimes(1);
  });

  it('does not call onEdit on blur — blur is a persistence event only, never a mutation event', () => {
    const onEdit = vi.fn();
    const onFlush = vi.fn();
    const { container } = render(
      <MarkdownEditor pageId="test-page" markdown="Hello" onEdit={onEdit} onFlush={onFlush} />
    );
    const editor = container.querySelector('[contenteditable]') as HTMLElement;

    editor.textContent = 'Edited';
    fireEvent.blur(editor);

    expect(onEdit).not.toHaveBeenCalled();
    expect(onFlush).toHaveBeenCalledTimes(1);
  });

  it('does not throw when onFlush is not provided', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="Hello" />);
    const editor = container.querySelector('[contenteditable]') as HTMLElement;

    expect(() => fireEvent.blur(editor)).not.toThrow();
  });
});

describe('MarkdownEditor: resolveWikiLink (§5 boundary, §6 decoration wiring)', () => {
  it('renders without throwing when resolveWikiLink is provided', () => {
    const resolveWikiLink = vi.fn(() => ({
      status: 'resolved' as const, pageId: 'page-1' as const, icon: 'note' as const, emoji: null,
      displayLabel: 'x',
      activate: vi.fn(),
    }));

    expect(() =>
      render(<MarkdownEditor pageId="test-page" markdown="[[Page]]" resolveWikiLink={resolveWikiLink} />)
    ).not.toThrow();
  });

  it('renders without throwing when resolveWikiLink is not provided, even with WikiLink syntax present', () => {
    expect(() => render(<MarkdownEditor pageId="test-page" markdown="[[Page]]" />)).not.toThrow();
  });

  it('calls resolveWikiLink for a WikiLink present in the initial markdown (§6 — decoration layer now consumes it)', () => {
    // Surrounded by leading and trailing text deliberately: the editor's
    // own mount selection lands a zero-width caret at doc.length (end of
    // document — see createEditorView.ts), which the engagement rule
    // ("selection strictly within the node's range, including exactly at
    // either boundary") correctly treats as engaged if the WikiLink itself
    // ends at doc.length — the resolver is never called for an engaged
    // node, since engaged tokens render as plain text. Trailing (and
    // leading) text keeps the mount caret away from both of the
    // WikiLink's boundaries, so this test stays about resolver wiring,
    // not that (real, separately-tested) boundary behavior.
    const resolveWikiLink = vi.fn(() => ({
      status: 'resolved' as const, pageId: 'page-1' as const, icon: 'note' as const, emoji: null,
      displayLabel: 'x',
      activate: vi.fn(),
    }));
    render(<MarkdownEditor pageId="test-page" markdown="See [[Page]] here" resolveWikiLink={resolveWikiLink} />);

    expect(resolveWikiLink).toHaveBeenCalledWith('Page', null);
  });

  // Decoration correctness beyond this thin integration check — resolved
  // vs. fallback display labels, engaged/at-rest transitions, atomicRanges
  // — is covered in codemirror/wikilink/wikiLinkDecorations.test.ts, not
  // duplicated here.
});

describe('MarkdownEditor: no duplicate same-class decoration wrapping (same-range regression guard)', () => {
  // Regression guard for a real, previously-confirmed failure mode: two
  // independently-registered decoration sources targeting the same syntax
  // node range produce nested duplicate wrappers instead of one correctly
  // composed element — confirmed once already for headings (see
  // docs/decisions/editor-decision-log.md's "Heading content classing
  // moved into the shared decoration source"), where two sources each
  // emitting `tok-heading1` on the same range rendered as
  // `<span class="tok-heading1"><span class="tok-heading1">...`.
  //
  // This exercises the actual production extension set assembled in
  // MarkdownEditor.tsx (not an isolated single-extension harness), so it
  // fails if *any* future change to that wiring — re-enabling a currently
  // commented-out extension, or adding a new one — reintroduces a second
  // independent source classing one of these six ranges, regardless of
  // that source's name. Each construct is padded with leading/trailing
  // text so the default end-of-document mount caret (see
  // createEditorView.ts) never lands inside it and renders it engaged
  // (raw source, no classing at all) instead of at rest.
  //
  // The assertion is deliberately about the *observable DOM contract* —
  // a class must not wrap another element carrying that same class — not
  // about which extension produced it.
  function expectNoSelfNestedClass(view: EditorView, className: string) {
    const matches = view.dom.querySelectorAll(`.${className}`);
    expect(matches.length).toBeGreaterThan(0);
    matches.forEach((el) => {
      expect(el.querySelector(`.${className}`)).toBeNull();
    });
  }

  it('Emphasis (*text*): tok-emphasis does not wrap another tok-emphasis', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="before *italic* after" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expectNoSelfNestedClass(view, 'tok-emphasis');
  });

  it('StrongEmphasis (**text**): tok-strong does not wrap another tok-strong', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="before **bold** after" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expectNoSelfNestedClass(view, 'tok-strong');
  });

  it('Strikethrough (~~text~~): tok-strike does not wrap another tok-strike', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="before ~~struck~~ after" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expectNoSelfNestedClass(view, 'tok-strike');
  });

  it('InlineCode (`text`): tok-code does not wrap another tok-code', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="before `code` after" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expectNoSelfNestedClass(view, 'tok-code');
  });

  it('Highlight (==text==): tok-highlight does not wrap another tok-highlight', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown="before ==marked== after" />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expectNoSelfNestedClass(view, 'tok-highlight');
  });

  it('ATX heading (# text): tok-heading1 does not wrap another tok-heading1', () => {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown={'# Heading\n\nafter'} />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;
    expectNoSelfNestedClass(view, 'tok-heading1');
  });
});

/**
 * End-to-end coverage for the image-click-opens-overlay correction,
 * through the real component (not an isolated CM6-only harness) — proves
 * `imageLivePreview.ts`'s injected callback is actually wired to
 * `ImageOverlay` here, in `MarkdownEditor.tsx` itself, not just that the
 * callback fires in isolation (already covered by
 * `codemirror/image/imageLivePreview.test.ts`). `ImageOverlay`/`Overlay`
 * portal into `document.body`, not `container` — queries below
 * deliberately use `document.body`, matching how `Overlay.test.tsx`/
 * `Dialog.test.tsx` already query their own portaled content.
 */
/**
 * The rendered `<ImageOverlay>`/Escape-to-close behavior itself now lives
 * entirely at `AppLayout` (the single shared owner every entry point opens
 * through — see resourceOverlay.ts and MarkdownEditor.types.ts's own
 * `onOpenImageOverlay` doc comment); Sidebar.test.tsx's own suite already
 * covers that end-to-end through the real `AppLayout` tree, Escape-closing
 * included. What's specific to *this* entry point, and therefore what
 * belongs here, is the wiring between ImageWidget's click and the
 * `onOpenImageOverlay` callback this editor is handed — asserting the
 * callback fires with the right `ImageOverlayImage`, not that some DOM
 * overlay appears (this component no longer renders one).
 */
describe('MarkdownEditor: image overlay', () => {
  const IMAGE_MD = '![Mountain view](https://example.com/mountain.jpg)';

  it('clicking the rendered image calls onOpenImageOverlay with the same url/alt', () => {
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );
    const imageButton = document.querySelector('button.cm-image-button') as HTMLButtonElement;
    expect(imageButton).not.toBeNull();

    expect(onOpenImageOverlay).not.toHaveBeenCalled();

    fireEvent.mouseDown(imageButton);
    fireEvent.click(imageButton);

    expect(onOpenImageOverlay).toHaveBeenCalledTimes(1);
    const [image] = onOpenImageOverlay.mock.calls[0]!;
    expect(image.url).toBe('https://example.com/mountain.jpg');
    expect(image.alt).toBe('Mountain view');
  });

  it('keyboard activation (Enter/Space, as native <button> semantics produce) calls onOpenImageOverlay end-to-end', () => {
    // jsdom doesn't synthesize a `click` from a raw Enter/Space keydown on
    // a real <button> (verified directly against this project's own
    // jsdom/vitest setup — see imageLivePreview.test.ts's "Image
    // accessibility" describe block for the full explanation) — this
    // exercises what that native activation actually produces (a `click`
    // event) through the real component tree, confirming the callback
    // wiring all the way from ImageWidget through MarkdownEditor to
    // onOpenImageOverlay — not just that CM6-level click handling is
    // correct in isolation.
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );
    const imageButton = document.querySelector('button.cm-image-button') as HTMLButtonElement;
    imageButton.focus();

    fireEvent.click(imageButton);

    expect(onOpenImageOverlay).toHaveBeenCalledTimes(1);
    expect(onOpenImageOverlay.mock.calls[0]![0].url).toBe('https://example.com/mountain.jpg');
  });

  it('clicking the size or edit control does not call onOpenImageOverlay', () => {
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );
    const sizeButton = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;

    fireEvent.mouseDown(sizeButton);
    fireEvent.click(sizeButton);

    expect(onOpenImageOverlay).not.toHaveBeenCalled();

    const editItem = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Edit source')!;
    expect(editItem).toBeDefined();
    fireEvent.click(editItem);

    expect(onOpenImageOverlay).not.toHaveBeenCalled();
  });
});

describe('MarkdownEditor: image overlay — resolveImageResource / More Actions', () => {
  const IMAGE_MD = '![Mountain view](https://example.com/mountain.jpg)';

  function clickImage() {
    const imageButton = document.querySelector('button.cm-image-button') as HTMLButtonElement;
    fireEvent.mouseDown(imageButton);
    fireEvent.click(imageButton);
  }

  it('calls resolveImageResource with the image url (no copyUrl for a standard image) when the overlay opens', () => {
    const resolveImageResource = vi.fn(() => undefined);
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        resolveImageResource={resolveImageResource}
      />
    );

    clickImage();

    expect(resolveImageResource).toHaveBeenCalledWith('https://example.com/mountain.jpg');
  });

  it('passes the resolved resourceId to onOpenImageOverlay when resolveImageResource resolves a resource — the gate ImageOverlay\'s own More Actions control reads', () => {
    const resolveImageResource = vi.fn(() => ({ resourceId: 'resource-1' }));
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        resolveImageResource={resolveImageResource}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );

    clickImage();

    expect(onOpenImageOverlay.mock.calls[0]![0].resourceId).toBe('resource-1');
  });

  it('omits resourceId when resolveImageResource is absent (default, every existing call site unaffected)', () => {
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );

    clickImage();

    expect(onOpenImageOverlay.mock.calls[0]![0].resourceId).toBeUndefined();
  });

  it('passes an onSetCoverImage option that forwards the current reference supplied by the overlay', () => {
    const onSetCoverImage = vi.fn();
    const resolveImageResource = vi.fn(() => ({ resourceId: 'resource-1' }));
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${IMAGE_MD}`}
        resolveImageResource={resolveImageResource}
        onSetCoverImage={onSetCoverImage}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );

    clickImage();
    const [, options] = onOpenImageOverlay.mock.calls[0]!;
    options.onSetCoverImage('Assets/current-image.jpg');

    expect(onSetCoverImage).toHaveBeenCalledWith('Assets/current-image.jpg');
  });

  it('standard Markdown image, local Vault path: resolveImageResource receives the raw Markdown path (copyUrl), not the resolved file URL — the ImageOverlay More Actions gate works identically to an embed', () => {
    const LOCAL_MD = '![Alt name](Assets/image.jpg)';
    const resolveImageResource = vi.fn(() => ({ resourceId: 'resource-1' }));
    const resolveImageSrc = vi.fn((path: string) =>
      path === 'Assets/image.jpg'
        ? { status: 'resolved' as const, url: 'app://vault/Assets/image.jpg', copyUrl: 'Assets/image.jpg' }
        : { status: 'unresolved' as const }
    );
    const onOpenImageOverlay = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${LOCAL_MD}`}
        resolveImageSrc={resolveImageSrc}
        resolveImageResource={resolveImageResource}
        onOpenImageOverlay={onOpenImageOverlay}
      />
    );

    const imageButton = document.querySelector('button.cm-image-button') as HTMLButtonElement;
    fireEvent.mouseDown(imageButton);
    fireEvent.click(imageButton);

    // The click handler receives (url, alt, copyUrl) — resolveImageResource
    // must be asked about `copyUrl ?? url`, i.e. the raw vault-relative
    // path, never the resolved app:// URL (MarkdownEditor.tsx's own
    // onImageClickRef doc comment).
    expect(resolveImageResource).toHaveBeenCalledWith('Assets/image.jpg');
    const [image] = onOpenImageOverlay.mock.calls[0]!;
    expect(image.resourceId).toBe('resource-1');
    expect(image.url).toBe('app://vault/Assets/image.jpg');
  });
});

/**
 * 2026-09-02 UX baseline, item 9: "Set as cover image" is a capability-
 * gated menu entry point into whatever single cover-writing owner the app
 * layer supplies (`PageHost.tsx`'s existing `PageOperations.updateMetadata`
 * closure in the real app) — this editor never persists anything itself,
 * so what's verified here is exactly the wiring: the prop's presence gates
 * the menu item, and selecting it forwards the image's own URL unchanged.
 */
describe('MarkdownEditor: image options menu — Set as cover image', () => {
  const IMAGE_MD = '![Mountain view](https://example.com/mountain.jpg)';

  function openSizeMenu() {
    const sizeButton = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;
    fireEvent.mouseDown(sizeButton);
    fireEvent.click(sizeButton);
  }

  function findMenuItem(label: string): HTMLElement | null {
    return Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (el) => el.querySelector('.entry__content')?.textContent === label
    ) ?? null;
  }

  it.each(['button', 'pointer'] as const)('returns from a %s menu action without requesting a document scroll', async trigger => {
    const onCopyImage = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={'Before\n\n' + IMAGE_MD + '\n\nAfter'} onCopyImage={onCopyImage} />);
    const image = document.querySelector<HTMLElement>('.cm-image-container')!;
    const view = EditorView.findFromDOM(image.closest<HTMLElement>('.cm-editor')!)!;
    if (trigger === 'button') openSizeMenu();
    else fireEvent.contextMenu(image, { clientX: 72, clientY: 84 });
    const selection = view.state.selection;
    const source = view.state.doc.toString();
    const history = undoDepth(view.state);
    const dispatch = vi.spyOn(view, 'dispatch');
    try {
      fireEvent.click(findMenuItem('Copy image')!);
      await Promise.resolve();
      expect(onCopyImage).toHaveBeenCalledTimes(1);
      expect(view.state.doc.toString()).toBe(source);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(undoDepth(view.state)).toBe(history);
      expect(document.querySelector('.menu')).toBeNull();
      // Right-click already owns a semantic block selection. Preserve its
      // scoped focus recovery, but a button menu must not restore old text focus.
      if (trigger === 'pointer') {
        expect(inSemanticBlockMode(view.state)).toBe(true);
        expect(document.activeElement).toBe(view.contentDOM);
      } else expect(document.activeElement).not.toBe(view.contentDOM);
      // The real root's transaction path, not a simulated viewport.
      // Neither path may dispatch a document/selection reveal.
      expect(dispatch.mock.calls.flat().some(arg =>
        'scrollIntoView' in arg && arg.scrollIntoView === true)).toBe(false);
    } finally { dispatch.mockRestore(); }
  });

  it('does not request a reveal on first Edit source after reopening or on subsequent Escape', async () => {
    const markdown = 'Before\n\n' + IMAGE_MD + '\n\nAfter';
    const first = render(<MarkdownEditor pageId="source-reopen-scroll" markdown={markdown} />);
    const original = EditorView.findFromDOM(first.container.querySelector<HTMLElement>('.cm-editor')!)!;
    original.dispatch({ selection: { anchor: 2 } });
    first.unmount();
    const reopened = render(<MarkdownEditor pageId="source-reopen-scroll" markdown={markdown} />);
    const view = EditorView.findFromDOM(reopened.container.querySelector<HTMLElement>('.cm-editor')!)!;
    expect(view.state.selection.main.head).toBe(2);
    expect(view.state.facet(EditorView.scrollHandler)).not.toHaveLength(0);
    const from = markdown.indexOf(IMAGE_MD), to = from + IMAGE_MD.length;
    const depth = undoDepth(view.state);
    const dispatch = vi.spyOn(view, 'dispatch');
    try {
      openSizeMenu();
      fireEvent.click(findMenuItem('Edit source')!);
      await Promise.resolve();
      expect(getImageUiState(view.state, from, to).revealed).toBe(true);
      expect(view.state.selection.main.head).toBe(to);
      expect(document.activeElement).toBe(view.contentDOM);
      fireEvent.keyDown(view.contentDOM, { key: 'Escape' });
      await Promise.resolve();
      expect(getImageUiState(view.state, from, to).revealed).toBe(false);
      expect(view.state.doc.toString()).toBe(markdown);
      expect(undoDepth(view.state)).toBe(depth);
      expect(document.activeElement).not.toBe(view.contentDOM);
      expect(dispatch.mock.calls.flat().some(arg => 'scrollIntoView' in arg && arg.scrollIntoView === true)).toBe(false);
    } finally { dispatch.mockRestore(); }
  });

  it.each(['button', 'pointer', 'panel'] as const)('Escape from the %s image menu dismisses without selecting or focusing the editor', async trigger => {
    render(<MarkdownEditor pageId="escape-image-menu" markdown={'Before\n\n' + IMAGE_MD + '\n\nAfter'} />);
    const image = document.querySelector<HTMLElement>('.cm-image-container')!;
    const view = EditorView.findFromDOM(image.closest<HTMLElement>('.cm-editor')!)!;
    const source = view.state.doc.toString();
    const history = undoDepth(view.state);
    if (trigger === 'pointer') fireEvent.contextMenu(image, { clientX: 72, clientY: 84 });
    else openSizeMenu();
    if (trigger === 'panel') fireEvent.click(findMenuItem('Size')!);
    const dispatch = vi.spyOn(view, 'dispatch');
    try {
      fireEvent.keyDown(document.querySelector('[role="menu"]')!, { key: 'Escape' });
      await Promise.resolve();
      if (trigger === 'panel') {
        // An explicit replacement panel returns one step before closing.
        expect(findMenuItem('Size')).not.toBeNull();
        expect(view.state.doc.toString()).toBe(source);
        expect(undoDepth(view.state)).toBe(history);
        expect(inSemanticBlockMode(view.state)).toBe(false);
        expect(document.activeElement).not.toBe(view.contentDOM);
        fireEvent.keyDown(document.querySelector('[role="menu"]')!, { key: 'Escape' });
        await Promise.resolve();
      }
      expect(document.querySelector('[role="menu"]')).toBeNull();
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(document.activeElement).not.toBe(view.contentDOM);
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(history);
      expect(dispatch.mock.calls.flat().some(arg => 'scrollIntoView' in arg && arg.scrollIntoView === true)).toBe(false);
    } finally { dispatch.mockRestore(); }
  });

  it('returns a keyboard-invoked image menu to its button rather than the document selection', async () => {
    render(<MarkdownEditor pageId="keyboard-escape-image-menu" markdown={'Before\n\n' + IMAGE_MD + '\n\nAfter'} />);
    const trigger = document.querySelector<HTMLButtonElement>('.cm-media-control[aria-label="More actions"]')!;
    const view = EditorView.findFromDOM(trigger.closest<HTMLElement>('.cm-editor')!)!;
    trigger.focus({ preventScroll: true });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu).not.toBeNull();
    fireEvent.keyDown(menu, { key: 'Escape' });
    await Promise.resolve();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('revokes locked media controls and dispatch without remounting the image', () => {
    const copy = vi.fn();
    let allowed = true;
    const grant = () => allowed;
    const props = { pageId: 'locked-media', markdown: IMAGE_MD, readOnly: true, canAccessLockedMedia: grant, onCopyImage: copy };
    const { rerender } = render(<MarkdownEditor {...props} presentationRevision={1} />);
    const card = document.querySelector<HTMLElement>('.cm-image-container')!;
    const controls = card.querySelector<HTMLElement>('.cm-media-controls')!;
    const button = controls.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!;
    expect(controls.dataset.lockedMediaMenu).toBe('true');
    fireEvent.click(button);
    const item = findMenuItem('Copy image')!;
    expect(item).not.toBeNull();
    // Live authority can disappear before React's next render.
    allowed = false;
    fireEvent.click(item);
    expect(copy).not.toHaveBeenCalled();
    rerender(<MarkdownEditor {...props} presentationRevision={2} />);
    expect(document.querySelector('.cm-image-container')).toBe(card);
    expect(controls.dataset.lockedMediaMenu).toBe('false');
    fireEvent.click(button);
    fireEvent.contextMenu(card, { clientX: 72, clientY: 84 });
    expect(findMenuItem('Copy image')).toBeNull();
    allowed = true;
    rerender(<MarkdownEditor {...props} presentationRevision={3} />);
    expect(document.querySelector('.cm-image-container')).toBe(card);
    expect(controls.dataset.lockedMediaMenu).toBe('true');
    fireEvent.click(button);
    fireEvent.click(findMenuItem('Copy image')!);
    expect(copy).toHaveBeenCalledTimes(1);
  });

  it('right-click opens the same image actions and Remove edits the selected occurrence', () => {
    const onEdit = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={'Before\n\n' + IMAGE_MD + '\n\nAfter'} onEdit={onEdit} />);
    openSizeMenu();
    const labels = () => Array.from(document.querySelectorAll('[role="menuitem"]')).map(el => el.textContent);
    const expected = labels();
    fireEvent.keyDown(document, { key: 'Escape' });
    const image = document.querySelector<HTMLElement>('.cm-image-container')!;
    fireEvent.contextMenu(image, { clientX: 90, clientY: 120 });
    expect(labels()).toEqual(expected);
    const view = EditorView.findFromDOM(image.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    fireEvent.click(findMenuItem('Remove')!);
    // Canonical selected-block removal keeps both intentional blank units.
    expect(onEdit).toHaveBeenCalledWith('Before\n\n\nAfter');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n' + IMAGE_MD + '\n\nAfter');
  });

  it('regression: opening the menu never detaches/recreates its own anchor button', () => {
    // Guards the exact bug this mechanism previously had: routing the
    // menu's open/closed state through CM6's imageUiState (diffed by
    // ImageWidget.eq()) made opening the menu recreate the widget's DOM,
    // detaching the very button Overlay was anchored to — the menu then
    // rendered at the viewport's top-left corner instead of near the
    // image. `setImageMenuButtonOpen` (MarkdownEditor.tsx) fixes this by
    // mutating the existing button/container directly; this test asserts
    // that mutation, not a swap, is what happens.
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} />);
    const buttonBeforeOpen = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;

    openSizeMenu();

    const buttonAfterOpen = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;
    expect(buttonAfterOpen).toBe(buttonBeforeOpen);
    expect(buttonAfterOpen.isConnected).toBe(true);
    expect(buttonAfterOpen.getAttribute('aria-expanded')).toBe('true');
    expect(buttonAfterOpen.classList.contains('cm-media-control--active')).toBe(true);
    expect(
      buttonAfterOpen.closest('.cm-image-container')?.getAttribute('data-menu-open')
    ).toBe('true');
  });

  it('closing the menu clears the button/container open state without touching their identity', () => {
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} />);
    openSizeMenu();
    const button = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.querySelector('.cm-media-control[aria-label="More actions"]')).toBe(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.classList.contains('cm-media-control--active')).toBe(false);
    expect(button.closest('.cm-image-container')?.getAttribute('data-menu-open')).toBe('false');
  });

  it('omits the menu item when onSetCoverImage is not supplied', () => {
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} />);
    openSizeMenu();

    expect(findMenuItem('Set as cover image')).toBeNull();
  });

  it('selecting it forwards the image URL to onSetCoverImage and closes the menu', () => {
    const onSetCoverImage = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} onSetCoverImage={onSetCoverImage} />);
    openSizeMenu();

    const item = findMenuItem('Set as cover image');
    expect(item).not.toBeNull();
    fireEvent.click(item!);

    expect(onSetCoverImage).toHaveBeenCalledWith('https://example.com/mountain.jpg');
    expect(findMenuItem('Set as cover image')).toBeNull();
  });

  it('Remove is labelled "Remove" (not "Delete") and only edits this note\'s own Markdown', () => {
    const onEdit = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={`Before\n\n${IMAGE_MD}\n\nAfter`} onEdit={onEdit} />);
    openSizeMenu();

    expect(findMenuItem('Delete')).toBeNull();
    const item = findMenuItem('Remove');
    expect(item).not.toBeNull();
    fireEvent.click(item!);

    expect(onEdit).toHaveBeenCalledWith('Before\n\nAfter');
  });

  it('uses only More actions for working images', () => {
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} />);

    const controls = document.querySelector('.cm-media-controls')!;
    const buttonLabels = Array.from(controls.querySelectorAll('button')).map((button) =>
      button.getAttribute('aria-label')
    );
    expect(buttonLabels).toEqual(['More actions']);
  });

  it('Download is always present, unlike the capability-gated Set as cover image', () => {
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} />);
    openSizeMenu();
    expect(findMenuItem('Download')).not.toBeNull();
  });

  it.each(['button', 'pointer'])('reveals a local image in Finder via %s using its resource identity', trigger => {
    const onRevealResourceInFinder = vi.fn();
    const resolveImageResource = (reference: string) => reference === 'Assets/image.jpg' ? { resourceId: 'image-id' } : undefined;
    render(<MarkdownEditor pageId="test-page" markdown="![[Assets/image.jpg]]"
      resolveEmbedImage={() => ({ status: 'image', url: 'app://vault/Assets/image.jpg', alt: 'image', copyUrl: 'Assets/image.jpg' })}
      resolveImageResource={resolveImageResource} onRevealResourceInFinder={onRevealResourceInFinder} />);
    if (trigger === 'button') openSizeMenu();
    else fireEvent.contextMenu(document.querySelector('.cm-image-container')!, { clientX: 72, clientY: 84 });
    const item = findMenuItem('Reveal in Finder');
    expect(item).not.toBeNull();
    fireEvent.click(item!);
    expect(onRevealResourceInFinder).toHaveBeenCalledWith('image-id');
  });

  it.each([true, false])('gates the shared local image Reveal in Clutter action by reachability (%s)', canReveal => {
    const onRevealInClutter = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown="![[Assets/image.jpg]]"
      resolveEmbedImage={() => ({ status: 'image', url: 'app://vault/Assets/image.jpg', alt: 'image', copyUrl: 'Assets/image.jpg' })}
      resolveImageResource={() => ({ resourceId: 'image-id' })}
      canRevealInClutter={() => canReveal} onRevealInClutter={onRevealInClutter} />);
    openSizeMenu();
    const item = findMenuItem('Reveal in Clutter');
    if (canReveal) {
      expect(item).not.toBeNull();
      fireEvent.click(item!);
      expect(onRevealInClutter).toHaveBeenCalledWith({ kind: 'resource', id: 'image-id' });
    } else {
      expect(item).toBeNull();
      expect(onRevealInClutter).not.toHaveBeenCalled();
    }
  });

  it('omits Reveal in Finder for a URL without a local resource', () => {
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} resolveImageResource={() => undefined}
      onRevealResourceInFinder={vi.fn()} />);
    openSizeMenu();
    expect(findMenuItem('Reveal in Finder')).toBeNull();
  });

  it('omits Copy image without an image clipboard capability', () => {
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} />);
    openSizeMenu();
    expect(findMenuItem('Copy image')).toBeNull();
    expect(findMenuItem('Copy URL')).not.toBeNull();
  });

  it.each([
    ['local', 'button'], ['local', 'pointer'], ['remote', 'button'], ['remote', 'pointer'],
  ] as const)('copies the %s image reference from the %s menu with accurate wording', async (kind, trigger) => {
    const local = kind === 'local';
    const reference = local ? 'Assets/image.jpg' : 'https://example.com/mountain.jpg';
    const markdown = local ? '![[Assets/image.jpg]]' : IMAGE_MD;
    const writeText = vi.fn(async (_text: string) => {});
    const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<MarkdownEditor pageId="test-page" markdown={markdown}
        resolveEmbedImage={() => ({ status: 'image', url: 'app://vault/Assets/image.jpg', alt: 'image', copyUrl: 'Assets/image.jpg' })} />);
      if (trigger === 'button') openSizeMenu();
      else fireEvent.contextMenu(document.querySelector('.cm-image-container')!, { clientX: 72, clientY: 84 });
      const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
      const depth = undoDepth(view.state);
      const item = findMenuItem(local ? 'Copy path' : 'Copy URL');
      expect(item).not.toBeNull();
      expect(findMenuItem(local ? 'Copy URL' : 'Copy path')).toBeNull();
      expect(findMenuItem('Copy link')).toBeNull();
      fireEvent.click(item!);
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith(reference);
      expect(view.state.doc.toString()).toBe(markdown);
      expect(undoDepth(view.state)).toBe(depth);
    } finally {
      if (previousClipboard) Object.defineProperty(navigator, 'clipboard', previousClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('refuses Copy image from a stale occurrence after the source is replaced', () => {
    const onCopyImage = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} onCopyImage={onCopyImage} />);
    openSizeMenu();
    const copy = findMenuItem('Copy image')!;
    expect(copy).not.toBeNull();
    const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Replacement' } });
    fireEvent.click(copy);
    expect(onCopyImage).not.toHaveBeenCalled();
  });

  it.each([
    ['button', 'Set as cover image'], ['pointer', 'Set as cover image'],
    ['button', 'Save to vault'], ['pointer', 'Save to vault'],
  ] as const)('refuses stale %s image menu action %s', (trigger, label) => {
    const onSetCoverImage = vi.fn();
    const onSaveImageToVault = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD}
      onSetCoverImage={onSetCoverImage} onSaveImageToVault={onSaveImageToVault} />);
    const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
    if (trigger === 'button') openSizeMenu();
    else fireEvent.contextMenu(document.querySelector('.cm-image-container')!, { clientX: 72, clientY: 84 });
    const item = findMenuItem(label)!;
    expect(item).not.toBeNull();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Replacement' } });
    fireEvent.click(item);
    expect(onSetCoverImage).not.toHaveBeenCalled();
    expect(onSaveImageToVault).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe('Replacement');
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it('selecting Download forwards the image URL to onDownloadImage and closes the menu', () => {
    const onDownloadImage = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={IMAGE_MD} onDownloadImage={onDownloadImage} />);
    openSizeMenu();
    const item = findMenuItem('Download');
    expect(item).not.toBeNull();
    fireEvent.click(item!);

    expect(onDownloadImage).toHaveBeenCalledWith('https://example.com/mountain.jpg');
    expect(findMenuItem('Download')).toBeNull();
  });

  it('a local Resource embed forwards its vault-relative copyUrl, not the resolved file URL — same rule as Set as cover image', () => {
    const LOCAL_MD = '![Alt name](Assets/image.jpg)';
    const onDownloadImage = vi.fn();
    const resolveImageSrc = vi.fn((path: string) =>
      path === 'Assets/image.jpg'
        ? { status: 'resolved' as const, url: 'app://vault/Assets/image.jpg', copyUrl: 'Assets/image.jpg' }
        : { status: 'unresolved' as const }
    );
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`See: ${LOCAL_MD}`}
        resolveImageSrc={resolveImageSrc}
        onDownloadImage={onDownloadImage}
      />
    );
    openSizeMenu();
    fireEvent.click(findMenuItem('Download')!);

    expect(onDownloadImage).toHaveBeenCalledWith('Assets/image.jpg');
  });
});

/**
 * Regression coverage for a real crash: `RangeError: Position N is out
 * of range for changeset of length M`, thrown from `imageUiStateField`'s
 * `update()` (`value.map(tr.changes)`) on the transaction *after* a
 * Fit/Fill mode toggle. Root cause: `handleSelectImageDisplayMode`
 * (MarkdownEditor.tsx) dispatched `setImageUiState`'s `pos`/`to` using
 * `imageMenu.pos`/`imageMenu.to` — positions resolved against `view.state`
 * *before* the dispatch — directly, in the same transaction as `changes`
 * that rewrite the image's own `|width,alignment,mode` pipe segment.
 * `imageUiStateField.update()` inserts an effect's `pos`/`to` straight
 * into `next` (already `value.map(tr.changes)` — *post*-change
 * coordinates) with no mapping of its own, so a pre-change `to` silently
 * corrupted the stored `RangeSet` entry whenever the rewrite changed the
 * segment's length (near-guaranteed: `fit`/`fill` differ in character
 * count, and adding/removing the segment is a bigger delta) — not
 * throwing immediately, but on the *next* transaction that maps the
 * field's `RangeSet`, once the stale position fell outside that later
 * changeset's own recorded length. Fixed by mapping `imageMenu.pos`/
 * `imageMenu.to` through `view.state.changes(changes)` before building
 * the effect, so both positions land in the same post-change coordinate
 * space the field's own `update()` already assumes.
 */
describe('MarkdownEditor: Fit/Fill toggle never corrupts imageUiState position mapping', () => {
  function openSizeMenu() {
    const sizeButton = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;
    fireEvent.mouseDown(sizeButton);
    fireEvent.click(sizeButton);
  }

  function findMenuItem(label: string): HTMLElement | null {
    return Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (el) => el.querySelector('.entry__content')?.textContent === label
    ) ?? null;
  }

  /** Reopens the size menu (it closes on every selection) and clicks the given mode's item — the exact click sequence `handleSelectImageDisplayMode` fires from. */
  function selectMode(label: 'Fit' | 'Fill'): void {
    openSizeMenu();
    fireEvent.click(findMenuItem('Size')!);
    const item = findMenuItem(label);
    if (!item) {
      throw new Error(`menu item not found: ${label}`);
    }
    fireEvent.click(item);
  }

  function getContainer(): HTMLElement {
    const container = document.querySelector<HTMLElement>('.cm-image-container');
    if (!container) throw new Error('image container not found');
    return container;
  }

  // Deliberately no trailing content *after* the image in most fixtures
  // below (only leading text, so the image is not at position 0) — this
  // is exactly the shape that reproduces the crash reliably rather than
  // "intermittently." A stale pre-change `to` stored by a *shrinking*
  // toggle only exceeds the document's real length once mapped through a
  // later transaction if there isn't enough trailing content past the
  // image to absorb the discrepancy; with generous trailing text (e.g. a
  // full paragraph after the image), the same underlying bug silently
  // stores a *wrong* position without ever exceeding bounds, so it never
  // throws — which is the actual reason this bug reads as "intermittent"
  // rather than "always." Confirmed directly: a scratch repro with a
  // trailing paragraph never threw across repeated toggles; removing the
  // trailing paragraph reproduced `RangeError: Position 59 is out of
  // range for changeset of length 55` on the very next transaction after
  // exactly one grow-then-shrink pair, matching the reported shape
  // ("Position 209... length 207") precisely.
  it('URL image, not at position 0, nothing after it: Fit → Fill → Fit → Fill never throws, and every step persists the correct mode', () => {
    const { container: root } = render(
      <MarkdownEditor
        pageId="test-page"
        markdown={'Some text before.\n\n![Mountain view](https://example.com/mountain.jpg)'}
      />
    );
    const view = EditorView.findFromDOM(root as unknown as HTMLElement)!;

    for (const label of ['Fit', 'Fill', 'Fit', 'Fill'] as const) {
      expect(() => selectMode(label)).not.toThrow();

      const token = label.toLowerCase();
      if (token === 'fill') {
        // Fill is the default mode — a default-only change removes the
        // pipe segment entirely (`serializeImagePresentationTokens`), so
        // "fill" itself never appears literally in the Markdown.
        expect(view.state.doc.toString()).not.toContain('|fit');
        expect(view.state.doc.toString()).not.toContain('|fill');
      } else {
        expect(view.state.doc.toString()).toContain(`|${token}`);
      }
      expect(view.state.doc.toString()).toContain('Some text before.');
      expect(getContainer().classList.contains(`cm-image-container--${token}`)).toBe(true);
      expect(getContainer().classList.contains('cm-invalid-embed')).toBe(false);
    }
  });

  it('URL image, WITH generous trailing content: Fit → Fill → Fit → Fill still never throws (the same fix covers both shapes, not just the reliably-reproducing one)', () => {
    const { container: root } = render(
      <MarkdownEditor
        pageId="test-page"
        markdown={'Some text before.\n\n![Mountain view](https://example.com/mountain.jpg)\n\nSome text after.'}
      />
    );
    const view = EditorView.findFromDOM(root as unknown as HTMLElement)!;

    for (const label of ['Fit', 'Fill', 'Fit', 'Fill'] as const) {
      expect(() => selectMode(label)).not.toThrow();
      expect(view.state.doc.toString()).toContain('Some text before.');
      expect(view.state.doc.toString()).toContain('Some text after.');
    }
  });

  it('URL image: alignment survives repeated Fit/Fill toggles; width is kept going to Fit and returns to full going to Fill', () => {
    const { container: root } = render(
      <MarkdownEditor
        pageId="test-page"
        markdown={'Prefix text.\n\n![Photo|320,center](https://example.com/a.jpg)'}
      />
    );
    const view = EditorView.findFromDOM(root as unknown as HTMLElement)!;

    selectMode('Fit');
    expect(view.state.doc.toString()).toContain('320,center,fit');
    selectMode('Fill');
    expect(view.state.doc.toString()).toContain('![Photo|center](');
    expect(view.state.doc.toString()).not.toContain('320');
    expect(view.state.doc.toString()).not.toContain('fit');
    selectMode('Fit');
    expect(view.state.doc.toString()).toContain('![Photo|center,fit](');
  });

  describe('the height carries across Fit ↔ Fill', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const naturalWidth = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth');
    const naturalHeight = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalHeight');

    /** jsdom has no layout: report the image box as `width` x `height`, as it would be on screen. */
    function stubBox(width: number, height: number) {
      HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
        const isImageBox = this.classList.contains('cm-image-container');
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: isImageBox ? width : 0,
          bottom: isImageBox ? height : 0,
          width: isImageBox ? width : 0,
          height: isImageBox ? height : 0,
          toJSON() {},
        } as DOMRect;
      };
    }

    /** jsdom never loads an image, so its natural size is 0: give it the proportions of a real one. */
    function stubNaturalSize(width: number, height: number) {
      Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => width });
      Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => height });
    }

    // The editor only mounts the real <img> once a detached probe Image has loaded, which jsdom never
    // does on its own: capture the probes so a test can load them, as imageLivePreview.test.ts does.
    let probes: HTMLImageElement[] = [];
    const OriginalImage = window.Image;
    beforeEach(() => {
      probes = [];
      class CapturingImage extends OriginalImage {
        constructor(width?: number, height?: number) {
          super(width, height);
          probes.push(this);
        }
      }
      vi.stubGlobal('Image', CapturingImage);
    });

    afterEach(() => {
      vi.stubGlobal('Image', OriginalImage);
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      for (const [key, descriptor] of [
        ['naturalWidth', naturalWidth],
        ['naturalHeight', naturalHeight],
      ] as const) {
        if (descriptor) {
          Object.defineProperty(HTMLImageElement.prototype, key, descriptor);
        } else {
          delete (HTMLImageElement.prototype as unknown as Record<string, unknown>)[key];
        }
      }
    });

    function renderImage(markdown: string) {
      const { container: root } = render(<MarkdownEditor pageId="test-page" markdown={markdown} />);
      for (const probe of probes) {
        probe.dispatchEvent(new Event('load'));
      }
      return EditorView.findFromDOM(root as unknown as HTMLElement)!;
    }

    describe('Fit → Fill: full width, the height the box has on screen', () => {
      it('takes the on-screen height, whatever it is, and writes the width with it', () => {
        stubBox(300, 380);
        const view = renderImage('Prefix.\n\n![Photo|320,fit](https://example.com/a.jpg)');

        selectMode('Fill');

        expect(view.state.doc.toString()).toContain('![Photo|11,380](');
        // The terminal image owns the preceding line, not the EOF writing line.
        expect(view.state.doc.line(view.state.doc.lines).text).toBe('');
        const imageEnd = view.state.doc.line(view.state.doc.lines - 1).to;
        expect(getImagePresentation(view.state, imageEnd)).toMatchObject({
          width: 11,
          height: 380,
          mode: 'fill',
        });
      });

      it('has no cap and ignores an older saved height: the on-screen one wins, tall or short', () => {
        stubBox(689, 600);
        const view = renderImage('Prefix.\n\n![Photo|320,300,fit](https://example.com/a.jpg)');

        selectMode('Fill');

        expect(view.state.doc.toString()).toContain('![Photo|11,600](');
      });

      it('with nothing measurable (no layout), saves no height and the default Fill height applies', () => {
        const view = renderImage('Prefix.\n\n![Photo|320,fit](https://example.com/a.jpg)');

        selectMode('Fill');

        expect(view.state.doc.toString()).toContain('![Photo](');
      });
    });

    describe('Fill → Fit: the box keeps its height, the width follows the image', () => {
      it('a 3:2 image in a 689x400 Fill box becomes 600 wide and 400 tall', () => {
        stubBox(689, 400);
        stubNaturalSize(600, 400);
        const view = renderImage('Prefix.\n\n![Photo](https://example.com/a.jpg)');

        selectMode('Fit');

        expect(view.state.doc.toString()).toContain('![Photo|600,400,fit](');
        // The terminal image owns the preceding line, not the EOF writing line.
        expect(view.state.doc.line(view.state.doc.lines).text).toBe('');
        const imageEnd = view.state.doc.line(view.state.doc.lines - 1).to;
        expect(getImagePresentation(view.state, imageEnd)).toMatchObject({
          width: 600,
          height: 400,
          mode: 'fit',
        });
      });

      it('a portrait image keeps the height and gets a narrower width', () => {
        stubBox(689, 400);
        stubNaturalSize(400, 600);
        const view = renderImage('Prefix.\n\n![Photo](https://example.com/a.jpg)');

        selectMode('Fit');

        expect(view.state.doc.toString()).toContain('![Photo|267,400,fit](');
      });

      it('when keeping the height would make the image wider than the box, it keeps the width and takes the natural height', () => {
        stubBox(689, 600);
        stubNaturalSize(600, 400);
        const view = renderImage('Prefix.\n\n![Photo|11,600](https://example.com/a.jpg)');

        selectMode('Fit');

        expect(view.state.doc.toString()).toContain('![Photo|11,459,fit](');
      });

      it('with the image not loaded (natural size unknown), only the mode changes', () => {
        stubBox(689, 400);
        const view = renderImage('Prefix.\n\n![Photo|320,380](https://example.com/a.jpg)');

        selectMode('Fit');

        expect(view.state.doc.toString()).toContain('![Photo|320,380,fit](');
      });
    });

    it('the height round-trips Fill → Fit → Fill', () => {
      stubBox(689, 400);
      stubNaturalSize(600, 400);
      const view = renderImage('Prefix.\n\n![Photo](https://example.com/a.jpg)');

      selectMode('Fit');
      expect(view.state.doc.toString()).toContain('![Photo|600,400,fit](');

      // Back to Fill: the box is now 600 wide and 400 tall on screen.
      stubBox(600, 400);
      selectMode('Fill');
      expect(view.state.doc.toString()).toContain('![Photo|11,400](');
    });
  });

  it('local asset embed (![[image.png]]), not at position 0, nothing after it: Fit → Fill → Fit → Fill never throws, and every step persists the correct mode', () => {
    const resolveEmbedImage: ResolveEmbedImage = (path) =>
      path === 'image.png'
        ? { status: 'image', url: 'app://vault/image.png', copyUrl: 'image.png', alt: 'image.png' }
        : { status: 'unresolved', alt: path };

    const { container: root } = render(
      <MarkdownEditor
        pageId="test-page"
        markdown={'Some text before.\n\n![[image.png]]'}
        resolveEmbedImage={resolveEmbedImage}
      />
    );
    const view = EditorView.findFromDOM(root as unknown as HTMLElement)!;

    for (const label of ['Fit', 'Fill', 'Fit', 'Fill'] as const) {
      expect(() => selectMode(label)).not.toThrow();

      const token = label.toLowerCase();
      if (token === 'fill') {
        expect(view.state.doc.toString()).toBe('Some text before.\n\n![[image.png]]\n');
      } else {
        expect(view.state.doc.toString()).toContain(`image.png|${token}`);
      }
      expect(getContainer().classList.contains(`cm-image-container--${token}`)).toBe(true);
      expect(getContainer().classList.contains('cm-invalid-embed')).toBe(false);
    }
  });

  it('repeated toggling leaves imageUiState queryable and consistent — a subsequent unrelated edit elsewhere in the document (which also maps the field\'s RangeSet) never throws either', () => {
    const { container: root } = render(
      <MarkdownEditor
        pageId="test-page"
        markdown={'Some text before.\n\n![Mountain view](https://example.com/mountain.jpg)'}
      />
    );
    const view = EditorView.findFromDOM(root as unknown as HTMLElement)!;

    selectMode('Fit');
    selectMode('Fill');
    selectMode('Fit');

    // An entirely unrelated transaction elsewhere in the document also
    // calls `imageUiStateField`'s own `value.map(tr.changes)` — this is
    // exactly the call that threw in the original bug report, once a
    // prior toggle had already stored a stale, unmapped position.
    expect(() => {
      view.dispatch({ changes: { from: 0, insert: 'X' } });
    }).not.toThrow();

    expect(view.state.doc.toString().startsWith('XSome text before.')).toBe(true);
    expect(getContainer().classList.contains('cm-image-container--fit')).toBe(true);
  });
});

/**
 * "Broken / Invalid Image UX" (2026-09-02 UX baseline), end-to-end through
 * the real component tree (CM6-level coverage already lives in
 * imageLivePreview.test.ts's own "Broken image fallback" block).
 */
describe('MarkdownEditor: broken image fallback', () => {
  const IMAGE_MD = '![Mountain view](https://example.com/mountain.jpg)';

  // ImageWidget.renderWorking() (2026-09 native-broken-icon fix) probes a
  // URL with a detached, never-inserted Image() before ever creating the
  // real, visible <img> — see ImageWidget.ts's own probeThenMount doc
  // comment. jsdom never fires a real Image's load/error on its own (no
  // network), so without resolving this probe first there is no <img> here
  // to fire the *second*, real `error` event on below. Same capture-and-
  // auto-resolve mechanism imageLivePreview.test.ts's own mountView()
  // already establishes at the CM6 level; mirrored here since this suite
  // renders through the full MarkdownEditor/React tree instead.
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

  function renderWithLoadedImage(markdown: string) {
    const result = render(<MarkdownEditor pageId="test-page" markdown={markdown} />);
    for (const probe of capturedProbes) {
      probe.dispatchEvent(new Event('load'));
    }
    return result;
  }

  it('renders the broken representation in place of the <img> once it errors, with a trimmed controls set', () => {
    renderWithLoadedImage(IMAGE_MD);

    const img = document.querySelector('img.tok-image')!;
    fireEvent.error(img);

    expect(document.querySelector('img.tok-image')).toBeNull();
    expect(document.querySelector('button.cm-image-button')).toBeNull();
    const broken = document.querySelector('.cm-invalid-embed__content');
    expect(broken).not.toBeNull();
    expect(broken?.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Unable to load');
    expect(broken?.querySelector('.cm-invalid-embed__title')?.textContent).toBe(
      'https://example.com/mountain.jpg'
    );

    expect([...document.querySelectorAll('.cm-invalid-embed__controls button')].map(button => button.getAttribute('aria-label'))).toEqual(['More actions']);
    expect(document.querySelector('.cm-media-control[aria-label="More actions"]')).toBeNull();
  });

  it('shares recovery actions between the invalid image button and pointer menu, then retries through the detached loader', () => {
    renderWithLoadedImage(IMAGE_MD);
    fireEvent.error(document.querySelector('img.tok-image')!);
    const card = document.querySelector<HTMLElement>('.cm-invalid-embed')!;
    const labels = () => Array.from(document.querySelectorAll('[role="menuitem"]')).map(el => el.textContent);
    fireEvent.click(card.querySelector('[aria-label="More actions"]')!);
    expect(labels()).toEqual(['Retry', 'Edit source', 'Remove']);
    fireEvent.keyDown(document, { key: 'Escape' });
    const selectedView = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(selectedView.state)).toBe(false);
    fireEvent.contextMenu(card, { clientX: 64, clientY: 72 });
    expect(labels()).toEqual(['Retry', 'Edit source', 'Remove']);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    const previous = capturedProbes.at(-1)!;
    const retry = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(el => el.textContent === 'Retry')!;
    fireEvent.click(retry);
    const latest = capturedProbes.at(-1)!;
    expect(latest).not.toBe(previous);
    fireEvent.load(previous);
    expect(document.querySelector('img.tok-image')).toBeNull();
    fireEvent.load(latest);
    expect(document.querySelector('img.tok-image')).not.toBeNull();
    expect(view.state.doc.toString()).toContain(IMAGE_MD);
  });

  it('Remove works from the broken state and supports undo', () => {
    renderWithLoadedImage(IMAGE_MD);
    fireEvent.error(document.querySelector('img.tok-image')!);

    fireEvent.click(document.querySelector('.cm-invalid-embed__control[aria-label="More actions"]')!);
    const remove = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Remove')!;
    expect(remove).toBeDefined();
    fireEvent.click(remove);

    expect(document.querySelector('.cm-invalid-embed__content')).toBeNull();
  });
});

/**
 * Regression coverage for ADR-033's full wiring: MarkdownEditor's mount
 * effect reading `foldStateStore.get(pageId)` into `restoreFoldJSON`, and
 * its unmount cleanup writing `foldStateStore.set(pageId, ...)` — the
 * integration point between `createEditorView.test.ts`'s CM6-level
 * coverage and `FoldStateStore.test.ts`'s storage-level coverage.
 */
describe('MarkdownEditor: fold-state persistence (ADR-033)', () => {
  function foldedRangesIn(container: HTMLElement): Array<{ from: number; to: number }> {
    const dom = container.querySelector<HTMLElement>('.cm-editor')!;
    const view = EditorView.findFromDOM(dom)!;
    const ranges: Array<{ from: number; to: number }> = [];
    view.state.field(foldState).between(0, view.state.doc.length, (from, to) => {
      ranges.push({ from, to });
    });
    return ranges;
  }

  function foldFirstRegion(container: HTMLElement, lineNumber = 1): { from: number; to: number } {
    const dom = container.querySelector<HTMLElement>('.cm-editor')!;
    const view = EditorView.findFromDOM(dom)!;
    const line = view.state.doc.line(lineNumber);
    const range = foldable(view.state, line.from, line.to)!;
    expect(range).not.toBeNull();
    view.dispatch({ effects: [foldEffect.of(range)] });
    return range;
  }

  /** Lets FoldStateStore's fire-and-forget persistence write complete. */
  async function flushMicrotasks(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it('fold -> unmount/remount (editor destroy/recreate, same pageId) -> fold is restored', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    const foldStateStore = await FoldStateStore.load(fileSystem, '/vault');
    const markdown = '# Section A\ncontent\n# Section B\nmore content';

    const first = render(
      <MarkdownEditor pageId="note-a" markdown={markdown} foldStateStore={foldStateStore} />
    );
    const range = foldFirstRegion(first.container);
    first.unmount();
    await flushMicrotasks();

    const second = render(
      <MarkdownEditor pageId="note-a" markdown={markdown} foldStateStore={foldStateStore} />
    );

    expect(foldedRangesIn(second.container)).toEqual([range]);
  });

  it('fold -> persist -> simulate app restart (fresh FoldStateStore.load over the same filesystem) -> reopen note -> fold is restored', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    const beforeRestart = await FoldStateStore.load(fileSystem, '/vault');
    const markdown = '# Section A\ncontent';

    const first = render(
      <MarkdownEditor pageId="note-a" markdown={markdown} foldStateStore={beforeRestart} />
    );
    const range = foldFirstRegion(first.container);
    first.unmount();
    await flushMicrotasks();

    // A genuinely fresh store, loaded from whatever was written to disk —
    // the same call Application.bootstrap() makes on a real app restart.
    const afterRestart = await FoldStateStore.load(fileSystem, '/vault');
    const reopened = render(
      <MarkdownEditor pageId="note-a" markdown={markdown} foldStateStore={afterRestart} />
    );

    expect(foldedRangesIn(reopened.container)).toEqual([range]);
  });

  it('multiple folded regions restore correctly', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    const foldStateStore = await FoldStateStore.load(fileSystem, '/vault');
    const markdown = '# Section A\ncontent\n# Section B\nmore content';

    const first = render(
      <MarkdownEditor pageId="note-a" markdown={markdown} foldStateStore={foldStateStore} />
    );
    const firstRange = foldFirstRegion(first.container, 1);
    const secondRange = foldFirstRegion(first.container, 3);
    first.unmount();
    await flushMicrotasks();

    const second = render(
      <MarkdownEditor pageId="note-a" markdown={markdown} foldStateStore={foldStateStore} />
    );

    expect(foldedRangesIn(second.container)).toEqual([firstRange, secondRange]);
  });

  it('different notes maintain independent fold states', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    const foldStateStore = await FoldStateStore.load(fileSystem, '/vault');
    const markdownA = '# Note A heading\ncontent A';
    const markdownB = '# Note B heading\ncontent B';

    const noteA = render(
      <MarkdownEditor pageId="note-a" markdown={markdownA} foldStateStore={foldStateStore} />
    );
    const range = foldFirstRegion(noteA.container);
    noteA.unmount();
    await flushMicrotasks();

    // Note B is opened and closed without ever being folded.
    const noteB = render(
      <MarkdownEditor pageId="note-b" markdown={markdownB} foldStateStore={foldStateStore} />
    );
    noteB.unmount();
    await flushMicrotasks();

    const reopenedA = render(
      <MarkdownEditor pageId="note-a" markdown={markdownA} foldStateStore={foldStateStore} />
    );
    const reopenedB = render(
      <MarkdownEditor pageId="note-b" markdown={markdownB} foldStateStore={foldStateStore} />
    );

    expect(foldedRangesIn(reopenedA.container)).toEqual([range]);
    expect(foldedRangesIn(reopenedB.container)).toEqual([]);
  });

  it('a note with no persisted fold state starts unfolded', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    const foldStateStore = await FoldStateStore.load(fileSystem, '/vault');

    const { container } = render(
      <MarkdownEditor
        pageId="never-folded"
        markdown="# Heading\ncontent"
        foldStateStore={foldStateStore}
      />
    );

    expect(foldedRangesIn(container)).toEqual([]);
  });

  it('changed document content does not incorrectly restore a stale fold position', async () => {
    const fileSystem = new InMemoryVaultFileSystem();
    const foldStateStore = await FoldStateStore.load(fileSystem, '/vault');
    const originalMarkdown = '# Section A\ncontent';

    const first = render(
      <MarkdownEditor pageId="note-a" markdown={originalMarkdown} foldStateStore={foldStateStore} />
    );
    foldFirstRegion(first.container);
    first.unmount();
    await flushMicrotasks();

    // Content changed externally (e.g. a task toggle, or an edit made
    // while this note was closed) before it was reopened.
    const changedMarkdown = 'Something entirely different now\ncontent';
    const second = render(
      <MarkdownEditor pageId="note-a" markdown={changedMarkdown} foldStateStore={foldStateStore} />
    );

    expect(foldedRangesIn(second.container)).toEqual([]);
  });
});

describe('MarkdownEditor: image options menu — Position', () => {
  function openMenu() {
    const sizeButton = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;
    fireEvent.mouseDown(sizeButton);
    fireEvent.click(sizeButton);
  }

  function menuItem(label: string): HTMLElement | null {
    return (
      Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((el) => el.querySelector('.entry__content')?.textContent === label) ??
      null
    );
  }

  function choose(label: string): void {
    openMenu();
    fireEvent.click(menuItem(label === 'Fit' || label === 'Fill' ? 'Size' : 'Position')!);
    const item = menuItem(label);
    if (!item) {
      throw new Error(`menu item not found: ${label}`);
    }
    fireEvent.click(item);
  }

  function renderImage(markdown = 'Some text before.\n\n![Mountain view](https://example.com/mountain.jpg)') {
    const { container } = render(<MarkdownEditor pageId="test-page" markdown={markdown} />);
    return EditorView.findFromDOM(container as unknown as HTMLElement)!;
  }

  function imageContainer(): HTMLElement {
    return document.querySelector<HTMLElement>('.cm-image-container')!;
  }

  it('shows compact Size and Position triggers with their current values and opens a replacement panel', () => {
    renderImage();
    openMenu();

    const menu = document.querySelector('.menu')!;
    const rows = Array.from(menu.children).map((el) =>
      el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')
    );
    expect(rows.slice(0, 3)).toEqual(['SizeFill', 'PositionLeft', '---']);
    expect(menuItem('Fit')).toBeNull();
    expect(menuItem('Center')).toBeNull();
    fireEvent.click(menuItem('Position')!);
    expect(menuItem('Left')).not.toBeNull();
    expect(menuItem('Center')).not.toBeNull();
    expect(menuItem('Right')).toBeNull();
    expect(menuItem('Size')).toBeNull();
    fireEvent.click(document.querySelector('[aria-label="Back"]')!);
    expect(menuItem('Size')).not.toBeNull();
  });

  it('marks Left as the current position for an image with no alignment, and Center for one set to center', () => {
    renderImage();
    openMenu();
    fireEvent.click(menuItem('Position')!);
    expect(menuItem('Left')?.classList.contains('entry-selected')).toBe(true);
    expect(menuItem('Center')?.classList.contains('entry-selected')).toBe(false);
    cleanup();

    renderImage('Prefix.\n\n![Photo|320,center](https://example.com/a.jpg)');
    openMenu();
    fireEvent.click(menuItem('Position')!);
    expect(menuItem('Center')?.classList.contains('entry-selected')).toBe(true);
    expect(menuItem('Left')?.classList.contains('entry-selected')).toBe(false);
  });

  it('Center writes the alignment into the Markdown and moves the image; Left clears it again', () => {
    const view = renderImage();

    choose('Center');
    expect(view.state.doc.toString()).toContain('|center');
    expect(imageContainer().dataset.align).toBe('center');

    choose('Left');
    expect(view.state.doc.toString()).not.toContain('|');
    expect(imageContainer().dataset.align).toBeUndefined();
    expect(view.state.doc.toString()).toContain('![Mountain view](https://example.com/mountain.jpg)');
  });

  it('an image already written with |right keeps rendering right-aligned; the menu just has no Right entry to highlight', () => {
    renderImage('Prefix.\n\n![Photo|320,right](https://example.com/a.jpg)');

    expect(imageContainer().dataset.align).toBe('right');
    openMenu();
    fireEvent.click(menuItem('Position')!);
    expect(menuItem('Right')).toBeNull();
    expect(menuItem('Left')?.classList.contains('entry-selected')).toBe(false);
    expect(menuItem('Center')?.classList.contains('entry-selected')).toBe(false);
  });

  it('keeps width and mode when the position changes, and the position when the mode changes', () => {
    const view = renderImage('Prefix.\n\n![Photo|320,fit](https://example.com/a.jpg)');

    choose('Center');
    expect(view.state.doc.toString()).toContain('![Photo|320,center,fit](https://example.com/a.jpg)');

    // Fit → Fill returns the width to full; the position is kept.
    choose('Fill');
    expect(view.state.doc.toString()).toContain('![Photo|center](https://example.com/a.jpg)');
  });

  it('never throws on repeated position changes, with or without text after the image', () => {
    const view = renderImage('Text.\n\n![A](https://example.com/a.jpg)\n\nMore text.');

    for (const label of ['Center', 'Left', 'Center', 'Left', 'Center', 'Left']) {
      expect(() => choose(label)).not.toThrow();
      expect(view.state.doc.toString()).toContain('Text.');
      expect(view.state.doc.toString()).toContain('More text.');
    }
    expect(imageContainer().classList.contains('cm-invalid-embed')).toBe(false);
  });
});

describe('MarkdownEditor: image options menu — Save to vault', () => {
  const REMOTE_MD = '![Mountain view](https://example.com/mountain.jpg)';

  function openMenu() {
    const sizeButton = document.querySelector<HTMLButtonElement>(
      '.cm-media-control[aria-label="More actions"]'
    )!;
    fireEvent.mouseDown(sizeButton);
    fireEvent.click(sizeButton);
  }

  function menuItem(label: string): HTMLElement | null {
    return (
      Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((el) => el.querySelector('.entry__content')?.textContent === label) ??
      null
    );
  }

  it('a remote image groups organization before access/export, and Save to vault saves that URL and closes the menu', () => {
    const onSaveImageToVault = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={REMOTE_MD} onSaveImageToVault={onSaveImageToVault}
      onSetCoverImage={vi.fn()} onCopyImage={vi.fn()} onDownloadImage={vi.fn()} />);
    openMenu();

    const rows = Array.from(document.querySelector('.menu')!.children).map((el) =>
      el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')
    );
    expect(rows.slice(rows.indexOf('Set as cover image') - 1)).toEqual([
      '---', 'Set as cover image', 'Copy image', '---', 'Save to vault', '---', 'Copy URL', 'Download', '---', 'Edit source', '---', 'Remove',
    ]);
    fireEvent.click(menuItem('Save to vault')!);

    expect(onSaveImageToVault).toHaveBeenCalledTimes(1);
    expect(onSaveImageToVault).toHaveBeenCalledWith('https://example.com/mountain.jpg');
    expect(document.querySelector('.menu')).toBeNull();
  });

  it('is omitted when the host supplies no onSaveImageToVault', () => {
    render(<MarkdownEditor pageId="test-page" markdown={REMOTE_MD} />);
    openMenu();

    expect(menuItem('Save to vault')).toBeNull();
    expect(menuItem('Copy URL')).not.toBeNull();
  });

  it('is omitted for an image that already lives in the vault, even when the host supplies it', () => {
    const resolveEmbedImage: ResolveEmbedImage = (path) =>
      path === 'image.png'
        ? { status: 'image', url: 'app://vault/image.png', copyUrl: 'image.png', alt: 'image.png' }
        : { status: 'unresolved', alt: path };
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={'![[image.png]]'}
        resolveEmbedImage={resolveEmbedImage}
        onSaveImageToVault={vi.fn()}
      />
    );
    openMenu();

    expect(menuItem('Save to vault')).toBeNull();
    expect(menuItem('Download')).not.toBeNull();
  });
});


describe('MarkdownEditor readOnly (an archived note)', () => {
  it('renders the document non-editable, takes no focus on open, and ignores the focus handle', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(
      <MarkdownEditor pageId="ro-page" ref={ref} markdown="# Heading\n\nBody" readOnly focusOnOpen />
    );
    const content = container.querySelector('.cm-content') as HTMLElement;

    expect(content.getAttribute('contenteditable')).toBe('false');
    expect(document.activeElement).not.toBe(content);

    ref.current?.focus();
    ref.current?.focusAtTop?.(0);

    expect(document.activeElement).not.toBe(content);
    expect(content.textContent).toContain('Body');
  });

  it('focusAtNewLineAtStart does not insert anything', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(<MarkdownEditor pageId="ro-page" ref={ref} markdown="Existing" readOnly />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    ref.current?.focusAtNewLineAtStart();

    expect(view.state.doc.toString()).toBe('Existing');
  });

  it('typing is refused, and no edit is reported to the host', () => {
    const onEdit = vi.fn();
    const { container } = render(<MarkdownEditor pageId="ro-page" markdown="Existing" readOnly onEdit={onEdit} />);
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    view.dispatch({ changes: { from: 0, insert: 'X' } });

    expect(view.state.doc.toString()).toBe('Existing');
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('follows the stored document when it changes elsewhere', () => {
    const { container, rerender } = render(<MarkdownEditor pageId="ro-page" markdown="Before" readOnly />);

    rerender(<MarkdownEditor pageId="ro-page" markdown="After a tag rename" readOnly />);

    expect(EditorView.findFromDOM(container as unknown as HTMLElement)!.state.doc.toString()).toBe('After a tag rename');
  });

  it('keeps folding: a heading section can be folded and its state is saved', async () => {
    const foldStateStore = await FoldStateStore.load(new InMemoryVaultFileSystem(), '/vault');
    const { container, unmount } = render(
      <MarkdownEditor pageId="ro-fold" markdown={'# Heading\n\nBody'} readOnly foldStateStore={foldStateStore} />
    );
    const view = EditorView.findFromDOM(container as unknown as HTMLElement)!;

    view.dispatch({ effects: foldEffect.of({ from: 9, to: view.state.doc.length }) });
    expect(view.state.field(foldState).size).toBeGreaterThan(0);

    unmount();
    expect(foldStateStore.get('ro-fold')).toBeDefined();
  });

  it('an editable editor is unchanged: contenteditable, and the focus handle works', () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { container } = render(<MarkdownEditor pageId="rw-page" ref={ref} markdown="Hello" />);
    const content = container.querySelector('.cm-content') as HTMLElement;

    expect(content.getAttribute('contenteditable')).toBe('true');
    ref.current?.focus();
    expect(document.activeElement).toBe(content);
  });
});

describe('MarkdownEditor readOnly: embedded images open no mutating menu', () => {
  const IMAGE_MD = '![Mountain view](https://example.com/mountain.jpg)';

  /** Clicks every control button on the image and reports whether any of them opened a menu. */
  const clickControlsOpensMenu = (): boolean => {
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('.cm-media-controls button'))) {
      fireEvent.mouseDown(button);
      fireEvent.click(button);

      if (document.querySelector('[role="menu"], .menu')) {
        return true;
      }
    }

    return false;
  };

  it('an editable editor\'s image controls open the image options menu', () => {
    render(<MarkdownEditor pageId="rw-img" markdown={IMAGE_MD} onOpenImageOverlay={vi.fn()} />);

    expect(clickControlsOpensMenu()).toBe(true);
  });

  it('a read-only editor\'s image controls open nothing (the getters are stubbed, not just hidden by CSS) — and clicking the image still opens the viewer', () => {
    const onOpenImageOverlay = vi.fn();
    render(<MarkdownEditor pageId="ro-img" markdown={IMAGE_MD} readOnly onOpenImageOverlay={onOpenImageOverlay} />);

    expect(clickControlsOpensMenu()).toBe(false);

    const imageButton = document.querySelector('button.cm-image-button') as HTMLButtonElement;
    fireEvent.mouseDown(imageButton);
    fireEvent.click(imageButton);

    expect(onOpenImageOverlay).toHaveBeenCalledTimes(1);
  });
});
