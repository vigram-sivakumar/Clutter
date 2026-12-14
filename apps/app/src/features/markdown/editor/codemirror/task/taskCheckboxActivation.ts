import type { EditorView } from '@codemirror/view';

import { findTaskMarkerAt, type TaskMarkerNodeRange } from './taskEngagement';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { logicalSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { commitInPlaceBlockEdit } from '../semanticBlockSelection/commitInPlaceBlockEdit';
import { dispatchEditorTransaction } from '../editorTransactionAdmission';

/**
 * Toggles the single state character inside a `TaskMarker` (`[ ]` ↔
 * `[x]`) via a normal CM6 document dispatch — the same mechanism as any
 * other keystroke, so the change flows out through the existing
 * `onDocChange` pipeline with zero new plumbing. Deliberately never
 * touches `TaskExtractor`/`TaskOperations`/`PageOperations`/`Vault`: those
 * exist for callers with only a `TaskOccurrence` reference and no open
 * editor (the sidebar); the editor already has the live document and the
 * node's exact position, so there is nothing to look up.
 *
 * Always writes canonical lowercase `x` regardless of whether the read
 * character was `x` or `X` — "lenient reader, strict writer"
 * (docs/decisions/editor-decision-log.md), the same convention every other
 * construct's writer already follows.
 *
 * `requestImmediateSave`, if supplied, is called *after* the dispatch —
 * by then `onDocChange` has already run synchronously (CM6's
 * `updateListener` fires within `dispatch()` itself), so
 * `PageOperations.commitEdit()` has already committed this toggle to the
 * session before the flush request reads it. This is the same `onFlush`
 * callback `MarkdownEditor` already exposes for blur (`onBlur:
 * onFlushRef.current?.()` in `createEditorView.ts`), reused verbatim, not
 * a new save path — it just requests the existing debounced autosave
 * (`PageOperations.requestSave` via `SaveCoordinator`) run now instead of
 * waiting out its normal ~2s window, specifically for this one discrete,
 * instant-feedback action. Called for every click that reaches this
 * function, including Alt-click — the "mere engage" Alt-click carve-out
 * (and the keyboard-hop mechanism it paralleled) was Clutter-authored
 * cursor repositioning, removed in the cursor/selection behavior reset;
 * every click now activates identically.
 */
export function getTaskCheckboxActivation(
  view: EditorView,
  node: TaskMarkerNodeRange,
  requestImmediateSave?: () => void
): (() => void) | null {
  const stateCharFrom = node.from + 1;
  const stateCharTo = node.from + 2;
  if (stateCharTo > node.to) {
    // Only possible if the buffer changed out from under a stale tree
    // between parse and this call — nothing valid to toggle this pass.
    return null;
  }

  const revision = view.state.doc;
  const marker = view.state.sliceDoc(node.from, node.to);
  if (!/^\[[ xX]\]$/.test(marker)) return null;
  const nextChar = marker[1]!.toLowerCase() === 'x' ? ' ' : 'x';

  return () => {
    const state = view.state;
    if (state.readOnly || state.doc !== revision) return;
    const live = findTaskMarkerAt(state, stateCharFrom);
    if (!live || live.from !== node.from || live.to !== node.to ||
        state.sliceDoc(live.from, live.to) !== marker) return;
    const changes = { from: stateCharFrom, to: stateCharTo, insert: nextChar };
    let accepted: boolean;
    if (inSemanticBlockMode(state)) {
      // Use the innermost admitted item containing the actual marker.
      // The current root projection still returns its root owner;
      // independently admitted children must not widen to that parent.
      const owner = logicalSemanticBlocks(state)?.filter(unit => unit.kind === 'ListItem' &&
        live.from >= unit.from && live.to <= unit.to).at(-1);
      if (!owner) return;
      accepted = commitInPlaceBlockEdit(view, {
        kind: owner.kind, scope: 'canonical', targetPolicy: 'preserve-other-selection',
        before: { from: owner.from, to: owner.to, source: state.sliceDoc(owner.from, owner.to) },
        changes, userEvent: 'input.task.toggle',
      });
    } else {
      const tr = state.update({ changes });
      accepted = tr.newDoc.eq(state.changes(changes).apply(state.doc)) && dispatchEditorTransaction(view, tr);
    }
    if (accepted) requestImmediateSave?.();
  };
}
