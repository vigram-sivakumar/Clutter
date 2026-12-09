import { validatedRootEdit } from './tableTransaction';
import { EditorState, type Transaction } from '@codemirror/state';
import { modelsEqual, readTable, serializeTable, TableEngineError, type ParseMarkdown, type TableModel } from './tableModel';
import type { Grid } from './tableClipboard';
import { clipboardLimits } from '@shared/helpers/clipboardLimits';
import { bookmark, tableSelectionTransition } from './tableSelectionHistory';
import { inSemanticBlockMode, semanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { ensureSyntaxTree } from '@codemirror/language';
import { semanticBlocks, selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';

/** Create a table at a top-level blank line or within a plain
 * top-level paragraph. Do not reinterpret code, lists, quotes or tables.
 * Preserve all unselected text, insert blank separators, reparse the full
 * document before committing.
 */
export function createPastedTable(state: EditorState, grid: Grid, parse: ParseMarkdown, markdown?: string): Transaction | null {
  if (state.readOnly || state.selection.ranges.length !== 1) return null;
  const header = grid[0];
  if (!header?.length) return null;
  const original = markdown !== undefined ? readTable(markdown, 0, parse, clipboardLimits.gridCells) : null;
  const model: TableModel = { header: header.map(cell => cell.trim()), rows: grid.slice(1).map(row => row.map(cell => cell.trim())),
    alignments: original?.model.alignments ?? header.map(() => 'none') };
  if (original && (original.to !== markdown!.length || !modelsEqual(model, original.model))) {
    throw new TableEngineError('Pasted table source disagrees with decoded cells');
  }
  if (grid.some(row => row.some(cell => /[\r\n]/.test(cell)))) throw new TableEngineError('Multiline source cell');
  const source = state.doc.toString();
  const { from, to } = state.selection.main;
  const tree = parse(source);
  // No ambiguous partial block replacement. Empty lines and a selection
  // inside a plain paragraph are supported, including at document ends.
  const semantic = inSemanticBlockMode(state);
  let blocked = false;
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    const intersects = from === to ? from >= node.from && from <= node.to : from < node.to && to > node.from;
    if (intersects && node.name !== 'Paragraph' && !(semantic && from <= node.from && to >= node.to)) blocked = true;
  }
  if (blocked) {
    // A production semantic root already defines actual document
    // ownership. A selected list item need not cover its entire parser
    // list container; detached prose can be inside that raw container.
    // Keep the old grammar-only admission for isolated table consumers.
    if (state.field(semanticBlockMode, false) === undefined ||
        !ensureSyntaxTree(state, state.doc.length, 100)) return null;
    if (semantic) {
      if (!selectedSemanticBlocks(state)?.length) return null;
    } else {
      const units = semanticBlocks(state);
      if (!units?.some(unit => unit.kind === 'Paragraph' && unit.from <= from && to <= unit.to)) return null;
    }
  }
  if (!semantic && from !== to && state.doc.lineAt(from).number !== state.doc.lineAt(to).number) return null;
  const before = source.slice(0, from), after = source.slice(to);
  const selected = semantic ? selectedSemanticBlocks(state) : null;
  const replacesTable = selected?.length === 1 && selected[0]?.kind === 'Table';
  // A complete table replacement already has admitted source boundaries.
  // Do not introduce blank blocks just because its neighbours are compact.
  const left = replacesTable || !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const right = replacesTable || !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const table = markdown ?? serializeTable(model);
  const at = from + left.length;
  const insert = left + table + right;
  const expected = before + insert + after;
  const snapshot = readTable(expected, at, parse);
  if (!modelsEqual(model, snapshot.model) || snapshot.to !== at + table.length) throw new TableEngineError('Pasted table failed full-document validation');
  // Only an isolated table-engine consumer without the root semantic
  // selection extension needs its own creation bookmark.
  const effect = state.field(semanticBlockMode, false) === undefined
    ? tableSelectionTransition.of({ creation: 'table', before: null, after: bookmark(at, { kind: 'table', cell: { row: 0, col: 0 } }) })
    : undefined;
  // If the existing suffix already supplies the blank separator, park the
  // root caret on its first visible line, not at the hidden table boundary.
  // This also avoids a selection-snap filter having to remap the bookmark.
  const anchor = from + insert.length + (right === '' && after.startsWith('\n') ? 1 : 0);
  return validatedRootEdit(state, { from, to, insert }, expected, 'input.paste.table', true, effect,
    { selection: { anchor } });
}
