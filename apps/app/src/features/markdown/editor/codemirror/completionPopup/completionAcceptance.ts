import { acceptCompletion, completionStatus } from '@codemirror/autocomplete';
import { Prec, type Extension } from '@codemirror/state';
import { keymap, type EditorView } from '@codemirror/view';
import { currentCompletions, closeCompletion } from '@codemirror/autocomplete';
import { isNoticeOnly } from './completionNotice';

// Command-local intent only. CM6 still owns selection, the result range,
// timing guard and application. Its apply callback is synchronous; this
// context never survives the key command or becomes another editor state.
const tabAcceptance = new WeakSet<EditorView>();

export function isTabCompletion(view: EditorView): boolean {
  return tabAcceptance.has(view);
}

export function completionTabKeymap(): Extension {
  return Prec.highest(keymap.of([{
    key: 'Tab',
    run(view) {
      if (view.composing || view.state.readOnly || completionStatus(view.state) !== 'active') return false;
      if (isNoticeOnly(currentCompletions(view.state))) {
        closeCompletion(view);
        return false;
      }
      tabAcceptance.add(view);
      try {
        acceptCompletion(view);
      } finally {
        tabAcceptance.delete(view);
      }
      // CM6 can decline during the popup's interaction delay. A visible
      // popup still owns Tab then: never indent or leave the table cell.
      return true;
    },
  }]));
}
