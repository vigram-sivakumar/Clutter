// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { selectAll } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { tableDeletionSelectionChanged } from './tableDeletionSelection';
import { findAllTables } from './tableGeometry';
import { tableCellEditor } from '../table-engine/tableCellEditor';

/**
 * Table selection halo milestone — verifies that the same
 * `.cm-table-wrapper-selected` visual `tableDeletionSelection.ts`'s
 * whole-table arm/delete state already uses is also shown whenever the
 * root `EditorState.selection` genuinely overlaps a table's own source
 * range (Ctrl+A, or an ordinary drag/shift-selection spanning across it),
 * and suppressed while a cell inside that table is actively being edited.
 * Mounted via `buildEditorExtensions()` (the real production wiring),
 * same convention `tableLiveWiring.test.ts` already establishes, so
 * `tableRootSelectionSnap`, `tableWidgetField`, and `tableDeletionSelection`
 * are all exercised together exactly as they run in the app.
 */

const REQUIRED: Omit<BuildEditorExtensionsOptions, 'readOnly' | 'hostPageId'> = {
  resolveWikiLink: () => undefined,
  resolveEmbedImage: () => undefined,
  resolveEmbedPdf: () => undefined,
  onImageClick: () => undefined,
  onOpenImageMenu: () => undefined,
  onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined,
  resolveImageSrc: () => undefined,
  resolveTag: () => undefined,
  resolveDate: () => undefined,
};

const mountedViews: EditorView[] = [];

afterEach(() => {
  for (const view of mountedViews.splice(0)) {
    view.destroy();
  }
});

function mount(doc: string): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: buildEditorExtensions({
        ...REQUIRED,
        readOnly: false,
        hostPageId: 'test-page',
      }),
    }),
    parent,
  });
  mountedViews.push(view);
  return view;
}

function wrapperOf(cell: Element): Element {
  const wrapper = cell.querySelector(':scope > .cm-table-cell-wrapper');
  if (!wrapper) {
    throw new Error('cell has no .cm-table-cell-wrapper: ' + cell.outerHTML);
  }
  return wrapper;
}

/** A plain click, end to end — see `tableLiveWiring.test.ts`'s own `clickCell` doc comment: activation happens synchronously on `mousedown`; `mouseup` just lets `beginCellDragTracking`'s own per-gesture listeners clean themselves up. */
function clickCell(cell: Element): void {
  wrapperOf(cell).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
}

function findCell(view: EditorView, text: string): Element {
  const cell = Array.from(view.dom.querySelectorAll('th, td')).find((el) => el.textContent === text);
  if (!cell) {
    throw new Error(`no cell with text "${text}"`);
  }
  return cell;
}

/**
 * Real end-to-end handle click (`tableHandleOverlay.ts`'s own `click`
 * binding, not a synthetic `tableSelectionChanged` dispatch) against the
 * header's first cell — `.cm-table-column-handle-hit`/`.cm-table-row-handle-hit`
 * are always present in the rendered widget (visibility is a separate
 * hover/selected CSS concern the click listener itself doesn't gate on),
 * but the click handler's own `currentColumnIndex`/`currentRowIndex`
 * *do* gate on having been hovered first (`tableHandleOverlay.ts`'s own
 * `pointermove` handler) — a bare click with no prior hover is silently a
 * no-op, exactly `tableHandleOverlay.test.ts`'s own `hoverBodyCell` +
 * `click` pairing already accounts for.
 */
function clickHandle(view: EditorView, axis: 'column' | 'row'): void {
  const wrapper = view.dom.querySelector('.cm-table-wrapper');
  const cell = view.dom.querySelector('th, td');
  if (!wrapper || !cell) {
    throw new Error('no rendered table to hover/click');
  }
  const hoverEvent = new Event('pointermove', { bubbles: true });
  Object.defineProperty(hoverEvent, 'target', { value: cell });
  wrapper.dispatchEvent(hoverEvent);

  const hitArea = view.dom.querySelector(`.cm-table-${axis}-handle-hit`);
  if (!hitArea) {
    throw new Error(`no .cm-table-${axis}-handle-hit in rendered widget`);
  }
  // A real handle click is `pointerdown` → `pointerup` → `click` —
  // `tableHandleOverlay.ts`'s own pointerdown handler is what dispatches
  // the `TableSelection` change now (its own top doc comment, "Selection
  // model"), not `click`.
  hitArea.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: 0, clientY: 0 }));
  document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, button: 0, clientX: 0, clientY: 0 }));
  hitArea.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

