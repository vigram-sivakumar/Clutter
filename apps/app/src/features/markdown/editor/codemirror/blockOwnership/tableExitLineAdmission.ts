import { ensureSyntaxTree } from '@codemirror/language';
import { isAtxHeadingNode, isSetextHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import type { SyntaxNode } from '@lezer/common';
import { countColumn, EditorState, type ChangeSet, type Text } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { planNewlyReservedCodeWritingLine, planQuoteLineExit, planStructuralExitLineEdit, planStructuralTypeTransition } from './blockInsertionBoundaries';
import { blockIndexAt, isStructuralSeparatorAt, sourceBoundaryRoles } from './sourceBlockPartition';
import { preservesProtectedTextJoins } from './sourceLineBoundaries';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { externalSync } from '../externalMarkdownSync';
import { admitsNativeWhitespaceReduction } from '../indent/markdownIndentAdmission';
import { recordNativeReduction } from '../indent/nativeReductionCommit';

/** Recognise a pure leading horizontal-whitespace reduction. Keep
 * native Backspace's column alignment and empty-continuation Enter's
 * one-unit arithmetic; neither expresses new code creation intent.
 * Edits of markers, text, or physical newlines retain their owners. */
function leadingWhitespaceReductions(old: EditorState, changes: ChangeSet, next: Text): number[] | null {
  if (next.lines !== old.doc.lines) return null;
  const lines = new Set<number>();
  let valid = true;
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const line = old.doc.lineAt(from);
    const prefix = /^[ \t]*/.exec(line.text)![0];
    if (to > line.from + prefix.length || !/^[ \t]*$/.test(inserted.toString())) {
      valid = false;
      return;
    }
    lines.add(line.number);
  });
  if (!valid || !lines.size) return null;
  for (const n of lines) {
    const before = old.doc.line(n).text, after = next.line(n).text;
    const a = /^[ \t]*/.exec(before)![0], b = /^[ \t]*/.exec(after)![0];
    if (before.slice(a.length) !== after.slice(b.length) ||
        countColumn(b, old.tabSize) >= countColumn(a, old.tabSize)) return null;
  }
  return [...lines];
}

/** Root-only text admission, ordered before the normalizers that read
 * the new parse. Cell transport, table commands, semantic operations
 * and external sync keep their existing source owners. */
