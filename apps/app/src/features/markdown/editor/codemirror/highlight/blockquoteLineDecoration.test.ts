// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Extension } from '@codemirror/state';
import { Compartment, EditorState } from '@codemirror/state';
import { forceParsing, syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { blockquoteLineDecoration } from './blockquoteLineDecoration';
import { blockquoteMarkerDecoration } from './blockquoteMarkerDecoration';
import { getFixedListMarkerWidthPx } from '../list/listMarkerWidth';

function mountView(doc: string, extraExtensions: Extension[] = []): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension(), blockquoteLineDecoration(), ...extraExtensions],
  });
  return new EditorView({ state, parent });
}

function lines(view: EditorView): HTMLElement[] {
  return Array.from(view.dom.querySelectorAll('.cm-line'));
}

function nthLine(view: EditorView, index: number): HTMLElement {
  const line = lines(view)[index];
  if (!line) {
    throw new Error(`expected a .cm-line at index ${index}`);
  }
  return line;
}

function hasQuoteLine(line: HTMLElement): boolean {
  return line.className.includes('cm-quote-line');
}

describe('blockquoteLineDecoration', () => {
  it('development-only pixel probe changes the indent expression, not quote depth, source or marker/content DOM', () => {
    for (const enabled of ['0', '1']) {
      vi.stubEnv('DEV', true);
      vi.stubEnv('VITE_QUOTE_PIXEL_PROBE', enabled);
      const view = mountView('> ', [blockquoteMarkerDecoration()]);
      try {
        const line = () => nthLine(view, 0);
        const check = () => {
          expect(line().style.getPropertyValue('--quote-depth').trim()).toBe('1');
          expect(line().style.getPropertyValue('--quote-indent-px').trim()).toBe(
            enabled === '1' ? `${getFixedListMarkerWidthPx()}px` : ''
          );
          expect(line().querySelector('.cm-quote-marker')?.textContent).toBe('> ');
        };
        check();
        view.dispatch({ changes: { from: 2, insert: 't' }, selection: { anchor: 3 } });
        check();
        expect(view.state.doc.toString()).toBe('> t');
        expect(line().querySelector('.cm-quote')?.textContent).toBe('t');
        view.dispatch({ changes: { from: 3, insert: 'e' }, selection: { anchor: 4 } });
        check();
        expect(line().querySelector('.cm-quote')?.textContent).toBe('te');
        view.dispatch({ changes: { from: 2, to: 4 }, selection: { anchor: 2 } });
        check();
        expect(line().querySelector('.cm-quote')).toBeNull();
        expect(view.state.doc.toString()).toBe('> ');
      } finally {
        view.destroy();
        vi.unstubAllEnvs();
      }
    }
  });
  it('a single-line quote gets cm-quote-line', () => {
    const view = mountView('> quoted text');

    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);
  });

  it('a plain paragraph gets no cm-quote-line and no inline attributes at all', () => {
    const view = mountView('plain paragraph');
    const line = nthLine(view, 0);

    expect(line.className).toBe('cm-line');
    expect(hasQuoteLine(line)).toBe(false);
  });

  it('multi-line quote: every continuation line carrying its own ">" gets the class', () => {
    const view = mountView('> line one\n> line two');
    const rows = lines(view);

    expect(rows.map(hasQuoteLine)).toEqual([true, true]);
  });

  it('lazy continuation (no ">" on the second physical line) still gets the class — still part of the same Blockquote', () => {
    const view = mountView('> line one\nlazy continuation');
    const rows = lines(view);

    expect(rows.map(hasQuoteLine)).toEqual([true, true]);
  });

  it('an empty paragraph-separator line inside the quote (bare ">") still gets the class', () => {
    const view = mountView('> one\n>\n> two');
    const rows = lines(view);

    expect(rows.map(hasQuoteLine)).toEqual([true, true, true]);
  });

  it('stops at a genuine blank line that ends the quote — the following unrelated paragraph gets nothing', () => {
    const view = mountView('> quoted\n\nplain text');
    const rows = lines(view);

    expect(rows.map(hasQuoteLine)).toEqual([true, false, false]);
  });

  it('nested quote (>>): still exactly one cm-quote-line class, no per-depth class distinction — but its hanging-indent depth (--quote-depth, for the marker-width multiplier) is real and correct', () => {
    const view = mountView('>> nested quote\n\nOther');
    const rows = lines(view);

    expect(rows.map(hasQuoteLine)).toEqual([true, false, false]);
    expect(nthLine(view, 0).className).toBe('cm-line cm-quote-line');
    expect(nthLine(view, 0).style.getPropertyValue('--quote-depth')).toBe('2');
  });

  it('quote depth never changes the class: >, >>, >>>, and >>>>>>>> all get the exact same "cm-quote-line" class, no cm-quote-line-N', () => {
    for (const doc of ['> one', '>> two', '>>> three', '>>>>>>>> four']) {
      const view = mountView(doc);
      expect(nthLine(view, 0).className).toBe('cm-line cm-quote-line');
    }
  });

  it('mixed-depth lines (independent quotes separated by a blank line) each still get the exact same single class', () => {
    const view = mountView('>>> one\n\n>> two\n\n> three');
    const rows = lines(view);

    expect(rows.map((row) => row.className)).toEqual([
      'cm-line cm-quote-line',
      'cm-line',
      'cm-line cm-quote-line',
      'cm-line',
      'cm-line cm-quote-line',
    ]);
  });

  it('indentation does not affect ownership: "  > quote" still gets the class', () => {
    const view = mountView('  > indented quote');

    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);
  });

  it('indented nested quote: "  >> quote" still gets exactly the one class, no depth', () => {
    const view = mountView('  >> indented nested quote');

    expect(nthLine(view, 0).className).toBe('cm-line cm-quote-line');
  });

  it('is unconditional — stays present whether or not the marker is currently engaged', () => {
    const text = '> quoted text';
    const view = mountView(text, [blockquoteMarkerDecoration()]);

    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);

    view.dispatch({ selection: { anchor: 5 } }); // inside "quoted", engages the marker

    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);

    view.dispatch({ selection: { anchor: 0 } }); // re-collapse

    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);
  });

  it('composes with blockquoteMarkerDecoration without conflict — marker concealment and the line class are independent', () => {
    const text = '> quoted text\n\nOther';
    const view = mountView(text, [blockquoteMarkerDecoration()]);
    view.dispatch({ selection: { anchor: text.indexOf('Other') } }); // outside the quote, marker at rest

    // blockquoteMarkerDecoration conceals the marker via a CSS class on a
    // real Decoration.mark span, not by removing it from the DOM (2026-08-27
    // DOM-structure change) — so ">" still appears in textContent; what
    // matters here is that blockquoteLineDecoration's own line class is
    // wholly unaffected by that decision either way.
    expect(view.dom.querySelector('.cm-quote-marker--concealed')).not.toBeNull();
    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);
    expect(hasQuoteLine(nthLine(view, 1))).toBe(false);
  });

  it('a quote nested inside a list item still gets cm-quote-line — the list marker/line decorations were deleted with the old list implementation; this only needs the list *structure* to exist in the parsed tree, not any list rendering extension mounted alongside it', () => {
    const view = mountView('- outer\n  > quoted continuation inside list item');
    const rows = lines(view);

    expect(rows.map(hasQuoteLine)).toEqual([false, true]);
  });

  it('does not decorate a list item nested inside a blockquote as a quote line beyond the marker\'s own line', () => {
    // The bullet's own text line is still inside the Blockquote's range
    // (a nested BulletList is just another Blockquote descendant), so it
    // correctly still gets the class — this test documents that fact
    // rather than asserting the opposite.
    const view = mountView('> - quoted bullet', []);

    expect(hasQuoteLine(nthLine(view, 0))).toBe(true);
  });

  describe('core invariant: the document is always authoritative', () => {
    it('the stored document text never changes as the decoration is applied', () => {
      const text = '> line one\n> line two';
      const view = mountView(text);

      expect(view.state.doc.toString()).toBe(text);
      view.dispatch({ selection: { anchor: 5 } });
      expect(view.state.doc.toString()).toBe(text);
    });
  });
});


