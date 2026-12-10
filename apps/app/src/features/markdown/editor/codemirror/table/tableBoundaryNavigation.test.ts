// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { tableCellEditor, type TableCellEditor } from '../table-engine/tableCellEditor';
import { tableBoundaryNavigation } from './tableBoundaryNavigation';
import { findEnclosingTable } from './tableGeometry';
import { tableWidgetDecoration } from './tableWidgetField';

const mountedViews: EditorView[] = [];

afterEach(() => {
  for (const view of mountedViews.splice(0)) {
    view.destroy();
  }
});

/**
 * A real root `EditorView` with the actual rendered table widget DOM
 * (`tableWidgetDecoration`) — required, not a shortcut: `tableBoundaryNavigation`'s
 * whole mechanism is locating a target cell's `.cm-table-cell-wrapper` out
 * of the *rendered* DOM (there is no click event to read it from), so a
 * test that never actually renders the widget could not exercise it.
 */
function mountRootView(doc: string, pos: number): { view: EditorView; controller: TableCellEditor } {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(pos),
      extensions: [markdownLanguageExtension(), tableCellEditor, tableWidgetDecoration(true), tableBoundaryNavigation()],
    }),
    parent,
  });
  mountedViews.push(view);
  return { view, controller: view.plugin(tableCellEditor)! };
}

function dispatchKey(view: EditorView, key: string): void {
  view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

const TABLE = '| Name | Role |\n| --- | --- |\n| Vik | Designer |';

describe('tableBoundaryNavigation — ArrowDown enters the table from the line directly above it', () => {
  it('activates the header\'s first column, landing at its content start', () => {
    const doc = 'Above.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above.'.length);

    dispatchKey(view, 'ArrowDown');

    expect(controller.nested).not.toBeNull();
    expect(controller.nested!.state.doc.toString()).toBe('Name');
    expect(controller.nested!.state.selection.main.head).toBe(0);
  });

  it('does not intercept when an intentional blank line separates the cursor from the table', () => {
    const doc = 'Above.\n\n\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above.'.length);

    dispatchKey(view, 'ArrowDown');

    expect(controller.nested).toBeNull();
  });

  it('does not intercept when the cursor is nowhere near a table', () => {
    const { view, controller } = mountRootView('Just a paragraph.\nAnother line.', 0);

    dispatchKey(view, 'ArrowDown');

    expect(controller.nested).toBeNull();
  });
});

describe('tableBoundaryNavigation — ArrowUp enters the table from the line directly below it', () => {
  // The "line directly below the table" fixture here is a blank line, not
  // bare prose — deliberately: GFM's own lazy-continuation rule absorbs a
  // non-blank, non-pipe line directly following a table (no blank line
  // between) *into* the table itself as a ragged one-cell row (confirmed
  // directly: `findEnclosingTable`'s own reported `.to` extended across
  // such a line entirely) — that "line" is not actually root-editor
  // territory at all, so a root cursor could never legitimately sit there
  // outside the widget to begin with. A blank line is what every real
  // activation already leaves below a table (prior task), so it's also
  // the realistic fixture here.
  it('activates the last row\'s first column, landing at its content start', () => {
    const doc = TABLE + '\n'; // exactly one blank line below — directly adjacent
    const { view, controller } = mountRootView(doc, doc.length);

    dispatchKey(view, 'ArrowUp');

    expect(controller.nested).not.toBeNull();
    expect(controller.nested!.state.doc.toString()).toBe('Vik');
    expect(controller.nested!.state.selection.main.head).toBe(0);
  });

  it('does not intercept when the cursor is not genuinely adjacent to the table (an extra blank line further down)', () => {
    const doc = TABLE + '\n\n'; // two blank lines — cursor lands one past "directly below"
    const { view, controller } = mountRootView(doc, doc.length);

    dispatchKey(view, 'ArrowUp');

    expect(controller.nested).toBeNull();
  });
});

describe('tableBoundaryNavigation — vertical movement continues through table rows via the existing nested-editor keymap', () => {
  it('ArrowDown from the entered header row moves to the same column in the next row (regression: entry composes with existing in-table movement)', () => {
    const doc = 'Above.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above.'.length);
    dispatchKey(view, 'ArrowDown'); // enters header, column 0 ("Name")
    expect(controller.nested!.state.doc.toString()).toBe('Name');

    dispatchKey(controller.nested!, 'ArrowDown');

    // Row 1 is the delimiter row — not navigable — so same-column ArrowDown
    // lands on row 2, the first real data row ("Vik").
    expect(controller.nested!.state.doc.toString()).toBe('Vik');
  });

  it('ArrowUp from the entered last row moves up through rows toward the header', () => {
    const doc = TABLE + '\n';
    const { view, controller } = mountRootView(doc, doc.length);
    dispatchKey(view, 'ArrowUp'); // enters last row, column 0 ("Vik")
    expect(controller.nested!.state.doc.toString()).toBe('Vik');

    dispatchKey(controller.nested!, 'ArrowUp');

    expect(controller.nested!.state.doc.toString()).toBe('Name');
  });
});

