import { StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/**
 * Rebuilds the inline decorations without any edit, for a presentation that depends on something outside the
 * document — an `@date`'s label follows the Date format preference and the system locale, which can change
 * while the note is open. Dispatched alone, it changes neither the text, the selection nor the undo history.
 */
export const refreshInlinePresentation = StateEffect.define<null>();

/**
 * Refresh the existing rendered document and its mounted read-only note
 * embeds, parent first. A parent refresh can replace a changed embed, so
 * discover the currently mounted children only after dispatch. The active
 * table-cell view already receives this effect through its table controller.
 * No document edits, new editor owner, or history changes.
 */
export function refreshEditorPresentation(view: EditorView): void {
  view.dispatch({ effects: refreshInlinePresentation.of(null) });
  for (const dom of view.dom.querySelectorAll<HTMLElement>('.cm-note-embed .cm-editor')) {
    if (dom.parentElement?.closest('.cm-editor') !== view.dom) continue;
    const child = EditorView.findFromDOM(dom);
    if (child && child !== view) refreshEditorPresentation(child);
  }
}