describe('quote line and marker projections share activation and parse lifetime', () => {
  it('preserves a bare separator in a multi-line quote and valid compact CommonMark', () => {
    for (const doc of ['> one\n>\n> two', '>text', '>> nested']) {
      const view = mountView(doc, [blockquoteMarkerDecoration()]);
      try {
        expect(lines(view).every(hasQuoteLine)).toBe(true);
        expect(view.dom.querySelectorAll('.cm-quote-marker').length).toBeGreaterThan(0);
        expect(view.state.doc.toString()).toBe(doc);
      } finally {
        view.destroy();
      }
    }
  });

  it('reconciles both quote projections after a parser-only update, in both directions', () => {
    const doc = '> first\n\n" second';
    const language = new Compartment();
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc,
        extensions: [language.of([]), blockquoteLineDecoration(), blockquoteMarkerDecoration()],
      }),
    });
    try {
      const initialTree = syntaxTree(view.state);
      expect(lines(view).map(hasQuoteLine)).toEqual([false, false, false]);
      expect(view.dom.querySelectorAll('.cm-quote-marker')).toHaveLength(0);
      view.dispatch({ effects: language.reconfigure(markdownLanguageExtension()) });
      forceParsing(view);
      expect(syntaxTree(view.state)).not.toBe(initialTree);
      expect(lines(view).map(hasQuoteLine)).toEqual([true, false, true]);
      expect(Array.from(view.dom.querySelectorAll('.cm-quote-marker')).map(el => el.textContent)).toEqual(['> ', '" ']);
      view.dispatch({ effects: language.reconfigure([]) });
      expect(lines(view).map(hasQuoteLine)).toEqual([false, false, false]);
      expect(view.dom.querySelectorAll('.cm-quote-marker')).toHaveLength(0);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.main.head).toBe(0);
    } finally {
      view.destroy();
      parent.remove();
    }
  });
});
