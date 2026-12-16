// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { history, undo, redo, undoDepth, redoDepth, historyKeymap, isolateHistory } from '@codemirror/commands';
import { tableCellEditor } from '../engine/tableCellEditor';
import { inSemanticBlockMode } from '../../semantic-block-selection/semanticBlockMode';
import { selectedSemanticBlocks } from '../../semantic-block-selection/semanticBlockRanges';
import { clearClipboardTextEvidence } from '@shared/clipboard/clipboardProvenance';
import { installTableHeaderSync, writeTableHeaderRow, writeTableHeaderColumn } from '@shared/preferences/tableHeaderPreference';
import { buildTableShortcutMarkdown, insertTableOnShortcutSpace } from '../../enter/tableCreateSpaceShortcut';
import { resolveTableHandleMenuAnchor, type OnTableHandleMenuChange } from './tableHandleMenuSync';
import type { TableCommand } from '../engine/tableCommands';
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { completionStatus, currentCompletions, startCompletion } from '@codemirror/autocomplete';
import { completionPopupDOM } from '../../completion-popup/completionTooltipSpace';

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../../buildEditorExtensions';
import { createEditorView } from '../../createEditorView';
import { refreshInlinePresentation } from '../../highlight/refreshEditorPresentation';
import { openExternalUrl } from '@shared/native-interaction/openExternalUrl';
import { cspNonceExtension } from '../../cspNonce';
import { editorTheme } from '../../editorTheme';
import { clearUrlPasteEntry, getUrlPasteEntries } from '../../link/url-paste/urlPasteChoiceState';
import { readDateFormatChoice, writeDateFormatChoice } from '@shared/time/dateFormatPreference';

vi.mock('@shared/native-interaction/openExternalUrl', () => ({ openExternalUrl: vi.fn() }));

/** Live editor integration using the production extension set. */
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

function mount(doc: string, readOnly: boolean, onMenu?: OnTableHandleMenuChange,
  overrides: Partial<BuildEditorExtensionsOptions> = {}, canEdit?: () => boolean): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: buildEditorExtensions({
        ...REQUIRED,
        ...overrides,
        readOnly,
        onOpenTableHandleMenu: () => onMenu,
        hostPageId: 'test-page',
      }),
    }),
    parent,
    dispatchTransactions: canEdit
      ? (transactions, view) => {
          if (!transactions.some(tr => tr.docChanged) || canEdit()) view.update(transactions);
        }
      : undefined,
  });
  mountedViews.push(view);
  return view;
}

const selected = (view: EditorView) => Array.from(view.dom.querySelectorAll('.cm-table-engine-selected [data-cell]'))
  .map(cell => (cell as HTMLElement).dataset.cell);

/** The stable per-cell mount point (M5 DOM-structure fix) — this is where a real click actually lands (it visually fills the `<th>`/`<td>`), and where the cell's own `mousedown` listener is attached; dispatching on the `<th>`/`<td>` itself wouldn't bubble down to it. */
function wrapperOf(cell: Element): Element {
  const wrapper = cell.querySelector(':scope > .cm-table-cell-wrapper');
  if (!wrapper) {
    throw new Error('cell has no .cm-table-cell-wrapper: ' + cell.outerHTML);
  }
  return wrapper;
}

/**
 * A plain click, end to end. Activation itself happens synchronously on
 * `mousedown` (cell-first — `beginCellDragTracking`, `tableCellRangeSelection.ts`,
 * never defers it), so `mousedown` alone would already be enough for these
 * tests' own assertions; `mouseup` is still dispatched to match a real
 * click's own two events and to let `beginCellDragTracking`'s own
 * per-gesture listeners clean themselves up, rather than leaking across
 * tests. Dispatched on `document` — that's where its listeners live, not
 * the cell itself, matching how a real click's two events already bubble
 * there regardless of origin.
 */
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

const TABLE = '| Name | Role |\n| --- | --- |\n| Vik | Designer |';