/** Every currently-haloed table widget's own `.cm-table-widget[data-table-from]` value, as numbers, in DOM order. */
function haloedTableFroms(view: EditorView): number[] {
  return Array.from(view.dom.querySelectorAll('.cm-table-widget')).flatMap((widget) => {
    const haloed = widget.querySelector(':scope > .cm-table-wrapper.cm-table-wrapper-selected');
    if (!haloed) {
      return [];
    }
    const from = widget.getAttribute('data-table-from');
    return from === null ? [] : [Number(from)];
  });
}

const BASIC_TABLE = '| a | b |\n| - | - |\n| 1 | 2 |';

describe('table selection halo — Ctrl+A / Select All', () => {
  it('table-only document: the table shows the halo', () => {
    const view = mount(BASIC_TABLE);

    selectAll(view);

    expect(haloedTableFroms(view)).toHaveLength(1);
  });

  it('table with content above and below: the table shows the halo', () => {
    const doc = `Above.\n${BASIC_TABLE}\n\nBelow.`;
    const view = mount(doc);

    selectAll(view);

    expect(haloedTableFroms(view)).toHaveLength(1);
  });

  it('multiple tables: every table shows the halo', () => {
    const doc = `${BASIC_TABLE}\n\nBetween.\n\n${BASIC_TABLE}`;
    const view = mount(doc);

    selectAll(view);

    expect(haloedTableFroms(view)).toHaveLength(2);
  });
});

describe('table selection halo — ordinary text selection', () => {
  it('a selection dragged across a table shows its halo', () => {
    const doc = `Above.\n${BASIC_TABLE}\n\nBelow.`;
    const view = mount(doc);
    const from = doc.indexOf('Above');
    const to = doc.indexOf('Below') + 'Below'.length;

    view.dispatch({ selection: { anchor: from, head: to } });

    expect(haloedTableFroms(view)).toHaveLength(1);
  });

  it('a selection covering only the first of two tables leaves the second without a halo', () => {
    const doc = `${BASIC_TABLE}\n\nBetween.\n\n${BASIC_TABLE}`;
    const view = mount(doc);
    const firstTable = findAllTables(view.state)[0]!;
    const to = doc.indexOf('Between.') + 'Between.'.length;

    view.dispatch({ selection: { anchor: 0, head: to } });

    const haloed = haloedTableFroms(view);
    expect(haloed).toEqual([firstTable.from]);
  });

  it('collapsing the selection outside every table removes the halo', () => {
    const doc = `Above.\n${BASIC_TABLE}\n\nBelow.`;
    const view = mount(doc);
    const from = doc.indexOf('Above');
    const to = doc.indexOf('Below') + 'Below'.length;
    view.dispatch({ selection: { anchor: from, head: to } });
    expect(haloedTableFroms(view)).toHaveLength(1);

    view.dispatch({ selection: { anchor: doc.indexOf('Below.') } });

    expect(haloedTableFroms(view)).toHaveLength(0);
  });
});

describe('table selection halo — coexistence with whole-table deletion arming', () => {
  it('a table armed for whole-table deletion still shows the halo (no root selection overlap needed)', () => {
    // Exactly one trailing blank line — the one position
    // `tableDeletionSelectionField`'s own re-validation
    // (`isCaretJustBelowTable`) accepts as "adjacent," immediately below
    // the table.
    const doc = `${BASIC_TABLE}\n`;
    const view = mount(doc);
    const table = findAllTables(view.state)[0]!;
    // Collapsed caret on that blank line — never overlaps the table per
    // `tableIntersectsSelectionRange`'s own `!range.empty` guard —
    // confirming the halo here comes from the arm effect, not selection
    // overlap.
    view.dispatch({ selection: { anchor: doc.length }, effects: tableDeletionSelectionChanged.of(table.from) });

    expect(haloedTableFroms(view)).toEqual([table.from]);
  });
});

