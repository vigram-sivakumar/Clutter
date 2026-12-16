// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { history, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { findAllTables } from '../table/integration/tableGeometry';
import { blockSeparatorDecoration } from './blockSeparatorDecoration';
import { SEPARATOR } from './separatorScope';

const mounted: EditorView[] = [];
afterEach(() => {
  for (const view of mounted.splice(0)) {
    const parent = view.dom.parentElement;
    view.destroy();
    parent?.remove();
  }
});

function mountView(doc: string, readOnly = false): EditorView {
  const parent = document.body.appendChild(document.createElement('div'));
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [markdownLanguageExtension(), blockSeparatorDecoration(), history(), EditorState.readOnly.of(readOnly)],
    }),
    parent,
  });
  mounted.push(view);
  return view;
}

const separators = (view: EditorView) =>
  Array.from(view.dom.querySelectorAll<HTMLElement>('.cm-block-separator'));

function click(el: HTMLElement): void {
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
}

const BASIC_TABLE = '| a | b |\n| - | - |\n| 1 | 2 |';

describe('block separator — uniform spacing and inert clicks', () => {
  it.each([false, true])('does not synthesize a leading separator for a table (readOnly=%s)', readOnly => {
    for (const doc of [BASIC_TABLE, BASIC_TABLE + '\n\nBelow.']) {
      const view = mountView(doc, readOnly);
      expect(view.contentDOM.firstElementChild?.classList.contains('cm-block-separator')).toBe(false);
      expect(separators(view).every(el => el.dataset.tableFrom === undefined)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      if (doc === BASIC_TABLE) expect(separators(view)).toHaveLength(0);
    }
  });

  it.each([false, true])('keeps ordinary spacing above a non-leading table and leaves source and selection unchanged (readOnly=%s)', readOnly => {
    const doc = 'Above.\n' + BASIC_TABLE + '\n\nBelow.';
    const view = mountView(doc, readOnly);
    const table = findAllTables(view.state)[0]!;
    const firstLineText = view.state.sliceDoc(table.from, view.state.doc.lineAt(table.from).to);
    const separator = separators(view).find(el => el.nextElementSibling?.textContent === firstLineText)!;
    expect(separator).toBeDefined();
    expect(parseInt(separator.style.height, 10)).toBe(SEPARATOR.normal);
    expect(separator.dataset.tableFrom).toBeUndefined();
    view.dispatch({ selection: { anchor: 2, head: 4 } });
    const initial = view.state.selection;
    click(separator);
    click(separator);
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([false, true])('projects the same inert structural gap in both modes (readOnly=%s)', readOnly => {
    const doc = 'Above.\n\n' + BASIC_TABLE + '\n\nBelow.';
    const view = mountView(doc, readOnly);
    const gaps = separators(view).filter(el => el.hasAttribute('data-structural-separator'));
    expect(gaps).toHaveLength(2);
    expect(separators(view)).toHaveLength(2);
    view.dispatch({ selection: { anchor: 2, head: 4 } });
    const initial = view.state.selection;
    for (const gap of gaps) {
      expect(parseInt(gap.style.height, 10)).toBe(SEPARATOR.normal);
      click(gap);
    }
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('keeps ordinary paragraph separators inert', () => {
    const doc = 'Paragraph A\n\nParagraph B';
    const view = mountView(doc);
    view.dispatch({ selection: { anchor: 3 } });
    const initial = view.state.selection;
    expect(separators(view).length).toBeGreaterThan(0);
    for (const separator of separators(view)) {
      expect(separator.dataset.tableFrom).toBeUndefined();
      click(separator);
    }
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });
});