describe('tableBoundaryNavigation — invariant: the root selection never resolves inside the table\'s own range', () => {
  it('after ArrowDown-entry, the root view\'s own selection stays exactly where it was (outside the table) — activation moves focus, not root selection', () => {
    const doc = 'Above.\n' + TABLE;
    const aboveEnd = 'Above.'.length;
    const { view, controller } = mountRootView(doc, aboveEnd);

    dispatchKey(view, 'ArrowDown');

    expect(controller.nested).not.toBeNull();
    const table = findEnclosingTable(view.state, view.state.doc.length - 1)!;
    const head = view.state.selection.main.head;
    expect(head < table.from || head >= table.to).toBe(true);
    expect(view.state.selection.main.head).toBe(aboveEnd);
  });

  it('after ArrowUp-entry, the root view\'s own selection stays exactly where it was (outside the table)', () => {
    const doc = TABLE + '\n';
    const { view, controller } = mountRootView(doc, doc.length);

    dispatchKey(view, 'ArrowUp');

    expect(controller.nested).not.toBeNull();
    const table = findEnclosingTable(view.state, 0)!;
    const head = view.state.selection.main.head;
    expect(head < table.from || head >= table.to).toBe(true);
    expect(view.state.selection.main.head).toBe(doc.length);
  });

  it('the table\'s own Markdown source is completely unchanged by entering it', () => {
    const doc = 'Above.\n' + TABLE + '\nBelow.';
    const { view } = mountRootView(doc, 'Above.'.length);

    dispatchKey(view, 'ArrowDown');

    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('tableBoundaryNavigation + tableCellNavigation — exiting re-renders the table\'s rendered DOM immediately (no stale blank cell)', () => {
  // Regression for a real bug found via live-browser testing: the root
  // selection could land correctly on exit while the table's own rendered
  // widget DOM stayed stale — the just-vacated cell's wrapper (whose only
  // child, the nested editor's DOM, `controller.deactivate()` had just
  // removed) stayed visibly blank until some *unrelated* later edit
  // happened to force tableWidgetField's own decoration rebuild. These
  // checks read the actual rendered `.cm-table-widget` text immediately
  // after the exit dispatch, with no follow-up edit — exactly the
  // "cursor exits fine, but the header text disappears" symptom reported.
  it('ArrowUp-exit from the header leaves the header\'s own text correctly rendered, not blank', () => {
    const doc = 'Above.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above.'.length);
    dispatchKey(view, 'ArrowDown'); // enter the header's first cell ("Name")
    expect(controller.nested).not.toBeNull();

    dispatchKey(controller.nested!, 'ArrowUp'); // exit back above

    expect(controller.nested).toBeNull();
    const widgetText = view.dom.querySelector('.cm-table-widget')?.textContent;
    expect(widgetText).toContain('Name');
    expect(widgetText).toContain('Role');
  });

  it('ArrowDown-exit from the last row leaves that row\'s own text correctly rendered, not blank', () => {
    const doc = TABLE + '\n';
    const { view, controller } = mountRootView(doc, doc.length);
    dispatchKey(view, 'ArrowUp'); // enter the last row's first cell ("Vik")
    expect(controller.nested).not.toBeNull();

    dispatchKey(controller.nested!, 'ArrowDown'); // exit below

    expect(controller.nested).toBeNull();
    const widgetText = view.dom.querySelector('.cm-table-widget')?.textContent;
    expect(widgetText).toContain('Vik');
    expect(widgetText).toContain('Designer');
  });

  it('exiting returns keyboard focus to the root editor (not left on the now-detached nested editor)', () => {
    const doc = 'Above.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above.'.length);
    dispatchKey(view, 'ArrowDown');
    expect(controller.nested).not.toBeNull();

    dispatchKey(controller.nested!, 'ArrowUp');

    expect(view.hasFocus).toBe(true);
  });
});

describe('tableBoundaryNavigation — ArrowRight enters the table from the end of the line directly above it', () => {
  it('activates the header\'s first (top-left) cell, landing at its content start', () => {
    const doc = 'Above the table.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above the table.'.length);

    dispatchKey(view, 'ArrowRight');

    expect(controller.nested).not.toBeNull();
    expect(controller.nested!.state.doc.toString()).toBe('Name');
    expect(controller.nested!.state.selection.main.head).toBe(0);
  });

  it('does not intercept when the cursor is not at the very end of the line', () => {
    const doc = 'Above the table.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 3); // mid-line, not at the end

    dispatchKey(view, 'ArrowRight');

    // This bare test harness has no defaultKeymap installed (unlike the
    // real app), so declining here means the keypress is simply a no-op,
    // not "some other handler moved the cursor" — the only thing this
    // test needs to prove is that *this* module didn't intercept it.
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(3);
  });

  it('does not intercept when an intentional blank line separates the cursor from the table', () => {
    const doc = 'Above the table.\n\n\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above the table.'.length);

    dispatchKey(view, 'ArrowRight');

    expect(controller.nested).toBeNull();
  });

  it('regression: no longer jumps to document position 0 (the originally reported bug)', () => {
    const doc = 'Above the table.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above the table.'.length);

    dispatchKey(view, 'ArrowRight');

    expect(controller.nested).not.toBeNull();
    // Root's own selection is untouched by activation (see the invariant
    // block below) — it's still sitting right where the user left it,
    // never relocated to 0.
    expect(view.state.selection.main.head).toBe('Above the table.'.length);
  });
});