describe('table selection halo — suppressed during active-cell editing', () => {
  it('replaces the root selection when a cell becomes active', () => {
    const view = mount(BASIC_TABLE);

    // Simulate a stale full-document selection left over from before the
    // click — this is the realistic way the root selection can still
    // overlap the table right up to the moment of the click.
    selectAll(view);
    expect(haloedTableFroms(view)).toHaveLength(1);

    clickCell(findCell(view, 'a'));

    expect(haloedTableFroms(view)).toHaveLength(0);
    // The active cell itself did mount, confirming activation genuinely
    // happened rather than the halo merely disappearing for an unrelated
    // reason.
    expect(view.dom.querySelector('.cm-table-widget .cm-editor')).not.toBeNull();
  });

});

describe('table selection halo — suppressed while a TableSelection exists', () => {
  it('replaces the root selection with an explicit column TableSelection', () => {
    const view = mount(BASIC_TABLE);
    const table = findAllTables(view.state)[0]!;

    // Start with a root document selection and transfer ownership to
    // the engine's column selection.
    selectAll(view);
    expect(haloedTableFroms(view)).toHaveLength(1);

    expect(view.plugin(tableCellEditor)!.selectAxis(table.from, { row: 0, col: 0 }, 'column')).toBe(true);

    expect(haloedTableFroms(view)).toHaveLength(0);
    // The minimal column-selected rendering did apply, confirming the halo
    // genuinely got suppressed by the selection rather than disappearing
    // for an unrelated reason.
    expect(view.dom.querySelector('.cm-table-column-selected')).not.toBeNull();
  });

  it('does not show the halo for a table with a row TableSelection', () => {
    const view = mount(BASIC_TABLE);
    const table = findAllTables(view.state)[0]!;

    selectAll(view);
    expect(haloedTableFroms(view)).toHaveLength(1);

    expect(view.plugin(tableCellEditor)!.selectAxis(table.from, { row: 1, col: 0 }, 'row')).toBe(true);

    expect(haloedTableFroms(view)).toHaveLength(0);
    expect(view.dom.querySelector('.cm-table-row-selected')).not.toBeNull();
  });

  it('clearing a column selection does not resurrect a superseded root selection', () => {
    const view = mount(BASIC_TABLE);
    const table = findAllTables(view.state)[0]!;
    selectAll(view);
    expect(view.state.selection.main.empty).toBe(false);
    expect(haloedTableFroms(view)).toHaveLength(1);

    expect(view.plugin(tableCellEditor)!.selectAxis(table.from, { row: 0, col: 0 }, 'column')).toBe(true);
    // The widget now owns selection exclusively; the previous root
    // document range must not remain as a second live selection.
    expect(view.state.selection.main.empty).toBe(true);
    expect(haloedTableFroms(view)).toHaveLength(0);
    expect(view.dom.querySelector('.cm-table-column-selected')).not.toBeNull();

    view.plugin(tableCellEditor)!.close();

    expect(view.state.selection.main.empty).toBe(true);
    expect(haloedTableFroms(view)).toHaveLength(0);
    expect(view.dom.querySelector('.cm-table-column-selected')).toBeNull();
    expect(view.state.doc.toString()).toBe(BASIC_TABLE);
    // An explicit new root selection still paints the whole-table halo.
    selectAll(view);
    expect(haloedTableFroms(view)).toHaveLength(1);
  });

  it('a real column-handle click while Ctrl+A is active replaces the whole-table halo with an explicit column TableSelection', () => {
    // A controller is required for `TableWidget` to render the handle
    // overlay at all (`tableWidget.ts`'s own `if (this.controller)` gate,
    // the same "omit the capability entirely" gate a read-only table's
    // widget uses) — not needed for this test's own assertions otherwise.
    const view = mount(BASIC_TABLE);

    selectAll(view);
    expect(haloedTableFroms(view)).toHaveLength(1);

    clickHandle(view, 'column');

    expect(haloedTableFroms(view)).toHaveLength(0);
    expect(view.dom.querySelector('.cm-table-column-selected')).not.toBeNull();
    const selection = view.plugin(tableCellEditor)!.currentAxisSelection();
    expect(selection?.kind).toBe('column');
  });

  it('a real row-handle click while Ctrl+A is active replaces the whole-table halo with an explicit row TableSelection', () => {
    const view = mount(BASIC_TABLE);

    selectAll(view);
    expect(haloedTableFroms(view)).toHaveLength(1);

    clickHandle(view, 'row');

    expect(haloedTableFroms(view)).toHaveLength(0);
    expect(view.dom.querySelector('.cm-table-row-selected')).not.toBeNull();
    const selection = view.plugin(tableCellEditor)!.currentAxisSelection();
    expect(selection?.kind).toBe('row');
  });
});

