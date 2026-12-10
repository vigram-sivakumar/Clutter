import { syntaxTree } from '@codemirror/language';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { pendingMediaSource } from '../blockRangeSelection';
import { refreshInlinePresentation } from '../highlight/refreshEditorPresentation';
import { getImageUiState, imageUiStateField } from '../image/imageUiState';

/** Shared invalidation for the existing image/embed projection owners.
 * Selection tint is painted by blockRangeSelection; selecting an at-rest
 * occurrence does not change its rendered representation. Do not publish
 * a fresh replacement set (or rebuild nested extension arrays) for that.
 * External presentation facts have the existing explicit refresh effect.
 * Keep all real source, viewport, parse, mode and UI transitions.
 */
export function mediaDecorationInvalidation(update: ViewUpdate): string | null {
  if (update.docChanged) return 'document';
  if (update.viewportChanged) return 'viewport';
  if (update.startState.readOnly !== update.state.readOnly ||
      update.startState.facet(EditorView.editable) !== update.state.facet(EditorView.editable)) return 'mode';
  if (update.transactions.some(tr => tr.effects.some(effect => effect.is(refreshInlinePresentation)))) return 'refresh';
  const ui = update.state.field(imageUiStateField);
  if (update.startState.field(imageUiStateField) !== ui) return 'media-ui';
  if (syntaxTree(update.startState) !== syntaxTree(update.state)) return 'parse';
  if (!update.selectionSet || update.state.readOnly ||
      update.startState.selection.eq(update.state.selection)) return null;

  // Only pending-first-leave can depend on selection without changing
  // the UI field. E.g. leaving an empty destination deliberately retains
  // its pending entry. Use the renderer's actual parsed span and
  // admission query, not the (possibly mapped) stored range length.
  let pending = false;
  ui.between(0, update.state.doc.length, (_from, _to, value) => {
    if (value.state.pendingFirstLeave && !value.state.revealed) pending = true;
  });
  if (!pending) return null;
  let changed = false;
  for (const { from, to } of update.view.visibleRanges) {
    syntaxTree(update.state).iterate({ from, to, enter(node) {
      if (changed) return false;
      if (node.name !== 'Image' && node.name !== 'Embed') return;
      const state = getImageUiState(update.state, node.from, node.to);
      if (pendingMediaSource(update.startState, node, state) !== pendingMediaSource(update.state, node, state)) changed = true;
      return false;
    } });
    if (changed) return 'pending-engagement';
  }
  return null;
}
