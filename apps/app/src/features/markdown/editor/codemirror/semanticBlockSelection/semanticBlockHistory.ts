import { invertedEffects } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { StateEffect, type EditorSelection } from '@codemirror/state';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { restoredSelectionTransition, semanticCreationSource } from '../table-engine/tableSelectionHistory';
import { applySemanticSelection, inSemanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { selectionForAtomicSources, selectedSemanticBlocks } from './semanticBlockRanges';

/** Exact selection intent on either side of an isolated paste history
 * event. Do not guess a mapped source after external history rebasing. */
export const semanticPasteSelectionTransition = StateEffect.define<{
  readonly before: EditorSelection | null;
  readonly after: EditorSelection | null;
}>({ map: (value, changes) => changes.empty ? value : undefined });

/**
 * Root-owned semantic history. CodeMirror remains the only document
 * history; effects record intent, never a second active selection.
 *
 * History replay bypasses transaction filters and can restore the caret
 * that was present when undo was invoked rather than the original
 * post-creation block range. Resolve the recorded creation address against
 * the current root syntax tree and re-admit the canonical range through
 * the same selection command as pointer and keyboard entry.
 *
 * The table controller only clears its grid intent for a semantic replay.
 * This listener needs no table widget, cell editor, or viewport DOM.
 */
export const semanticBlockHistory = [
  invertedEffects.of(tr => {
    const transition = tr.effects.find(effect => effect.is(semanticPasteSelectionTransition));
    if (transition?.is(semanticPasteSelectionTransition)) {
      return [setSemanticBlockMode.of(transition.value.before !== null),
        semanticPasteSelectionTransition.of({ before: transition.value.after, after: transition.value.before })];
    }
    return tr.docChanged && (inSemanticBlockMode(tr.startState) ||
      tr.effects.some(effect => effect.is(setSemanticBlockMode)))
      ? [setSemanticBlockMode.of(inSemanticBlockMode(tr.startState))] : [];
  }),
  EditorView.updateListener.of(update => {
    const tr = update.transactions[update.transactions.length - 1];
    if (!tr || update.view.state !== update.state || update.state.readOnly || update.view.composing) return;
    if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
      const paste = tr.effects.find(effect => effect.is(semanticPasteSelectionTransition));
      if (paste?.is(semanticPasteSelectionTransition)) {
        const selection = paste.value.after;
        if (selection && selection.ranges.every(range => range.to <= update.state.doc.length) &&
            ensureSyntaxTree(update.state, update.state.doc.length, 100) &&
            selectedSemanticBlocks(update.state, selection)) {
          if (!inSemanticBlockMode(update.state) || !update.state.selection.eq(selection)) {
            applySemanticSelection(update.view, selection, 'preserve', false);
          }
        }
        return;
      }
    }
    const from = semanticCreationSource(restoredSelectionTransition(tr));
    if (from === undefined || from < 0 || from >= update.state.doc.length) return;
    if (!ensureSyntaxTree(update.state, update.state.doc.length, 100)) return;
    const source = tableAtCaret(update.state, from);
    // A mapped bookmark cannot select a neighbour or a containing unit.
    if (!source || source.from !== from) return;
    const selection = selectionForAtomicSources(update.state, [source]);
    if (!selection) return; // protected or ambiguous source: no grid fallback
    const view = update.view;
    view.focus();
    if (!inSemanticBlockMode(view.state) || !view.state.selection.eq(selection)) {
      applySemanticSelection(view, selection, 'preserve', false);
    }
  }),
];
