import { EditorSelection } from '@codemirror/state';
import type { Extension, StateCommand } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { planSelectedParagraphFormatting } from './semanticParagraphFormatting';
import { deletesProtectedCompletionMetadata } from '../block-ownership/sourceLineBoundaries';

/**
 * Cmd/Ctrl-B/-I/-E — wraps the selection in the corresponding Markdown
 * marker pair (`**`/`*`/`` ` ``), or unwraps it if the selection is already
 * exactly flanked by that marker (toggle, matching Obsidian's own
 * behavior). With an empty selection, inserts an empty marker pair and
 * places the cursor between them, ready to type.
 *
 * Deliberately just a text transform: the resulting Markdown is picked up
 * by the existing `emphasisMarkerDecoration`/`inlineCodeMarkerDecoration`
 * Live Preview decorations exactly like manually-typed `**bold**` would be
 * — no new rendering path, no awareness of engagement/decoration state
 * needed here.
 */
export function toggleWrap(marker: string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return true;
    if (inSemanticBlockMode(state)) {
      const tr = planSelectedParagraphFormatting(state, marker);
      if (tr) dispatch(tr);
      return true; // never fall back to wrapping a structural selection
    }
    const changes = state.changeByRange((range) => {
      const { from, to } = range;

      if (from !== to) {
        const before = state.sliceDoc(Math.max(0, from - marker.length), from);
        const after = state.sliceDoc(to, Math.min(state.doc.length, to + marker.length));
        if (before === marker && after === marker) {
          return {
            changes: [
              { from: from - marker.length, to: from },
              { from: to, to: to + marker.length },
            ],
            range: EditorSelection.range(from - marker.length, to - marker.length),
          };
        }
      }

      return {
        changes: [
          { from, insert: marker },
          { from: to, insert: marker },
        ],
        range:
          from === to
            ? EditorSelection.cursor(from + marker.length)
            : EditorSelection.range(from + marker.length, to + marker.length),
      };
    });

    const tr = state.update(changes, { scrollIntoView: true, userEvent: 'input.format' });
    // A visible text-format command must not split or reinterpret a
    // permanently concealed completion token. Reuse the existing
    // occurrence proof; ordinary formatting remains native range-based.
    if (tr.docChanged && !deletesProtectedCompletionMetadata(state, tr.changes, tr.state)) dispatch(tr);
    return true;
  };
}

export function formatShortcutsKeymap(): Extension {
  return keymap.of([
    { key: 'Mod-b', run: view => view.composing || toggleWrap('**')(view) },
    { key: 'Mod-i', run: view => view.composing || toggleWrap('*')(view) },
    { key: 'Mod-e', run: view => view.composing || toggleWrap('`')(view) },
  ]);
}