describe('table selection halo — a root selection spanning the table is a single whole-table visual, never per-cell', () => {
  it('shows exactly the one wrapper-level halo class and no row/column-selected class on any cell', () => {
    const doc = `Above.\n${BASIC_TABLE}\n\nBelow.`;
    const view = mount(doc);
    const from = doc.indexOf('Above');
    const to = doc.indexOf('Below') + 'Below'.length;

    view.dispatch({ selection: { anchor: from, head: to } });

    expect(haloedTableFroms(view)).toHaveLength(1);
    // The halo is the wrapper's own single background — no explicit
    // TableSelection exists here, so none of its per-cell rendering
    // (`selectedColumnIndex`/`selectedRowIndex`/`selectedRange`) should
    // ever be present alongside it.
    expect(view.dom.querySelector('.cm-table-row-selected')).toBeNull();
    expect(view.dom.querySelector('.cm-table-column-selected')).toBeNull();
    expect(view.dom.querySelector('.cm-table-selection-overlay-visible')).toBeNull();
  });

  it('does NOT touch the actual root CM6 selection — only how it paints inside the table widget', () => {
    // Regression guard for a prior wrong fix on this same feature: the
    // root selection must keep genuinely containing the table's own
    // source range whenever it does (Copy/Cut/undo/redo and every other
    // document-selection semantic depend on that staying true) — only the
    // *painting* of that selection inside the table widget changes
    // (`tableWidget.css`'s own `::selection` rule), never the selection
    // itself.
    const doc = `Above.\n${BASIC_TABLE}\n\nBelow.`;
    const view = mount(doc);
    const from = doc.indexOf('Above');
    const to = doc.indexOf('Below') + 'Below'.length;

    view.dispatch({ selection: { anchor: from, head: to } });

    expect(view.state.selection.main.from).toBe(from);
    expect(view.state.selection.main.to).toBe(to);
    expect(view.state.sliceDoc(from, to)).toBe(doc.slice(from, to));
  });
});

/**
 * Regression coverage for the selection-halo geometry — the halo's own CSS
 * (`tableWidget.css`'s `.cm-editor .cm-table-wrapper-selected table` rule)
 * paints the actual `<table>` element directly, not `.cm-table-scroll`
 * (unconditionally `width`/`max-width: 100%`, so it would over-paint a
 * small explicit-width table and under-paint an oversized one) or
 * `.cm-table-wrapper` (still prose-capped for an explicit-width table).
 * Structural coverage,
 * not pixel geometry: jsdom computes no real layout/cascade (this file's
 * own CSS-source tests above already establish that constraint), so what
 * these tests *can* prove is that the element the CSS rule's selector
 * would actually match — a real `<table>` nested inside
 * `.cm-table-wrapper-selected` — exists, is the one and only `<table>` in
 * this widget (not a decoy the selector could accidentally miss), and sits
 * inside `.cm-table-scroll` as ordinary scrolled content rather than as
 * some separately-positioned overlay — which is exactly why this fix needs
 * no scroll-position math at all to "remain aligned while scrolling": a
 * real DOM child of the scrolling container is already correctly
 * positioned by the browser's own native scrolling, the same reasoning
 * `tableSelectionOverlay.ts`'s own column/row/range functions rely on for
 * their absolutely-positioned overlay, applied here to an element that
 * needs no separate overlay in the first place.
 */
