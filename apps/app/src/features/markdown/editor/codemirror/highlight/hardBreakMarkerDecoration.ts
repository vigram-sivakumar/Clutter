import { syntaxTree } from '@codemirror/language';
import type { Extension, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { hardBreakBackslashEndingLine } from '../enter/hardBreakEditingContext';
import { keepBackslashLast } from '../enter/hardBreakEditingCommands';

export { hardBreakBackslashEndingLine, isPendingBreak, pendingBreakLineNumber } from '../enter/hardBreakEditingContext';
export { deleteAroundHardBreakBackward, deleteAroundHardBreakForward } from '../enter/hardBreakEditingCommands';

/**
 * The backslash of a Markdown hard break (`text\` + newline) is syntax, not
 * content: it is collapsed (`Decoration.replace({})`, the same way ordinary hidden marks are) so the user
 * sees only a line break. The character stays in the document — it is what keeps the two lines one
 * paragraph when saved — and the tree decides which backslashes count (`HardBreak` nodes only: one at
 * the end of a block, escaped, or in a code span is real text and stays visible). The two-space break
 * has nothing visible to hide. Always hidden, not revealed by the caret: the break is a line break to
 * the user, never a character to edit.
 *
 * Registered in `atomicRanges` so Arrow keys step over it in one press; Backspace/Delete are the two
 * editing commands, because a generic delete would otherwise remove the invisible character and appear to
 * do nothing.
 */

function buildDecorations(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const seen = new Set<number>();

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'HardBreak' || seen.has(node.from)) {
          return;
        }
        seen.add(node.from);
        const line = view.state.doc.lineAt(node.from);
        const hidden = hardBreakBackslashEndingLine(view.state, line.from, line.to);
        if (hidden && hidden.from === node.from) {
          ranges.push(Decoration.replace({}).range(hidden.from, hidden.to));
        }
      },
    });
  }

  // The pending break (see isPendingBreak) has no HardBreak node to find: look at the caret's line.
  const head = view.state.selection.main.head;
  const caretLine = view.state.doc.lineAt(head);
  if (caretLine.number > 1) {
    const prev = view.state.doc.line(caretLine.number - 1);
    const hidden = hardBreakBackslashEndingLine(view.state, prev.from, prev.to);
    if (hidden && !seen.has(hidden.from)) {
      ranges.push(Decoration.replace({}).range(hidden.from, hidden.to));
    }
  }

  return Decoration.set(ranges, true);
}

export function hardBreakMarkerDecoration(): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged || update.selectionSet || syntaxTree(update.state) !== syntaxTree(update.startState)) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    {
      decorations: (value) => value.decorations,
      provide: (self) =>
        EditorView.atomicRanges.of((view) => view.plugin(self)?.decorations ?? Decoration.none),
    }
  );

  return [plugin, keepBackslashLast];
}
