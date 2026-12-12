import type { EditorView } from '@codemirror/view';

/** Acquire exact CodeMirror content focus only when necessary. A focused
 * descendant (table editor or widget control) is not root ownership.
 * Keep CM6's own focus/selection synchronisation; scroll intent remains
 * with the caller's transaction, not this helper. */
export function focusEditorIfNeeded(view: EditorView): void {
  if (!view.hasFocus || view.root.activeElement !== view.contentDOM) view.focus();
}

/** Native control inside a document projection, not an application Tab stop.
 * Explicit focus/activation, pointer handling and accessibility semantics
 * stay with the existing widget and its interaction owner. */
export function createEditorWidgetButton(doc: Document = document): HTMLButtonElement {
  const button = doc.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  return button;
}
