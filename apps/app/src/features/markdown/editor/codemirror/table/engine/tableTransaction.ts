import { isolateHistory } from '@codemirror/commands';
import { EditorState, Transaction, type StateEffect, type ChangeSpec, type TransactionSpec, type Annotation } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { dispatchEditorTransaction } from '../../editorTransactionAdmission';
import { ensureSyntaxTree } from '@codemirror/language';
import { sourceBoundaryRoles } from '../../block-ownership/sourceBlockPartition';
import { planLogicalBlockSequence } from '../../block-ownership/logicalBlockSequence';
import { planTerminalOwnerEdit } from '../../block-ownership/terminalEditableLine';
import { inSemanticBlockMode, semanticBlockMode } from '../../semantic-block-selection/semanticBlockMode';
import { createOwnedBlockMutationTransaction } from '../../semantic-block-selection/ownedBlockTransaction';
import { planTargetedBlockRemoval } from '../../semantic-block-selection/targetedBlockRemoval';
import { isSafeDeletionCaret, planSemanticDeletionLanding } from '../../semantic-block-selection/semanticDeletionLanding';
import { intersectsSemanticFold } from '../../semantic-block-selection/semanticBlockRanges';
import type { TableInfo } from '../integration/tableGeometry';
import { planTableEdit, type TableCommand } from './tableCommands';
import { projectableTableSnapshot, readTable, TableEngineError, type ParseMarkdown } from './tableModel';

/** Construct exactly one root history entry from a validated Markdown edit.
 * Filters still run. Refuse any change to the proposed source or history intent.
 */
export function validatedRootEdit(
  state: EditorState,
  changes: ChangeSpec,
  expectedDocument: string,
  userEvent: string,
  isolated: boolean,
  effect?: StateEffect<unknown>,
  placement?: Pick<TransactionSpec, 'selection' | 'scrollIntoView'>,
  provenance?: Annotation<unknown>
): Transaction {
  if (state.readOnly) throw new TableEngineError('Read-only document');
  const original = state.changes(changes);
  if (original.apply(state.doc).toString() !== expectedDocument) throw new TableEngineError('Table source plan disagrees with expected document');
  // A legacy terminal table acquires its line on an actual table edit.
  // Creation, deletion and exit already own their exact boundary plans.
  // Child IME composition must never add unrelated source during typing.
  const terminal = state.field(semanticBlockMode, false) !== undefined &&
      !userEvent.startsWith('input.type.compose') &&
      (userEvent === 'input.table' || userEvent === 'input.type' || userEvent === 'input.type.lineBreak')
    ? planTerminalOwnerEdit(state, original) : undefined;
  if (terminal === null) throw new TableEngineError('Table terminal line repair refused');
  const tr = state.update({
    changes: terminal?.changes ?? original, userEvent, ...placement,
    annotations: [...(isolated ? [isolateHistory.of('full')] : []), ...(provenance ? [provenance] : [])],
    effects: effect,
  });
  if (tr.newDoc.toString() !== (terminal?.preview.doc.toString() ?? expectedDocument) || tr.annotation(Transaction.userEvent) !== userEvent ||
    tr.annotation(Transaction.addToHistory) === false || (isolated && tr.annotation(isolateHistory) !== 'full') ||
    (effect !== undefined && !tr.effects.includes(effect)) ||
    (provenance !== undefined && tr.annotation(provenance.type) !== provenance.value)) {
    throw new TableEngineError('Table transaction did not survive editor filters unchanged');
  }
  return tr;
}

