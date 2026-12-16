import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { semanticBlocks } from '../block-ownership/sourceBlockPartition';
import { planTableCreation } from '../table/engine/tableCreateSource';
import { readTable, TableEngineError } from '../table/engine/tableModel';
import { validatedRootEdit } from '../table/engine/tableTransaction';
import { bookmark, tableSelectionTransition } from '../table/engine/tableSelectionIntent';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorSelection, type EditorState, type StateCommand } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import {
  findAllTables,
  getNavigableRows,
  getRowCellBounds,
  startOfCellContent,
} from '../table/integration/tableGeometry';

/** `|-|` with no spaces inside the cell — Space on a line containing only this (± outer whitespace) creates a table. */
const TRIGGER_TIGHT = /^\s*\|-\|\s*$/;

/** `| - |` — spaces required around the dash so a tight `|-|` does not match this pattern. */
const TRIGGER_SPACED = /^\s*\|\s+-\s+\|\s*$/;

const LITERAL_BLOCKS: ReadonlySet<string> = new Set([
  'FencedCode',
  'CodeBlock',
  'HTMLBlock',
  'CommentBlock',
  'InlineCode',
]);

/** Exact 3-column shortcut table (header, delimiter, one body row). */
export const TABLE_SHORTCUT_HEADER_ROW = '|   |   |   |';
export const TABLE_SHORTCUT_SEPARATOR_ROW = '|---|---|---|';
export const TABLE_SHORTCUT_BODY_ROW = '|   |   |   |';

export function buildTableShortcutMarkdown(): string {
  return [TABLE_SHORTCUT_HEADER_ROW, TABLE_SHORTCUT_SEPARATOR_ROW, TABLE_SHORTCUT_BODY_ROW].join('\n');
}

function isShortcutTriggerLine(text: string): boolean {
  return TRIGGER_TIGHT.test(text) || TRIGGER_SPACED.test(text);
}

function insideLiteralBlock(state: EditorState, pos: number): boolean {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (LITERAL_BLOCKS.has(node.name)) {
      return true;
    }
  }
  return false;
}

/** Protect a manually drafted explicit pipe row. Unlike the old
 * includes('|') check, media metadata and ordinary inline pipes cannot
 * masquerade as a table header. A real parsed table is independently
 * excluded by the canonical source owner below. */
function hasPlausibleTableHeaderAbove(state: EditorState, lineNumber: number): boolean {
  if (lineNumber <= 1) return false;
  const prev = state.doc.line(lineNumber - 1);
  const owner = semanticBlocks(state)?.find(unit => unit.from <= prev.from && unit.to >= prev.to);
  const text = prev.text.trim();
  return owner?.kind === 'Paragraph' && text.startsWith('|') && text.endsWith('|') &&
    !isShortcutTriggerLine(text);
}

/** Root selection at the first body cell's content start after `buildTableShortcutMarkdown()` at `tableFrom`. */
export function tableShortcutFirstBodyCellCursor(state: EditorState, tableFrom: number): number | null {
  const table = findAllTables(state).find((t) => t.from === tableFrom);
  if (!table) {
    return null;
  }
  const bodyRow = getNavigableRows(table.node)[1];
  if (!bodyRow) {
    return null;
  }
  const bounds = getRowCellBounds(bodyRow)[0];
  if (!bounds) {
    return null;
  }
  return startOfCellContent(state, bounds);
}

/**
 * `|-|` or `| - |` at the end of a line + Space → fixed 3-column GFM table.
 * Wired on the shared `Space` keymap after ordered-list and task-marker
 * creation (`markdownEnterKeymap()`).
 */
export const insertTableOnShortcutSpace: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (state.readOnly || selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }

  const pos = selection.main.head;
  const line = state.doc.lineAt(pos);
  const lineText = line.text;
  if (!isShortcutTriggerLine(lineText)) {
    return false;
  }
  if (pos < line.from || state.sliceDoc(pos, line.to).trim() !== '') {
    return false;
  }
  if (!ensureSyntaxTree(state, state.doc.length, 100) || insideLiteralBlock(state, pos)) return false;
  // Only an independent editable source line may become a root table.
  // Refuse real table rows, protected joins, nested lists, quotes, etc.
  const owner = semanticBlocks(state)?.find(unit => unit.from === line.from && unit.to === line.to);
  if (owner?.kind !== 'Paragraph' || hasPlausibleTableHeaderAbove(state, line.number)) return false;

  const tableMarkdown = buildTableShortcutMarkdown();
  const parse = sharedMarkdownParser.parse;
  try {
    const model = readTable(tableMarkdown, 0, parse).model;
    const plan = planTableCreation(state.doc.toString(), line.from, line.to, tableMarkdown, model, parse, false, state);
    const change = { from: plan.from, to: plan.to, insert: plan.insert };
    // This provisional state is only used to resolve the existing isolated
    // body-cell placement. The actual transaction still runs every filter.
    const provisional = state.update({ changes: change, filter: false }).state;
    ensureSyntaxTree(provisional, provisional.doc.length, 100);
    const cursorPos = tableShortcutFirstBodyCellCursor(provisional, plan.at);
    if (cursorPos === null) return false;
    const effect = tableSelectionTransition.of({
      creation: 'table', before: null,
      after: bookmark(plan.at, { kind: 'table', cell: { row: 0, col: 0 } }),
    });
    const tr = validatedRootEdit(state, change, plan.expected, 'input.table.create', true, effect,
      { selection: EditorSelection.cursor(cursorPos), scrollIntoView: true });
    dispatch(tr);
  } catch (error) {
    if (error instanceof TableEngineError) return false;
    throw error;
  }
  return true;
};
