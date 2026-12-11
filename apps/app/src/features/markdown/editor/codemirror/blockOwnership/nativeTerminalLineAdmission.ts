import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState, Transaction } from '@codemirror/state';
import { externalSync } from '../externalMarkdownSync';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { affectsTerminalOwner, planTerminalEditableLine, requiredTerminalEditableLine } from './terminalEditableLine';
import { isParsedRootBlockKind, requiresTerminalEditableLine } from './sourceBlockPartition';

/** Native text edits, external text drop and ordinary line movement. Explicit paste, semantic, widget and table
 * producers own their validated source plans. Never change authoritative
 * sync, history replay, nested transport or a live IME composition.
 * Run after ordinary source normalizers, before semantic admission. */
export const nativeTerminalLineAdmission = EditorState.transactionFilter.of(tr => {
  const old = tr.startState;
  const event = tr.annotation(Transaction.userEvent);
  const moving = event === 'move.line';
  // The custom Markdown Enter/Delete and quote handlers use the exact
  // generic labels. Admit only their effect-free text transactions, not
  // arbitrary descendants of input/delete or explicit widget intents.
  const genericText = (event === 'input' || event === 'delete' || event === 'input.drop') && !tr.effects.length;
  if (!tr.docChanged || old.readOnly || inSemanticBlockMode(old) ||
      tr.annotation(externalSync) === true ||
      tr.isUserEvent('input.type.compose') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition)) ||
      (!genericText && !['input.type', 'input.type.lineBreak', 'delete.backward', 'delete.forward', 'delete.cut', 'delete.selection', 'move.line'].includes(event ?? ''))) return tr;
  const lastLine = tr.newDoc.line(tr.newDoc.lines);
  if (!lastLine.text.trim()) return tr;
  // Ordinary typing away from EOF must not synchronously parse an entire
  // note merely because a legacy terminal atom exists. Include the
  // preceding line, whose hard break may change standalone ownership.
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
  // A move that displaces the sole required blank cannot be repaired
  // by generating another: that would accumulate interior whitespace.
  if (moving && ensureSyntaxTree(old, old.doc.length, 100) && requiredTerminalEditableLine(old)) return [];
  // Do not create an identical source transaction when a native delete
  // tried to remove the sole required EOF newline.
  const terminal = planTerminalEditableLine(old, tr.changes);
  if (!terminal) return [];
  if (!terminal.addedTrailingLine) return tr;
  if (terminal.preview.doc.eq(old.doc)) return [];
  // Keep the producer's caret at the original coordinate: typing an
  // embed/fence can deliberately retain raw editing intent. Appending
  // at EOF does not move any existing occurrence or effect address.
  return [tr, { changes: { from: tr.newDoc.length, insert: '\n' },
    selection: tr.newSelection, sequential: true }];
});
