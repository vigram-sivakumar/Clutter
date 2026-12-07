import type { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { tableCellForRange } from '@core/presentation/tableCellContext';
import { projectableTableSnapshot, type TableSnapshot } from '../table-engine/tableModel';

export interface RevealCell { readonly tableFrom: number; readonly row: number; readonly col: number; }
type Range = { readonly from: number; readonly to: number };

/** Read the same source map used by the rendered table, including optional
 * outer pipes and ragged rows. Only actually projectable tables get cell paint. */
export function resolveRevealTargets(state: EditorState, ranges: readonly Range[]) {
  const source = state.doc.toString();
  const tree = source.includes('|') ? ensureSyntaxTree(state, state.doc.length, 100) ?? sharedMarkdownParser.parse(source) : undefined;
  const tables = new Map<number, TableSnapshot | null>();
  const lines = new Set<number>();
  const cells = new Map<string, RevealCell>();
  let firstCell: RevealCell | undefined;
  ranges.forEach((range, index) => {
    const node = tableCellForRange(tree, range);
    const table = node?.parent?.parent;
    if (table) {
      if (!tables.has(table.from)) tables.set(table.from, projectableTableSnapshot(source, table));
      const snapshot = tables.get(table.from);
      if (snapshot) {
        for (let row = 0; row < snapshot.cells.length; row++) {
          const col = snapshot.cells[row]!.findIndex(cell => cell !== null && range.from >= cell.from && range.to <= cell.to);
          if (col === -1) continue;
          const target = { tableFrom: snapshot.from, row, col };
          cells.set(`${target.tableFrom}:${row}:${col}`, target);
          if (index === 0) firstCell = target;
          return;
        }
      }
    }
    lines.add(state.doc.lineAt(Math.min(Math.max(range.from, 0), state.doc.length)).from);
  });
  return { lines: [...lines].sort((a, b) => a - b), cells: [...cells.values()], firstCell };
}

/** Lookup in the mounted root projection only, never a nested note embed. */
export function revealCellElement(view: EditorView, target: RevealCell): HTMLElement | null {
  for (const widget of view.contentDOM.querySelectorAll<HTMLElement>(`.cm-table-widget[data-table-from="${target.tableFrom}"]`)) {
    if (widget.closest('.cm-editor') !== view.dom) continue;
    return widget.querySelector<HTMLElement>(`[data-cell="${target.row},${target.col}"]`)?.parentElement ?? null;
  }
  return null;
}