describe('table live wiring — DOM structure', () => {
  it.each([false, true])('paints independent overflow edges without editing source (readOnly=%s)', (readOnly) => {
    const view = mount(TABLE, readOnly);
    const wrapper = view.dom.querySelector<HTMLElement>('.cm-table-wrapper')!;
    const scroll = wrapper.querySelector<HTMLElement>('.cm-table-scroll')!;
    const table = scroll.querySelector('table')!;
    const before = view.state.doc.toString();
    const selection = view.state.selection;
    const depth = undoDepth(view.state);
    let viewportWidth = 300;
    let tableWidth = 600;
    let offset = 0;
    Object.defineProperty(scroll, 'clientWidth', { configurable: true, get: () => viewportWidth });
    vi.spyOn(wrapper, 'getBoundingClientRect').mockImplementation(() => new DOMRect(100, 100, 200, 84));
    vi.spyOn(scroll, 'getBoundingClientRect').mockImplementation(() => new DOMRect(50, 92, viewportWidth, 110));
    vi.spyOn(table, 'getBoundingClientRect').mockImplementation(() => new DOMRect(58 - offset, 100, tableWidth, 84));
    const update = () => scroll.dispatchEvent(new Event('scroll'));
    const edges = () => [
      wrapper.classList.contains('cm-table-overflow-left'),
      wrapper.classList.contains('cm-table-overflow-right'),
    ];
    update();
    expect(edges()).toEqual([false, true]);
    expect(wrapper.style.getPropertyValue('--cm-table-fade-left')).toBe('-50px');
    expect(wrapper.style.getPropertyValue('--cm-table-fade-right')).toBe('250px');
    expect(wrapper.style.getPropertyValue('--cm-table-fade-height')).toBe('84px');
    offset = 150;
    update();
    expect(edges()).toEqual([true, true]);
    // The actual table edge is visible even if the control gutter can scroll farther.
    offset = 308;
    update();
    expect(edges()).toEqual([true, false]);
    offset = 0;
    viewportWidth = 650;
    update();
    expect(edges()).toEqual([false, false]);
    viewportWidth = 300;
    tableWidth = 280;
    update();
    expect(edges()).toEqual([false, false]);
    expect(view.state.doc.toString()).toBe(before);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('the widget is a div.cm-table-widget[contenteditable=false] wrapping a div.cm-table-wrapper wrapping a div.cm-table-scroll wrapping a div.cm-table-layout wrapping a div.cm-table-inner wrapping the real <table>', () => {
    const view = mount(TABLE, true);

    const widget = view.dom.querySelector(':scope .cm-table-widget');
    expect(widget?.tagName).toBe('DIV');
    expect((widget as HTMLElement)?.contentEditable).toBe('false');

    const wrapper = widget?.querySelector(':scope > .cm-table-wrapper');
    expect(wrapper?.tagName).toBe('DIV');

    // .cm-table-scroll (not table directly) is .cm-table-wrapper's own
    // child — split out so the column/row handle overlay
    // (tableHandleOverlay.ts), anchored on .cm-table-wrapper itself, is
    // never clipped, and to give the selection overlay
    // (tableSelectionOverlay.ts) its own scroll-following coordinate
    // space. See tableWidget.css's own comment on
    // .cm-table-wrapper/.cm-table-scroll.
    const scroll = wrapper?.querySelector(':scope > .cm-table-scroll');
    expect(scroll?.tagName).toBe('DIV');

    // Quick-add controls have their own layout track; the table and its row
    // control remain inside the intrinsic-width inner track.
    const layout = scroll?.querySelector(':scope > .cm-table-layout');
    expect(layout?.tagName).toBe('DIV');
    const inner = layout?.querySelector(':scope > .cm-table-inner');
    expect(inner?.tagName).toBe('DIV');

    const table = inner?.querySelector(':scope > table');
    expect(table).not.toBeNull();
    expect(table?.className).toBe(''); // the <table> itself carries no class — cm-table-widget is the outer div now
  });

  it('every header and data cell wraps its content in one .cm-table-cell-wrapper, both structural elements otherwise empty of content', () => {
    const view = mount(TABLE, true);

    const cells = view.dom.querySelectorAll('th, td');
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of Array.from(cells)) {
      expect(cell.children).toHaveLength(1);
      expect(cell.children[0]?.classList.contains('cm-table-cell-wrapper')).toBe(true);
    }
    expect(findCell(view, 'Vik').querySelector('.cm-table-cell-wrapper')?.textContent).toBe('Vik');
  });
});

describe('engine staged keyboard interaction (M5 candidate)', () => {
  const doc = 'Before\n\n' + TABLE + '\n\nAfter';
  const host = (view: EditorView, row: number, col: number) =>
    view.dom.querySelector<HTMLElement>(`[data-table-engine-cells="true"] [data-cell="${row},${col}"]`)!;
  const key = (target: Element, name: string, shiftKey = false, ctrlKey = false) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, ctrlKey, bubbles: true, cancelable: true }));

  it('reuses the same outline and grid geometry for editing and explicit selection', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    const scroll = view.dom.querySelector<HTMLElement>('.cm-table-scroll')!;
    const overlay = scroll.querySelector<HTMLElement>('.cm-table-selection-overlay')!;
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, width, height, right: left + width, bottom: top + height } as DOMRect);
    vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(rect(20, 30, 400, 100));
    const cells = view.dom.querySelectorAll('th,td');
    for (let i = 0; i < cells.length; i++) vi.spyOn(cells[i]!, 'getBoundingClientRect')
      .mockReturnValue(rect(20 + (i % 2) * 100, 30 + Math.floor(i / 2) * 36, 100, 36));
    const visible = () => overlay.classList.contains('cm-table-selection-overlay-visible');
    const assertOutline = (row: number, col: number) => {
      expect(scroll.querySelectorAll('.cm-table-selection-overlay')).toHaveLength(1);
      expect(scroll.querySelector('.cm-table-selection-overlay')).toBe(overlay);
      expect(visible()).toBe(true);
      expect(overlay.style.left).toBe((col * 100 - 1) + 'px');
      expect(overlay.style.top).toBe((row * 36 - 1) + 'px');
      expect(overlay.style.width).toBe('102px');
      expect(overlay.style.height).toBe('38px');
    };
    const editing = (row: number, col: number) => {
      assertOutline(row, col);
      expect(selected(view)).toEqual([]);
      expect(controller.nested!.dom.parentElement).toBe(host(view, row, col));
      expect(document.activeElement).toBe(controller.nested!.contentDOM);
    };
    const sequential = () => Array.from(view.dom.querySelectorAll<HTMLElement>('button, [tabindex], [contenteditable="true"]'))
      .filter(element => element.tabIndex >= 0);
    expect(sequential()).toEqual([view.contentDOM]);
    expect(visible()).toBe(false);
    clickCell(findCell(view, 'Name'));
    editing(0, 0);
    expect(controller.nested!.contentDOM.tabIndex).toBe(-1);
    expect(sequential()).toEqual([view.contentDOM]);
    key(controller.nested!.contentDOM, 'Tab');
    editing(0, 1);
    key(controller.nested!.contentDOM, 'Enter');
    editing(1, 1);
    key(controller.nested!.contentDOM, 'Tab', true);
    editing(1, 0);
    key(controller.nested!.contentDOM, 'ArrowRight');
    editing(1, 1);
    key(controller.nested!.contentDOM, 'Escape');
    expect(controller.nested).toBeNull();
    expect(selected(view)).toEqual(['1,1']);
    assertOutline(1, 1);
    expect(host(view, 1, 1).tabIndex).toBe(-1);
    expect(sequential()).toEqual([view.contentDOM]);
    key(host(view, 1, 1), 'F2');
    editing(1, 1);
    clickCell(findCell(view, 'Role'));
    editing(0, 1);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(visible()).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
    const readonly = mount(doc, true);
    clickCell(findCell(readonly, 'Designer'));
    expect(readonly.dom.querySelector('.cm-table-selection-overlay')).toBeNull();
  });

  it('Tab and Shift-Tab edit successive cells at the end, wrap rows, and retain Escape/F2 selection', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Name'));
    const controller = view.plugin(tableCellEditor)!;
    const depth = undoDepth(view.state);
    const redo = redoDepth(view.state);
    for (const [backwards, expected] of [[false, 'Role'], [false, 'Vik'], [false, 'Designer'], [true, 'Vik'], [true, 'Role'], [true, 'Name']] as const) {
      const previous = controller.nested!;
      key(previous.contentDOM, 'Tab', backwards);
      const nested = controller.nested!;
      expect(previous.dom.isConnected).toBe(false);
      expect(nested).not.toBe(previous);
      expect(nested.state.doc.toString()).toBe(expected);
      expect(nested.state.selection.main.empty).toBe(true);
      expect(nested.state.selection.main.head).toBe(expected.length);
      expect(document.activeElement).toBe(nested.contentDOM);
      expect(view.dom.querySelectorAll('.cm-table-widget .cm-editor')).toHaveLength(1);
      expect(selected(view)).toEqual([]);
    }
    const nested = controller.nested!;
    key(nested.contentDOM, 'Escape');
    expect(nested.dom.isConnected).toBe(false);
    expect(selected(view)).toEqual(['0,0']);
    expect(document.activeElement).toBe(host(view, 0, 0));
    key(host(view, 0, 0), 'F2');
    expect(controller.nested!.state.doc.toString()).toBe('Name');
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(depth);
    expect(redoDepth(view.state)).toBe(redo);
  });

  it.each(['', 'First<br>Last', 'Designer'])('Tab activates destination and typing appends: %s', destination => {
    const source = doc.replace('| Vik | Designer |', '| Vik | ' + destination + ' |');
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Vik'));
    const controller = view.plugin(tableCellEditor)!;
    const depth = undoDepth(view.state);
    key(controller.nested!.contentDOM, 'Tab');
    const nested = controller.nested!;
    expect(nested.state.doc.toString()).toBe(destination.replace('<br>', '\n'));
    expect(nested.state.selection.main.head).toBe(destination.replace('<br>', '\n').length);
    expect(nested.state.selection.main.empty).toBe(true);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
    nested.dispatch({ ...nested.state.replaceSelection('!'), userEvent: 'input.type' });
    const edited = source.replace('| Vik | ' + destination + ' |', '| Vik | ' + destination + '! |');
    expect(nested.state.doc.toString()).toBe(destination.replace('<br>', '\n') + '!');
    expect(view.state.doc.toString()).toBe(edited);
    expect(undoDepth(view.state)).toBe(depth + 1);
    key(nested.contentDOM, 'Tab', true);
    expect(controller.nested!.state.doc.toString()).toBe('Vik');
    expect(controller.nested!.state.selection.main.head).toBe(3);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(edited);
  });

  it('Tab and Shift-Tab from an intentional cell selection activate the next or previous editor', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Name'));
    const controller = view.plugin(tableCellEditor)!;
    key(controller.nested!.contentDOM, 'Escape');
    expect(selected(view)).toEqual(['0,0']);
    key(host(view, 0, 0), 'Tab');
    expect(controller.nested!.state.doc.toString()).toBe('Role');
    expect(controller.nested!.state.selection.main.head).toBe(4);
    expect(selected(view)).toEqual([]);
    key(controller.nested!.contentDOM, 'Escape');
    expect(selected(view)).toEqual(['0,1']);
    key(host(view, 0, 1), 'Tab', true);
    expect(controller.nested!.state.doc.toString()).toBe('Name');
    expect(controller.nested!.state.selection.main.head).toBe(4);
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('Shift-Tab from the first cell preserves the active editor despite preceding Markdown', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Name'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 1, head: 3 } });
    const before = nested.state.selection;
    key(nested.contentDOM, 'Tab', true);
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.eq(before)).toBe(true);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('Shift-Tab at the first document position preserves the active editor', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Name'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 2 } });
    key(nested.contentDOM, 'Tab', true);
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.main.head).toBe(2);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it('Enter edits vertically at the end of the destination cell without changing source or history', () => {
    const source = doc.replace('| Vik | Designer |', '| Vik | Designer |\n| Sam | Writer |');
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    const depth = undoDepth(view.state);
    const redo = redoDepth(view.state);
    clickCell(findCell(view, 'Role'));
    const initial = controller.nested!;
    for (const [backwards, expected] of [[false, 'Designer'], [false, 'Writer']] as const) {
      key(controller.nested!.contentDOM, 'Enter', backwards);
      expect(controller.nested!.state.doc.toString()).toBe(expected);
      expect(controller.nested!.state.selection.main.empty).toBe(true);
      expect(controller.nested!.state.selection.main.head).toBe(expected.length);
      expect(selected(view)).toEqual([]);
      expect(document.activeElement).toBe(controller.nested!.contentDOM);
    }
    expect(initial.dom.isConnected).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
    expect(redoDepth(view.state)).toBe(redo);
  });

  it.each(['', 'First<br>Last', 'Designer'])('Enter lands at the editable end and typing appends: %s', destination => {
    const source = doc.replace('| Vik | Designer |', '| Vik | ' + destination + ' |');
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Role'));
    const controller = view.plugin(tableCellEditor)!;
    const depth = undoDepth(view.state);
    key(controller.nested!.contentDOM, 'Enter');
    const nested = controller.nested!;
    expect(nested.state.doc.toString()).toBe(destination.replace('<br>', '\n'));
    expect(nested.state.selection.main.empty).toBe(true);
    expect(nested.state.selection.main.head).toBe(destination.replace('<br>', '\n').length);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
    nested.dispatch({ ...nested.state.replaceSelection('!'), userEvent: 'input.type' });
    expect(nested.state.doc.toString()).toBe(destination.replace('<br>', '\n') + '!');
    expect(view.state.doc.toString()).toBe(source.replace('| Vik | ' + destination + ' |', '| Vik | ' + destination + '! |'));
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('Enter from a caret-free cell goes down to the end; selected Shift-Enter goes up to the end', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Name'));
    const controller = view.plugin(tableCellEditor)!;
    const depth = undoDepth(view.state);
    key(controller.nested!.contentDOM, 'Tab');
    expect(controller.nested!.state.doc.toString()).toBe('Role');
    key(controller.nested!.contentDOM, 'Escape');
    expect(selected(view)).toEqual(['0,1']);
    key(host(view, 0, 1), 'Enter');
    expect(controller.nested!.state.doc.toString()).toBe('Designer');
    expect(controller.nested!.state.selection.main.head).toBe('Designer'.length);
    key(controller.nested!.contentDOM, 'Escape');
    expect(selected(view)).toEqual(['1,1']);
    key(host(view, 1, 1), 'Enter', true);
    expect(controller.nested!.state.doc.toString()).toBe('Role');
    expect(controller.nested!.state.selection.main.head).toBe('Role'.length);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('preserves the editing cell, caret and source at the last row on Enter', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Vik'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 1 } });
    const depth = undoDepth(view.state);
    expect(key(nested.contentDOM, 'Enter')).toBe(false);
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.main.head).toBe(1);
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('Shift-Enter inserts a visual break in the current cell, keeps exact source and root history', () => {
    const view = mount(doc, false);
    // mount() installs feature extensions only; mirror the root history in createEditorView.
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Designer'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 3 } });
    const depth = undoDepth(view.state);
    expect(key(nested.contentDOM, 'Enter', true)).toBe(false);
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toBe('Des\nigner');
    expect(nested.state.selection.main.head).toBe(4);
    expect(nested.state.doc.lines).toBe(2);
    expect(view.state.doc.toString()).toBe(doc.replace('Designer', 'Des<br>igner'));
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace('Designer', 'Des<br>igner'));
    // Static/read-only projection has the same break and no nested editor.
    const readonly = mount(view.state.doc.toString(), true);
    // Read-only projections intentionally omit data-table-engine-cells.
    const readonlyCell = readonly.dom.querySelector<HTMLElement>('.cm-table-widget [data-cell="1,1"]');
    expect(readonlyCell).not.toBeNull();
    expect(readonlyCell!.querySelectorAll('br')).toHaveLength(1);
    expect(readonlyCell!.textContent).toBe('Designer');
    expect(readonly.dom.querySelector('.cm-table-widget .cm-editor')).toBeNull();
    expect(readonly.plugin(tableCellEditor)?.nested ?? null).toBeNull();
  });

  it('repeated trailing Shift-Enter keeps the cursor after each break without adding source placeholders', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Designer'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 'Designer'.length } });
    for (let count = 1; count <= 3; count++) {
      key(nested.contentDOM, 'Enter', true);
      const raw = 'Designer' + '<br>'.repeat(count);
      expect(controller.nested).toBe(nested);
      expect(nested.state.doc.toString()).toBe('Designer' + '\n'.repeat(count));
      expect(nested.state.selection.main.head).toBe('Designer'.length + count);
      expect(document.activeElement).toBe(nested.contentDOM);
      expect(nested.state.doc.lines).toBe(count + 1);
      expect(nested.contentDOM.querySelectorAll('.cm-line')).toHaveLength(count + 1);
      expect(view.state.doc.toString()).toBe(doc.replace('Designer', raw));
    }
    nested.dispatch({ ...nested.state.replaceSelection('next'), userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe(doc.replace('Designer', 'Designer<br><br><br>next'));
    expect(nested.state.doc.toString()).not.toContain('\u200b');
  });

  it('keeps native arrow motion inside each real empty line before crossing the cell boundary', () => {
    const source = doc.replace('Designer', 'Designer<br><br><br>');
    const view = mount(source, false);
    clickCell(findCell(view, 'Designer'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    expect(nested.state.doc.lines).toBe(4);
    nested.dispatch({ selection: { anchor: 'Designer'.length } });
    // jsdom has no layout. Supply the native command's measured
    // destination, and assert the table controller does not intercept it.
    const move = vi.spyOn(nested, 'moveVertically').mockImplementation((range, forward) => {
      const line = nested.state.doc.lineAt(range.head);
      const target = nested.state.doc.line(line.number + (forward ? 1 : -1));
      return EditorSelection.cursor(target.from);
    });
    for (const line of [2, 3, 4]) {
      key(nested.contentDOM, 'ArrowDown');
      expect(controller.nested).toBe(nested);
      expect(nested.state.doc.lineAt(nested.state.selection.main.head).number).toBe(line);
    }
    for (const line of [3, 2, 1]) {
      key(nested.contentDOM, 'ArrowUp');
      expect(controller.nested).toBe(nested);
      expect(nested.state.doc.lineAt(nested.state.selection.main.head).number).toBe(line);
    }
    expect(move).toHaveBeenCalledTimes(6);
    move.mockRestore();
    expect(view.state.doc.toString()).toBe(source);
  });

  it('Shift-Enter replaces a selection, and Backspace removes the break atomically', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Designer'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 3, head: 5 } });
    key(nested.contentDOM, 'Enter', true);
    expect(nested.state.doc.toString()).toBe('Des\nner');
    expect(nested.state.selection.main.head).toBe(4);
    key(nested.contentDOM, 'Backspace');
    expect(nested.state.doc.toString()).toBe('Desner');
    expect(view.state.doc.toString()).toBe(doc.replace('Designer', 'Desner'));
  });

  it.each(['|-|', '| - |'])('selects the entire table created by %s + Space, with one undo and redo', trigger => {
    const view = mount(trigger, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    view.dispatch({ selection: { anchor: trigger.length } });
    view.focus();
    const depth = undoDepth(view.state);
    expect(insertTableOnShortcutSpace(view)).toBe(true);
    const source = buildTableShortcutMarkdown();
    expect(view.state.doc.toString()).toBe(source + '\n');
    expect(selected(view)).toEqual([]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(source);
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    expect(document.activeElement).toBe(view.contentDOM);
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(trigger);
    expect(selected(view)).toEqual([]);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source + '\n');
    expect(selected(view)).toEqual([]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(source);
    clickCell(view.dom.querySelector('td')!);
    expect(view.plugin(tableCellEditor)!.nested).not.toBeNull();
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(source + '\n');
  });

  it('selects a newly inserted Markdown table but not an existing table or external refresh', () => {
    const view = mount('', false);
    view.focus();
    view.dispatch({ changes: { from: 0, insert: TABLE }, selection: { anchor: TABLE.length }, userEvent: 'input.type' });
    expect(selected(view)).toEqual([]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(TABLE);
    expect(document.activeElement).toBe(view.contentDOM);
    const existing = mount(TABLE, false);
    expect(selected(existing)).toEqual([]);
    expect(inSemanticBlockMode(existing.state)).toBe(false);
    const external = mount('', false);
    external.dispatch({ changes: { from: 0, insert: TABLE } });
    expect(selected(external)).toEqual([]);
    expect(inSemanticBlockMode(external.state)).toBe(false);
  });

  it('progressively selects cell text, the root table block, then all document blocks', () => {
    const view = mount(doc, false);
    const controller = view.plugin(tableCellEditor)!;
    clickCell(findCell(view, 'Vik'));
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 1 } });
    key(nested.contentDOM, 'a', false, true);
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.main.from).toBe(0);
    expect(nested.state.selection.main.to).toBe(nested.state.doc.length);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    key(nested.contentDOM, 'a', false, true);
    expect(controller.nested).toBeNull();
    expect(document.activeElement).toBe(view.contentDOM);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(TABLE);
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'a', code: 'KeyA', keyCode: 65,
      metaKey: /Mac|iPhone|iPad/i.test(navigator.platform),
      ctrlKey: !/Mac|iPhone|iPad/i.test(navigator.platform),
      bubbles: true, cancelable: true,
    }));
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Table', 'Paragraph']);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('skips the text stage for an empty cell or an already selected cell', () => {
    const source = 'Before\n\n| A | B |\n| --- | --- |\n|   | X |\n\nAfter';
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    const from = source.indexOf('| A');
    expect(controller.enterCell(from, { row: 1, col: 0 }, 'start')).toBe(true);
    expect(controller.nested!.state.doc.length).toBe(0);
    key(controller.nested!.contentDOM, 'a', false, true);
    expect(controller.nested).toBeNull();
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(controller.enterCell(from, { row: 1, col: 1 }, 'start')).toBe(true);
    key(controller.nested!.contentDOM, 'Escape');
    key(host(view, 1, 1), 'a', false, true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('uses the range outline for a full cell range without changing the range semantics', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Designer'));
    key(view.plugin(tableCellEditor)!.nested!.contentDOM, 'Escape');
    key(host(view, 1, 1), 'ArrowLeft', true);
    key(host(view, 1, 0), 'ArrowUp', true);
    expect(selected(view)).toEqual(['0,0','0,1','1,0','1,1']);
    expect(view.dom.querySelector('.cm-table-wrapper-selected')).not.toBeNull();
    expect(view.dom.querySelector('.cm-table-selection-overlay-visible')).not.toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('clicking the table frame at EOF transfers cell editing to root block selection without focusing hidden text', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Name'));
    expect(view.plugin(tableCellEditor)!.nested).not.toBeNull();
    const depth = undoDepth(view.state);
    const wrapper = view.dom.querySelector('.cm-table-wrapper')!;
    const event = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
    wrapper.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(selected(view)).toEqual([]);
    expect(wrapper.classList.contains('cm-table-wrapper-selected')).toBe(true);
    expect(document.activeElement).toBe(view.contentDOM);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(TABLE.length);
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(undoDepth(view.state)).toBe(depth);
    clickCell(findCell(view, 'Role'));
    expect(view.plugin(tableCellEditor)!.nested).not.toBeNull();
    expect(wrapper.classList.contains('cm-table-wrapper-selected')).toBe(false);
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it('parks actual root focus at EOF without selecting the table', async () => {
    const view = mount(TABLE, false);
    view.dispatch({ selection: { anchor: TABLE.length } });
    view.focus();
    await Promise.resolve();
    expect(document.activeElement).toBe(view.dom.querySelector('.cm-table-widget'));
    expect(view.dom.querySelector('.cm-table-wrapper-selected')).toBeNull();
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it.each([
    { start: [0, 0], moves: ['ArrowRight'], head: [0, 1], text: 'Role' },
    { start: [0, 0], moves: ['ArrowRight', 'ArrowDown'], head: [1, 1], text: 'Designer' },
    { start: [1, 1], moves: ['ArrowLeft'], head: [1, 0], text: 'Vik' },
    { start: [1, 1], moves: ['ArrowLeft', 'ArrowUp'], head: [0, 0], text: 'Name' },
  ])('Enter resumes a cell range at its head: $text', ({ start, moves, head, text }) => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const c = view.plugin(tableCellEditor)!;
    const depth = undoDepth(view.state);
    clickCell(findCell(view, start[0] === 0 ? 'Name' : 'Designer'));
    key(c.nested!.contentDOM, 'Escape');
    let row = start[0]!;
    let col = start[1]!;
    for (const move of moves) {
      key(host(view, row, col), move, true);
      if (move === 'ArrowRight') col++;
      if (move === 'ArrowLeft') col--;
      if (move === 'ArrowDown') row++;
      if (move === 'ArrowUp') row--;
    }
    expect(selected(view).length).toBeGreaterThan(1);
    key(host(view, head[0]!, head[1]!), 'Enter');
    const nested = c.nested!;
    expect(nested.state.doc.toString()).toBe(text);
    expect(nested.state.selection.main.empty).toBe(true);
    expect(nested.state.selection.main.head).toBe(text.length);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('Enter from whole-table selection edits the first cell rather than navigating vertically', () => {
    const view = mount(TABLE, false);
    const c = view.plugin(tableCellEditor)!;
    expect(c.selectBlock(0)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    key(view.contentDOM, 'Enter');
    expect(c.nested!.state.doc.toString()).toBe('Name');
    expect(c.nested!.state.selection.main.head).toBe(0);
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it('Enter from an exact root table selection edits the first cell', () => {
    const view = mount(TABLE, false);
    view.dispatch({ selection: { anchor: 0, head: TABLE.length } });
    key(view.contentDOM, 'Enter');
    expect(view.plugin(tableCellEditor)!.nested!.state.doc.toString()).toBe('Name');
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it('table border or row-divider targets select the root table, not its cell grid', () => {
    const view = mount(TABLE, false);
    const c = view.plugin(tableCellEditor)!;
    for (const selector of ['table', 'tr']) {
      c.selectBlock(0);
      const event = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
      view.dom.querySelector(selector)!.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(selected(view)).toEqual([]);
      expect(view.dom.querySelector('.cm-table-wrapper-selected')).not.toBeNull();
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(TABLE);
    }
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it('quick-add at EOF does not select the whole table or focus hidden Markdown', async () => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    for (const label of ['Add row', 'Add column']) {
      view.dom.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!.click();
      await Promise.resolve();
      expect(selected(view)).toEqual([]);
      expect(view.dom.querySelector('.cm-table-wrapper-selected')).toBeNull();
      expect(document.activeElement).toBe(view.dom.querySelector('.cm-table-widget'));
    }
    expect(view.dom.querySelectorAll('tr')).toHaveLength(3);
    expect(view.dom.querySelectorAll('th')).toHaveLength(3);
    const widget = view.dom.querySelector<HTMLElement>('.cm-table-widget')!;
    expect(key(widget, 'z', false, true)).toBe(false);
    expect(view.dom.querySelectorAll('th')).toHaveLength(2);
  });

  it('Tab at EOF stays in the last cell without creating a line', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Designer'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    const before = nested.state.selection;
    key(nested.contentDOM, 'Tab');
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.eq(before)).toBe(true);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(selected(view)).toEqual([]);
  });

  it('Escape selects the active cell, Shift+arrows extend a reverse range, arrows collapse from head', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Designer'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    key(nested.contentDOM, 'Escape');
    expect(selected(view)).toEqual(['1,1']);
    key(host(view, 1, 1), 'ArrowLeft', true);
    key(host(view, 1, 0), 'ArrowUp', true);
    expect(selected(view)).toEqual(['0,0','0,1','1,0','1,1']);
    key(host(view, 0, 0), 'ArrowRight');
    expect(selected(view)).toEqual(['0,1']);
    key(host(view, 0, 1), 'Escape');
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('Shift+click extends from the active cell and outside click clears', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Designer'));
    host(view, 0, 0).dispatchEvent(new MouseEvent('mousedown', { shiftKey: true, bubbles: true, cancelable: true }));
    expect(selected(view)).toEqual(['0,0','0,1','1,0','1,1']);
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    key(host(view, 0, 0), 'x');
    expect(view.state.doc.toString()).toBe(doc);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(selected(view)).toEqual([]);
  });

  it('Tab at the last cell preserves the active editor despite following Markdown', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Designer'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 2 } });
    key(nested.contentDOM, 'Tab');
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.main.head).toBe(2);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([
    { name: 'Name', row: 0, col: 0, backwards: true },
    { name: 'Designer', row: 1, col: 1, backwards: false },
  ])('keeps the selected boundary cell $name without opening an editor', ({ name, row, col, backwards }) => {
    const view = mount(doc, false);
    clickCell(findCell(view, name));
    const controller = view.plugin(tableCellEditor)!;
    key(controller.nested!.contentDOM, 'Escape');
    const cell = host(view, row, col);
    key(cell, 'Tab', backwards);
    expect(controller.nested).toBeNull();
    expect(selected(view)).toEqual([`${row},${col}`]);
    expect(document.activeElement).toBe(cell);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('selected-cell typing replaces that cell, Delete clears a range without shifting neighbours', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    key(nested.contentDOM, 'Escape');
    key(host(view, 1, 0), 'x');
    const replacement = view.plugin(tableCellEditor)!.nested!;
    expect(replacement).not.toBe(nested);
    expect(replacement.state.doc.toString()).toBe('x');
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', 'x'));
    key(replacement.contentDOM, 'Escape');
    key(host(view, 1, 0), 'ArrowRight', true);
    key(host(view, 1, 1), 'Delete');
    expect(selected(view)).toEqual(['1,0','1,1']);
    expect(view.state.doc.toString()).toContain('|  |  |');
    expect(view.state.doc.toString()).toContain('| Name | Role |');
  });
});

describe('engine staged pointer selection (M6 candidate)', () => {
  const doc = 'Before\n\n' + TABLE + '\n\nAfter';
  const host = (view: EditorView, row: number, col: number) =>
    view.dom.querySelector<HTMLElement>(`[data-table-engine-cells="true"] [data-cell="${row},${col}"]`)!;
  const pointer = (target: EventTarget, type: string, buttons = 1, id = 1) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, buttons, clientX: 40, clientY: 20 });
    Object.defineProperties(event, { pointerId: { value: id }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    target.dispatchEvent(event);
    return event;
  };
  function hitTest(initial: Element) {
    const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    const hit = vi.fn(() => initial);
    Object.defineProperty(document, 'elementFromPoint', { value: hit, configurable: true });
    return { hit, restore: () => {
      if (original) Object.defineProperty(document, 'elementFromPoint', original);
      else Reflect.deleteProperty(document, 'elementFromPoint');
    } };
  }

  it('keeps native text editing within the anchor and hands off on crossing to a reverse rectangular range', () => {
    const view = mount(doc, false);
    const anchor = host(view, 1, 1);
    const controller = view.plugin(tableCellEditor)!;
    const h = hitTest(anchor);
    try {
      pointer(anchor, 'pointerdown');
      clickCell(anchor.parentElement!);
      const nested = controller.nested!;
      const within = pointer(document, 'pointermove');
      expect(within.defaultPrevented).toBe(false);
      expect(nested.dom.isConnected).toBe(true);
      h.hit.mockReturnValue(host(view, 0, 0));
      const crossing = pointer(document, 'pointermove');
      expect(crossing.defaultPrevented).toBe(true);
      expect(selected(view)).toEqual(['0,0', '0,1', '1,0', '1,1']);
      const bars = Array.from(view.dom.querySelectorAll<HTMLButtonElement>('.cm-table-quick-add'));
      expect(bars).toHaveLength(2);
      expect(bars.every(bar => bar.disabled)).toBe(true);
      bars.forEach(bar => bar.click());
      expect(view.state.doc.toString()).toBe(doc);
      expect(nested.dom.isConnected).toBe(false);
      expect(document.activeElement).toBe(host(view, 0, 0));
      h.hit.mockReturnValue(anchor);
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['1,1']);
      const tableFrom = doc.indexOf(TABLE);
      expect(controller.currentCellRange(tableFrom)).toEqual({top:1,bottom:1,left:1,right:1});
      expect(controller.currentActiveCell(tableFrom)).toBeNull();
      pointer(document, 'pointerup', 0);
      expect(controller.currentCellRange(tableFrom)).toBeNull();
      expect(controller.currentActiveCell(tableFrom)).toEqual({row:1,col:1});
      expect(bars.every(bar => !bar.disabled)).toBe(true);
      h.hit.mockReturnValue(host(view, 0, 0));
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['1,1']);
      expect(view.state.doc.toString()).toBe(doc);
    } finally { controller.cancelDrag(); h.restore(); }
  });

  it('starts and extends a range through cell padding, including the full table and back', () => {
    const view = mount(doc, false);
    const anchor = host(view, 0, 0);
    const controller = view.plugin(tableCellEditor)!;
    const h = hitTest(anchor.parentElement!);
    try {
      pointer(anchor.parentElement!, 'pointerdown');
      clickCell(anchor.parentElement!);
      h.hit.mockReturnValue(host(view, 1, 1).parentElement!);
      expect(pointer(document, 'pointermove').defaultPrevented).toBe(true);
      expect(selected(view)).toEqual(['0,0','0,1','1,0','1,1']);
      expect(view.dom.querySelector('.cm-table-selection-overlay-visible')).not.toBeNull();
      h.hit.mockReturnValue(host(view, 0, 1).parentElement!);
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['0,0','0,1']);
      h.hit.mockReturnValue(anchor.parentElement!);
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['0,0']);
      pointer(document, 'pointerup', 0);
      expect(view.state.doc.toString()).toBe(doc);
    } finally { controller.cancelDrag(); h.restore(); }
  });

  it('starts from an already active editor and ends the gesture on pointer cancellation', () => {
    const view = mount(doc, false);
    clickCell(findCell(view, 'Vik'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    const h = hitTest(host(view, 1, 1));
    try {
      pointer(nested.contentDOM, 'pointerdown');
      pointer(document, 'pointermove', 1, 2);
      expect(nested.dom.isConnected).toBe(true);
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['1,0', '1,1']);
      pointer(document, 'pointercancel', 0);
      h.hit.mockReturnValue(host(view, 0, 0));
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['1,0', '1,1']);
      expect(view.state.doc.toString()).toBe(doc);
    } finally { controller.cancelDrag(); h.restore(); }
  });

  it('does not transfer a drag to another table and cancels on external document edits', () => {
    const source = doc + '\n\n' + TABLE;
    const view = mount(source, false);
    const second = view.dom.querySelectorAll<HTMLElement>('[data-table-engine-cells="true"]')[1]!;
    const anchor = host(view, 1, 0);
    const controller = view.plugin(tableCellEditor)!;
    const h = hitTest(second.querySelector<HTMLElement>('[data-cell="0,0"]')!);
    try {
      pointer(anchor, 'pointerdown');
      clickCell(anchor.parentElement!);
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual([]);
      expect(controller.nested!.dom.isConnected).toBe(true);
      h.hit.mockReturnValue(host(view, 1, 1));
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual(['1,0', '1,1']);
      view.dispatch({ changes: { from: 0, insert: 'Prefix\n\n' } });
      pointer(document, 'pointermove');
      expect(selected(view)).toEqual([]);
      expect(view.state.doc.toString()).toBe('Prefix\n\n' + source);
    } finally { controller.cancelDrag(); h.restore(); }
  });
});

describe('engine staged clipboard and root history (M7 candidate)', () => {
  const doc = 'Before\n\n' + TABLE + '\n\nAfter';
  const host = (view: EditorView, row: number, col: number) =>
    view.dom.querySelector<HTMLElement>(`[data-table-engine-cells="true"] [data-cell="${row},${col}"]`)!;
  const key = (target: Element, name: string, shiftKey = false) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }));
  const fire = (target: Element, type: string, values: Record<string, string> = {}) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const data = { getData: (mime: string) => values[mime] ?? '', setData: (mime: string, value: string) => { values[mime] = value; }, clearData: () => { for (const mime of Object.keys(values)) delete values[mime]; }, files: [], types: Object.keys(values) };
    Object.defineProperty(event, 'clipboardData', { value: data });
    target.dispatchEvent(event);
    return { event, values };
  };
  const selectRange = (view: EditorView) => {
    clickCell(host(view, 1, 1).parentElement!);
    key(view.plugin(tableCellEditor)!.nested!.contentDOM, 'Escape');
    key(host(view, 1, 1), 'ArrowLeft', true);
  };
  it('tracks a pasted URL in the active cell and routes a menu choice through root history', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 0, head: 3 } });
    fire(nested.contentDOM, 'paste', { 'text/plain': 'https://example.com/path' });
    const [entry] = getUrlPasteEntries(nested.state);
    expect(entry).toMatchObject({ from: 0, to: 24, url: 'https://example.com/path' });
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', entry!.url));
    const menu = document.createElement('div');
    menu.className = 'cm-url-paste-menu';
    document.body.appendChild(menu);
    menu.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(view.plugin(tableCellEditor)!.nested).toBe(nested);
    menu.remove();
    view.dispatch({ annotations: isolateHistory.of('full') });
    nested.dispatch({ changes: { from: entry!.from, to: entry!.to, insert: `[](${entry!.url})` },
      selection: { anchor: entry!.from + 1 }, effects: clearUrlPasteEntry.of(entry!.id) });
    expect(getUrlPasteEntries(nested.state)).toEqual([]);
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', '[](https://example.com/path)'));
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', 'https://example.com/path'));
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
  it('copies Markdown in three formats, cuts once and restores the reverse selection on undo/redo', () => {
    const source = doc.replace('Vik', '**Vik**');
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    selectRange(view);
    const { event, values } = fire(host(view, 1, 0), 'copy');
    expect(event.defaultPrevented).toBe(true);
    expect(values['text/plain']).toBe('**Vik**\tDesigner');
    expect(values['text/html']).toContain('<strong>');
    expect(JSON.parse(values['application/x-clutter-table']!)).toEqual({ kind: 'clutter-table-range', version: 1, rows: [['**Vik**', 'Designer']] });
    expect(view.state.doc.toString()).toBe(source);
    fire(host(view, 1, 0), 'cut');
    const cleared = view.state.doc.toString();
    expect(cleared).toContain('|  |  |');
    expect(selected(view)).toEqual(['1,0','1,1']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(selected(view)).toEqual(['1,0','1,1']);
    expect(document.activeElement).toBe(host(view, 1, 0));
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(cleared);
    expect(selected(view)).toEqual(['1,0','1,1']);
  });
  it('does not restore a grid selection or take focus when another editor owns focus during replay', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    selectRange(view);
    fire(host(view, 1, 0), 'cut');
    const changed = view.state.doc.toString();
    expect(changed).not.toBe(doc);
    const other = mount(doc, false);
    selectRange(other);
    const focused = document.activeElement;
    expect(other.dom.contains(focused)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selected(view)).toEqual([]);
    expect(document.activeElement).toBe(focused);
    expect(selected(other)).toEqual(['1,0', '1,1']);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(changed);
    expect(selected(view)).toEqual([]);
    expect(document.activeElement).toBe(focused);
  });

  it('does not clear selected cells when the primary clipboard write throws', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    selectRange(view);
    const event = new Event('cut', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      setData() { throw new Error('denied'); },
    } });
    host(view, 1, 0).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selected(view)).toEqual(['1,0', '1,1']);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('pastes an expanding TSV grid from the geometric top-left of a reverse range, selecting the pasted rectangle', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    selectRange(view);
    const paste = fire(host(view, 1, 0), 'paste', { 'text/plain': 'A\tB\tC\nD\tE\tF' });
    expect(paste.event.defaultPrevented).toBe(true);
    const expanded = view.state.doc.toString();
    expect(expanded).toContain('| A | B | C |\n| D | E | F |');
    expect(selected(view)).toEqual(['1,0','1,1','1,2','2,0','2,1','2,2']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selected(view)).toEqual(['1,0','1,1']);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expanded);
    expect(selected(view)).toEqual(['1,0','1,1','1,2','2,0','2,1','2,2']);
  });
  it('pastes plain text at the editing caret and escapes raw pipes without changing neighbours', () => {
    const view = mount(doc, false);
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 1 } });
    fire(nested.contentDOM, 'paste', { 'text/plain': 'a|b' });
    expect(nested.state.doc.toString()).toBe('Va\\|bik');
    expect(view.state.doc.toString()).toBe(doc.replace('Vik','Va\\|bik'));
    expect(nested.dom.isConnected).toBe(true);
  });
  it.each([
    { slashes: 0, stored: 1 },
    { slashes: 1, stored: 1 },
    { slashes: 2, stored: 3 },
    { slashes: 3, stored: 3 },
  ])('preserves external Markdown pipe escaping ($slashes input slashes, $stored stored)', ({ slashes, stored }) => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 0, head: 3 } });
    const raw = 'a' + '\\'.repeat(stored) + '|b';
    const visible = 'a' + '\\'.repeat((stored - 1) / 2) + '|b';
    fire(nested.contentDOM, 'paste', { 'text/plain': 'a' + '\\'.repeat(slashes) + '|b' });
    expect(nested.state.doc.toString()).toBe(raw);
    expect(nested.contentDOM.textContent).toBe(visible);
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', raw));
    expect(nested.state.selection.main.head).toBe(raw.length);
    expect(view.dom.querySelector('[data-cell="1,1"]')?.textContent).toBe('Designer');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', raw));
  });

  it('inserts a copied single cell into the active caret, preserving surrounding text and Markdown', () => {
    const source = doc.replace('Designer', '**Designer**');
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(host(view, 1, 1).parentElement!);
    key(view.plugin(tableCellEditor)!.nested!.contentDOM, 'Escape');
    const { values } = fire(host(view, 1, 1), 'copy');
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 1 } });
    fire(nested.contentDOM, 'paste', values);
    expect(nested.state.doc.toString()).toBe('V**Designer**ik');
    expect(view.state.doc.toString()).toBe(source.replace('Vik', 'V**Designer**ik'));
    expect(nested.dom.isConnected).toBe(true);
    expect(nested.state.selection.main.head).toBe('V**Designer**'.length);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });
  it('inserts single-cell HTML and replaces only highlighted text in an active editor', () => {
    const view = mount(doc, false);
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 1, head: 2 } });
    fire(nested.contentDOM, 'paste', { 'text/html': '<table><tr><td>X</td></tr></table>', 'text/plain': 'X' });
    expect(nested.state.doc.toString()).toBe('VXk');
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', 'VXk'));
    expect(nested.dom.isConnected).toBe(true);
  });
  it('preserves compatible rich inline paste at the active caret through root history', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 0, head: 3 } });
    const paste = fire(nested.contentDOM, 'paste', {
      'text/html': '<p><strong>Bold</strong> <em>italic</em> <a href="https://example.com">link</a> [[Page|Alias]]</p>',
      'text/plain': 'Bold italic link [[Page|Alias]]',
    });
    const markdown = '**Bold** *italic* [link](https://example.com) [[Page\\|Alias]]';
    expect(paste.event.defaultPrevented).toBe(true);
    expect(nested.state.doc.toString()).toBe(markdown);
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', markdown));
    expect(nested.dom.isConnected).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', markdown));
  });
  it('preserves compatible rich inline paste in a selected cell without mounting an editor', () => {
    const view = mount(doc, false);
    clickCell(host(view, 1, 0).parentElement!);
    key(view.plugin(tableCellEditor)!.nested!.contentDOM, 'Escape');
    fire(host(view, 1, 0), 'paste', { 'text/html': '<strong>Bold</strong>', 'text/plain': 'Bold' });
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', '**Bold**'));
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    expect(selected(view)).toEqual(['1,0']);
  });
  it('still replaces a caret-free selected cell with a scalar clipboard payload', () => {
    const view = mount(doc, false);
    clickCell(host(view, 1, 0).parentElement!);
    key(view.plugin(tableCellEditor)!.nested!.contentDOM, 'Escape');
    fire(host(view, 1, 0), 'paste', { 'text/plain': 'New' });
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', 'New'));
    expect(selected(view)).toEqual(['1,0']);
  });
  it('still fills multiple cells when pasting a grid into an active editor', () => {
    const view = mount(doc, false);
    clickCell(host(view, 1, 0).parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 1 } });
    fire(nested.contentDOM, 'paste', { 'text/plain': 'One\tTwo' });
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', 'One').replace('Designer', 'Two'));
    expect(nested.dom.isConnected).toBe(false);
    expect(selected(view)).toEqual(['1,0','1,1']);
  });
  it('copies a real semantic table block and pastes its structured cells into a populated cell with expansion and one-step history', () => {
    const copied = '| **Name** | Role |\n| :--- | ---: |\n| First<br><br>Last | a\\|b |';
    const original = mount(copied, false);
    original.focus();
    expect(original.plugin(tableCellEditor)!.selectBlock(0)).toBe(true);
    expect(inSemanticBlockMode(original.state)).toBe(true);
    const { values } = fire(original.contentDOM, 'copy');
    expect(values['text/plain']).toBe(copied);
    try {
      const view = mount(doc, false);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      clickCell(host(view, 1, 1).parentElement!);
      const nested = view.plugin(tableCellEditor)!.nested!;
      nested.dispatch({ selection: { anchor: 2 } });
      const event = fire(nested.contentDOM, 'paste', values).event;
      expect(event.defaultPrevented).toBe(true);
      const expected = 'Before\n\n| Name | Role |  |\n| --- | --- | --- |\n| Vik | **Name** | Role |\n|  | First<br><br>Last | a\\|b |\n\nAfter';
      expect(view.state.doc.toString()).toBe(expected);
      expect(nested.dom.isConnected).toBe(false);
      expect(selected(view)).toEqual(['1,1','1,2','2,1','2,2']);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(selected(view)).toEqual(['1,1']);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(expected);
      expect(selected(view)).toEqual(['1,1','1,2','2,1','2,2']);
    } finally { clearClipboardTextEvidence(); }
  });

  it('pastes an exact source table into a blank paragraph and over a whole table block, preserving source alignment', () => {
    const copied = '| A | B |\n| :--- | ---: |\n| **X** | Y<br>Z |';
    const blank = mount('', false);
    blank.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    blank.focus();
    expect(fire(blank.contentDOM, 'paste', { 'text/plain': copied }).event.defaultPrevented).toBe(true);
    expect(blank.state.doc.toString()).toBe(copied + '\n');
    expect(inSemanticBlockMode(blank.state)).toBe(true);
    expect(blank.state.sliceDoc(blank.state.selection.main.from, blank.state.selection.main.to)).toBe(copied);
    expect(undoDepth(blank.state)).toBe(1);
    expect(undo(blank)).toBe(true);
    expect(blank.state.doc.toString()).toBe('');
    expect(redo(blank)).toBe(true);
    expect(blank.state.doc.toString()).toBe(copied + '\n');

    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    view.focus();
    expect(view.plugin(tableCellEditor)!.selectBlock(doc.indexOf(TABLE))).toBe(true);
    const prior = view.state.selection;
    expect(fire(view.contentDOM, 'paste', { 'text/plain': copied }).event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace(TABLE, copied));
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(copied);
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(prior)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace(TABLE, copied));
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it('rejects malformed internal data and preserves the selected host and source', () => {
    const view = mount(doc, false);
    selectRange(view);
    const { event } = fire(host(view, 1, 0), 'paste', { 'application/x-clutter-table': '{broken', 'text/plain': 'bad' });
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selected(view)).toEqual(['1,0','1,1']);
  });
  it('creates a second table through root paste routing and restores its selection on redo', () => {
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    view.dispatch({ selection: { anchor: doc.length } });
    view.focus();
    const paste = fire(view.contentDOM, 'paste', { 'text/plain': 'A\tB\nx\ty' });
    expect(paste.event.defaultPrevented).toBe(true);
    const created = view.state.doc.toString();
    expect(created).toBe(doc + '\n\n| A | B |\n| --- | --- |\n| x | y |\n');
    expect(view.dom.querySelectorAll('[data-table-engine-cells="true"]')).toHaveLength(2);
    expect(selected(view)).toEqual([]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(doc.length + 2);
    expect(view.state.selection.main.to).toBe(created.length - 1);
    expect(document.activeElement).toBe(view.contentDOM);
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selected(view)).toEqual([]);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(created);
    expect(selected(view)).toEqual([]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(doc.length + 2);
    expect(view.state.selection.main.to).toBe(created.length - 1);
  });
});