describe('table selection halo — geometry targets the actual <table>, not the scroll viewport', () => {
  it('the halo\'s CSS target selector matches a real, unique <table> nested inside .cm-table-wrapper-selected > .cm-table-scroll', () => {
    const doc = `${BASIC_TABLE}\n`;
    const view = mount(doc);
    const table = findAllTables(view.state)[0]!;
    view.dispatch({ selection: { anchor: doc.length }, effects: tableDeletionSelectionChanged.of(table.from) });

    const haloedWrapper = view.dom.querySelector('.cm-table-wrapper.cm-table-wrapper-selected');
    expect(haloedWrapper).not.toBeNull();

    // Exactly what `.cm-editor .cm-table-wrapper-selected table` (the CSS
    // rule) selects: a `<table>` descendant, reached through the scroll
    // container and its own `.cm-table-inner` child
    // (`tableWidget.css`'s own doc comment on why that layer exists), not a
    // sibling/cousin element the selector would miss.
    const matchedByRule = haloedWrapper!.querySelector(':scope > .cm-table-scroll table');
    expect(matchedByRule).not.toBeNull();

    // Exactly one — if the widget ever rendered more than one <table>
    // under the same wrapper, `table` in the CSS selector would paint all
    // of them, silently changing what "the halo" visually covers.
    expect(haloedWrapper!.querySelectorAll('table')).toHaveLength(1);
  });

  it('the halo\'s target <table> is real scrolled content of .cm-table-scroll, not a sibling overlay needing its own scroll-position conversion', () => {
    // A small table (no explicit widths) still renders its own single
    // <table>, nested inside .cm-table-scroll's own .cm-table-inner child —
    // the same relationship an explicit-width table has
    // (`tableWidgetWidthArchitecture.test.ts`'s own DOM tests) —
    // confirming this fix's geometry source is identical regardless of
    // whether the table has explicit widths or not: there is no separate
    // "narrow table" code path that needs its own coverage here.
    const doc = `${BASIC_TABLE}\n`;
    const view = mount(doc);
    const table = findAllTables(view.state)[0]!;
    view.dispatch({ selection: { anchor: doc.length }, effects: tableDeletionSelectionChanged.of(table.from) });

    const scroll = view.dom.querySelector('.cm-table-wrapper-selected > .cm-table-scroll');
    expect(scroll).not.toBeNull();
    expect(scroll!.querySelector(':scope > .cm-table-layout > .cm-table-inner > table')).not.toBeNull();
    // Not `.cm-table-wrapper--explicit-widths` — this table has no
    // `{table-col-widths=...}` metadata, yet the halo's own target
    // element (`<table>`) is structured identically either way.
    expect(view.dom.querySelector('.cm-table-wrapper--explicit-widths')).toBeNull();
  });
});

describe('tableWidget.css — native ::selection suppression', () => {
  const css = readFileSync(join(__dirname, 'tableWidget.css'), 'utf8');

  it('suppresses native ::selection painting inside .cm-table-widget', () => {
    const match = css.match(/\.cm-editor\s+\.cm-table-widget\s+::selection\s*\{([^}]*)\}/);

    expect(match, '.cm-editor .cm-table-widget ::selection rule not found').not.toBeNull();
    expect(match![1]).toMatch(/background\s*:\s*transparent\s*;/);
  });

  it('keeps the general static-widget suppression non-important', () => {
    const match = css.match(/\.cm-editor\s+\.cm-table-widget\s+::selection\s*\{([^}]*)\}/);

    expect(match, '.cm-editor .cm-table-widget ::selection rule not found').not.toBeNull();
    expect(match![1]).not.toMatch(/!important/);
  });

  it('explicitly suppresses native selection on active cell lines and their inline descendants without targeting prose', () => {
    const match = css.match(/\.cm-editor\s+\.cm-table-widget\s+\.cm-line::selection,\s*\.cm-editor\s+\.cm-table-widget\s+\.cm-line\s+\*::selection\s*\{([^}]*)\}/);
    expect(match, 'nested line and descendant suppression rule not found').not.toBeNull();
    expect(match![1]).toMatch(/background-color\s*:\s*transparent\s*!important\s*;/);
    const view = mount("Above.\n\n" + BASIC_TABLE + "\n\nBelow.");
    const table = findAllTables(view.state)[0]!;
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(table.from, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    const line = nested.contentDOM.querySelector('.cm-line')!;
    const prose = view.contentDOM.querySelector(':scope > .cm-line')!;
    expect(line.matches('.cm-editor .cm-table-widget .cm-line')).toBe(true);
    expect(prose.matches('.cm-editor .cm-table-widget .cm-line')).toBe(false);
    const before = view.state.doc.toString();
    nested.dispatch({ selection: { anchor: 0, head: nested.state.doc.length } });
    expect(nested.state.selection.main.empty).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.doc.toString()).toBe(before);
    expect(view.dom.querySelector('.cm-table-widget.cm-block-range-selected')).toBeNull();
  });
});

