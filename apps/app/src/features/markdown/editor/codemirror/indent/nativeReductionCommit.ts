import { ensureSyntaxTree } from '@codemirror/language';
import { Annotation, ChangeSet, Transaction, type EditorSelection, type EditorState } from '@codemirror/state';
import { planStructuralNormalization } from '../block-ownership/structuralNormalization';
import { planStructuralOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { admitsNativeWhitespaceReduction } from './markdownIndentAdmission';

/** Ephemeral transaction evidence, not a state field or a second
 * whitespace/numbering owner. Only the existing early root admission
 * issues it after proving a native pure prefix reduction. History and
 * external sync never issue or replay this evidence. */
interface NativeReductionIntent {
  readonly proposed: ChangeSet;
  readonly repair: ChangeSet;
  readonly lines: readonly number[];
  readonly selection: EditorSelection;
  readonly explicitSelection: boolean;
  readonly userEvent: string | undefined;
  readonly addToHistory: boolean | undefined;
  readonly scrollIntoView: boolean;
}

export const nativeReductionIntent = Annotation.define<NativeReductionIntent>();

/** The existing early admission calls this with its already proven
 * structural repair. Retain native selection affinity and history;
 * the final root endpoint filter still owns permissible snapping. */
export function recordNativeReduction(tr: Transaction, lines: readonly number[], repair?: ChangeSet) {
  return nativeReductionIntent.of({
    proposed: tr.changes,
    repair: repair ?? ChangeSet.empty(tr.changes.newLength),
    lines,
    selection: repair ? tr.newSelection.map(repair, 1) : tr.newSelection,
    explicitSelection: !!repair || tr.selection !== undefined,
    userEvent: tr.annotation(Transaction.userEvent),
    addToHistory: tr.annotation(Transaction.addToHistory),
    scrollIntoView: tr.scrollIntoView,
  });
}

function revision(old: EditorState, changes: ChangeSet): EditorState | null {
  const state = old.update({ changes, filter: false }).state;
  return ensureSyntaxTree(state, state.doc.length, 100) ? state : null;
}

/** Prove the existing source normalization then numbering pipeline in
 * its actual root filter order. No second dispatch or re-filtering.
 * Map only the shared numbering owner's exact digit runs back through
 * structural repairs, so the same physical-line proof can account for
 * every old line and every reserved blank in the final revision.
 */
export function validatesNativeReductionCommit(tr: Transaction): boolean {
  const intent = tr.annotation(nativeReductionIntent);
  if (!intent) return true;
  if (!tr.docChanged || tr.annotation(Transaction.userEvent) !== intent.userEvent ||
      tr.annotation(Transaction.addToHistory) !== intent.addToHistory ||
      tr.scrollIntoView !== intent.scrollIntoView) return false;
  const old = tr.startState;
  const repairedChanges = intent.proposed.compose(intent.repair);
  const repaired = revision(old, repairedChanges);
  if (!repaired) return false;
  const normalization = planStructuralNormalization(repaired, repairedChanges);
  const structural = intent.repair.compose(normalization);
  const normalizedChanges = intent.proposed.compose(structural);
  const normalized = normalization.empty ? repaired : revision(old, normalizedChanges);
  if (!normalized) return false;
  const edits = planStructuralOrderedListNormalization(old, normalizedChanges, normalized);
  if (!edits) return false;
  const numbering = normalized.changes(edits);
  const finalChanges = normalizedChanges.compose(numbering);
  if (JSON.stringify(finalChanges.toJSON()) !== JSON.stringify(tr.changes.toJSON())) return false;
  // CM6 maps an explicit selection through each sequential edit; an
  // implicit one remains a mapping of the original native selection.
  const selection = intent.explicitSelection
    ? intent.selection.map(normalization).map(numbering)
    : old.selection.map(finalChanges);
  if (!tr.newSelection.eq(selection)) return false;
  // The early owner already proved this exact source when there are
  // no downstream mutations. Avoid repeating the whole-line proof.
  if (normalization.empty && numbering.empty) return true;
  const proposed = revision(old, intent.proposed);
  if (!proposed || !ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return false;
  const inverse = structural.invertedDesc;
  const digits = edits.map(edit => {
    const from = inverse.mapPos(edit.from, 1), to = inverse.mapPos(edit.to, -1);
    return { from, to, insert: edit.insert, original: edit };
  });
  if (digits.some(({ from, to, insert, original }) =>
    from >= to || !/^\d+$/.test(insert) || !/^\d+$/.test(proposed.sliceDoc(from, to)) ||
    structural.mapPos(from, 1) !== original.from || structural.mapPos(to, -1) !== original.to ||
    proposed.sliceDoc(from, to) !== normalized.sliceDoc(original.from, original.to))) return false;
  const planned = intent.proposed.compose(proposed.changes(digits.map(({ from, to, insert }) => ({ from, to, insert }))));
  return admitsNativeWhitespaceReduction(old, proposed, tr.state, planned, tr.changes, intent.lines);
}