describe('engine staged structural commands (M8 candidate)', () => {
  const doc = 'Before\n\n' + TABLE + '\n\nAfter';
  const mountHistory = (source = doc) => {
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    return view;
  };
  const widget = (view: EditorView) => view.dom.querySelector<HTMLElement>('[data-table-engine-cells="true"]')!;
  const host = (view: EditorView, row: number, col: number) =>
    widget(view).querySelector<HTMLElement>(`[data-cell="${row},${col}"]`)!;
  const action = (view: EditorView, row: number, col: number, label: string) => {
    const controller = view.plugin(tableCellEditor)!;
    const axis = label.toLowerCase().includes('row') ? 'row' : 'column';
    const index = axis === 'row' ? row : col;
    const selection = axis === 'row' ? { kind: 'row' as const, tableFrom: 8, rowIndex: index } :
      { kind: 'column' as const, tableFrom: 8, columnIndex: index };
    const commands: Record<string, TableCommand> = {
      'Insert row above': { kind: 'insertRow', index },
      'Insert row below': { kind: 'insertRow', index: index + 1 },
      'Duplicate row': { kind: 'duplicateRow', index },
      'Delete row': { kind: 'deleteRow', index },
      'Insert column left': { kind: 'insertColumn', index },
      'Insert column right': { kind: 'insertColumn', index: index + 1 },
      'Duplicate column': { kind: 'duplicateColumn', index },
      'Delete column': { kind: 'deleteColumn', index },
    };
    expect(controller.selectAxis(8, { row, col }, axis)).toBe(true);
    expect(controller.axisCommand(selection, commands[label]!)).toBe(true);
  };
  const select = (view: EditorView) => Array.from(widget(view).querySelectorAll('.cm-table-engine-selected [data-cell]')).map(h => (h as HTMLElement).dataset.cell);
  it('quick-adds rows and columns with one history entry each and retains the widget', () => {
    const view = mountHistory();
    const root = widget(view);
    root.querySelector<HTMLButtonElement>('[aria-label="Add row"]')!.click();
    expect(widget(view)).toBe(root);
    expect(root.querySelectorAll('tr')).toHaveLength(3);
    const rows = view.state.doc.toString();
    root.querySelector<HTMLButtonElement>('[aria-label="Add column"]')!.click();
    expect(root.querySelectorAll('th')).toHaveLength(3);
    const cols = view.state.doc.toString();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(rows);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(cols);
  });
  it('exposes the supported table as an atomic range and restores exact source through multiple cell activations', () => {
    const view = mountHistory();
    const atomic = view.state.facet(EditorView.atomicRanges).flatMap(provider => {
      const result: Array<[number, number]> = [];
      provider(view).between(0, view.state.doc.length, (from, to) => { result.push([from, to]); });
      return result;
    });
    expect(atomic).toContainEqual([8, 8 + TABLE.length]);
    const revisions = [doc];
    let previous: EditorView | null = null;
    for (const name of ['Vik', 'Designer', 'Role']) {
      clickCell(findCell(view, name));
      const nested = view.plugin(tableCellEditor)!.nested!;
      expect(nested).not.toBe(previous);
      nested.dispatch({ changes: { from: name.length, insert: '!' }, userEvent: 'input.type' });
      revisions.push(view.state.doc.toString());
      previous = nested;
    }
    expect(undoDepth(view.state)).toBe(3);
    for (let i = 2; i >= 0; i--) {
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(revisions[i]);
    }
    for (let i = 1; i <= 3; i++) {
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(revisions[i]);
    }
  });
  it('undoes and redoes mixed cell and structural history using consecutive keyboard events', () => {
    const view = mountHistory();
    // jsdom does not reliably report the host OS to CodeMirror. Its default
    // redo binding is Mod-y outside macOS/Linux, whereas this scenario
    // deliberately sends Ctrl-Shift-Z from both the table and the root.
    // Bind that exact synthetic chord in the harness, not the application.
    view.dispatch({ effects: StateEffect.appendConfig.of(keymap.of([
      { key: 'Ctrl-z', run: undo, preventDefault: true },
      { key: 'Ctrl-Shift-z', run: redo, preventDefault: true },
      ...historyKeymap,
    ])) });
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ changes: { from: 3, insert: '!' }, userEvent: 'input.type' });
    const edited = view.state.doc.toString();
    widget(view).querySelector<HTMLButtonElement>('[aria-label="Add row"]')!.click();
    const row = view.state.doc.toString();
    widget(view).querySelector<HTMLButtonElement>('[aria-label="Add column"]')!.click();
    const col = view.state.doc.toString();
    clickCell(findCell(view, 'Designer'));
    expect(undoDepth(view.state)).toBe(3);
    const press = (shiftKey = false) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', {
        // CM6 resolves a modified uppercase character to its unshifted
        // binding via base[event.keyCode]. A real Z key supplies 90;
        // a synthetic event with only code: 'KeyZ' defaults to zero.
        key: shiftKey ? 'Z' : 'z', code: 'KeyZ', keyCode: 90,
        ctrlKey: true, shiftKey, bubbles: true, cancelable: true,
      }));
    };
    press(); expect(view.state.doc.toString()).toBe(row);
    press(); expect(view.state.doc.toString()).toBe(edited);
    expect(select(view)).toEqual(['1,0']);
    expect(document.activeElement).toBe(host(view, 1, 0));
    press(); expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
    expect(redoDepth(view.state)).toBe(3);
    press(true); expect(view.state.doc.toString()).toBe(edited);
    press(true); expect(view.state.doc.toString()).toBe(row);
    expect(redoDepth(view.state)).toBe(1);
    // Quick-add retains the active cell. Replay restores it as a cell
    // selection, not a mounted nested editor or the parked root caret.
    expect(select(view)).toEqual(['1,0']);
    expect(document.activeElement).toBe(host(view, 1, 0));
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    press(true); expect(view.state.doc.toString()).toBe(col);
    expect(redoDepth(view.state)).toBe(0);
    expect(select(view)).toEqual(['1,0']);
    expect(document.activeElement).toBe(host(view, 1, 0));
  });
  it('routes native history events from an explicitly selected cell through one root history', async () => {
    const source = 'Before\n\n| Name | Sex | Age |\n| --- | --- | --- |\n| Sow |  | 28 |\n| Vigram | Male | 32 |\n| Ram | Male | 31 |\n\nAfter';
    const view = mountHistory(source);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectAxis(8, { row: 0, col: 1 }, 'column')).toBe(true);
    expect(controller.axisCommand({ kind: 'column', tableFrom: 8, columnIndex: 1 }, { kind: 'moveColumn', from: 1, to: 2 })).toBe(true);
    const moved = view.state.doc.toString();
    expect(moved).not.toContain('table-col-widths');
    clickCell(findCell(view, 'Sow'));
    controller.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(controller.nested!.state.doc.toString()).toBe('28');
    controller.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(select(view)).toEqual(['1,1']);
    const cell = host(view, 1, 1);
    expect(document.activeElement).toBe(cell);
    cell.blur();
    await Promise.resolve();
    expect(document.activeElement).toBe(cell);
    const native = (target: Element, inputType: string) => target.dispatchEvent(new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }));
    expect(native(cell, 'historyUndo')).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
    expect(redoDepth(view.state)).toBe(1);
    expect(select(view)).toEqual(['0,1','1,1','2,1','3,1']);
    expect(native(document.activeElement!, 'historyRedo')).toBe(false);
    expect(view.state.doc.toString()).toBe(moved);
    expect(undoDepth(view.state)).toBe(1);
    expect(redoDepth(view.state)).toBe(0);
    expect(view.dom.querySelectorAll('[data-table-engine-cells="true"]')).toHaveLength(1);
    expect(view.dom.querySelectorAll('tr')).toHaveLength(4);
  });

  it('does not replay deferred cell focus after a newer control acquires and releases it', async () => {
    const view = mountHistory();
    const controller = view.plugin(tableCellEditor)!;
    clickCell(findCell(view, 'Vik'));
    controller.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const selected = host(view, 1, 0);
    expect(document.activeElement).toBe(selected);
    const input = document.body.appendChild(document.createElement('input'));
    try {
      input.focus();
      input.blur();
      expect(document.activeElement).toBe(document.body);
      await Promise.resolve();
      expect(document.activeElement).toBe(document.body);
      expect(select(view)).toEqual(['1,0']);
    } finally { input.remove(); }
  });

  it('does not schedule cell focus repair from a background source edit', async () => {
    const source = 'Before\n\n' + TABLE + '\n\nAfter';
    const view = mountHistory(source);
    clickCell(findCell(view, 'Vik'));
    view.plugin(tableCellEditor)!.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await Promise.resolve();
    const input = document.body.appendChild(document.createElement('input'));
    try {
      input.focus();
      view.dispatch({ changes: { from: 0, insert: 'Prefix\n\n' } });
      input.blur();
      await Promise.resolve();
      expect(document.activeElement).toBe(document.body);
      expect(select(view)).toEqual(['1,0']);
    } finally { input.remove(); }
  });

  it('keeps an explicit cell selection through an unrelated prefix edit', async () => {
    const source = 'Before\n\n' + TABLE + '\n\nAfter';
    const view = mountHistory(source);
    clickCell(findCell(view, 'Vik'));
    view.plugin(tableCellEditor)!.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(view.plugin(tableCellEditor)!.nested!.state.doc.toString()).toBe('Designer');
    view.plugin(tableCellEditor)!.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(select(view)).toEqual(['1,1']);
    view.dispatch({ changes: { from: 0, insert: 'Prefix\n\n' } });
    await Promise.resolve();
    expect(select(view)).toEqual(['1,1']);
    expect(document.activeElement).toBe(host(view, 1, 1));
    expect(view.state.doc.toString()).toBe('Prefix\n\n' + source);
  });

  it('continues history after restored cell focus loss without intercepting unrelated input shortcuts', async () => {
    const view = mountHistory();
    clickCell(findCell(view, 'Vik'));
    view.plugin(tableCellEditor)!.nested!.dispatch({ changes: { from: 3, insert: '!' }, userEvent: 'input.type' });
    const edited = view.state.doc.toString();
    widget(view).querySelector<HTMLButtonElement>('[aria-label="Add row"]')!.click();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(edited);
    const cell = host(view, 1, 0);
    expect(document.activeElement).toBe(cell);
    cell.blur();
    expect(document.activeElement).toBe(document.body);
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    const press = (target: Element) => target.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'z', code: 'KeyZ', metaKey: true, bubbles: true, cancelable: true,
    }));
    try {
      expect(press(input)).toBe(true);
      expect(view.state.doc.toString()).toBe(edited);
      await Promise.resolve();
      expect(document.activeElement).toBe(input);
      input.blur();
      expect(press(document.body)).toBe(false);
      expect(view.state.doc.toString()).toBe(doc);
    } finally { input.remove(); }
  });
  it('inserts above the header, promotes a blank header and restores row selection on undo', () => {
    const view = mountHistory();
    action(view, 0, 0, 'Insert row above');
    expect(view.state.doc.toString()).toBe(doc.replace('| Name | Role |\n| --- | --- |', '|  |  |\n| --- | --- |\n| Name | Role |'));
    expect(select(view)).toEqual(['0,0','0,1']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(select(view)).toEqual(['0,0','0,1']);
  });
  it('inserts, duplicates and deletes body rows, restoring the exact document by undo', () => {
    const view = mountHistory();
    action(view, 1, 0, 'Duplicate row');
    expect(view.state.doc.toString()).toContain('| Vik | Designer |\n| Vik | Designer |');
    expect(select(view)).toEqual(['2,0','2,1']);
    action(view, 1, 0, 'Insert row below');
    expect(select(view)).toEqual(['2,0','2,1']);
    action(view, 2, 0, 'Delete row');
    expect(view.state.doc.toString()).toContain('| Vik | Designer |\n| Vik | Designer |');
    expect(undo(view)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
  it('duplicates and deletes a column with its alignment', () => {
    const source = doc.replace('| --- | --- |', '| --- | :---: |');
    const view = mountHistory(source);
    action(view, 1, 1, 'Duplicate column');
    const duplicated = view.state.doc.toString();
    expect(duplicated).toContain('| Name | Role | Role |');
    expect(duplicated).toContain('| --- | :---: | :---: |');
    expect(duplicated).not.toContain('table-col-widths');
    expect(select(view)).toEqual(['0,2','1,2']);
    action(view, 0, 2, 'Delete column');
    expect(view.state.doc.toString()).toBe(source);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(duplicated);
  });
  it('inserts columns left and right without disturbing the other cells', () => {
    const view = mountHistory();
    action(view, 0, 0, 'Insert column left');
    expect(view.state.doc.toString()).toContain('|  | Name | Role |');
    action(view, 0, 2, 'Insert column right');
    expect(view.state.doc.toString()).toContain('|  | Name | Role |  |');
    expect(select(view)).toEqual(['0,3','1,3']);
    expect(undo(view)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
  it('promotes the body row when deleting the header and removes the table on the final row', () => {
    const view = mountHistory();
    action(view, 0, 0, 'Delete row');
    expect(view.state.doc.toString()).toBe(doc.replace(TABLE, '| Vik | Designer |\n| --- | --- |'));
    action(view, 0, 0, 'Delete row');
    expect(view.state.doc.toString()).toBe('Before\nAfter');
    expect(view.dom.querySelector('[data-table-engine-cells="true"]')).toBeNull();
    expect(undo(view)).toBe(true);
    expect(select(view)).toEqual(['0,0','0,1']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('table header appearance preferences', () => {
  it('changes presentation without rebuilding editable or read-only table hosts or changing Markdown/history', () => {
    writeTableHeaderRow(false);
    writeTableHeaderColumn(false);
    const stop = installTableHeaderSync();
    try {
      const editable = mount(TABLE, false);
      const readOnly = mount(TABLE, true);
      editable.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const hosts = [editable, readOnly].map(view => view.dom.querySelector('table'));
      expect(hosts.every(Boolean)).toBe(true);
      const firstCells = hosts.map(table => table!.querySelector('thead th'));
      expect(firstCells.every(Boolean)).toBe(true);
      for (const [row, column] of [[true, false], [false, true], [true, true], [false, false]] as const) {
        writeTableHeaderRow(row);
        writeTableHeaderColumn(column);
        expect(document.documentElement.hasAttribute('data-table-header-row')).toBe(row);
        expect(document.documentElement.hasAttribute('data-table-header-column')).toBe(column);
        [editable, readOnly].forEach((view, i) => {
          expect(view.dom.querySelector('table')).toBe(hosts[i]);
          expect(view.dom.querySelector('thead th')).toBe(firstCells[i]);
          expect(view.state.doc.toString()).toBe(TABLE);
        });
        expect(undoDepth(editable.state)).toBe(0);
      }
    } finally {
      writeTableHeaderRow(false);
      writeTableHeaderColumn(false);
      stop();
    }
  });
});

describe('engine automatic column sizing (M11 simplification)', () => {
  const mountHistory = (source: string) => {
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    return view;
  };
  it('renders content-sized columns without resize handles or writing metadata', () => {
    const view = mountHistory(TABLE);
    expect(view.dom.querySelector('.cm-table-wrapper--auto-widths')).not.toBeNull();
    expect(view.dom.querySelector('.cm-table-column-resize-hit')).toBeNull();
    expect([...view.dom.querySelectorAll('col')].every(col => col.style.width === '')).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('measures rendered labels and grows the active column from committed cell content without a second editor or width metadata', async () => {
    // jsdom has no intrinsic layout. Stub only the two sizing geometry
    // reads; the real projection, inline renderer and root history run.
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('cm-table-sizing-cell')) {
        return new DOMRect(0, 0, Math.min(420, Math.max(110, (this.textContent ?? '').length * 10 + 24)), 24);
      }
      if (this.classList.contains('cm-table-wrapper')) return new DOMRect(0, 0, 720, 100);
      return originalRect.call(this);
    });
    try {
      const source = '| A | B | C | D | E | F |\n| --- | --- | --- | --- | --- | --- |\n| short | | | | | |';
      const view = mountHistory(source);
      const wrapper = view.dom.querySelector<HTMLElement>('.cm-table-wrapper')!;
      wrapper.style.setProperty('--cm-table-column-min', '110px');
      wrapper.style.setProperty('--cm-table-column-max', '420px');
      const scroll = wrapper.querySelector('.cm-table-scroll');
      const widths = () => Array.from(wrapper.querySelectorAll('col'), col => parseFloat(col.style.getPropertyValue('--cm-table-column-width')));
      await Promise.resolve();
      expect(widths().every(width => width >= 110 && width < 130)).toBe(true);
      expect(wrapper.querySelector('.cm-table-sizing-probe')).toBeNull();
      expect(undoDepth(view.state)).toBe(0);

      clickCell(findCell(view, 'short'));
      const nested = view.plugin(tableCellEditor)!.nested!;
      const insert = ' text'.repeat(20);
      nested.dispatch({ changes: { from: 5, insert }, userEvent: 'input.type' });
      await Promise.resolve();
      expect(widths()).toEqual([420, 110, 110, 110, 110, 110]);
      expect(wrapper.querySelector('.cm-table-scroll')).toBe(scroll);
      expect(wrapper.querySelector('.cm-table-sizing-probe')).toBeNull();
      expect(view.dom.querySelectorAll('.cm-table-cell-wrapper .cm-editor')).toHaveLength(1);
      expect(view.state.doc.toString()).toBe(source.replace('short', 'short' + insert) + '\n');
      expect(undoDepth(view.state)).toBe(1);

      expect(undo(view)).toBe(true);
      await Promise.resolve();
      expect(widths().every(width => width >= 110 && width < 130)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
    } finally {
      geometry.mockRestore();
    }
  });
  it('edits automatically sized columns with exact reversible source', () => {
    const source = TABLE;
    const view = mountHistory(source);
    expect(view.dom.querySelector('.cm-table-wrapper--explicit-widths')).toBeNull();
    expect(view.dom.querySelector('.cm-table-column-resize-hit')).toBeNull();
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
    nested.dispatch({ changes: { from: 3, insert: '!' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', 'Vik!') + '\n');
    expect(nested.state.doc.toString()).toBe('Vik!');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', 'Vik!') + '\n');
  });
  it('preserves the scrollport and horizontal scroll position during engine cell activation and typing', () => {
    const view = mountHistory('| A | B | C | D |\n| --- | --- | --- | --- |\n| one | two | three | four |');
    const scroll = view.dom.querySelector<HTMLElement>('.cm-table-scroll')!;
    scroll.scrollLeft = 250;
    clickCell(findCell(view, 'three'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(view.dom.querySelector('.cm-table-scroll')).toBe(scroll);
    expect(scroll.scrollLeft).toBe(250);
    nested.dispatch({ changes: { from: nested.state.doc.length, insert: '!' }, userEvent: 'input.type' });
    expect(view.dom.querySelector('.cm-table-scroll')).toBe(scroll);
    expect(scroll.scrollLeft).toBe(250);
    expect(view.state.doc.toString()).toContain('| one | two | three! | four |');
    expect(undo(view)).toBe(true);
    expect(view.dom.querySelector('.cm-table-scroll')).toBe(scroll);
    expect(scroll.scrollLeft).toBe(250);
    expect(view.state.doc.toString()).toContain('| one | two | three | four |');
  });
  it('keeps resizing absent after adding and undoing columns and in read-only projection', () => {
    const view = mountHistory(TABLE);
    view.dom.querySelector<HTMLButtonElement>('[aria-label="Add column"]')!.click();
    expect(view.dom.querySelector('.cm-table-column-resize-hit')).toBeNull();
    expect(undo(view)).toBe(true);
    expect(view.dom.querySelector('.cm-table-column-resize-hit')).toBeNull();
    expect(mount(TABLE, true).dom.querySelector('.cm-table-column-resize-hit')).toBeNull();
  });
});

describe('engine original table handles (M9b candidate)', () => {
  const pointer = (type: string, target: EventTarget, x = 10, y = 10) =>
    target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
  const mountHistory = (source = TABLE, notify?: OnTableHandleMenuChange) => {
    const view = mount(source, false, notify);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    return view;
  };
  it('opens the original logical menu on handle release and resolves its live anchor from engine selection', () => {
    const notify = vi.fn<OnTableHandleMenuChange>();
    const view = mountHistory(TABLE, notify);
    const hit = view.dom.querySelector<HTMLElement>('th .cm-table-column-handle-hit')!;
    expect(hit).not.toBeNull();
    pointer('pointerdown', hit);
    expect(notify).not.toHaveBeenCalled();
    pointer('pointerup', document);
    const selection = { kind: 'column' as const, tableFrom: 0, columnIndex: 0 };
    expect(notify).toHaveBeenCalledWith({ selection });
    expect(resolveTableHandleMenuAnchor(view, selection)).toBe(view.dom.querySelector('.cm-table-axis-active-handle'));
    expect(view.dom.querySelectorAll('.cm-table-engine-selected')).toHaveLength(2);
    const c = view.plugin(tableCellEditor)!;
    expect(c.axisCommand(selection, { kind: 'setAlignment', col: 0, alignment: 'center' })).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE.replace('| --- | --- |', '| :---: | --- |') + '\n');
    expect(notify).toHaveBeenCalledWith(null);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE);
  });
  it.each(['row', 'column'] as const)('dismisses the %s menu backdrop without clearing the selected axis', axis => {
    const notify = vi.fn<OnTableHandleMenuChange>();
    const view = mountHistory(TABLE, notify);
    const controller = view.plugin(tableCellEditor)!;
    pointer('pointerdown', view.dom.querySelector(`.cm-table-${axis}-handle-hit`)!);
    pointer('pointerup', document);
    const selection = controller.currentAxisSelection();
    expect(selection?.kind).toBe(axis);
    expect(notify).toHaveBeenCalledWith({ selection });

    // Match Overlay's real portal structure and event order: the backdrop
    // is a sibling of the surface, and click (not mousedown) dismisses it.
    const portal = document.createElement('div');
    portal.className = 'overlay';
    portal.innerHTML = '<div class="overlay__backdrop"></div><div class="overlay__surface"><div class="overlay__content cm-table-handle-menu"><button>Menu item</button></div></div>';
    document.body.append(portal);
    const backdrop = portal.querySelector<HTMLElement>('.overlay__backdrop')!;
    backdrop.addEventListener('click', () => { controller.dismissHandleMenu(); portal.remove(); });
    try {
      portal.querySelector('button')!.focus();
      backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      expect(controller.currentAxisSelection()).toEqual(selection);
      expect(notify).not.toHaveBeenCalledWith(null);
      backdrop.click();
      expect(portal.isConnected).toBe(false);
      expect(controller.currentAxisSelection()).toEqual(selection);
      expect(view.dom.querySelectorAll('.cm-table-engine-selected')).toHaveLength(2);
      expect(document.activeElement).toBe(view.dom.querySelector('[data-cell="0,0"]'));
      expect(view.state.doc.toString()).toBe(TABLE);
      expect(undoDepth(view.state)).toBe(0);
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      expect(controller.currentAxisSelection()).toBeNull();
      expect(view.dom.querySelectorAll('.cm-table-engine-selected')).toHaveLength(0);
    } finally { portal.remove(); }
  });
  it('reorders columns by their original handle and carries alignment', () => {
    const source = TABLE.replace('| --- | --- |', '| --- | :---: |');
    const view = mountHistory(source);
    const hits = view.dom.querySelectorAll<HTMLElement>('.cm-table-column-handle-hit');
    pointer('pointerdown', hits[0]!, 10, 10);
    pointer('pointermove', view.dom.querySelectorAll('th')[1]!, 100, 10);
    expect(view.state.doc.toString()).toBe(source);
    pointer('pointerup', document, 100, 10);
    expect(view.state.doc.toString()).toBe('| Role | Name |\n| :---: | --- |\n| Designer | Vik |\n');
    expect(view.plugin(tableCellEditor)!.currentAxisSelection()).toEqual({kind: 'column', tableFrom: 0, columnIndex: 1});
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).not.toContain('table-col-widths');
  });
  it('reorders the header by row drag, cancels a second drag, and reconciles handle count', () => {
    const view = mountHistory();
    pointer('pointerdown', view.dom.querySelector('.cm-table-row-handle-hit')!, 10, 10);
    pointer('pointermove', view.dom.querySelector('tbody td')!, 10, 100);
    pointer('pointerup', document, 10, 100);
    const moved = '| Vik | Designer |\n| --- | --- |\n| Name | Role |\n';
    expect(view.state.doc.toString()).toBe(moved);
    pointer('pointerdown', view.dom.querySelector('.cm-table-row-handle-hit')!, 10, 10);
    pointer('pointermove', view.dom.querySelector('tbody td')!, 10, 100);
    pointer('pointercancel', document);
    expect(view.state.doc.toString()).toBe(moved);
    expect(undoDepth(view.state)).toBe(1);
    view.dom.querySelector<HTMLButtonElement>('[aria-label="Add row"]')!.click();
    expect(view.dom.querySelectorAll('.cm-table-row-handle-hit')).toHaveLength(3);
    expect(view.dom.querySelectorAll('.cm-table-column-handle-hit')).toHaveLength(2);
    expect(mount(TABLE, true).dom.querySelectorAll('.cm-table-row-handle-hit, .cm-table-column-handle-hit')).toHaveLength(0);
  });
  it('clears and formats through engine commands and refuses a stale axis identity', () => {
    const source = '|A|B|\n|---|---|\n|one|two|';
    const view = mountHistory(source);
    const c = view.plugin(tableCellEditor)!;
    const row = { kind: 'row' as const, tableFrom: 0, rowIndex: 1 };
    expect(c.selectAxis(0, {row: 1, col: 0}, 'row')).toBe(true);
    expect(c.axisCommand(row, {kind: 'format'})).toBe(true);
    expect(view.state.doc.toString()).toBe('| A   | B   |\n| --- | --- |\n| one | two |\n');
    expect(c.axisCommand({...row, rowIndex: 0}, 'clear')).toBe(false);
    expect(c.axisCommand(row, 'clear')).toBe(true);
    expect(view.state.doc.toString()).toBe('| A | B |\n| --- | --- |\n|  |  |\n');
    expect(undo(view)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });
});

describe('shared bracket pairing inside the active cell', () => {
  // Drive the actual installed input handlers, like the main-editor
  // standardQuoteEditing.fullStack suite. A raw dispatch bypasses CM6's
  // closeBrackets input handler and would not exercise the feature.
  function type(nested: EditorView, text: string): void {
    for (const char of text) {
      const { from, to } = nested.state.selection.main;
      const insert = () => nested.state.update({ changes: { from, to, insert: char },
        selection: { anchor: from + char.length }, userEvent: 'input.type' });
      if (!nested.state.facet(EditorView.inputHandler).some(handler => handler(nested, from, to, char, insert))) {
        nested.dispatch(insert());
      }
    }
  }
  function press(target: Element, key: string): void {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }

  it('pairs both opening WikiLink brackets, accepts the pipe without exposing transport, and types over closers', () => {
    const source = TABLE.replace('Vik', '');
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, '[');
    expect(nested.state.doc.toString()).toBe('[]');
    expect(nested.state.selection.main.head).toBe(1);
    type(nested, '[');
    expect(nested.state.doc.toString()).toBe('[[]]');
    expect(nested.state.selection.main.head).toBe(2);
    type(nested, 'Note');
    press(nested.contentDOM, '|');
    type(nested, 'Label');
    expect(nested.contentDOM.textContent).toBe('[[Note|Label]]');
    const raw = '[[Note\\|Label]]';
    expect(nested.state.doc.toString()).toBe(raw);
    const before = view.state.doc.toString();
    type(nested, ']]');
    expect(nested.state.doc.toString()).toBe(raw);
    expect(nested.state.selection.main.head).toBe(raw.length);
    expect(view.state.doc.toString()).toBe(before);
    expect(view.dom.querySelector('[data-cell="1,1"]')?.textContent).toBe('Designer');
  });

  it('deletes an empty auto-closed pair in one Backspace and commits through root history', () => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, '[');
    expect(nested.state.doc.toString()).toBe('Vik[]');
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', 'Vik[]') + '\n');
    press(nested.contentDOM, 'Backspace');
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(view.state.doc.toString()).toBe(TABLE + '\n');
  });

  it('starts a WikiLink from a selected host without wrapping the old cell text or adding a separate clear edit', () => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    press(controller.nested!.contentDOM, 'Escape');
    const host = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    press(host, '[');
    const nested = controller.nested!;
    expect(nested.state.doc.toString()).toBe('[]');
    expect(nested.state.selection.main.head).toBe(1);
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '[]') + '\n');
    expect(undoDepth(view.state)).toBe(1);
    type(nested, '[');
    expect(nested.state.doc.toString()).toBe('[[]]');
    expect(nested.state.selection.main.head).toBe(2);
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '[[]]') + '\n');
  });

  it('wraps a text selection with the native pair while preserving existing pipe transport', () => {
    const raw = 'A\\|B';
    const source = TABLE.replace('Vik', raw);
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 0, head: raw.length } });
    type(nested, '[');
    expect(nested.state.doc.toString()).toBe('[' + raw + ']');
    expect(nested.contentDOM.textContent).toBe('[A|B]');
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '[' + raw + ']') + '\n');
  });

  it('does not commit a bracket pair or its child state if the host refuses the root transaction', () => {
    let allowed = true;
    const view = mount(TABLE, false, undefined, {}, () => allowed);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    const before = nested.state;
    allowed = false;
    type(nested, '[');
    expect(nested.state).toBe(before);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('shared completion inside the active cell', () => {
  const source = TABLE.replace('Vik', 'Before ').replace('Designer', 'Other');
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 180));
  function type(nested: EditorView, text: string): void {
    const from = nested.state.selection.main.head;
    nested.dispatch({ changes: { from, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type' });
  }
  function press(nested: EditorView, key: string): void {
    nested.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }

  it.each([
    [' #des', '#Design', /#Design/],
    [' @tom', 'Tomorrow', /@\d{4}-\d{2}-\d{2}/],
  ] as const)('accepts %s through the same completion popup and root transaction', async (input, label, stored) => {
    const view = mount(source, false, undefined, { getTagSuggestions: () => () => ['Design'] });
    // createEditorView installs history in production; mount() only
    // assembles feature extensions, as in the existing history suites.
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, input);
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    expect(currentCompletions(nested.state).map(option => option.label)).toContain(label);
    const popup = completionPopupDOM(nested)!;
    expect(popup.querySelector('.completion-row')).not.toBeNull();
    expect(document.body.contains(popup)).toBe(true);
    expect(view.dom.contains(popup)).toBe(false);
    expect(popup.closest('.cm-table-scroll')).toBeNull();
    await settle();
    press(nested, 'Enter');
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toMatch(stored);
    expect(view.state.doc.toString()).toMatch(stored);
    expect(view.state.doc.toString()).toContain('| Other |');
    expect(completionStatus(nested.state)).toBeNull();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).not.toMatch(stored);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toMatch(stored);
  });

  it.each(['Enter', '|', 'Tab'])('accepts WikiLink completion via %s with exact root transport and one cell owner', async key => {
    const source = TABLE.replace('Vik', 'Before');
    const view = mount(source, false, undefined, { getWikiLinkSuggestions: () => () => [
      { kind: 'page', path: 'Folder/Note', title: 'Note', breadcrumb: 'Folder', alias: 'Display' },
    ] });
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, ' [[No');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    expect(currentCompletions(nested.state).map(option => option.label)).toContain('Note (Display)');
    expect(completionPopupDOM(nested)?.querySelector('.completion-row')).not.toBeNull();
    await settle();
    press(nested, key);
    const accepted = key === '|' ? 'Before [[Folder/Note\\|]]' : key === 'Tab' ? 'Before [[Folder/Note\\|Display]]' : 'Before [[Folder/Note\\|Display]] ';
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toBe(accepted);
    expect(completionStatus(nested.state)).toBeNull();
    expect(view.state.doc.toString()).toBe(source.replace('Before', accepted) + '\n');
    expect(view.dom.querySelector('[data-cell="1,1"]')?.textContent).toBe('Designer');
    if (key === 'Tab') {
      expect(nested.state.selection.main.head).toBe(accepted.indexOf('\\|'));
    }
    if (key === '|') {
      expect(nested.state.selection.main.head).toBe(accepted.length - 2);
      type(nested, 'Custom');
      expect(nested.contentDOM.textContent).toBe('Before [[Folder/Note|Custom]]');
      await vi.waitFor(() => expect(completionStatus(nested.state)).toBeNull());
    }
    const final = view.state.doc.toString();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).not.toBe(final);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(final);
  });

  it('accepts a WikiLink heading in an already closed reference, preserving alias and neighbours', async () => {
    const raw = '[[Note#S\\|Custom]]';
    const source = TABLE.replace('Vik', raw);
    const view = mount(source, false, undefined, {
      getWikiLinkSuggestions: () => () => [],
      getHeadingSuggestions: () => () => [{ kind: 'heading', heading: 'Setup', level: 2 }],
    });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: '[[Note#S'.length } });
    type(nested, 'e');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    expect(currentCompletions(nested.state).map(option => option.label)).toContain('Setup');
    await settle();
    press(nested, 'Enter');
    expect(nested.state.doc.toString()).toBe('[[Note#Setup\\|Custom]] ');
    expect(view.state.doc.toString()).toBe(source.replace(raw, '[[Note#Setup\\|Custom]] ') + '\n');
    expect(controller.nested).toBe(nested);
    expect(view.dom.querySelector('[data-cell="1,1"]')?.textContent).toBe('Designer');
  });

  it.each(['Enter', 'Tab'])('does not create a page if the root refuses WikiLink completion via %s', async key => {
    let allowed = true;
    const create = vi.fn();
    const view = mount(TABLE, false, undefined, { getWikiLinkSuggestions: () => () => [
      { kind: 'create', path: 'New Note', create },
    ] }, () => allowed);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, ' [[New');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    await settle();
    const before = view.state.doc.toString();
    const nestedBefore = nested.state.doc.toString();
    allowed = false;
    press(nested, key);
    expect(create).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(before);
    expect(nested.state.doc.toString()).toBe(nestedBefore);
  });

  it('keeps the child and root at the same revision when the host refuses a cell edit', () => {
    let allowed = true;
    const view = mount(source, false, undefined, {}, () => allowed);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    const rootBefore = view.state;
    const childBefore = nested.state;
    allowed = false;
    type(nested, ' denied');
    expect(view.state).toBe(rootBefore);
    expect(nested.state).toBe(childBefore);
    expect(undoDepth(view.state)).toBe(0);
    allowed = true;
    type(nested, ' accepted');
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toContain(' accepted');
    expect(view.state.doc.toString()).toContain(' accepted');
    expect(view.state.doc.toString()).not.toContain(' denied');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('accepts a portaled option by pointer without closing the active cell, then disposes the popup on cell switch', async () => {
    const view = mount(source, false, undefined, { getTagSuggestions: () => () => ['Design'] });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, ' #des');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    await settle();
    const popup = completionPopupDOM(nested)!;
    const option = popup.querySelector('li[role="option"]')!;
    expect(option).not.toBeNull();
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(controller.nested).toBe(nested);
    expect(view.state.doc.toString()).toContain('#Design');
    expect(completionStatus(nested.state)).toBeNull();

    type(nested, ' @');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    const secondPopup = completionPopupDOM(nested)!;
    expect(secondPopup.isConnected).toBe(true);
    expect(controller.enterCell(0, { row: 1, col: 1 }, 'end')).toBe(true);
    expect(secondPopup.isConnected).toBe(false);
    expect(controller.nested).not.toBe(nested);
    expect(view.state.doc.toString()).toContain('| Other |');
  });

  it('exits on Escape during an invisible pending completion query after ordinary typing', () => {
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, 'x');
    expect(completionStatus(nested.state)).toBe('pending');
    expect(completionPopupDOM(nested)).toBeNull();
    const before = view.state.doc.toString();
    press(nested, 'Escape');
    expect(controller.nested).toBeNull();
    expect(view.state.doc.toString()).toBe(before);
    expect(view.dom.querySelector('.cm-table-engine-selected [data-cell="1,0"]')).not.toBeNull();
  });

  it('dismisses completion on the first Escape without leaving the cell', async () => {
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, ' @');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    const before = view.state.doc.toString();
    press(nested, 'Escape');
    expect(completionStatus(nested.state)).toBeNull();
    expect(controller.nested).toBe(nested);
    expect(view.state.doc.toString()).toBe(before);
    press(nested, 'Escape');
    expect(controller.nested).toBeNull();
    expect(view.state.doc.toString()).toBe(before);
  });

  it('routes ArrowDown to the popup instead of the next cell', async () => {
    const view = mount(source, false, undefined, { getTagSuggestions: () => () => ['Design', 'Development'] });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    type(nested, ' #de');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBe('active'));
    await settle();
    press(nested, 'ArrowDown');
    press(nested, 'Enter');
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toContain('#Development');
    expect(view.state.doc.toString()).toContain('#Development');
  });
});

