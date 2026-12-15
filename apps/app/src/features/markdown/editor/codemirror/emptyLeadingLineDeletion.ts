import { deleteCharForward } from '@codemirror/commands';
import { Prec, type Extension } from '@codemirror/state';
import { keymap, type Command, type KeyBinding } from '@codemirror/view';

/** Ordinary-text fallback, after the canonical semantic boundary owner.
 * At a genuinely empty first line there is no preceding character for
 * native Backspace; use the existing native forward-delete operation.
 * Preserve same-priority registration before the isolated/legacy table
 * fallback, with tableRootSelectionSnap owning any table caret correction.
 * No feature-specific boundary or independent deletion state is needed.
 */
const mergeEmptyFirstLineForward: Command = (view) => {
  const { state } = view;
  const sel = state.selection.main;
  if (!sel.empty || sel.head !== 0) {
    return false;
  }
  if (state.doc.lines <= 1) {
    return false;
  }
  if (state.doc.line(1).text.length !== 0) {
    return false;
  }
  // If CM6 delivers a composing keydown, do not merge source before
  // the lower-priority root Markdown composition guard can run.
  return view.composing || deleteCharForward(view);
};

/** Same priority as the canonical and compatibility boundary bindings;
 * the production extension order gives the canonical owner first refusal. */
export function emptyLeadingLineDeletion(): Extension {
  const bindings: readonly KeyBinding[] = [
    { key: 'Backspace', run: mergeEmptyFirstLineForward },
    { key: 'Delete', run: mergeEmptyFirstLineForward },
  ];
  return Prec.highest(keymap.of(bindings));
}
