import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from '@codemirror/view';

/**
 * Paints the parser-owned CodeText of an indented CodeBlock with the existing inline-code content class.
 * Structural indentation and container markers stay outside the mark; no fence controls or document changes.
 */
const INDENTED_CODE_TEXT = Decoration.mark({ class: 'tok-code' });

function buildIndentedCodeLineDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let lastFrom = -1;

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'CodeBlock') {
          return;
        }
        for (const text of node.node.getChildren('CodeText')) {
          // CodeText owns the literal content, not the four structural columns.
          const end = view.state.doc.lineAt(text.from).to;
          const to = Math.min(text.to, end);
          if (text.from > lastFrom && text.from < to) {
            builder.add(text.from, to, INDENTED_CODE_TEXT);
            lastFrom = text.from;
          }
        }
        return false;
      },
    });
  }

  return builder.finish();
}

interface IndentedCodeLinePlugin extends PluginValue {
  decorations: DecorationSet;
}

export function indentedCodeLineDecoration(): Extension {
  return ViewPlugin.fromClass<IndentedCodeLinePlugin>(
    class implements IndentedCodeLinePlugin {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildIndentedCodeLineDecorations(view);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
          this.decorations = buildIndentedCodeLineDecorations(update.view);
        }
      }
    },
    { decorations: (p) => p.decorations }
  );
}
