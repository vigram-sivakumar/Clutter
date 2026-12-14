/** TEMPORARY, development-only experiment. Do not register in the document
 * rendering factory until native caret/geometry and the semantic contract
 * have been proved. Reuse the existing table break recognizer; this is
 * not a new parser, transport or persistent document projection. */
import { completionStatus } from '@codemirror/autocomplete';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorSelection, Prec, StateField, type EditorState } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, type DecorationSet } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { tableCellBreakRanges } from '@features/markdown/render/inlineSpan';
import { inSemanticBlockMode } from '@features/markdown/editor/codemirror/semanticBlockSelection/semanticBlockMode';
import { embedObjectSelectionField } from '@features/markdown/editor/codemirror/embed/embedObjectSelection';

const protectedNodes = new Set(['Table', 'TableCell', 'FencedCode', 'CodeBlock',
  'InlineCode', 'Link', 'Image', 'Autolink', 'HTMLBlock', 'WikiLink', 'Embed',
  'HeaderMark', 'ListMark', 'TaskMarker', 'QuoteMark']);

function proseContext(node: SyntaxNode | null): boolean {
  let prose = false;
  for (let current = node; current; current = current.parent) {
    if (protectedNodes.has(current.name) || /^(ATX|Setext)Heading/.test(current.name)) return false;
    if (current.name === 'Paragraph' || current.name === 'Task') prose = true;
  }
  return prose;
}

/** Probe only existing parsed inline tags in editable prose containers.
 * A root HTMLBlock (including break-only lines) is intentionally not
 * reinterpreted. Table projection and all protected contexts stay intact. */
export function probeBreakRanges(state: EditorState) {
  const tree = syntaxTree(state);
  const source = state.doc.toString();
  return tableCellBreakRanges(tree.topNode, source).filter(range =>
    proseContext(tree.resolveInner(range.from, 1)));
}

class ProbeBreak extends WidgetType {
  override get lineBreaks() { return 1; }
  toDOM(view: EditorView): HTMLElement {
    return view.dom.ownerDocument.createElement('br');
  }
}

function decorations(state: EditorState): DecorationSet {
  return Decoration.set(probeBreakRanges(state).map(range =>
    Decoration.replace({ widget: new ProbeBreak() }).range(range.from, range.to)), true);
}

// Supply line-breaking decorations directly, not through a viewport plugin
// that would change geometry after measurement.
const breaks = StateField.define<DecorationSet>({
  create: decorations,
  update: (value, tr) => tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state)
    ? decorations(tr.state) : value,
  provide: field => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of(view => view.state.field(field)),
  ],
});

export function insertProbeBreak(view: EditorView): boolean {
  const { state } = view;
  const { main, ranges } = state.selection;
  if (view.composing || state.readOnly || inSemanticBlockMode(state) ||
      state.field(embedObjectSelectionField, false) || completionStatus(state) !== null ||
      ranges.length !== 1 || !main.empty) return false;
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return true;
  const line = state.doc.lineAt(main.head);
  const side = main.head === line.from ? 1 : -1;
  if (!proseContext(syntaxTree(state).resolveInner(main.head, side))) return false;

  const insert = '<br>';
  const tr = state.update({
    changes: { from: main.head, insert },
    selection: EditorSelection.cursor(main.head + insert.length, 1),
    userEvent: 'input.type.lineBreak',
    scrollIntoView: true,
  });
  // Never knowingly insert visible HTML text in the experiment. This
  // also exposes source contexts that need a later grammar decision.
  if (!ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      !probeBreakRanges(tr.state).some(r => r.from === main.head && r.to === main.head + insert.length)) return true;
  view.dispatch(tr);
  return true;
}

export const inlineBreakProbe = [
  breaks,
  Prec.highest(keymap.of([{ key: 'Shift-Enter', run: insertProbeBreak }])),
];
