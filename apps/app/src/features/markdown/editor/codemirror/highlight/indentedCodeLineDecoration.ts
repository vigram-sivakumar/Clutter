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

// Temporary development-only investigation. Read-only, removed after diagnosis.
function reportIndentedCodeUpdate(update: ViewUpdate, decorations: DecorationSet, rebuilt: boolean): void {
  if (!import.meta.env.DEV || import.meta.env.MODE === 'test' || (!update.docChanged && !rebuilt)) return;
  const view = update.view;
  const state = update.state;
  const ranges: { from: number; to: number; text: string }[] = [];
  decorations.between(0, state.doc.length, (from, to) => {
    ranges.push({ from, to, text: state.doc.sliceString(from, to) });
  });
  const snapshot = {
    events: update.transactions.map(tr => ({
      indent: tr.isUserEvent('input.indent'),
      dedent: tr.isUserEvent('delete.dedent'),
      changed: tr.docChanged,
    })),
    before: update.startState.doc.toString(),
    after: state.doc.toString(),
    treeBefore: syntaxTree(update.startState).toString(),
    treeAfter: syntaxTree(state).toString(),
    treeChanged: syntaxTree(update.startState) !== syntaxTree(state),
    rebuilt,
    ranges,
  };
  // ViewPlugin.update runs before CM6 reconciles the DOM. Observe the result
  // after the update, without requesting a redraw or dispatching a transaction.
  queueMicrotask(() => {
    const current = view.state === state;
    const dom = current ? Array.from(view.contentDOM.querySelectorAll('.cm-line'), line => ({
      text: line.textContent,
      code: Array.from(line.querySelectorAll('.tok-code'), span => span.textContent),
    })) : null;
    console.info('[indented-code-diagnostic]', JSON.stringify({ ...snapshot, current, dom }));
  });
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
        const rebuilt = update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state);
        if (rebuilt) {
          this.decorations = buildIndentedCodeLineDecorations(update.view);
        }
        reportIndentedCodeUpdate(update, this.decorations, rebuilt);
      }
    },
    { decorations: (p) => p.decorations }
  );
}