describe('rich inline cell presentation', () => {
  const resolverOptions: Partial<BuildEditorExtensionsOptions> = {
    resolveWikiLink: () => () => ({
      status: 'resolved', pageId: 'page', displayLabel: 'Resolved note',
      activate: () => undefined, icon: 'note', emoji: '📘',
    }),
    resolveTag: () => () => ({
      status: 'resolved', displayLabel: 'Product design', icon: '🎨', activate: () => undefined,
    }),
    resolveDate: () => () => ({ activate: () => undefined }),
  };

  it.each([
    ['==Highlighted==', 'tok-highlight'],
    ['[[Page]]', 'tok-wikilink'],
    ['#product-design', 'tok-tag'],
    ['@2026-12-01', 'tok-date'],
    ['@2026-12-01T10:30', 'tok-date'],
    ['[Label](https://example.com)', 'tok-link'],
    ['https://example.com', 'tok-link'],
    ['<https://example.com>', 'tok-link'],
    ['<name@example.com>', 'tok-link'],
  ])('renders %s through shared prose presentation in active, inactive and read-only cells', (syntax, className) => {
    const text = 'Before ' + syntax + ' after';
    const source = text + '\n\n' + TABLE.replace('Vik', text);
    const view = mount(source, false, undefined, resolverOptions);
    const prose = view.dom.querySelector('.cm-line .' + className)!;
    expect(prose).not.toBeNull();
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    const expectedText = prose.textContent;
    expect(cell.querySelector('.' + className)?.textContent).toBe(expectedText);
    if (className !== 'tok-link') {
      expect(cell.querySelector('.' + className)?.innerHTML).toBe(prose.innerHTML);
    } else {
      expect(cell.querySelector('.tok-link-title')?.textContent).toBe(expectedText);
    }

    clickCell(cell.parentElement!);
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    const depth = undoDepth(view.state);
    nested.dispatch({ selection: { anchor: text.length } });
    expect(nested.contentDOM.querySelector('.' + className)?.textContent).toBe(expectedText);
    nested.dispatch({ selection: { anchor: text.indexOf(syntax) + 2 } });
    expect(nested.contentDOM.textContent).toBe(text);
    nested.dispatch({ selection: { anchor: text.length } });
    expect(nested.contentDOM.querySelector('.' + className)?.textContent).toBe(expectedText);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
    controller.close();
    expect(cell.querySelector('.' + className)?.textContent).toBe(expectedText);
    expect(cell.querySelector('.cm-editor')).toBeNull();

    const readOnly = mount(source, true, undefined, resolverOptions);
    expect(readOnly.dom.querySelector('[data-cell="1,0"] .' + className)?.textContent).toBe(expectedText);
    expect(readOnly.dom.querySelector('[data-cell="1,0"] .cm-editor')).toBeNull();
    expect(readOnly.plugin(tableCellEditor)).toBeNull();
    expect(readOnly.state.doc.toString()).toBe(source);
  });

  it.each([
    { before: 'abc', from: 1, to: 1, after: 'a\\|bc' },
    { before: 'abc', from: 1, to: 2, after: 'a\\|c' },
    { before: '[[Note', from: 6, to: 6, after: '[[Note\\|' },
  ])('encodes ordinary single-pipe typing before the root preflight: $before', ({ before, from, to, after }) => {
    const source = TABLE.replace('Vik', before);
    const view = mount(source, false, undefined, resolverOptions);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    clickCell(cell.parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: from, head: to } });
    const depth = undoDepth(view.state);
    nested.dispatch({
      ...nested.state.replaceSelection('|'),
      userEvent: 'input.type',
    });
    const expected = TABLE.replace('Vik', after) + '\n';
    expect(nested.state.doc.toString()).toBe(after);
    expect(nested.state.selection.main.head).toBe(from + 2);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.dom.querySelectorAll('[data-cell="1,1"]')).toHaveLength(1);
    expect(view.dom.querySelector('[data-cell="1,1"]')?.textContent).toBe('Designer');
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each([false, true])('routes the physical pipe key in an existing header WikiLink (shift=%s)', shiftKey => {
    const text = '[[Test note]]';
    const source = '| ' + text + ' |   |   |\n| ---- | - | - |\n|      |   |   |';
    const expectedCell = '[[Test note\\|]]';
    const expected = source.replace(text, expectedCell) + '\n';
    const view = mount(source, false, undefined, resolverOptions);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="0,0"]')!;
    clickCell(cell.parentElement!);
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: text.length - 2 } });
    const depth = undoDepth(view.state);
    const event = new KeyboardEvent('keydown', { key: '|', code: 'Backslash', shiftKey, bubbles: true, cancelable: true });
    nested.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toBe(expectedCell);
    expect(nested.state.selection.main.head).toBe(text.length);
    expect(view.dom.querySelectorAll('table thead th')).toHaveLength(3);
    expect(view.dom.querySelectorAll('table tbody td')).toHaveLength(3);
    expect(view.dom.querySelector('[data-cell="0,1"]')?.textContent).toBe('');
    expect(view.dom.querySelector('[data-cell="0,2"]')?.textContent).toBe('');
    expect(undoDepth(view.state)).toBe(depth + 1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.dom.querySelectorAll('table thead th')).toHaveLength(3);
  });

  it('resolves a stored table alias consistently across static, active and read-only presentation', () => {
    const text = 'Before [[Folder/Note\\|Display]] after';
    const source = TABLE.replace('Vik', text);
    const resolve = vi.fn((path: string, alias: string | null) => ({
      status: 'resolved' as const, pageId: 'page', displayLabel: alias ?? path,
      activate: () => undefined, icon: 'note' as const, emoji: null,
    }));
    const options = { ...resolverOptions, resolveWikiLink: () => resolve };
    const view = mount(source, false, undefined, options);
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    expect(cell.querySelector('.tok-wikilink__title')?.textContent).toBe('Display');
    expect(resolve).toHaveBeenCalledWith('Folder/Note', 'Display');
    clickCell(cell.parentElement!);
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    const depth = undoDepth(view.state);
    nested.dispatch({ selection: { anchor: text.length } });
    expect(nested.contentDOM.querySelector('.tok-wikilink__title')?.textContent).toBe('Display');
    nested.dispatch({ selection: { anchor: text.indexOf('[[') + 2 } });
    // Exact raw storage remains in the nested state and root; only the
    // transport layer is omitted from the engaged editing presentation.
    expect(nested.state.doc.toString()).toBe(text);
    expect(nested.contentDOM.textContent).toBe('Before [[Folder/Note|Display]] after');
    controller.close();
    expect(cell.querySelector('.tok-wikilink__title')?.textContent).toBe('Display');
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
    const readOnly = mount(source, true, undefined, options);
    expect(readOnly.dom.querySelector('[data-cell="1,0"] .tok-wikilink__title')?.textContent).toBe('Display');
    expect(readOnly.state.doc.toString()).toBe(source);
  });

  it.each([
    { raw: '[[Note\\|', visible: '[[Note|' },
    { raw: 'A\\|B', visible: 'A|B' },
    { raw: '[[Note' + '\\'.repeat(3) + '|Label', visible: '[[Note\\|Label' },
  ])('conceals only transport bytes in engaged or incomplete cell text: $raw', ({ raw, visible }) => {
    const source = TABLE.replace('Vik', raw);
    const view = mount(source, false, undefined, resolverOptions);
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    clickCell(cell.parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: raw.length } });
    expect(nested.state.doc.toString()).toBe(raw);
    expect(nested.contentDOM.textContent).toBe(visible);
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each(['Backspace', 'Delete'])('deletes the logical pipe once via %s with root history and neighbours intact', key => {
    const raw = '[[Note\\|Label';
    const source = TABLE.replace('Vik', raw);
    const view = mount(source, false, undefined, resolverOptions);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    clickCell(cell.parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: key === 'Backspace' ? 8 : 6 } });
    nested.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(nested.state.doc.toString()).toBe('[[NoteLabel');
    expect(nested.contentDOM.textContent).toBe('[[NoteLabel');
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '[[NoteLabel'));
    expect(view.dom.querySelector('[data-cell="1,1"]')?.textContent).toBe('Designer');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '[[NoteLabel'));
  });

  it('keeps an incomplete WikiLink literal in prose, static, active and read-only cells', () => {
    const text = 'Before [[Autodesker/Things to get to] after';
    const source = text + '\n\n' + TABLE.replace('Vik', text);
    const view = mount(source, false, undefined, resolverOptions);
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    const prose = view.dom.querySelector('.cm-line')!;
    expect(prose.textContent).toBe(text);
    expect(prose.querySelector('.tok-link, .tok-wikilink')).toBeNull();
    expect(cell.textContent).toBe(text);
    expect(cell.querySelector('.tok-link, .tok-wikilink')).toBeNull();
    const controller = view.plugin(tableCellEditor)!;
    clickCell(cell.parentElement!);
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: text.length } });
    expect(nested.contentDOM.textContent).toBe(text);
    expect(nested.contentDOM.querySelector('.tok-link, .tok-wikilink')).toBeNull();
    controller.close();
    expect(cell.textContent).toBe(text);
    expect(cell.querySelector('.tok-link, .tok-wikilink')).toBeNull();
    const readOnly = mount(source, true, undefined, resolverOptions);
    const staticCell = readOnly.dom.querySelector('[data-cell="1,0"]')!;
    expect(staticCell.textContent).toBe(text);
    expect(staticCell.querySelector('.tok-link, .tok-wikilink')).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(readOnly.state.doc.toString()).toBe(source);
  });

  it('refreshes shared tag presentation without remounting a cell or changing history', () => {
    let icon: string | undefined = '🎨';
    const source = TABLE.replace('Vik', 'Before #design after').replace('Designer', '#design');
    const view = mount(source, false, undefined, {
      resolveTag: () => () => ({ status: 'resolved', displayLabel: 'Design', icon, activate: () => undefined }),
    });
    const first = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    const second = view.dom.querySelector<HTMLElement>('[data-cell="1,1"]')!;
    clickCell(first.parentElement!);
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: nested.state.doc.length } });
    expect(nested.contentDOM.querySelector('.tok-tag-prefix')?.textContent).toBe('🎨');
    expect(second.querySelector('.tok-tag-prefix')?.textContent).toBe('🎨');
    const depth = undoDepth(view.state);
    icon = undefined;
    view.dispatch({ effects: refreshInlinePresentation.of(null) });
    expect(controller.nested).toBe(nested);
    expect(view.dom.querySelector('[data-cell="1,1"]')).toBe(second);
    expect(nested.contentDOM.querySelector('.tok-tag-prefix')?.textContent).toBe('#');
    expect(second.querySelector('.tok-tag-prefix')?.textContent).toBe('#');
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
  });
});