export const structuralExitLineAdmission = EditorState.transactionFilter.of(tr => {
  const old = tr.startState;
  if (!tr.docChanged || old.readOnly || tr.annotation(externalSync) === true || inSemanticBlockMode(old) ||
      (!tr.isUserEvent('input') && !tr.isUserEvent('delete')) ||
      tr.isUserEvent('input.type.compose') || tr.isUserEvent('input.table') || tr.isUserEvent('input.paste.table') ||
      tr.isUserEvent('delete.table') ||
      tr.effects.some(effect => effect.is(tableSelectionTransition))) return tr;

  // Native single-newline deletion is not a compatible marked-block
  // join. Protect a parsed Setext pair (including multiline title
  // content) and ATX closing delimiters even if the boundary command
  // delegated to the native keymap. Explicit proved boundary merges,
  // nonempty selections and direct marker editing retain their owners.
  if ((tr.isUserEvent('delete.forward') || tr.isUserEvent('delete.backward')) &&
      old.selection.ranges.length === 1 && old.selection.main.empty &&
      old.doc.lines === tr.newDoc.lines + 1) {
    let count = 0, edge = -1;
    tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
      count++;
      if (to === from + 1 && !inserted.length && old.sliceDoc(from, to) === '\n') edge = from;
    });
    if (count === 1 && edge >= 0) {
      const left = old.doc.lineAt(edge), right = old.doc.lineAt(edge + 1);
      const tree = ensureSyntaxTree(old, right.to, 100);
      const headingAt = (line: typeof left) => {
        const start = line.from + line.text.length - line.text.trimStart().length;
        for (let node: SyntaxNode | null = tree?.resolveInner(start, 1) ?? null; node; node = node.parent) {
          if (isAtxHeadingNode(node.name) || isSetextHeadingNode(node.name)) return node;
        }
        return null;
      };
      const a = headingAt(left), b = headingAt(right);
      if ((a && isSetextHeadingNode(a.name)) || (b && isSetextHeadingNode(b.name)) ||
          (a && isAtxHeadingNode(a.name) && (a.getChildren('HeaderMark').length > 1 ||
            /[ \t]+#+[ \t]*$/.test(left.text)))) return [];
    }
  }
  const reductions = tr.isUserEvent('delete') ? leadingWhitespaceReductions(old, tr.changes, tr.newDoc) : null;
  const nativeReduction = reductions && !tr.isUserEvent('delete.dedent.markdown') ? reductions : null;
  const previous = reductions && ensureSyntaxTree(old, old.doc.length, 100) ? sourceBoundaryRoles(old) : null;
  if (reductions && (!previous || reductions.some(n => {
    const line = old.doc.line(n);
    return isStructuralSeparatorAt(old, line.from) || intersectsSemanticFold(old, line.from, line.to);
  }))) return [];

  // Check the repaired proposal, not merely the initial whitespace
  // change. Later root normalization and selection admission retain
  // their existing responsibilities.
  const preservesReduction = (repair?: ChangeSet) => {
    if (!reductions || !previous) return true;
    const composed = repair ? tr.changes.compose(repair) : tr.changes;
    const checked = repair ? tr.state.update({ changes: repair, filter: false }).state : tr.state;
    if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return false;
    const final = sourceBoundaryRoles(checked);
    if (!final) return false;
    // Explicit Shift-Tab proves its entire final transaction at the
    // command boundary. Native reductions reuse the same source proof
    // here, without adopting its arithmetic or numbering policy.
    if (tr.isUserEvent('delete.dedent.markdown')) {
      if (!preservesProtectedTextJoins(old, checked, composed)) return false;
    } else if (!admitsNativeWhitespaceReduction(old, tr.state, checked, tr.changes, composed, reductions)) return false;
    return reductions.every(n => {
      const line = old.doc.line(n);
      const original = previous.raw[blockIndexAt(previous.raw, line.from)];
      if (original?.kind !== 'BlankLine') return true;
      const expected = tr.newDoc.line(n).text;
      const mapped = checked.doc.lineAt(composed.mapPos(line.to, line.from === line.to ? 1 : -1));
      const unit = final.raw[blockIndexAt(final.raw, mapped.from)];
      return unit?.kind === 'BlankLine' && !isStructuralSeparatorAt(checked, mapped.from) && mapped.text === expected;
    });
  };

  const plan = planStructuralExitLineEdit(old, tr.changes, tr.newDoc);
  if (!plan) {
    // Empty quote Enter and native marker Backspace both request the
    // same collapsed marker deletion. The grammar adapter proves the
    // old owner; the structural planner owns the resulting gaps.
    const quoteRepair = tr.isUserEvent('delete') && old.selection.ranges.length === 1 &&
      old.selection.main.empty && tr.newSelection.ranges.length === 1 && tr.newSelection.main.empty
      ? planQuoteLineExit(old, tr.changes, tr.state, old.selection.main.head) : undefined;
    const writingLineRepair = tr.isUserEvent('input') && !tr.isUserEvent('input.paste') &&
      tr.newSelection.ranges.length === 1 && tr.newSelection.main.empty
      ? planNewlyReservedCodeWritingLine(old, tr.changes, tr.state, tr.newSelection.main.head)
      : undefined;
    const repair = writingLineRepair !== undefined ? writingLineRepair : quoteRepair === undefined
      ? planStructuralTypeTransition(old, tr.changes, tr.state, {
        inferIndentedCode: !tr.isUserEvent('input.indent') && !reductions,
      }) : quoteRepair;
    if (repair === undefined) {
      if (!preservesReduction()) return [];
      return nativeReduction ? [tr, { annotations: recordNativeReduction(tr, nativeReduction) }] : tr;
    }
    if (repair === null || !preservesReduction(repair)) return [];
    const inverse = tr.changes.invertedDesc;
    let folded = false;
    repair.iterChangedRanges((from, to) => {
      if (intersectsSemanticFold(old, inverse.mapPos(from, -1), inverse.mapPos(to, 1))) folded = true;
    });
    return folded ? [] : [tr, { changes: repair, selection: tr.newSelection.map(repair, 1),
      annotations: [
        ...(quoteRepair === undefined ? [] : [isolateHistory.of('full')]),
        ...(nativeReduction ? [recordNativeReduction(tr, nativeReduction, repair)] : []),
      ], sequential: true }];
  }
  const repair = tr.state.changes(plan.change);
  const composed = tr.changes.compose(repair);
  const ownerFrom = composed.mapPos(plan.owner.from, 1);
  const ownerTo = composed.mapPos(plan.owner.to, -1);
  const inverse = tr.changes.invertedDesc;
  if (intersectsSemanticFold(old, inverse.mapPos(plan.change.from, -1), inverse.mapPos(plan.change.to, 1))) return [];
  // Validate the exact previous boundary owner against a source-only
  // scratch transaction. Refuse an ambiguous or extended owner; preserve
  // all other source bytes.
  const checked = old.update({ changes: composed, filter: false }).state;
  if (!ensureSyntaxTree(checked, checked.doc.length, 100)) return [];
  const owner = sourceBoundaryRoles(checked)?.raw.find(unit =>
    unit.kind === plan.owner.kind && unit.from === ownerFrom && unit.to === ownerTo);
  if (!owner || checked.sliceDoc(owner.from, owner.to) !== old.sliceDoc(plan.owner.from, plan.owner.to)) return [];
  return [tr, { changes: repair, selection: tr.newSelection.map(repair), sequential: true }];
});
