import { completionStatus } from '@codemirror/autocomplete';
import { Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap, type Command, type KeyBinding } from '@codemirror/view';
import { hasOpenOverlay } from '../../../../../components/overlay/hooks/useEscape';
import { embedObjectSelectionField } from '../embed/embedObjectSelection';
import { tableDeletionSelectionField } from '../table/tableDeletionSelection';
import {
  allSemanticSelection, applySemanticSelection, enterSemanticBlockMode,
  inSemanticBlockMode, leaveSemanticBlockMode, nextSemanticSelection, semanticBlockMode,
} from './semanticBlockMode';
import { planSemanticBlockOperation, runSemanticBlockOperation } from './semanticBlockOperations';
import { semanticBlockPaint } from './semanticBlockPaint';

/** Only the editable root content may enter/operate this mode. A
 * completion, overlay, embed object, table-arm or nested cell retains
 * its own input and Escape semantics. */
function ownsRootInput(view: EditorView): boolean {
  return !view.state.readOnly && !view.composing &&
    view.dom.ownerDocument.activeElement === view.contentDOM &&
    completionStatus(view.state) === null && !hasOpenOverlay() &&
    view.state.field(embedObjectSelectionField, false) == null &&
    view.state.field(tableDeletionSelectionField, false) == null;
}

const escape: Command = view => {
  if (!ownsRootInput(view)) return false;
  return inSemanticBlockMode(view.state)
    ? leaveSemanticBlockMode(view)
    : enterSemanticBlockMode(view);
};

function whenActive(command: Command): Command {
  return view => ownsRootInput(view) && inSemanticBlockMode(view.state) && command(view);
}

function move(direction: -1 | 1, extend: boolean): Command {
  return whenActive(view => {
    applySemanticSelection(view, nextSemanticSelection(view.state, direction, extend));
    // At a boundary/fold, stay in mode instead of falling through to
    // ordinary arrow movement and silently losing the selected unit.
    return true;
  });
}

const bindings: readonly KeyBinding[] = [
  { key: 'Escape', run: escape },
  { key: 'ArrowUp', run: move(-1, false) },
  { key: 'ArrowDown', run: move(1, false) },
  { key: 'Shift-ArrowUp', run: move(-1, true) },
  { key: 'Shift-ArrowDown', run: move(1, true) },
  { key: 'Mod-a', run: whenActive(view => {
    applySemanticSelection(view, allSemanticSelection(view.state));
    return true;
  }) },
  { key: 'Enter', run: whenActive(leaveSemanticBlockMode) },
  { key: 'Backspace', run: whenActive(view => runSemanticBlockOperation(view, 'delete')) },
  { key: 'Delete', run: whenActive(view => runSemanticBlockOperation(view, 'delete')) },
  { key: 'Mod-d', run: whenActive(view => runSemanticBlockOperation(view, 'duplicate')) },
];

/**
 * Explicitly mountable candidate. Keep this root-editable extension out
 * of the shared read-only rendering list. Native copy/paste and existing
 * clipboard routing are unchanged. Cut is declined when the same
 * structural deletion plan would be rejected; successful cut remains
 * the existing CM6 clipboard owner, not a new writer.
 */
export function semanticBlockSelection(): Extension {
  return [
    semanticBlockMode,
    semanticBlockPaint(),
    Prec.highest(keymap.of(bindings)),
    EditorView.domEventHandlers({
      cut(event, view) {
        if (!inSemanticBlockMode(view.state) || planSemanticBlockOperation(view.state, 'delete')) return false;
        event.preventDefault();
        return true;
      },
      blur(_event, view) {
        // Only clear semantic intent, never write or relocate the root caret.
        leaveSemanticBlockMode(view);
        return false;
      },
    }),
  ];
}