describe('tableBoundaryNavigation — ArrowLeft enters the table from the start of the line directly below it', () => {
  // The "line directly below" fixture is a blank line, not bare prose —
  // deliberately, same reasoning as the ArrowUp block above: GFM's own
  // lazy-continuation rule absorbs a non-blank, non-pipe line directly
  // following a table (no blank line between) *into* the table itself as
  // a ragged one-cell row, so that "line" is never genuinely reachable
  // root-editor territory to begin with — confirmed directly (a first
  // draft of this test, using bare "Below the table." text with no blank
  // line, found `controller.nested` stayed null: the table's own
  // `.to` had silently absorbed that whole line, so it was never actually
  // "the line directly below the table" this module looks for).
  it('activates the last row\'s last (bottom-right) cell, landing at its content end', () => {
    const doc = TABLE + '\n';
    const { view, controller } = mountRootView(doc, doc.length);

    dispatchKey(view, 'ArrowLeft');

    expect(controller.nested).not.toBeNull();
    expect(controller.nested!.state.doc.toString()).toBe('Designer');
    expect(controller.nested!.state.selection.main.head).toBe('Designer'.length);
  });

  it('does not intercept when the cursor is not at the very start of the line', () => {
    const doc = TABLE + '\n\nBelow the table.'; // blank separator — real content, not absorbed
    const belowStart = doc.lastIndexOf('Below the table.');
    const { view, controller } = mountRootView(doc, belowStart + 3); // mid-line

    dispatchKey(view, 'ArrowLeft');

    // No defaultKeymap in this bare harness (see the ArrowRight block's
    // own equivalent test) — declining is a no-op, not a moved cursor.
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(belowStart + 3);
  });

  it('does not intercept when an intentional blank line separates the cursor from the table', () => {
    const doc = TABLE + '\n\n\nBelow the table.';
    const belowStart = doc.lastIndexOf('Below the table.');
    const { view, controller } = mountRootView(doc, belowStart);

    dispatchKey(view, 'ArrowLeft');

    expect(controller.nested).toBeNull();
  });
});