describe('engine visual and formatting parity (M10a candidate)', () => {
  it('uses one existing selection outline, updates its geometry, and hides it on deselection', () => {
    const view = mount(TABLE, false);
    const widget = view.dom.querySelector<HTMLElement>('[data-table-engine-cells="true"]')!;
    const scroll = widget.querySelector<HTMLElement>('.cm-table-scroll')!;
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, width, height, right: left + width, bottom: top + height } as DOMRect);
    vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(rect(20, 30, 400, 100));
    const cells = widget.querySelectorAll('th,td');
    for (let i = 0; i < cells.length; i++) vi.spyOn(cells[i]!, 'getBoundingClientRect')
      .mockReturnValue(rect(20 + (i % 2) * 100, 30 + Math.floor(i / 2) * 36, 100, 36));
    const overlay = scroll.querySelector<HTMLElement>('.cm-table-selection-overlay')!;
    expect(overlay).not.toBeNull();
    expect(overlay.classList.contains('cm-table-selection-overlay-visible')).toBe(false);
    const c = view.plugin(tableCellEditor)!;
    expect(c.selectAxis(0, { row: 1, col: 0 }, 'row')).toBe(true);
    expect(scroll.querySelectorAll('.cm-table-selection-overlay')).toHaveLength(1);
    expect(overlay.style.left).toBe('-1px');
    expect(overlay.style.top).toBe('35px');
    expect(overlay.style.width).toBe('202px');
    expect(overlay.style.height).toBe('38px');
    expect(overlay.classList.contains('cm-table-selection-overlay-visible')).toBe(true);
    expect(c.selectAxis(0, { row: 0, col: 1 }, 'column')).toBe(true);
    expect(overlay.style.left).toBe('99px');
    expect(overlay.style.height).toBe('74px');
    c.close();
    expect(overlay.classList.contains('cm-table-selection-overlay-visible')).toBe(false);
    expect(mount(TABLE, true).dom.querySelector('.cm-table-selection-overlay')).toBeNull();
  });
  it('activates a cell from its padded area, not only its text wrapper', () => {
    const view = mount(TABLE, false);
    const cell = findCell(view, 'Vik');
    cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(nested.dom.parentElement).toBe(wrapperOf(cell));
  });
  it.each([
    ['**bold**', 'bold', 'tok-strong'],
    ['*italic*', 'italic', 'tok-emphasis'],
    ['~~strike~~', 'strike', 'tok-strike'],
    ['==highlight==', 'highlight', 'tok-highlight'],
    ['`code`', 'code', 'tok-code'],
  ])('reuses prose Live Preview for %s within an active cell', (formatted, label, className) => {
    const text = 'Before ' + formatted + ' after';
    const source = TABLE.replace('Vik', text);
    const view = mount(source, false);
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    expect(cell.querySelector('.' + className)?.textContent).toBe(label);
    clickCell(cell.parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    const before = undoDepth(view.state);
    const originalSelection = view.state.selection;
    const inside = text.indexOf(label) + 1;

    nested.dispatch({ selection: { anchor: 1 } });
    expect(nested.contentDOM.textContent).toBe('Before ' + label + ' after');
    expect(nested.contentDOM.querySelector('.' + className)?.textContent).toBe(label);
    nested.dispatch({ selection: { anchor: inside } });
    expect(nested.contentDOM.textContent).toBe(text);
    expect(nested.contentDOM.querySelector('.' + className)).toBeNull();
    // Prose deliberately reveals at either source boundary too.
    nested.dispatch({ selection: { anchor: text.indexOf(formatted) + formatted.length } });
    expect(nested.contentDOM.textContent).toBe(text);
    nested.dispatch({ selection: { anchor: text.length } });
    expect(nested.contentDOM.textContent).toBe('Before ' + label + ' after');
    expect(nested.contentDOM.querySelector('.' + className)?.textContent).toBe(label);
    expect(nested.state.doc.toString()).toBe(text);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(originalSelection)).toBe(true);
    expect(undoDepth(view.state)).toBe(before);
    expect(view.plugin(tableCellEditor)!.nested).toBe(nested);
    view.plugin(tableCellEditor)!.close();
    expect(nested.dom.isConnected).toBe(false);
    expect(cell.querySelector('.' + className)?.textContent).toBe(label);
  });

  it('keeps heading styling out of an active table cell', () => {
    const source = TABLE.replace('Vik', '# **word** after');
    const view = mount(source, false);
    const cell = view.dom.querySelector<HTMLElement>('[data-cell="1,0"]')!;
    clickCell(cell.parentElement!);
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: nested.state.doc.length } });
    expect(nested.contentDOM.querySelector('.tok-heading1')).toBeNull();
    expect(nested.contentDOM.querySelector('.tok-strong')?.textContent).toBe('word');
    expect(view.state.doc.toString()).toBe(source);
  });

  it('applies existing inline format shortcuts in the nested editor and commits to root history', () => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 0, head: 3 } });
    const press = (key: string, keyCode: number, mac: boolean) => nested.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key, keyCode, metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }));
    const mac = /Mac/.test(navigator.platform);
    press('b', 66, mac);
    if (nested.state.doc.toString() === 'Vik') press('b', 66, !mac);
    expect(nested.state.doc.toString()).toBe('**Vik**');
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '**Vik**'));
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', '**Vik**'));
  });
});

