import { insertNewlineAndIndent } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, Prec, type Extension, type StateCommand } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { planEditableLineAtStructuralBoundary } from '../blockOwnership/blockInsertionBoundaries';
import { isStructuralSeparatorAt, nestedStructuralSeparatorAt } from '../blockOwnership/sourceBlockPartition';
import { insertOrderedListMarkerSeparator } from '../list/orderedListMarkerCreation';
import { insertTaskMarkerOnSpace, taskMarkerCreationExtensions } from '../task/taskMarkerCreation';
import { insertTableOnShortcutSpace } from './tableCreateSpaceShortcut';
import { continueHeadingText, continueSelectedQuoteText, exitEmptyBlockquoteContinuation, exitEmptyIndentContinuation, removeQuoteContinuationMarker } from './markdownContinuationCommands';
import { continueEmojiListItem, preserveListMarkerOnContentStartSplit, preserveTaskContentOnContentStartSplit, continueFirstSameLineListLevel, continueMarkupPreservingStructure } from './markdownListContinuationCommands';
import { deleteCharInSameLineChain, deleteBulletMarkerSeparator, deleteCompleteListItemSelection, deleteMarkupBackwardOnMarkerLines } from './markdownListDeletionCommands';


/** Only claim a root newline that would otherwise be consumed as a
 * structural separator. Existing list/quote/code Enter and ordinary
 * newline/indent behavior retain their original owner. */
const insertEditableStructuralBoundaryLine: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length !== 1 || !main.empty) return false;
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return false;
  // A parked/stale caret on hidden nested source is not an editable
  // destination. The shared caret admission will restore a valid edge.
  if (nestedStructuralSeparatorAt(state, state.doc.lineAt(main.head).from)) return true;
  const plan = planEditableLineAtStructuralBoundary(state, main.head);
  if (!plan) return false;
  const changes = state.changes({ from: plan.from, insert: plan.insert });
  const tr = state.update({
    changes, selection: EditorSelection.cursor(plan.anchor),
    userEvent: 'input.type', scrollIntoView: true,
  });
  if (tr.newDoc.eq(changes.apply(state.doc)) && tr.newSelection.main.head === plan.anchor &&
      ensureSyntaxTree(tr.state, tr.newDoc.length, 100) &&
      !isStructuralSeparatorAt(tr.state, plan.anchor)) dispatch(tr);
  // An unsafe/refused exceptional edit may not fall through to a
  // native newline which would land on the reserved source line.
  return true;
};

export const markdownEnterCommand: StateCommand = (target) =>
  insertEditableStructuralBoundaryLine(target) ||
  exitEmptyBlockquoteContinuation(target) ||
  continueHeadingText(target) ||
  continueEmojiListItem(target) ||
  preserveListMarkerOnContentStartSplit(target) ||
  preserveTaskContentOnContentStartSplit(target) ||
  continueFirstSameLineListLevel(target) ||
  continueMarkupPreservingStructure(target) ||
  continueSelectedQuoteText(target) ||
  exitEmptyIndentContinuation(target);

/** Root Markdown keyboard registration. The command chain retains its
 * original priority, exact context checks and native CodeMirror fallback.
 * Nested table cells and semantic block selection retain their owners. */
export function markdownEnterKeymap(): Extension {
  return [
    // Typing the closing `]` of a line-start `[]` before existing whitespace (no Space is pressed there); an input
    // handler, so it also has to run before `closeBrackets()`.
    Prec.high(taskMarkerCreationExtensions),
    Prec.high(
    keymap.of([
      { key: 'Enter', run: view => view.composing || markdownEnterCommand(view) },
      // Shift+Enter is ordinary Enter, including the default newline fallback.
      // Backslashes and trailing spaces are ordinary editable source.
      {
        key: 'Shift-Enter',
        // CM6 normally filters composition keydowns before running keymaps.
        // If one reaches this binding, do not fall through to its lower
        // priority default Shift-Enter command, which would insert a newline.
        run: (view) => view.composing || markdownEnterCommand(view) || insertNewlineAndIndent(view),
      },
      {
        key: 'Backspace',
        run: (target) =>
          target.composing ||
          deleteCharInSameLineChain(target) ||
          deleteBulletMarkerSeparator(target) ||
          deleteCompleteListItemSelection(target) ||
          removeQuoteContinuationMarker(target) ||
          deleteMarkupBackwardOnMarkerLines(target),
      },
      {
        key: 'Delete',
        run: view => view.composing || deleteCompleteListItemSelection(view),
      },
      {
        key: 'Space',
        // A composing Space belongs to native IME text input, not a
        // Markdown marker/table activation.
        run: (target) =>
          !target.composing && (insertOrderedListMarkerSeparator(target) ||
          insertTaskMarkerOnSpace(target) ||
          insertTableOnShortcutSpace(target)),
      },
    ])
    ),
  ];
}
