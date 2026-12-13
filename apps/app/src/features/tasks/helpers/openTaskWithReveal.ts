import type { SourcedTask } from '@core/application/page/EffectivePageState';
import type { PendingEditorReveal } from '@app/layouts/page/PendingEditorReveal';

/** All task navigation entrypoints use the same occurrence identity and
 * existing editor reveal request. Inbox tasks retain their edit surface. */
export function openTaskWithReveal(task: SourcedTask, actions: {
  inboxPageId?: string;
  edit: (task: SourcedTask) => void;
  open: (pageId: string) => void;
  requestReveal: (request: PendingEditorReveal) => void;
}): void {
  if (task.sourcePageId === actions.inboxPageId) {
    actions.edit(task);
    return;
  }
  actions.open(task.sourcePageId);
  if (task.startOffset !== undefined && task.endOffset !== undefined) {
    actions.requestReveal({
      pageId: task.sourcePageId,
      snapshot: task.snapshot,
      ranges: [{ from: task.startOffset, to: task.endOffset }],
    });
  }
}
