import { Facet, type EditorState } from '@codemirror/state';
import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common';

import { scanTaskLineWithDueDateRange } from '@core/vault/ingest/grammar/taskLineScanner';
import { classifyDueDate } from '@features/tasks/helpers/taskDueDate';
import { taskMarkerOfListItem } from './taskEngagement';

/** Static surface policy, not a second task state owner. Passive renderers default to off. */
export const taskOverduePresentationEnabled = Facet.define<boolean, boolean>({
  combine: (values) => values.some(Boolean),
});

export const TASK_OVERDUE_CLASS = 'cm-task-overdue';

/** Derive presentation from the live physical marker line, using the canonical task and date policies. */
export function overdueTaskPresentation(
  state: EditorState,
  marker: SyntaxNode
): { readonly dueDateRange: { readonly from: number; readonly to: number } | undefined } | null {
  if (!state.facet(taskOverduePresentationEnabled)) return null;
  const line = state.doc.lineAt(marker.from);
  const match = scanTaskLineWithDueDateRange(line.text);
  if (!match || match.task.completed || classifyDueDate(match.task.dueDate) !== 'past') return null;

  const range = match.dueDateRange;
  return {
    dueDateRange: range && { from: line.from + range.from, to: line.from + range.to },
  };
}

/** A Date widget is overdue only if it is the recognised task's exact due-date occurrence. */
export function isOverdueTaskDueDate(state: EditorState, node: SyntaxNodeRef): boolean {
  if (!state.facet(taskOverduePresentationEnabled)) return false;
  for (let parent = node.node.parent; parent; parent = parent.parent) {
    if (parent.name !== 'ListItem') continue;
    const marker = taskMarkerOfListItem(parent, state);
    if (!marker || state.doc.lineAt(marker.from).number !== state.doc.lineAt(node.from).number) return false;
    const range = overdueTaskPresentation(state, marker)?.dueDateRange;
    return range?.from === node.from && range.to === node.to;
  }
  return false;
}
