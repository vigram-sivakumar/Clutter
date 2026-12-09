import type { EditorView } from '@codemirror/view';

/** Acquire exact CodeMirror content focus only when necessary. A focused
 * descendant (table editor or widget control) is not root ownership.
 * Keep CM6's own focus/selection synchronisation; scroll intent remains
 * with the caller's transaction, not this helper. */
export function focusEditorIfNeeded(view: EditorView): void {
  if (!view.hasFocus || view.root.activeElement !== view.contentDOM) view.focus();
}
