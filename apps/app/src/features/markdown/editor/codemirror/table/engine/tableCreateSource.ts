import type { EditorState } from '@codemirror/state';
import { planSeparatedBlockInsertion } from '../../block-ownership/blockInsertionBoundaries';
import { planTerminalEditableLine } from '../../block-ownership/terminalEditableLine';
import { modelsEqual, readTable, TableEngineError, type ParseMarkdown, type TableModel } from './tableModel';

/** Both shortcut and clipboard creation use the same source placement
 * and full-document parse/model admission. The producers retain their
 * own input-context checks, cursor placement and history intent. */
export function planTableCreation(source: string, from: number, to: number,
  markdown: string, model: TableModel, parse: ParseMarkdown, preserveBoundaries = false, state?: EditorState) {
  let plan = planSeparatedBlockInsertion(source, from, to, markdown, preserveBoundaries, state);
  // The exact-source writer must include the EOF affordance before
  // validating its transaction. An append at the insertion's own end
  // preserves all table/model addresses and existing suffix whitespace.
  if (state && to === source.length && state.doc.toString() === source) {
    const terminal = planTerminalEditableLine(state, state.changes({ from, to, insert: plan.insert }));
    if (!terminal) throw new TableEngineError('Terminal table boundary unavailable');
    if (terminal.addedTrailingLine) plan = {
      ...plan, insert: plan.insert + '\n', expected: terminal.preview.doc.toString(),
      trailingBoundary: plan.trailingBoundary + '\n',
    };
  }
  const snapshot = readTable(plan.expected, plan.at, parse);
  if (!modelsEqual(model, snapshot.model) || snapshot.to !== plan.at + markdown.length) {
    throw new TableEngineError('Created table failed full-document validation');
  }
  return plan;
}