describe('table editor shares application shortcut ownership', () => {
  it.each([
    { key: '[', code: 'BracketLeft', keyCode: 219 },
    { key: ']', code: 'BracketRight', keyCode: 221 },
  ])('leaves Mod-$key unhandled in an active cell without changing source or history', init => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    nested.dispatch({ selection: { anchor: 0, head: 2 } });
    const rootSelection = view.state.selection;
    const cellSelection = nested.state.selection;
    const depth = undoDepth(view.state);
    // Pin the installed keymap as well as event behavior so the regression
    // catches a configuration drift even if a particular indent command declines.
    expect(nested.state.facet(keymap).flat().map(binding => binding.key))
      .not.toContain('Mod-' + init.key);
    const mac = /Mac|iPhone|iPad/i.test(navigator.platform || '');
    const event = new KeyboardEvent('keydown', {
      ...init, metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true,
    });
    nested.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(controller.nested).toBe(nested);
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(nested.state.selection.eq(cellSelection)).toBe(true);
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(view.state.selection.eq(rootSelection)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
  });
});

describe('engine active-cell arrow and source padding regressions', () => {
  const press = (nested: EditorView, key: string) => nested.contentDOM.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  it('navigates active editing by arrows, remounting the nested view and retaining exact source', () => {
    const source = 'Before\n\n' + TABLE + '\n\nAfter';
    const view = mount(source, false);
    clickCell(findCell(view, 'Vik'));
    let nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ selection: { anchor: 1 } });
    press(nested, 'ArrowRight');
    expect(nested.state.doc.toString()).toBe('Vik');
    nested.dispatch({ selection: { anchor: 3 } });
    press(nested, 'ArrowRight');
    expect(nested.dom.isConnected).toBe(false);
    nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('Designer');
    expect(nested.state.selection.main.head).toBe(0);
    press(nested, 'ArrowLeft');
    expect(nested.dom.isConnected).toBe(false);
    nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(nested.state.selection.main.head).toBe(3);
    press(nested, 'ArrowUp');
    expect(nested.dom.isConnected).toBe(false);
    nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('Name');
    expect(nested.state.selection.main.head).toBe(0);
    press(nested, 'ArrowDown');
    expect(nested.dom.isConnected).toBe(false);
    nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(nested.state.selection.main.head).toBe(0);
    expect(view.plugin(tableCellEditor)!.nested).toBe(nested);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(view.state.doc.toString()).toBe(source);
    press(nested, 'ArrowDown');
    expect(nested.dom.isConnected).toBe(false);
    expect(view.hasFocus).toBe(true);
    expect(view.state.selection.main.head).toBe(source.indexOf('\n\nAfter') + 2);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('does not expose alignment padding on cell activation and preserves newly typed spaces while active', () => {
    const source = '| Name | Role     |\n| ---- | -------- |\n| Vik  | Designer |\n|      |          |';
    const view = mount(source, false);
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('Vik');
    nested.dispatch({ changes: { from: 3, insert: ' ' } });
    expect(nested.state.doc.toString()).toBe('Vik ');
    nested.dispatch({ changes: { from: 4, insert: 'more' } });
    expect(nested.state.doc.toString()).toBe('Vik more');
    expect(view.state.doc.toString()).toBe(source.replace('Vik  ', 'Vik more  ') + '\n');
    const blank = view.dom.querySelector<HTMLElement>('[data-cell="2,0"]')!;
    blank.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    const empty = view.plugin(tableCellEditor)!.nested!;
    expect(empty).not.toBe(nested);
    expect(empty.state.doc.toString()).toBe('');
    expect(view.state.doc.toString()).toBe(source.replace('Vik  ', 'Vik more  ') + '\n');
    empty.dispatch({ changes: { from: 0, insert: 'x' } });
    expect(empty.state.doc.toString()).toBe('x');
    expect(view.state.doc.toString()).toBe(source.replace('Vik  ', 'Vik more  ').replace('|      |', '| x     |') + '\n');
  });
});

describe('engine editable cell projection', () => {
  it('owns a drawn caret and selection layer while the root native caret is suppressed', () => {
    const view = mount(TABLE, false);
    // The real createEditorView foundation supplies drawSelection to the root.
    view.dispatch({ effects: StateEffect.appendConfig.of(drawSelection()) });
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(nested.hasFocus).toBe(true);
    expect(view.hasFocus).toBe(false);
    expect(nested.dom.classList.contains('cm-focused')).toBe(true);
    expect(nested.scrollDOM.querySelector(':scope > .cm-cursorLayer')).not.toBeNull();
    expect(nested.scrollDOM.querySelector(':scope > .cm-selectionLayer')).not.toBeNull();
    view.dom.classList.add('cm-table-selection-active');
    // Root-only suppression must never target this nested layer.
    expect(nested.scrollDOM.querySelector('.cm-cursorLayer')!.matches(
      '.cm-editor.cm-focused.cm-table-selection-active > .cm-scroller > .cm-cursorLayer')).toBe(false);
    nested.dispatch({ selection: { anchor: 1 }, changes: { from: 1, insert: 'x' } });
    expect(nested.state.selection.main.head).toBe(1);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(nested.scrollDOM.querySelector(':scope > .cm-cursorLayer')).not.toBeNull();
    clickCell(findCell(view, 'Designer'));
    const next = view.plugin(tableCellEditor)!.nested!;
    expect(next).not.toBe(nested);
    expect(nested.dom.isConnected).toBe(false);
    expect(document.activeElement).toBe(next.contentDOM);
    expect(next.scrollDOM.querySelector(':scope > .cm-cursorLayer')).not.toBeNull();
  });

  it('creates a fresh nested editor across imported cells and preserves exact root history', () => {
    const doc = 'Before\n\n|A|B|\n|---|---|\n|one|two|\n\nAfter';
    const view = mount(doc, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    clickCell(findCell(view, 'one'));
    const controller = view.plugin(tableCellEditor)!;
    const nested = controller.nested!;
    nested.dispatch({ changes: { from: 3, insert: '!' } });
    expect(view.state.doc.toString()).toBe(doc.replace('one', 'one!'));
    clickCell(findCell(view, 'two'));
    expect(controller.nested).not.toBe(nested);
    expect(nested.dom.isConnected).toBe(false);
    controller.close();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace('one', 'one!'));
  });

  it('materialises a missing cell, edits it, and closes on an external replacement', () => {
    const view = mount('| A | B |\n| --- | --- |\n| one |', false);
    const host = view.dom.querySelector<HTMLElement>('tbody tr td:last-child .cm-table-cell-wrapper')!;
    host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe('');
    expect(view.state.doc.toString()).toBe('| A | B |\n| --- | --- |\n| one |  |\n');
    nested.dispatch({ changes: { from: 0, insert: 'new' } });
    expect(nested.state.doc.toString()).toBe('new');
    expect(view.state.doc.toString()).toBe('| A | B |\n| --- | --- |\n| one | new |\n');
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'External' } });
    expect(nested.dom.isConnected).toBe(false);
    expect(view.state.doc.toString()).toBe('External');
  });

  it('maps an active imported cell across an external prefix edit and retains typed spaces', () => {
    const doc = 'Before\n\n|A|B|\n|---|---|\n|one|two|\n';
    const view = mount(doc, false);
    clickCell(findCell(view, 'one'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    view.dispatch({ changes: { from: 0, insert: 'Prefix\n\n' } });
    nested.dispatch({ changes: { from: 3, insert: ' ' } });
    nested.dispatch({ changes: { from: 4, insert: 'more' } });
    expect(nested.state.doc.toString()).toBe('one more');
    expect(view.state.doc.toString()).toBe('Prefix\n\n' + doc.replace('one', 'one more'));
  });

  it('retains both documents when a production root filter refuses typing', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.transactionFilter.of(tr => tr.docChanged ? [] : tr)) });
    nested.dispatch({ changes: { from: 3, insert: '!' } });
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(view.state.doc.toString()).toBe(TABLE);
  });

  it('refuses a structural cell edit before changing either view', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Vik'));
    const nested = view.plugin(tableCellEditor)!.nested!;
    nested.dispatch({ changes: { from: 0, insert: 'bad|cell' } });
    expect(nested.state.doc.toString()).toBe('Vik');
    expect(view.state.doc.toString()).toBe(TABLE);
  });
});

