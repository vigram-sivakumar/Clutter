import { syntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { externalSync } from '../externalMarkdownSync';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { tableSelectionTransition } from '../table/engine/tableSelectionIntent';
import { affectsTerminalOwner, deletesSuffixAfterTerminalOwner, planTerminalEditableLine } from './terminalEditableLine';
import { isParsedRootBlockKind, requiresTerminalEditableLine } from './sourceBlockPartition';
import { explicitRootCaretLanding } from '../semantic-block-selection/semanticHistoryIntent';

/** Native text edits and external text drop. Explicit paste, semantic, widget and table
 * producers own their validated source plans. Never change authoritative
 * sync, history replay, nested transport or a live IME composition.
 * Run after ordinary source normalizers, before semantic admission. */
export const nativeTerminalLineAdmission = EditorState.transactionFilter.of(tr => {
  const old = tr.startState;
  const event = tr.annotation(Transaction.userEvent);
  // The custom Markdown Enter/Delete and quote handlers use the exact
  // generic labels. Admit only their effect-free text transactions, not
  // arbitrary descendants of input/delete or explicit widget intents.
  const genericText = (event === 'input' || event === 'delete' || event === 'input.drop') && !tr.effects.length;
  if (!tr.docChanged || old.readOnly || inSemanticBlockMode(old) ||
      tr.annotation(externalSync) === true ||
      tr.isUserEvent('input.type.compose') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition)) ||
      (!genericText && !['input.type', 'input.type.lineBreak', 'delete.backward', 'delete.forward', 'delete.cut', 'delete.selection'].includes(event ?? ''))) return tr;
  const lastLine = tr.newDoc.line(tr.newDoc.lines);
  if (!lastLine.text.trim()) return tr;
  // Ordinary typing away from EOF must not synchronously parse an entire
  // note merely because a legacy terminal owner exists. Include the
  // preceding line, whose syntax may change standalone ownership.
  const nearEnd = tr.newDoc.line(Math.max(1, lastLine.number - 1)).from;
  const oldTail = syntaxTree(old).topNode.lastChild;
  const nextTail = syntaxTree(tr.state).topNode.lastChild;
  const terminalRootTail = (node: typeof nextTail) =>
    !!node && isParsedRootBlockKind(node.name) && requiresTerminalEditableLine(node.name);
  let touchesEnd = false;
  tr.changes.iterChangedRanges((_a, oldTo, _c, to) => {
    if (to >= nearEnd || (oldTail && terminalRootTail(oldTail) && oldTo >= oldTail.from) ||
        (nextTail && terminalRootTail(nextTail) && to >= nextTail.from)) touchesEnd = true;
  });
  // A header, delimiter or fence opener edit may change terminal
  // ownership without touching the last physical line. Use the parser's
  // terminal extent as a candidate, then prove canonical ownership.
  if (!touchesEnd) return tr;
  if (!lastLine.text.includes('![') && !lastLine.text.includes('|') &&
      !/^ {0,3}(?:`{3,}|~{3,})/.test(lastLine.text) &&
      !terminalRootTail(oldTail) && !terminalRootTail(nextTail)) return tr;
  if (!affectsTerminalOwner(old, tr.state, tr.changes)) return tr;
  // Do not create an identical source transaction when a native delete
  // tried to remove the sole required EOF newline.
  const terminal = planTerminalEditableLine(old, tr.changes);
  if (!terminal) return [];
  if (!terminal.addedTrailingLine) return tr;
  if (terminal.preview.doc.eq(old.doc)) return [];
  // Preserve the raw source caret for typing and in-place edits.
  // A proved selection deleting the entire suffix below an unchanged
  // owner instead lands on the real writing line already planned.
  const selection = tr.isUserEvent('delete') && tr.newSelection.ranges.length === 1 &&
    tr.newSelection.main.empty && deletesSuffixAfterTerminalOwner(old, tr.state, tr.changes)
    ? EditorSelection.cursor(terminal.preview.doc.length) : tr.newSelection;
  return [tr, { changes: { from: tr.newDoc.length, insert: '\n' },
    selection, annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)],
    sequential: true }];
});