describe('shared document range paint for rendered tables', () => {
  it('paints the whole table on select-all and clears the paint on cell activation', () => {
    const doc = `Above.\n\n${BASIC_TABLE}\n\nBelow.`;
    const view = mount(doc);
    const root = () => view.dom.querySelector('.cm-table-widget')!;
    expect(root().classList.contains('cm-block-range-selected')).toBe(false);
    selectAll(view);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(doc.length);
    expect(root().classList.contains('cm-block-range-selected')).toBe(true);
    expect(root().querySelector('.cm-table-inner table')).not.toBeNull();
    clickCell(findCell(view, 'a'));
    expect(root().classList.contains('cm-block-range-selected')).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('keeps deletion arming distinct from document range paint', () => {
    const view = mount(`${BASIC_TABLE}\n`);
    const table = findAllTables(view.state)[0]!;
    view.dispatch({ selection: { anchor: view.state.doc.length }, effects: tableDeletionSelectionChanged.of(table.from) });
    expect(view.dom.querySelector('.cm-table-wrapper-selected')).not.toBeNull();
    expect(view.dom.querySelector('.cm-table-widget.cm-block-range-selected')).toBeNull();
    expect(view.state.selection.main.empty).toBe(true);
    const armed = view.dom.querySelector('.cm-table-widget[data-table-root-selected="true"]');
    expect(armed?.querySelector(':scope > .cm-table-wrapper > .cm-table-scroll > .cm-table-layout > .cm-table-inner')).not.toBeNull();
    expect(view.dom.querySelector('.cm-table-selection-overlay-visible')).toBeNull();
    const css = readFileSync(join(__dirname, '../blockRangeSelection.css'), 'utf8');
    const tint = css.slice(css.indexOf(".cm-editor .cm-table-widget[data-table-root-selected='true']",
      css.indexOf('/* One tint')), css.indexOf('content:', css.indexOf('/* One tint')));
    expect(tint).toContain(".cm-editor .cm-table-widget[data-table-root-selected='true']");
    expect(tint).toContain('.cm-editor .cm-table-widget.cm-block-range-selected');
    expect(css).toMatch(/background: var\(--surface-selected-accent\);/);
  });
});

describe('neutral table focus — no additional selection paint', () => {
  it('suppresses the native outline only on the editable projection focus target', async () => {
    const css = readFileSync(join(__dirname, 'tableWidget.css'), 'utf8');
    const rule = css.match(/\.cm-editor\s+\.cm-table-widget\[data-table-engine-cells='true'\]:focus\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/outline\s*:\s*none\s*;/);
    const view = mount(BASIC_TABLE);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const widget = view.dom.querySelector<HTMLElement>('.cm-table-widget')!;
    // Frame clicks are now explicit root selection. Test neutral focus
    // through the real hidden-caret repair owner instead.
    controller.close();
    view.dispatch({ selection: { anchor: BASIC_TABLE.length } });
    view.focus();
    await Promise.resolve();
    expect(document.activeElement).toBe(widget);
    expect(widget.matches(".cm-editor .cm-table-widget[data-table-engine-cells='true']:focus")).toBe(true);
    expect(controller.nested).toBeNull();
    expect(widget.dataset.tableRootSelected).toBe('false');
    expect(widget.classList.contains('cm-block-range-selected')).toBe(false);
    expect(widget.querySelector('.cm-table-selection-overlay-visible')).toBeNull();
    expect(view.state.doc.toString()).toBe(BASIC_TABLE);
    // Intentional selection still belongs to the existing overlay.
    expect(controller.selectBlock(0)).toBe(true);
    expect(widget.querySelector('.cm-table-wrapper-selected')).not.toBeNull();
    expect(view.state.doc.toString()).toBe(BASIC_TABLE);
  });
});
