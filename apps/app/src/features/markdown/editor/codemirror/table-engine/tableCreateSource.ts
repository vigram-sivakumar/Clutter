import type { EditorState } from '@codemirror/state';
import { planSeparatedBlockInsertion } from '../blockOwnership/blockInsertionBoundaries';
import { modelsEqual, readTable, TableEngineError, type ParseMarkdown, type TableModel } from './tableModel';

/** Both shortcut and clipboard creation use the same source placement
 * and full-document parse/model admission. The producers retain their
 * own input-context checks, cursor placement and history intent. */
export function planTableCreation(source: string, from: number, to: number,
  markdown: string, model: TableModel, parse: ParseMarkdown, preserveBoundaries = false, state?: EditorState) {
  const plan = planSeparatedBlockInsertion(source, from, to, markdown, preserveBoundaries, state);
  const snapshot = readTable(plan.expected, plan.at, parse);
  if (!modelsEqual(model, snapshot.model) || snapshot.to !== plan.at + markdown.length) {
    throw new TableEngineError('Created table failed full-document validation');
  }
  return plan;
}
