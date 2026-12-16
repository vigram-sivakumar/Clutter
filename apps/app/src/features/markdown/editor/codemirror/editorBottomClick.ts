import { focusEditorIfNeeded } from './editorFocus';
import { isolateHistory } from '@codemirror/commands';
import { EditorSelection } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { ensureSyntaxTree } from '@codemirror/language';
import { inSemanticBlockMode, safeTextPosition, semanticBlockMode } from './semantic-block-selection/semanticBlockMode';
import { intersectsSemanticFold } from './semantic-block-selection/semanticBlockRanges';

/** The last rendered document block, not the editor's potentially padded
 * content box. CM6 block coordinates are relative to documentTop. */
export function focusEditorBottom(view: EditorView, clientY: number): boolean {
  if (view.state.readOnly) return false;
  const end = view.state.doc.length;
  const bottom = view.documentTop + view.lineBlockAt(end).bottom;
  if (!Number.isFinite(clientY) || !Number.isFinite(bottom) || clientY <= bottom) return false;

  // An existing trailing blank line (including an empty document) is the
  // target. Never add another line on repeated clicks.
  if (view.state.doc.lineAt(end).text.trim() === '') {
    view.dispatch({ selection: EditorSelection.cursor(end), userEvent: 'select.pointer', scrollIntoView: false });
  } else {
    const expected = view.state.doc.toString() + '\n';
    const tr = view.state.update({
      changes: { from: end, insert: '\n' },
      selection: EditorSelection.cursor(end + 1),
      userEvent: 'input.editor.bottom',
      annotations: isolateHistory.of('full'),
      // Pointer placement must not invoke typing/keyboard clearance.
      scrollIntoView: false,
    });
    // Keep the normal editor filters and edit permission checks intact.
    // Never focus an unsafe hidden boundary if the insertion was refused.
    if (tr.newDoc.toString() !== expected || tr.newSelection.main.head !== end + 1) return true;
    view.dispatch(tr);
    if (view.state.doc.toString() !== expected) return true;
  }
  focusEditorIfNeeded(view);
  return true;
}

/** Shared click fallback for the page's outer padding and a pointer
 * gesture that ends without dragging. Preserve the existing bottom
 * line creation and coordinate mapping contract. */
export function focusEditorAtPoint(view: EditorView, clientX: number, clientY: number): void {
  // Passive read-only previews do not own caret placement. Selectable
  // read-only roots may dismiss a range but never append a bottom line.
  if (view.state.readOnly && view.state.field(semanticBlockMode, false) === undefined) return;
  if (!view.state.readOnly && focusEditorBottom(view, clientY)) return;
  const state = view.state;
  const pos = view.posAtCoords({ x: clientX, y: clientY }, false);
  // Inexact geometry can resolve to either boundary of concealed media
  // (or a hidden table/fold). Keep the existing selection if the target
  // cannot safely admit a caret; do not park an intermediate position.
  if (!Number.isInteger(pos) || pos < 0 || pos > state.doc.length ||
      !ensureSyntaxTree(state, state.doc.length, 100) ||
      !safeTextPosition(state, pos) || intersectsSemanticFold(state, pos, pos)) return;
  const tr = state.update({
    selection: EditorSelection.cursor(pos),
    userEvent: inSemanticBlockMode(state) ? 'select.semanticBlock.exit' : state.readOnly ? 'select.pointer' : undefined,
    scrollIntoView: false,
  });
  // Respect existing selection filters, including their token snapping.
  // Validate the final admitted position too, before the only dispatch.
  const selection = tr.state.selection;
  if (tr.docChanged || selection.ranges.length !== 1 || !selection.main.empty ||
      inSemanticBlockMode(tr.state) || !safeTextPosition(tr.state, selection.main.head) ||
      intersectsSemanticFold(tr.state, selection.main.head, selection.main.head)) return;
  view.dispatch(tr);
  focusEditorIfNeeded(view);
}

/** Inside-editor padding uses the same command as Page's outer padding.
 * Only bare root surfaces are eligible; cells, widgets, controls and
 * ordinary line clicks keep their own pointer handling. */
export const editorBottomClick = ViewPlugin.fromClass(class {
  constructor(readonly view: EditorView) {
    view.dom.addEventListener('mousedown', this.onMouseDown, true);
  }

  private onMouseDown = (event: MouseEvent): void => {
    const view = this.view;
    if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey ||
        event.altKey || event.defaultPrevented ||
        (event.target !== view.dom && event.target !== view.scrollDOM && event.target !== view.contentDOM)) return;
    if (focusEditorBottom(view, event.clientY)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  destroy(): void {
    this.view.dom.removeEventListener('mousedown', this.onMouseDown, true);
  }
});