describe('table live wiring — read-only (note embed) table', () => {
  it('refreshes a read-only projection in place and preserves the exact ragged source', () => {
    const doc = 'Intro\n\n| Name | Role |\n| --- | ---: |\n| **Vik** |';
    const view = mount(doc, true);
    const scroll = view.dom.querySelector<HTMLElement>('.cm-table-scroll')!;
    const table = scroll.querySelector('table')!;
    const cell = table.tBodies[0]!.rows[0]!.cells[0]!;
    expect(cell.textContent).toBe('Vik');
    expect(cell.querySelector('.cm-table-cell-wrapper')!.children.length).toBeGreaterThan(0);
    expect(table.rows[1]!.cells[1]!.textContent).toBe('');
    expect(table.rows[1]!.cells[1]!.className).toContain('align-right');
    expect(table.querySelectorAll('col')[1]!.style.width).toBe('');
    expect(view.state.doc.toString()).toBe(doc);
    scroll.scrollLeft = 37;
    const pos = doc.indexOf('Vik');
    view.dispatch({ changes: { from: pos, to: pos + 3, insert: 'Mira' } });
    expect(view.dom.querySelector('.cm-table-scroll')).toBe(scroll);
    expect(scroll.scrollLeft).toBe(37);
    expect(table.rows[1]!.cells[0]).toBe(cell);
    expect(cell.textContent).toBe('Mira');
    expect(view.state.doc.toString()).toBe(doc.replace('Vik', 'Mira'));
  });

  it('projects overflow cells in the read-only engine without dropping source', () => {
    const doc = '| Name | Role |\n| --- | --- |\n| A | B | C |';
    const view = mount(doc, true);
    expect(view.dom.querySelector('thead tr')?.children).toHaveLength(3);
    expect(view.dom.querySelector('tbody tr')?.children).toHaveLength(3);
    expect(view.dom.querySelector('[data-cell="1,2"]')?.textContent).toBe('C');
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('renders as a real <table> with the same wrapper structure, but clicking a cell does nothing — no activation, no nested editor', () => {
    const view = mount(TABLE, true);

    const table = view.dom.querySelector('.cm-table-widget');
    expect(table).not.toBeNull();
    const dataCell = findCell(view, 'Vik');

    clickCell(dataCell);

    expect(view.dom.querySelector('.cm-table-widget .cm-editor')).toBeNull();
    expect(findCell(view, 'Vik').querySelector('.cm-table-cell-wrapper')?.textContent).toBe('Vik');
  });
});

describe('table live wiring — editable top-level table', () => {
  it('arms and removes a table from the blank line below it', () => {
    const doc = TABLE + '\n';
    const view = mount(doc, false);
    view.dispatch({ selection: { anchor: doc.length } });
    view.focus();
    const press = (key: string) => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press('Backspace');
    expect(view.dom.querySelector('.cm-table-wrapper-selected')).not.toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.empty).toBe(false);
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    press('Delete');
    expect(view.state.doc.toString()).toBe('');
    expect(view.state.selection.main.head).toBe(0);
    expect(view.dom.querySelector('.cm-table-widget')).toBeNull();
  });

  it('keeps the live nested editor focused across consecutive root-backed edits', () => {
    const view = mount(TABLE, false);
    clickCell(findCell(view, 'Vik'));
    const editor = view.plugin(tableCellEditor)!;
    const nested = editor.nested!;
    expect(nested.hasFocus).toBe(true);
    for (const text of [' ', 'one', ' ', 'two']) {
      nested.dispatch({ changes: { from: nested.state.doc.length, insert: text }, userEvent: 'input.type' });
      expect(editor.nested).toBe(nested);
      expect(nested.dom.isConnected).toBe(true);
    }
    expect(nested.state.doc.toString()).toBe('Vik one two');
    expect(view.state.doc.toString()).toBe(TABLE.replace('Vik', 'Vik one two') + '\n');
  });

  it('activates an empty real cell without materialising source until typing', () => {
    const source = '| A | B |\n| --- | --- |\n| one |  |';
    const view = mount(source, false);
    const editor = view.plugin(tableCellEditor)!;
    expect(editor.enterCell(0, { row: 1, col: 1 }, 'start')).toBe(true);
    const nested = editor.nested!;
    expect(nested.state.doc.toString()).toBe('');
    expect(nested.state.selection.main.head).toBe(0);
    expect(view.state.doc.toString()).toBe(source);
    nested.dispatch({ changes: { from: 0, insert: 'x' }, userEvent: 'input.type' });
    expect(nested.state.doc.toString()).toBe('x');
    expect(view.state.doc.toString()).toContain('| one | x |');
  });

  it('root edits outside a table never activate a nested cell', () => {
    const view = mount('Before\n\n' + TABLE, false);
    view.dispatch({ changes: { from: 0, insert: 'New ' } });
    expect(view.plugin(tableCellEditor)!.nested).toBeNull();
    expect(view.state.doc.toString()).toBe('New Before\n\n' + TABLE);
  });
});


describe('table link activation parity', () => {
  const rawWiki = '[[Folder/Note\\|Alias]]';
  function press(target: Element, init: MouseEventInit = {}): MouseEvent {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    return event;
  }
  const modifier = () => /Mac|iPhone|iPad/i.test(navigator.platform || '') ? { metaKey: true } : { ctrlKey: true };
  function wikiOptions(activate: () => void) {
    const resolve = vi.fn(() => ({
      status: 'resolved' as const, pageId: 'page', displayLabel: 'Alias', icon: 'note' as const, emoji: null, activate,
    }));
    return { resolve, options: { resolveWikiLink: () => resolve } };
  }
  it.each([false, true])('activates static escaped WikiLink on actual rendered hit (readOnly=%s)', readOnly => {
    const activate = vi.fn();
    const { resolve, options } = wikiOptions(activate);
    const source = TABLE.replace('Vik', 'Before **' + rawWiki + '** after');
    const view = mount(source, readOnly, undefined, options);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const token = view.dom.querySelector('[data-cell="1,0"] .tok-wikilink')!;
    expect(token.textContent).toContain('Alias');
    const before = view.state.doc.toString();
    expect(press(token, readOnly ? modifier() : {}).defaultPrevented).toBe(true);
    expect(resolve).toHaveBeenLastCalledWith('Folder/Note', 'Alias');
    expect(activate).toHaveBeenCalledTimes(1);
    expect(view.plugin(tableCellEditor)?.nested ?? null).toBeNull();
    expect(view.state.doc.toString()).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('modifier-click edits the exact static WikiLink occurrence, without navigation or history', () => {
    const activate = vi.fn();
    const { options } = wikiOptions(activate);
    const text = 'Before ' + rawWiki + ' after ' + rawWiki;
    const view = mount(TABLE.replace('Vik', text), false, undefined, options);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const tokens = view.dom.querySelectorAll('[data-cell="1,0"] .tok-wikilink');
    const before = view.state.doc.toString();
    expect(press(tokens[1]!, modifier()).defaultPrevented).toBe(true);
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.selection.main.head).toBe(text.length - 2);
    expect(nested.contentDOM.textContent).toContain('[[Folder/Note|Alias]]');
    expect(activate).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([false, true])('opens explicit, bare and autolink destinations from static cells (readOnly=%s)', readOnly => {
    const open = vi.mocked(openExternalUrl);
    open.mockClear();
    const text = '[Site](https://example.com "Title") https://example.org <https://example.net>';
    const source = TABLE.replace('Vik', text);
    const view = mount(source, readOnly);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const links = view.dom.querySelectorAll('[data-cell="1,0"] .tok-link');
    expect(links).toHaveLength(3);
    for (const element of links) expect(press(element, modifier()).defaultPrevented).toBe(true);
    expect(open.mock.calls).toEqual([['https://example.com'], ['https://example.org'], ['https://example.net']]);
    expect(view.plugin(tableCellEditor)?.nested ?? null).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('clicking cell padding near a rendered link edits the cell rather than navigating', () => {
    const activate = vi.fn();
    const { options } = wikiOptions(activate);
    const source = TABLE.replace('Vik', rawWiki);
    const view = mount(source, false, undefined, options);
    const host = view.dom.querySelector('[data-cell="1,0"]')!;
    press(host);
    expect(view.plugin(tableCellEditor)!.nested).not.toBeNull();
    expect(activate).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(source);
  });

  it('preserves Shift-click cell range selection across a rendered WikiLink', () => {
    const activate = vi.fn();
    const { options } = wikiOptions(activate);
    const source = TABLE.replace('Designer', rawWiki);
    const view = mount(source, false, undefined, options);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    press(view.dom.querySelector('[data-cell="1,1"] .tok-wikilink')!, { shiftKey: true });
    expect(controller.nested).toBeNull();
    expect(activate).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(source);
  });

  it('routes an active-at-rest WikiLink through the shared live handler and declines while engaged', () => {
    const activate = vi.fn();
    const { resolve, options } = wikiOptions(activate);
    const text = 'Before ' + rawWiki + ' after';
    const source = TABLE.replace('Vik', text);
    const view = mount(source, false, undefined, options);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    // jsdom cannot measure CM6 geometry; inject only the hit coordinates.
    const at = 'Before [['.length + 1;
    vi.spyOn(nested, 'posAtCoords').mockReturnValue(at);
    vi.spyOn(nested, 'coordsAtPos').mockReturnValue(null);
    expect(press(nested.contentDOM.querySelector('.tok-wikilink')!).defaultPrevented).toBe(true);
    expect(resolve).toHaveBeenLastCalledWith('Folder/Note', 'Alias');
    expect(activate).toHaveBeenCalledTimes(1);
    nested.dispatch({ selection: { anchor: at } });
    press(nested.contentDOM);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('routes active-at-rest Markdown link and bare URL through the shared live handlers', () => {
    const open = vi.mocked(openExternalUrl);
    open.mockClear();
    const text = 'Before [Site](https://example.com) https://example.org after';
    const source = TABLE.replace('Vik', text);
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    const position = vi.spyOn(nested, 'posAtCoords');
    vi.spyOn(nested, 'coordsAtPos').mockReturnValue(null);
    const links = nested.contentDOM.querySelectorAll('.tok-link');
    expect(links).toHaveLength(2);
    position.mockReturnValue(text.indexOf('Site') + 1);
    expect(press(links[0]!).defaultPrevented).toBe(true);
    position.mockReturnValue(text.indexOf('https://example.org') + 5);
    expect(press(links[1]!).defaultPrevented).toBe(true);
    expect(open.mock.calls).toEqual([['https://example.com'], ['https://example.org']]);
    expect(view.state.doc.toString()).toBe(source);
  });
});


describe('table tag and date activation parity', () => {
  function press(target: Element, init: MouseEventInit = {}): MouseEvent {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    return event;
  }
  const modifier = () => /Mac|iPhone|iPad/i.test(navigator.platform || '') ? { metaKey: true } : { ctrlKey: true };
  function tokenOptions() {
    const activateTag = vi.fn();
    const activateDate = vi.fn();
    const resolveTag = vi.fn((_name: string) => ({ status: 'resolved' as const, displayLabel: 'Product design', activate: activateTag }));
    const resolveDate = vi.fn((_date: string) => ({ activate: activateDate }));
    return { activateTag, activateDate, resolveTag, resolveDate,
      options: { resolveTag: () => resolveTag, resolveDate: () => resolveDate } };
  }
  describe.each([
    { kind: 'tag', raw: '#product-design', target: 'product-design' },
    { kind: 'date', raw: '@2026-12-01T10:30', target: '2026-12-01' },
  ] as const)('$kind', ({ kind, raw, target }) => {
    it.each([false, true])('activates a static token on its real hit (readOnly=%s)', readOnly => {
      const fixture = tokenOptions();
      const activate = kind === 'tag' ? fixture.activateTag : fixture.activateDate;
      const resolve = kind === 'tag' ? fixture.resolveTag : fixture.resolveDate;
      // Match the shared prose grammar: a tag/date needs whitespace before
      // its trigger, and the opening bold marker must be left-flanking.
      const source = TABLE.replace('Vik', 'Before **x ' + raw + '** after');
      const view = mount(source, readOnly, undefined, fixture.options);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const token = view.dom.querySelector('[data-cell="1,0"] .tok-strong .tok-' + kind);
      expect(token).not.toBeNull();
      expect(press(token!, readOnly ? modifier() : {}).defaultPrevented).toBe(true);
      expect(resolve).toHaveBeenLastCalledWith(target);
      expect(activate).toHaveBeenCalledTimes(1);
      expect(view.plugin(tableCellEditor)?.nested ?? null).toBeNull();
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(0);
    });

    it('modifier-click reveals the exact repeated occurrence without navigation or history', () => {
      const fixture = tokenOptions();
      const text = 'Before ' + raw + ' after ' + raw;
      const source = TABLE.replace('Vik', text);
      const view = mount(source, false, undefined, fixture.options);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const tokens = view.dom.querySelectorAll('[data-cell="1,0"] .tok-' + kind);
      expect(tokens).toHaveLength(2);
      expect(press(tokens[1]!, modifier()).defaultPrevented).toBe(true);
      const nested = view.plugin(tableCellEditor)!.nested!;
      expect(nested.state.selection.main.head).toBe(text.length);
      expect(nested.contentDOM.textContent).toContain(raw);
      expect(fixture.activateTag).not.toHaveBeenCalled();
      expect(fixture.activateDate).not.toHaveBeenCalled();
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(0);
    });

    it('uses live activation and modifier editing in an active cell and declines while engaged', () => {
      const fixture = tokenOptions();
      const activate = kind === 'tag' ? fixture.activateTag : fixture.activateDate;
      const resolve = kind === 'tag' ? fixture.resolveTag : fixture.resolveDate;
      const text = 'Before ' + raw + ' after';
      const source = TABLE.replace('Vik', text);
      const view = mount(source, false, undefined, fixture.options);
      view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
      const controller = view.plugin(tableCellEditor)!;
      expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
      const nested = controller.nested!;
      vi.spyOn(nested, 'posAtCoords').mockReturnValue('Before '.length + 2);
      vi.spyOn(nested, 'coordsAtPos').mockReturnValue(null);
      expect(press(nested.contentDOM.querySelector('.tok-' + kind)!).defaultPrevented).toBe(true);
      expect(resolve).toHaveBeenLastCalledWith(target);
      expect(activate).toHaveBeenCalledTimes(1);
      expect(press(nested.contentDOM.querySelector('.tok-' + kind)!, modifier()).defaultPrevented).toBe(true);
      expect(nested.state.selection.main.head).toBe('Before '.length + raw.length);
      expect(nested.contentDOM.textContent).toContain(raw);
      press(nested.contentDOM);
      expect(activate).toHaveBeenCalledTimes(1);
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(0);
    });

    it('preserves cell padding editing and Shift range selection', () => {
      const fixture = tokenOptions();
      const source = TABLE.replace('Vik', raw).replace('Designer', raw);
      const view = mount(source, false, undefined, fixture.options);
      const controller = view.plugin(tableCellEditor)!;
      press(view.dom.querySelector('[data-cell="1,0"]')!);
      expect(controller.nested).not.toBeNull();
      press(view.dom.querySelector('[data-cell="1,1"] .tok-' + kind)!, { shiftKey: true });
      expect(controller.nested).toBeNull();
      expect(fixture.activateTag).not.toHaveBeenCalled();
      expect(fixture.activateDate).not.toHaveBeenCalled();
      expect(view.state.doc.toString()).toBe(source);
    });
  });

  it('leaves invalid calendar dates available for ordinary editing instead of activation', () => {
    const fixture = tokenOptions();
    const source = TABLE.replace('Vik', '@2026-13-45');
    const view = mount(source, false, undefined, fixture.options);
    const token = view.dom.querySelector('[data-cell="1,0"] .tok-date')!;
    expect(token.getAttribute('data-date-status')).toBe('invalid');
    press(token);
    expect(view.plugin(tableCellEditor)!.nested).not.toBeNull();
    expect(fixture.activateDate).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(source);
  });
});


describe('static table formatting uses shared inline presentation ownership', () => {
  it.each([
    ['`code`', 'tok-code'],
    ['#product-design', 'tok-tag'],
    ['@2026-12-01', 'tok-date'],
    ['[[Page]]', 'tok-wikilink'],
    ['[Label](https://example.com)', 'tok-link'],
    ['https://example.com', 'tok-link'],
    ['<https://example.com>', 'tok-link'],
    ['*italic*', 'tok-emphasis'],
    ['**bold**', 'tok-strong'],
    ['==highlight==', 'tok-highlight'],
  ])('gives %s a single strike owner across prose and cell surfaces', (raw, cls) => {
    const text = 'Before ~~plain ' + raw + ' text~~ after';
    const source = TABLE.replace('Vik', text);
    const prose = mount(text, false);
    const view = mount(source, false);
    const readonly = mount(source, true);
    const assertPresentation = (host: Element) => {
      const token = host.querySelector('.' + cls + '.tok-strike');
      expect(token).not.toBeNull();
      expect(host.querySelector('.tok-strike .tok-strike')).toBeNull();
      if (cls === 'tok-link') expect(token!.querySelector('.tok-link-title')).not.toBeNull();
      expect(Array.from(host.querySelectorAll('.tok-strike')).some(el => el.textContent?.includes('plain '))).toBe(true);
    };
    assertPresentation(prose.contentDOM);
    assertPresentation(view.dom.querySelector('[data-cell="1,0"]')!);
    assertPresentation(readonly.dom.querySelector('[data-cell="1,0"]')!);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    assertPresentation(controller.nested!.contentDOM);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
    expect(readonly.plugin(tableCellEditor)?.nested ?? null).toBeNull();
  });

  it('composes shared bold and highlight classes on the rendered WikiLink itself', () => {
    const text = 'Before ==**[[Page]]**== after';
    const source = TABLE.replace('Vik', text);
    const prose = mount(text, false);
    const view = mount(source, false);
    const readonly = mount(source, true);
    const selector = '.tok-wikilink.tok-strong.tok-highlight';
    expect(prose.contentDOM.querySelector(selector)).not.toBeNull();
    expect(view.dom.querySelector('[data-cell="1,0"] ' + selector)).not.toBeNull();
    expect(readonly.dom.querySelector('[data-cell="1,0"] ' + selector)).not.toBeNull();
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    expect(controller.nested!.contentDOM.querySelector(selector)).not.toBeNull();
    expect(view.state.doc.toString()).toBe(source);
  });

  it('splits deeply nested static strike around the semantic leaf instead of painting two lines', () => {
    const source = TABLE.replace('Vik', 'Before ~~plain **bold #product-design** after~~ end');
    for (const readOnly of [false, true]) {
      const view = mount(source, readOnly);
      const host = view.dom.querySelector('[data-cell="1,0"]')!;
      expect(host.querySelector('.tok-strong .tok-tag.tok-strong.tok-strike')).not.toBeNull();
      expect(host.querySelector('.tok-strike .tok-strike')).toBeNull();
      expect(Array.from(host.querySelectorAll('.tok-strike')).some(el => el.textContent?.includes('bold '))).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
    }
  });
});


describe('formatted Markdown link labels in table projections', () => {
  it('shares nested formatting and semantic link-label presentation across all four surfaces', () => {
    const text = '[**Bold** #tag @2025-03-05](https://example.com)';
    const source = TABLE.replace('Vik', text).replace('Designer', text);
    const prose = mount(text, false);
    const view = mount(source, false);
    const readonly = mount(source, true);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const surfaces = [prose.contentDOM, controller.nested!.contentDOM,
      view.dom.querySelector('[data-cell="1,1"]')!, readonly.dom.querySelector('[data-cell="1,0"]')!];
    surfaces.forEach((surface, index) => {
      expect(surface.querySelector('.tok-strong')?.textContent, `surface ${index}`).toBe('Bold');
      expect(surface.querySelector('.tok-tag')?.textContent).toContain('tag');
      expect(surface.querySelector('.tok-date')?.textContent).toContain('2025');
      if (index >= 2) {
        const link = surface.querySelector('.tok-link-title');
        expect(link?.querySelector('.tok-strong')?.textContent).toBe('Bold');
        expect(link?.querySelector('.tok-tag')?.textContent).toContain('tag');
        expect(link?.querySelector('.tok-date')?.textContent).toContain('2025');
      }
    });
    expect(view.state.doc.toString()).toBe(source);
    expect(readonly.state.doc.toString()).toBe(source);
  });
  it.each([
    ['**Bold**', 'Bold', 'tok-strong'],
    ['*Italic*', 'Italic', 'tok-emphasis'],
    ['==Highlight==', 'Highlight', 'tok-highlight'],
    ['`Code`', 'Code', 'tok-code'],
    ['~~Strike~~', 'Strike', 'tok-strike'],
  ])('renders %s consistently and navigates from the formatted child', (raw, label, cls) => {
    const link = '[' + raw + '](https://example.com "Title")';
    const text = 'Before ' + link + ' after';
    const source = TABLE.replace('Vik', text);
    const prose = mount(text, false);
    const view = mount(source, false);
    const readonly = mount(source, true);
    const assertLabel = (host: Element) => {
      const token = host.querySelector('.tok-link');
      expect(token?.textContent).toBe(label);
      expect(token?.querySelector('.' + cls)?.textContent ?? host.querySelector('.' + cls)?.textContent).toBe(label);
      return token!;
    };
    assertLabel(prose.contentDOM);
    for (const root of [view, readonly]) {
      const token = assertLabel(root.dom.querySelector('[data-cell="1,0"]')!);
      const child = token.querySelector('.' + cls)!;
      expect(child).not.toBeNull();
      const open = vi.mocked(openExternalUrl);
      open.mockClear();
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      child.dispatchEvent(event);
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      expect(event.defaultPrevented).toBe(true);
      expect(open.mock.calls).toEqual([['https://example.com']]);
      expect(root.plugin(tableCellEditor)?.nested ?? null).toBeNull();
      expect(root.state.doc.toString()).toBe(source);
      expect(undoDepth(root.state)).toBe(0);
    }
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    assertLabel(controller.nested!.contentDOM);
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each([
    ['~~[**Bold** #tag @2025-03-05 and `code`](https://example.com)~~', ['tok-strong', 'tok-tag', 'tok-date', 'tok-code']],
    ['~~**bold [Label](https://example.com) after**~~', ['tok-link']],
    ['~~==**bold #tag**==~~', ['tok-tag']],
  ] as const)('assigns exactly one strike owner in nested %s across all four surfaces', (raw, classes) => {
    const text = 'Before ' + raw + ' after';
    const source = TABLE.replace('Vik', text).replace('Designer', text);
    const prose = mount(text, false);
    const view = mount(source, false);
    const readonly = mount(source, true);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const surfaces = [prose.contentDOM, controller.nested!.contentDOM,
      view.dom.querySelector('[data-cell="1,1"]')!, readonly.dom.querySelector('[data-cell="1,0"]')!];
    for (const surface of surfaces) {
      expect(surface.querySelector('.tok-strike .tok-strike')).toBeNull();
      for (const cls of classes) {
        const owner = surface.querySelector('.' + cls + '.tok-strike');
        expect(owner, cls).not.toBeNull();
        expect(owner!.textContent?.trim()).not.toBe('');
      }
      expect(Array.from(surface.querySelectorAll('.tok-strike')).some(el => el.textContent?.includes(' '))).toBe(true);
      expect(surface.textContent).not.toContain('~~');
      expect(surface.textContent).not.toContain('https://example.com');
    }
    expect(prose.state.doc.toString()).toBe(text);
    expect(view.state.doc.toString()).toBe(source);
    expect(readonly.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('uses the parsed label boundary, not the destination or title, and keeps nested strike ownership unique', () => {
    const text = 'Before ~~[**Bold** and `code`](https://example.com "Hidden title")~~ after';
    const source = TABLE.replace('Vik', text);
    for (const readOnly of [false, true]) {
      const view = mount(source, readOnly);
      const host = view.dom.querySelector('[data-cell="1,0"]')!;
      const link = host.querySelector('.tok-link')!;
      expect(link.textContent).toBe('Bold and code');
      expect(link.querySelector('.tok-strong.tok-strike')?.textContent).toBe('Bold');
      expect(link.querySelector('.tok-code.tok-strike')?.textContent).toBe('code');
      expect(host.querySelector('.tok-strike .tok-strike')).toBeNull();
      expect(link.querySelector('.tok-link-title')).not.toBeNull();
      expect(view.state.doc.toString()).toBe(source);
    }
  });

  it('retains URL fallback, literal destinationless syntax and a URL-shaped label owned by its explicit link', () => {
    const text = 'Before [](https://example.com) [**literal**] [https://example.net](https://example.org) after';
    const source = TABLE.replace('Vik', text);
    const view = mount(source, false);
    const host = view.dom.querySelector('[data-cell="1,0"]')!;
    const links = host.querySelectorAll('.tok-link');
    expect(links).toHaveLength(2);
    expect(links[0]?.textContent).toBe('https://example.com');
    expect(host.textContent).toContain('[**literal**]');
    expect(links[1]?.textContent).toBe('https://example.net');
    const open = vi.mocked(openExternalUrl);
    open.mockClear();
    links[1]!.querySelector('.tok-link-title')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    expect(open.mock.calls).toEqual([['https://example.org']]);
    expect(view.state.doc.toString()).toBe(source);
  });
});

describe('shared production inline extension composition', () => {
  it('keeps block embed completion available in prose but excluded from active cells', async () => {
    const suggestions = vi.fn(() => [{ kind: 'page' as const, path: 'Note', title: 'Note', breadcrumb: null }]);
    const overrides = { getEmbedSuggestions: () => suggestions };
    const text = 'Before ![[No';
    const prose = mount(text, false, undefined, overrides);
    prose.dispatch({ selection: { anchor: text.length } });
    expect(startCompletion(prose)).toBe(true);
    await vi.waitFor(() => expect(completionStatus(prose.state)).toBe('active'));
    expect(currentCompletions(prose.state).map(option => option.label)).toContain('Note');
    expect(suggestions).toHaveBeenCalled();
    suggestions.mockClear();
    const source = TABLE.replace('Vik', text);
    const view = mount(source, false, undefined, overrides);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    expect(startCompletion(nested)).toBe(true);
    expect(completionStatus(nested.state)).toBe('pending');
    await vi.waitFor(() => expect(completionStatus(nested.state)).toBeNull());
    expect(currentCompletions(nested.state)).toHaveLength(0);
    expect(suggestions).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('table cell presentation foundation', () => {
  it('mounts the same cached theme and page CSP nonce in each active cell', () => {
    const firstPaint = document.createElement('style');
    firstPaint.nonce = 'table-cell-test-nonce';
    document.head.prepend(firstPaint);
    // Use a reference view with only the common theme to identify its
    // generated scope classes without depending on CM6's class names.
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const reference = new EditorView({ parent, extensions: [cspNonceExtension(), editorTheme()] });
    try {
      const view = mount(TABLE, false);
      view.dispatch({ effects: StateEffect.appendConfig.of([cspNonceExtension(), editorTheme()]) });
      const controller = view.plugin(tableCellEditor)!;
      const scope = reference.themeClasses.split(/\s+/).filter(Boolean);
      expect(view.state.facet(EditorView.cspNonce)).toBe(firstPaint.nonce);
      const before = view.state.doc.toString();
      const depth = undoDepth(view.state);
      for (const col of [0, 1]) {
        expect(controller.enterCell(0, { row: 1, col }, 'end')).toBe(true);
        const nested = controller.nested!;
        expect(nested.state.facet(EditorView.cspNonce)).toBe(view.state.facet(EditorView.cspNonce));
        for (const cls of scope) expect(nested.dom.classList.contains(cls)).toBe(true);
        expect(nested.scrollDOM.querySelector(':scope > .cm-selectionLayer')).not.toBeNull();
      }
      expect(view.state.doc.toString()).toBe(before);
      expect(undoDepth(view.state)).toBe(depth);
    } finally {
      reference.destroy();
      parent.remove();
      firstPaint.remove();
    }
  });

  it('refreshes the shared date preference in prose, active, inactive and read-only cells', () => {
    const previous = readDateFormatChoice();
    try {
      writeDateFormatChoice('ymd');
      const date = '@2025-03-05';
      const text = 'Before ' + date + ' after';
      const source = TABLE.replace('Vik', text).replace('Designer', text);
      const prose = mount(text, false);
      const view = mount(source, false);
      const readonly = mount(source, true);
      const controller = view.plugin(tableCellEditor)!;
      expect(controller.enterCell(0, { row: 1, col: 0 }, 'end')).toBe(true);
      const nested = controller.nested!;
      const inactive = view.dom.querySelector('[data-cell="1,1"]')!;
      const readOnlyCell = readonly.dom.querySelector('[data-cell="1,0"]')!;
      const surfaces = [prose.contentDOM, nested.contentDOM, inactive, readOnlyCell];
      const labels = () => surfaces.map(host => host.querySelector('.tok-date')?.textContent);
      expect(labels()).toEqual(Array(4).fill('@2025/03/05'));
      const depth = undoDepth(view.state);
      const selection = nested.state.selection;
      writeDateFormatChoice('dmy');
      for (const root of [prose, view, readonly]) root.dispatch({ effects: refreshInlinePresentation.of(null) });
      expect(labels()).toEqual(Array(4).fill('@05/03/2025'));
      expect(controller.nested).toBe(nested);
      expect(view.dom.querySelector('[data-cell="1,1"]')).toBe(inactive);
      expect(readonly.dom.querySelector('[data-cell="1,0"]')).toBe(readOnlyCell);
      expect(nested.state.selection.eq(selection)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(readonly.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(depth);
      expect(readonly.plugin(tableCellEditor) ?? null).toBeNull();
    } finally {
      writeDateFormatChoice(previous);
    }
  });
});

describe('table separators — uniform root behaviour', () => {
  const separator = (view: EditorView) => view.dom.querySelector<HTMLElement>('.cm-block-separator');
  const click = (el: HTMLElement) => {
    el.dispatchEvent(new MouseEvent('mousedown', { button: 0, detail: 1, bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { button: 0, detail: 1, bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }));
  };

  it('does not create a synthetic separator before the first table or steal outside focus', () => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const outside = document.body.appendChild(document.createElement('button'));
    try {
      outside.focus();
      expect(view.contentDOM.firstElementChild?.classList.contains('cm-block-separator')).toBe(false);
      expect(view.dom.querySelector('.cm-block-separator[data-table-from]')).toBeNull();
      expect(view.state.doc.toString()).toBe(TABLE);
      expect(document.activeElement).toBe(outside);
      expect(undoDepth(view.state)).toBe(0);
    } finally { outside.remove(); }
  });

  it('preserves the active cell and its focus on a separator click', () => {
    const source = 'Above.\n\n' + TABLE;
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(source.indexOf(TABLE), { row: 1, col: 0 }, 'end')).toBe(true);
    const nested = controller.nested!;
    expect(document.activeElement).toBe(nested.contentDOM);
    const depth = undoDepth(view.state);
    const initial = view.state.selection;
    const gap = separator(view)!;
    expect(gap).not.toBeNull();
    click(gap);
    expect(controller.nested).toBe(nested);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('also has no leading separator in read-only projection', () => {
    const parent = document.body.appendChild(document.createElement('div'));
    const view = createEditorView({
      doc: TABLE, parent, readOnly: true,
      extensions: buildEditorExtensions({ ...REQUIRED, readOnly: true, hostPageId: 'test-page' }),
    });
    mountedViews.push(view);
    expect(view.state.readOnly).toBe(true);
    expect(view.contentDOM.firstElementChild?.classList.contains('cm-block-separator')).toBe(false);
    expect(view.dom.querySelector('.cm-block-separator[data-table-from]')).toBeNull();
    expect(view.state.doc.toString()).toBe(TABLE);
  });
});

describe('axis-range controller and history', () => {
  const source = '| A | B | C |\n| --- | :---: | ---: |\n| a | b | c |\n| d | e | f |\n| g | h | i |';
  it('extends, shrinks and reverses a row range without source or history changes', () => {
    const view = mount(source, false);
    const c = view.plugin(tableCellEditor)!;
    expect(c.selectAxis(0, {row: 1, col: 0}, 'row')).toBe(true);
    expect(c.resizeAxis(0, 'row', 1, 3)).toBe(true);
    expect(c.currentAxisSelection()).toEqual({kind:'row',tableFrom:0,rowIndex:1,rangeEnd:3});
    expect(view.dom.querySelectorAll('.cm-table-engine-selected')).toHaveLength(9);
    expect(view.dom.querySelectorAll('tr.cm-table-row-selected')).toHaveLength(3);
    expect(c.resizeAxis(0, 'row', 1, 1)).toBe(true);
    expect(c.currentAxisSelection()).toEqual({kind:'row',tableFrom:0,rowIndex:1});
    expect(c.resizeAxis(0, 'row', 1, 0)).toBe(true);
    expect(c.currentAxisSelection()).toEqual({kind:'row',tableFrom:0,rowIndex:0,rangeEnd:1});
    expect(c.resizeAxis(0, 'column', 0, 2)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('deletes a row group in one transaction and restores its range on undo', () => {
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const c = view.plugin(tableCellEditor)!;
    expect(c.selectAxis(0, {row:1,col:0}, 'row')).toBe(true);
    expect(c.resizeAxis(0,'row',1,2)).toBe(true);
    const sel = c.currentAxisSelection()!;
    expect(c.axisCommand({kind:'row',tableFrom:0,rowIndex:1}, {kind:'deleteRow',index:1})).toBe(false);
    expect(c.axisCommand(sel, {kind:'deleteRow',index:1})).toBe(false);
    expect(c.axisCommand(sel, {kind:'deleteRow',index:1,count:2})).toBe(true);
    const changed = '| A | B | C |\n| --- | :---: | ---: |\n| g | h | i |\n';
    expect(view.state.doc.toString()).toBe(changed);
    expect(c.currentAxisSelection()).toEqual({kind:'row',tableFrom:0,rowIndex:1});
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(c.currentAxisSelection()).toEqual(sel);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(changed);
  });
  it('applies alignment to the full column span, then removes the whole table explicitly', () => {
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const c = view.plugin(tableCellEditor)!;
    expect(c.selectAxis(0, {row:0,col:1}, 'column')).toBe(true);
    expect(c.resizeAxis(0,'column',1,2)).toBe(true);
    const sel = c.currentAxisSelection()!;
    expect(c.axisMenuState(sel)?.columnAlignment).toBeNull();
    expect(c.axisMenuState(sel)?.columnMoveAvailability).toEqual({canMoveLeft:true,canMoveRight:false});
    expect(c.axisCommand(sel,{kind:'setAlignment',col:1,alignment:'left',count:2})).toBe(true);
    expect(c.axisMenuState(sel)?.columnAlignment).toBe('left');
    expect(c.resizeAxis(0,'column',2,0)).toBe(true);
    const full = c.currentAxisSelection()!;
    expect(c.axisMenuState(full)?.deletesTable).toBe(true);
    expect(c.axisCommand(full,{kind:'deleteColumn',index:0,count:3})).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(c.currentAxisSelection()).toBeNull();
    expect(undo(view)).toBe(true);
    expect(c.currentAxisSelection()).toEqual(full);
  });
});

describe('shared axis controls', () => {
  const source = '| A | B | C | D |\n| --- | --- | --- | --- |\n| a | b | c | d |\n| e | f | g | h |\n| i | j | k | l |';
  const pointer = (target: EventTarget, type: string, x: number, y: number) =>
    target.dispatchEvent(new MouseEvent(type, {bubbles:true,cancelable:true,button:0,clientX:x,clientY:y}));
  it('extends and shrinks from the dots using variable row geometry; opens the menu for the full range', () => {
    const notify = vi.fn<OnTableHandleMenuChange>();
    const view = mount(source, false, notify);
    const c = view.plugin(tableCellEditor)!;
    const table = view.dom.querySelector('table')!;
    const heights = [24, 40, 60, 30];
    let y = 20;
    Array.from(table.rows).forEach((row, i) => {
      const rect = new DOMRect(30, y, 400, heights[i]!);
      vi.spyOn(row,'getBoundingClientRect').mockReturnValue(rect);
      y += heights[i]!;
    });
    expect(c.selectAxis(0,{row:1,col:0},'row')).toBe(true);
    const handle = view.dom.querySelector('.cm-table-axis-active-handle')!;
    const dot = view.dom.querySelector('.cm-table-axis-dot-end')!;
    expect(view.dom.querySelector('.cm-table-selection-overlay')?.getAttribute('data-axis')).toBe('row');
    pointer(dot,'pointerdown',230,84);
    pointer(document,'pointermove',230,130);
    expect(c.currentAxisSelection()).toEqual({kind:'row',tableFrom:0,rowIndex:1,rangeEnd:2});
    pointer(document,'pointermove',230,60);
    expect(c.currentAxisSelection()).toEqual({kind:'row',tableFrom:0,rowIndex:1});
    pointer(document,'pointermove',230,160);
    pointer(document,'pointerup',230,160);
    const selection = c.currentAxisSelection()!;
    expect(selection).toEqual({kind:'row',tableFrom:0,rowIndex:1,rangeEnd:3});
    expect(view.dom.querySelector('.cm-table-axis-active-handle')).toBe(handle);
    expect(view.state.doc.toString()).toBe(source);
    pointer(handle,'pointerdown',30,100);
    pointer(document,'pointerup',30,100);
    expect(notify).toHaveBeenCalledWith({selection});
    expect(resolveTableHandleMenuAnchor(view,selection)).toBe(handle);
    c.dismissHandleMenu();
    c.close();
    expect(view.dom.querySelector('.cm-table-selection-overlay')?.hasAttribute('data-axis')).toBe(false);
  });
  it('moves a contiguous group as a single range using the shared handle', () => {
    const view = mount(source,false);
    const c = view.plugin(tableCellEditor)!;
    expect(c.selectAxis(0,{row:0,col:1},'column')).toBe(true);
    expect(c.resizeAxis(0,'column',1,2)).toBe(true);
    pointer(view.dom.querySelector('.cm-table-axis-active-handle')!,'pointerdown',150,10);
    pointer(view.dom.querySelectorAll('thead th')[3]!,'pointermove',350,10);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.dom.querySelectorAll('.cm-table-drag-ghost-cell')).toHaveLength(8);
    pointer(document,'pointerup',350,10);
    expect(view.state.doc.toString()).toBe('| A | D | B | C |\n| --- | --- | --- | --- |\n| a | d | b | c |\n| e | h | f | g |\n| i | l | j | k |\n');
    expect(c.currentAxisSelection()).toEqual({kind:'column',tableFrom:0,columnIndex:2,rangeEnd:3});
    expect(view.dom.querySelector('.cm-table-drag-ghost')).toBeNull();
  });
  it('does not expose range controls in read-only or ordinary cell selection', () => {
    const view = mount(source,true);
    expect(view.dom.querySelector('.cm-table-axis-active-handle')).toBeNull();
    const edit = mount(source,false);
    clickCell(findCell(edit,'a'));
    expect(edit.dom.querySelector('.cm-table-selection-overlay')?.hasAttribute('data-axis')).toBe(false);
  });
});

describe('column alignment projection', () => {
  it('updates all selected cells from the Markdown delimiter and restores classes on undo', () => {
    const source = '| A | B | C |\n| --- | --- | --- |\n| a | b | c |';
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectAxis(0, {row:0,col:1}, 'column')).toBe(true);
    expect(controller.resizeAxis(0, 'column', 1, 2)).toBe(true);
    const selection = controller.currentAxisSelection()!;
    expect(controller.axisCommand(selection,{kind:'setAlignment',col:1,count:2,alignment:'right'})).toBe(true);
    expect(view.state.doc.toString()).toBe(source.replace('| --- | --- | --- |','| --- | ---: | ---: |') + '\n');
    for (const row of Array.from(view.dom.querySelector('table')!.rows)) {
      expect(row.cells[0]!.classList.contains('cm-table-widget-align-right')).toBe(false);
      expect(row.cells[1]!.classList.contains('cm-table-widget-align-right')).toBe(true);
      expect(row.cells[2]!.classList.contains('cm-table-widget-align-right')).toBe(true);
    }
    expect(controller.currentAxisSelection()).toEqual(selection);
    expect(controller.axisMenuState(selection)?.columnAlignment).toBe('right');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.dom.querySelector('.cm-table-widget-align-right')).toBeNull();
  });
});

describe('quick-add does not reveal a parked root caret', () => {
  it.each(['before', 'after'] as const)('retains the mapped root caret %s the table and focuses the widget without revealing it', async side => {
    const prefix = 'Before\n\n';
    const suffix = '\n\nAfter';
    const source = prefix + TABLE + suffix;
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const at = side === 'before' ? 2 : source.length - 2;
    view.dispatch({ selection: { anchor: at } });
    view.focus();
    const rootFocus = vi.spyOn(view, 'focus');
    const widget = view.dom.querySelector<HTMLElement>('.cm-table-widget')!;
    const focus = vi.spyOn(widget, 'focus');
    const requests: boolean[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) if (tr.docChanged) {
        requests.push(tr.scrollIntoView);
        expect(document.activeElement).toBe(widget);
      }
    })) });
    for (const label of ['Add row', 'Add column']) {
      widget.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!.click();
      await Promise.resolve();
      expect(view.state.selection.main.head).toBe(side === 'before' ? at : view.state.doc.length - 2);
      expect(document.activeElement).toBe(widget);
      expect(selected(view)).toEqual([]);
      expect(inSemanticBlockMode(view.state)).toBe(false);
    }
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(rootFocus).not.toHaveBeenCalled();
    expect(requests).toEqual([false, false]);
    expect(undoDepth(view.state)).toBe(2);
    rootFocus.mockRestore();
    focus.mockRestore();
  });
});

describe('table mutation host admission', () => {
  const source = '| A | B | C |\n| --- | --- | --- |\n| a | b | c |\n| d | e | f |';

  it('retains the selected axis and history when structural or alignment mutations are refused', () => {
    let allowed = true;
    const view = mount(source, false, undefined, {}, () => allowed);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectAxis(0, { row: 0, col: 1 }, 'column')).toBe(true);
    const selection = controller.currentAxisSelection()!;
    const priorFocus = document.activeElement;
    allowed = false;
    const commands: TableCommand[] = [
      { kind: 'insertColumn', index: 1 },
      { kind: 'deleteColumn', index: 1 },
      { kind: 'duplicateColumn', index: 1 },
      { kind: 'moveColumn', from: 1, to: 2 },
      { kind: 'setAlignment', col: 1, alignment: 'right' },
    ];
    for (const command of commands) {
      expect(controller.axisCommand(selection, command)).toBe(false);
      expect(controller.currentAxisSelection()).toEqual(selection);
      expect(document.activeElement).toBe(priorFocus);
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(0);
    }
    allowed = true;
    expect(controller.axisCommand(selection, commands[4]!)).toBe(true);
    expect(view.state.doc.toString()).toContain('---:');
    expect(undoDepth(view.state)).toBe(1);
  });

  it('restores focus and preserves the selected axis when quick-add is refused', () => {
    let allowed = true;
    const view = mount(source, false, undefined, {}, () => allowed);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectAxis(0, { row: 1, col: 0 }, 'row')).toBe(true);
    const selection = controller.currentAxisSelection();
    const priorFocus = document.activeElement;
    allowed = false;
    expect(controller.structural(0, { kind: 'insertRow', index: 3 }, true)).toBe(false);
    expect(controller.currentAxisSelection()).toEqual(selection);
    expect(document.activeElement).toBe(priorFocus);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('quick-add selection retention', () => {
  const prefix = 'Before\n\n';
  const source = prefix + '| A | B | C |\n| --- | --- | --- |\n| a | b | c |\n| d | e | f |' + '\n\nAfter';
  const from = prefix.length;
  const host = (view: EditorView, row: number, col: number) => view.dom.querySelector<HTMLElement>('[data-cell="' + row + ',' + col + '"]')!;
  const add = (view: EditorView, label: string) => view.dom.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!.click();

  it.each(['Add row', 'Add column'])('keeps the same nested editor, exact editable source and selection after %s', async label => {
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(from, { row: 1, col: 1 }, 'end')).toBe(true);
    const nested = controller.nested!;
    nested.dispatch({ changes: { from: 1, insert: '  ' }, selection: { anchor: 1, head: 2 }, userEvent: 'input.type' });
    const selection = nested.state.selection;
    const childDoc = nested.state.doc.toString();
    const requests: boolean[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) if (tr.docChanged) requests.push(tr.scrollIntoView);
    })) });
    const rootFocus = vi.spyOn(view, 'focus');
    const depth = undoDepth(view.state);
    add(view, label);
    await Promise.resolve();
    expect(controller.nested).toBe(nested);
    expect(nested.state.selection.eq(selection)).toBe(true);
    expect(nested.state.doc.toString()).toBe(childDoc);
    expect(document.activeElement).toBe(nested.contentDOM);
    expect(rootFocus).not.toHaveBeenCalled();
    expect(requests).toEqual([false]);
    expect(undoDepth(view.state)).toBe(depth + 1);
    nested.dispatch({ changes: { from: 0, insert: 'X' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toContain('| a | Xb');
    expect(view.state.doc.toString()).toContain('| d | e | f');
    rootFocus.mockRestore();
  });

  it.each(['Add row', 'Add column'])('preserves single-cell and rectangle selection after %s', label => {
    const view = mount(source, false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(from, { row: 1, col: 1 }, 'end')).toBe(true);
    controller.nested!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true,cancelable:true}));
    expect(controller.currentActiveCell(from)).toEqual({row:1,col:1});
    const beforeFocus = document.activeElement;
    add(view, label);
    expect(controller.currentActiveCell(from)).toEqual({row:1,col:1});
    expect(document.activeElement).toBe(beforeFocus);
    host(view, 2, 2).dispatchEvent(new MouseEvent('mousedown', {button:0,shiftKey:true,bubbles:true,cancelable:true}));
    const range = controller.currentCellRange(from);
    expect(range).toEqual({top:1,bottom:2,left:1,right:2});
    const selectedBefore = selected(view);
    add(view, label);
    expect(controller.currentCellRange(from)).toEqual(range);
    expect(selected(view)).toEqual(selectedBefore);
    expect(document.activeElement).toBe(host(view, 2, 2));
  });

  it.each(['row', 'column'] as const)('retains logical %s range through both quick-add bars', axis => {
    const view = mount(source, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectAxis(from, {row:1,col:1}, axis)).toBe(true);
    expect(controller.resizeAxis(from, axis, 1, 2)).toBe(true);
    const selection = controller.currentAxisSelection();
    const focused = document.activeElement;
    for (const label of ['Add row', 'Add column']) {
      add(view, label);
      expect(controller.currentAxisSelection()).toEqual(selection);
      expect(document.activeElement).toBe(focused);
    }
    expect(undoDepth(view.state)).toBe(2);
    expect(undo(view)).toBe(true);
    expect(controller.currentAxisSelection()).toEqual(selection);
    expect(redo(view)).toBe(true);
    expect(controller.currentAxisSelection()).toEqual(selection);
  });
});

describe('quick-add track eligibility', () => {
  it('treats both transparent tracks as inert without clearing the active cell or caret', () => {
    const view = mount(TABLE, false);
    view.dispatch({ effects: StateEffect.appendConfig.of(history()) });
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0, {row:1,col:0}, 'end')).toBe(true);
    const nested = controller.nested!;
    const selection = nested.state.selection;
    for (const track of view.dom.querySelectorAll('.cm-table-quick-add-track')) {
      track.dispatchEvent(new MouseEvent('pointerdown',{button:0,bubbles:true,cancelable:true}));
      expect(track.dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true,cancelable:true}))).toBe(false);
      expect(track.dispatchEvent(new MouseEvent('click',{button:0,bubbles:true,cancelable:true}))).toBe(false);
      expect(controller.nested).toBe(nested);
      expect(nested.state.selection.eq(selection)).toBe(true);
      expect(document.activeElement).toBe(nested.contentDOM);
      expect(view.state.doc.toString()).toBe(TABLE);
      expect(undoDepth(view.state)).toBe(0);
      expect(inSemanticBlockMode(view.state)).toBe(false);
    }
  });
});

describe('keyboard rectangle extension', () => {
  it('extends, shrinks, reverses and normalises without a document or history change', () => {
    const view = mount(TABLE,false);
    view.dispatch({effects:StateEffect.appendConfig.of(history())});
    const controller = view.plugin(tableCellEditor)!;
    clickCell(findCell(view,'Designer'));
    const press = (key:string,shiftKey=false) => document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true}));
    press('Escape');
    const depth = undoDepth(view.state);
    const parked = view.state.selection;
    press('ArrowLeft',true);
    expect(selected(view)).toEqual(['1,0','1,1']);
    press('ArrowUp',true);
    expect(selected(view)).toEqual(['0,0','0,1','1,0','1,1']);
    press('ArrowDown',true);
    press('ArrowRight',true);
    expect(controller.currentCellRange(0)).toBeNull();
    expect(controller.currentActiveCell(0)).toEqual({row:1,col:1});
    press('ArrowRight',true);
    expect(controller.currentActiveCell(0)).toEqual({row:1,col:1});
    press('ArrowUp',true);
    expect(selected(view)).toEqual(['0,1','1,1']);
    press('ArrowDown',true);
    expect(controller.currentActiveCell(0)).toEqual({row:1,col:1});
    expect(view.state.doc.toString()).toBe(TABLE);
    expect(view.state.selection.eq(parked)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
    press('X');
    expect(controller.nested?.state.doc.toString()).toBe('X');
    expect(view.state.doc.toString()).toContain('| Vik | X |');
  });
  it('leaves Shift+Arrow inside the live cell on the native text selection path', () => {
    const view = mount(TABLE,false);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(0,{row:1,col:1},'end')).toBe(true);
    const nested = controller.nested!;
    nested.contentDOM.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,bubbles:true,cancelable:true}));
    expect(controller.nested).toBe(nested);
    expect(controller.currentCellRange(0)).toBeNull();
    expect(selected(view)).toEqual([]);
    expect(view.state.doc.toString()).toBe(TABLE);
  });
});
