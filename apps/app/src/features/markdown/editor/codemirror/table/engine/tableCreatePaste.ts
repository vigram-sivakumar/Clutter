import { validatedRootEdit } from './tableTransaction';
import { planTableCreation } from './tableCreateSource';
import { EditorState, type Transaction } from '@codemirror/state';
import { modelsEqual, readTable, serializeTable, TableEngineError, type ParseMarkdown, type TableModel } from './tableModel';
import type { Grid } from './tableClipboard';
import { clipboardLimits } from '@shared/clipboard/clipboardLimits';
import { bookmark, tableSelectionTransition } from './tableSelectionIntent';
import { inSemanticBlockMode, semanticBlockMode } from '../../semantic-block-selection/semanticBlockMode';
import { ensureSyntaxTree } from '@codemirror/language';
import { semanticBlocks, selectedSemanticBlocks } from '../../semantic-block-selection/semanticBlockRanges';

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
  const selected = semantic ? selectedSemanticBlocks(state) : null;
  // The grid writer explicitly creates a root table. Do not silently
  // flatten a selected child into a root destination.
  if (semantic && (!selected?.length || selected.some(unit => !semanticBlocks(state)?.includes(unit)))) return null;
  const replacesTable = selected?.length === 1 && selected[0]?.kind === 'Table';
  const table = markdown ?? serializeTable(model);
  if (state.field(semanticBlockMode, false) !== undefined && !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const plan = planTableCreation(source, from, to, table, model, parse, replacesTable,
    state.field(semanticBlockMode, false) !== undefined ? state : undefined);
  const { at, insert, expected } = plan;
  // Only an isolated table-engine consumer without the root semantic
  // selection extension needs its own creation bookmark.
  const effect = state.field(semanticBlockMode, false) === undefined
    ? tableSelectionTransition.of({ creation: 'table', before: null, after: bookmark(at, { kind: 'table', cell: { row: 0, col: 0 } }) })
    : undefined;
  // If the existing suffix already supplies the blank separator, park the
  // root caret on its first visible line, not at the hidden table boundary.
  // This also avoids a selection-snap filter having to remap the bookmark.
  const anchor = from + insert.length + (plan.trailingBoundary === '' && plan.suffixStartsWithNewline ? 1 : 0);
  return validatedRootEdit(state, { from, to, insert }, expected, 'input.paste.table', true, effect,
    { selection: { anchor } });
}