describe('tableBoundaryNavigation — invariant: ArrowRight/ArrowLeft entry never leaves the root selection resolving inside the table', () => {
  it('after ArrowRight-entry from above, root selection stays exactly where it was', () => {
    const doc = 'Above the table.\n' + TABLE;
    const aboveEnd = 'Above the table.'.length;
    const { view, controller } = mountRootView(doc, aboveEnd);

    dispatchKey(view, 'ArrowRight');

    expect(controller.nested).not.toBeNull();
    const table = findEnclosingTable(view.state, view.state.doc.length - 1)!;
    const head = view.state.selection.main.head;
    expect(head < table.from || head >= table.to).toBe(true);
    expect(head).toBe(aboveEnd);
  });

  it('after ArrowLeft-entry from below, root selection stays exactly where it was', () => {
    const doc = TABLE + '\n';
    const { view, controller } = mountRootView(doc, doc.length);

    dispatchKey(view, 'ArrowLeft');

    expect(controller.nested).not.toBeNull();
    const table = findEnclosingTable(view.state, 0)!;
    const head = view.state.selection.main.head;
    expect(head < table.from || head >= table.to).toBe(true);
    expect(head).toBe(doc.length);
  });

  it('the table\'s own Markdown source is unchanged by either ArrowRight or ArrowLeft entry', () => {
    const doc = 'Above the table.\n' + TABLE + '\nBelow the table.';
    const { view } = mountRootView(doc, 'Above the table.'.length);

    dispatchKey(view, 'ArrowRight');

    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('tableBoundaryNavigation — all four entry directions land where documented, then continue via existing in-table movement', () => {
  it('ArrowRight-entry (top-left) then ArrowRight cell-to-cell reaches the header\'s second column', () => {
    const doc = 'Above the table.\n' + TABLE;
    const { view, controller } = mountRootView(doc, 'Above the table.'.length);
    dispatchKey(view, 'ArrowRight');
    expect(controller.nested!.state.doc.toString()).toBe('Name');
    // Entry lands at content *start* (`Name`'s own position 0) — move the
    // nested caret to its own end first, matching `moveOrExit`'s own
    // "only intercepted at the cell's genuine boundary" gate (the second
    // ArrowRight here is testing cell-to-cell continuation, not proving
    // it fires from an arbitrary mid-cell position, which is a distinct,
    // already-covered case in tableCellNavigation.test.ts).
    controller.nested!.dispatch({ selection: { anchor: 'Name'.length } });

    dispatchKey(controller.nested!, 'ArrowRight');

    expect(controller.nested!.state.doc.toString()).toBe('Role');
  });

  it('ArrowLeft-entry (bottom-right) then ArrowLeft cell-to-cell reaches the last row\'s first column', () => {
    const doc = TABLE + '\n';
    const { view, controller } = mountRootView(doc, doc.length);
    dispatchKey(view, 'ArrowLeft');
    expect(controller.nested!.state.doc.toString()).toBe('Designer');
    // Entry lands at content *end* — move the nested caret to its own
    // start first, so the follow-up ArrowLeft is genuinely at that cell's
    // boundary (see the ArrowRight case above for why).
    controller.nested!.dispatch({ selection: { anchor: 0 } });

    dispatchKey(controller.nested!, 'ArrowLeft');

    expect(controller.nested!.state.doc.toString()).toBe('Vik');
  });
});


describe('structural separator caret handoff', () => {
  it.each(['ArrowDown', 'ArrowRight'])('enters through the structural separator from above via %s', key => {
    const doc = 'Above.\n\n' + TABLE + '\n\nBelow.';
    const { view, controller } = mountRootView(doc, 'Above.'.length);
    dispatchKey(view, key);
    expect(controller.nested?.state.doc.toString()).toBe('Name');
    expect(view.state.selection.main.head).toBe('Above.'.length);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it.each(['ArrowUp', 'ArrowLeft'])('enters through the structural separator from below via %s', key => {
    const doc = 'Above.\n\n' + TABLE + '\n\nBelow.';
    const below = doc.indexOf('Below.');
    const { view, controller } = mountRootView(doc, below);
    dispatchKey(view, key);
    expect(controller.nested?.state.doc.toString()).toBe(key === 'ArrowUp' ? 'Vik' : 'Designer');
    expect(view.state.selection.main.head).toBe(below);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('returns from a table to the preceding and following text without landing in its separators', () => {
    const doc = 'Above.\n\n' + TABLE + '\n\nBelow.';
    const { view, controller } = mountRootView(doc, 'Above.'.length);
    dispatchKey(view, 'ArrowRight');
    expect(controller.nested).not.toBeNull();
    dispatchKey(controller.nested!, 'ArrowLeft');
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe('Above.'.length);

    const below = doc.indexOf('Below.');
    view.dispatch({ selection: { anchor: below } });
    dispatchKey(view, 'ArrowLeft');
    expect(controller.nested?.state.doc.toString()).toBe('Designer');
    dispatchKey(controller.nested!, 'ArrowRight');
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(below);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('hands off directly between adjacent tables in both directions', () => {
    const next = '| City | Country |\n| --- | --- |\n| Paris | France |';
    const doc = TABLE + '\n\n' + next + '\n';
    const { view, controller } = mountRootView(doc, doc.length);
    dispatchKey(view, 'ArrowUp');
    expect(controller.nested?.state.doc.toString()).toBe('Paris');
    dispatchKey(controller.nested!, 'ArrowUp');
    expect(controller.nested?.state.doc.toString()).toBe('City');
    dispatchKey(controller.nested!, 'ArrowUp');
    expect(controller.nested?.state.doc.toString()).toBe('Vik');
    dispatchKey(controller.nested!, 'ArrowDown');
    expect(controller.nested?.state.doc.toString()).toBe('City');
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('preserves the leading line created by the title Enter source edit', () => {
    const { view, controller } = mountRootView(TABLE, 0);
    // Same single-newline transaction as focusAtNewLineAtStart.
    view.dispatch({ changes: { from: 0, insert: '\n' }, selection: { anchor: 0 } });
    expect(view.state.doc.toString()).toBe('\n' + TABLE);
    expect(view.state.selection.main.head).toBe(0);
    dispatchKey(view, 'ArrowRight');
    expect(controller.nested?.state.doc.toString()).toBe('Name');
    dispatchKey(controller.nested!, 'ArrowLeft');
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(0);
  });
});