function createTableRemoval(state: EditorState, from: number, to: number, effect?: StateEffect<unknown>): Transaction {
  if (inSemanticBlockMode(state)) {
    const tr = planTargetedBlockRemoval(state, { from, to, source: state.sliceDoc(from, to) }, 'Table', effect ? [effect] : []);
    if (!tr) throw new TableEngineError('Selected table removal refused');
    return tr;
  }
  // The selectable root and table controls share the same source
  // boundary policy. Isolated engine consumers keep their original
  // source-span removal contract.
  if (state.field(semanticBlockMode, false) !== undefined) {
    if (!ensureSyntaxTree(state, state.doc.length, 100)) throw new TableEngineError('Table boundary parse unavailable');
    const roles = sourceBoundaryRoles(state);
    const table = roles?.editable.find(unit => unit.kind === 'Table' && unit.from === from && unit.to === to);
    if (!roles || !table) throw new TableEngineError('Table boundary owner unavailable');
    const remaining = roles.editable.filter(unit => unit !== table);
    const plan = planLogicalBlockSequence(state, remaining);
    if (!plan?.change || intersectsSemanticFold(state, plan.change.from, plan.change.to)) {
      throw new TableEngineError('Table removal would cross a protected boundary');
    }
    const landing = planSemanticDeletionLanding(state, state.changes(plan.change),
      Math.min(plan.change.from, plan.expected.length));
    if (!landing) throw new TableEngineError('Table removal has no safe root landing');
    const tr = validatedRootEdit(state, landing.changes, landing.changes.apply(state.doc).toString(),
      'delete.table', true, effect, { selection: { anchor: landing.caret }, scrollIntoView: true });
    if (!ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) throw new TableEngineError('Table removal parse unavailable');
    const next = sourceBoundaryRoles(tr.state);
    const expected = !tr.newDoc.length && remaining.length === 1 && remaining[0]!.kind === 'BlankLine' ? [] : remaining;
    if (!tr.newSelection.main.empty || !isSafeDeletionCaret(tr.state, tr.newSelection.main.head) ||
        !next || next.editable.length !== expected.length + Number(landing.addedTrailingLine) ||
        next.editable.some((unit, index) => index === expected.length
          ? unit.kind !== 'BlankLine' || unit.from !== tr.newDoc.length || unit.to !== unit.from
          : unit.kind !== expected[index]!.kind ||
            tr.state.sliceDoc(unit.from, unit.to) !== state.sliceDoc(expected[index]!.from, expected[index]!.to))) {
      throw new TableEngineError('Table removal changed a neighbouring block');
    }
    return tr;
  }
  const expected = state.doc.sliceString(0, from) + state.doc.sliceString(to);
  return validatedRootEdit(state, { from, to }, expected, 'delete.table', true, effect,
    { selection: { anchor: from }, scrollIntoView: true });
}

/** Delete the projected source span only, preserving adjacent Markdown. */
export function deleteProjectedTable(view: EditorView, table: TableInfo, effect: StateEffect<unknown>): boolean {
  if (view.state.readOnly) return false;
  const range = projectableTableSnapshot(view.state.doc.toString(), table.node);
  if (!range) return false;
  const { from, to } = range;
  let transaction: Transaction;
  try {
    transaction = createTableRemoval(view.state, from, to, effect);
  } catch (error) {
    if (error instanceof TableEngineError) return false;
    throw error;
  }
  return dispatchEditorTransaction(view, transaction);
}

type RootTableCommand = TableCommand | { readonly kind: 'deleteTable' };

export function createTableTransaction(state: EditorState, tableFrom: number, command: RootTableCommand, parse: ParseMarkdown, effect?: StateEffect<unknown>): Transaction | null {
  if (state.readOnly) return null;
  const source = state.doc.toString();
  if (command.kind === 'deleteTable') {
    const { from, to } = readTable(source, tableFrom, parse);
    return createTableRemoval(state, from, to, effect);
  }
  const edit = planTableEdit(source, tableFrom, command, parse);
  if (!edit) return null;
  const blockOwned = inSemanticBlockMode(state) &&
    command.kind !== 'setCell' && command.kind !== 'paste' && command.kind !== 'materialize';
  if (blockOwned) return createOwnedBlockMutationTransaction(state, {
    kind: 'Table', scope: 'atomic', targetPolicy: 'preserve-other-selection',
    before: edit.before, changes: edit.change, expectedDocument: edit.expectedDocument,
    userEvent: 'input.table', effects: effect ? [effect] : [],
  });
  return validatedRootEdit(state, edit.change, edit.expectedDocument, 'input.table', true, effect);
}

export function executeTableCommand(view: EditorView, tableFrom: number, command: RootTableCommand, parse: ParseMarkdown, effect?: StateEffect<unknown>): boolean {
  const tr = createTableTransaction(view.state, tableFrom, command, parse, effect);
  if (!tr) return false;
  return dispatchEditorTransaction(view, tr);
}
