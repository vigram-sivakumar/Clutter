import type { EditorView } from '@codemirror/view';
import { resolveFencedCodeNode } from './fencedCodeInfoRange';
import { commitInPlaceBlockEdit } from '../semantic-block-selection/commitInPlaceBlockEdit';
import { inSemanticBlockMode, semanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { planDirectRootRemoval } from '../semantic-block-selection/semanticDeletionLanding';
import { commitTargetedBlockRemoval } from '../semantic-block-selection/targetedBlockRemoval';
import { dispatchEditorTransaction } from '../editorTransactionAdmission';
import { computeFencedCodeRemovalRange } from './fencedCodeRemovalRange';

/** Validate the actual menu trigger against its current root node. */
export function liveFencedCodeActionSource(view: EditorView, anchor: HTMLElement | null, from: number, to: number) {
  if (!anchor || !view.contentDOM.contains(anchor) || anchor.closest('.cm-editor') !== view.dom) return null;
  const node = resolveFencedCodeNode(view.state, from);
  if (!node || node.to !== to) return null;
  const info = node.getChild('CodeInfo') ?? node.firstChild;
  if (!info) return null;
  const opening = view.domAtPos(info.to).node;
  const element = opening.nodeType === Node.ELEMENT_NODE ? opening as Element : opening.parentElement;
  if (element?.closest('.cm-code-block-line') !== anchor.closest('.cm-code-block-line')) return null;
  return { from, to, source: view.state.sliceDoc(from, to) };
}

export function commitFencedCodeEdit(view: EditorView, before: { from: number; to: number; source: string },
  changes: { from: number; to: number; insert: string }): boolean {
  const node = resolveFencedCodeNode(view.state, before.from);
  if (!node || node.to !== before.to) return false;
  return commitInPlaceBlockEdit(view, {
    before, kind: 'FencedCode', scope: 'atomic', targetPolicy: 'preserve-other-selection',
    changes, userEvent: 'input.fencedCode.action',
  });
}

export function commitFencedCodeRemoval(view: EditorView, before: { from: number; to: number; source: string }): boolean {
  const state = view.state;
  const node = resolveFencedCodeNode(state, before.from);
  if (state.readOnly || !node || node.to !== before.to ||
      state.sliceDoc(before.from, before.to) !== before.source) return false;
  if (inSemanticBlockMode(state)) return commitTargetedBlockRemoval(view, before, 'FencedCode');
  const range = computeFencedCodeRemovalRange(state, before.from, before.to);
  const changes = state.changes({ ...range, insert: '' });
  if (state.field(semanticBlockMode, false) !== undefined) {
    const tr = planDirectRootRemoval(state, changes);
    return !!tr && dispatchEditorTransaction(view, tr);
  }
  const tr = state.update({ changes });
  return tr.newDoc.eq(changes.apply(state.doc)) && dispatchEditorTransaction(view, tr);
}
