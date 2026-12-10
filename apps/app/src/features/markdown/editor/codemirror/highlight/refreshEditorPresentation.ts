import { StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/**
 * Rebuilds the inline decorations without any edit, for a presentation that depends on something outside the
 * document — an `@date`'s label follows the Date format preference and the system locale, which can change
 * while the note is open. Dispatched alone, it changes neither the text, the selection nor the undo history.
 */
export const refreshInlinePresentation = StateEffect.define<null>();

// A collapsed note retains its mounted view for quick expansion, but
// external presentation updates need not traverse its hidden subtree.
// Weak ownership follows the actual EditorView, not a transient widget.
const deferredNestedRefresh = new WeakSet<EditorView>();

/** Consume coalesced external presentation changes before a retained
 * note body is shown again. A newly mounted view needs no extra refresh. */
export function resumeNestedPresentation(view: EditorView): void {
  if (deferredNestedRefresh.has(view)) refreshEditorPresentation(view);
}

/**
 * Refresh the existing rendered document and its mounted read-only note
 * embeds, parent first. A parent refresh can replace a changed embed, so
 * discover the currently mounted children only after dispatch. The active
 * table-cell view already receives this effect through its table controller.
 * No document edits, new editor owner, or history changes.
 */
export function refreshEditorPresentation(view: EditorView): void {
  deferredNestedRefresh.delete(view);
  view.dispatch({ effects: refreshInlinePresentation.of(null) });
  for (const dom of view.dom.querySelectorAll<HTMLElement>('.cm-note-embed .cm-editor')) {
    if (dom.parentElement?.closest('.cm-editor') !== view.dom) continue;
    const child = EditorView.findFromDOM(dom);
    if (!child || child === view) continue;
    const body = dom.parentElement?.closest<HTMLElement>('.cm-note-embed__content');
    if (body?.hidden) {
      deferredNestedRefresh.add(child);
      continue;
    }
    refreshEditorPresentation(child);
  }
}

