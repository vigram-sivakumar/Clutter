import { syntaxTree } from '@codemirror/language';
import { EditorView, layer, RectangleMarker } from '@codemirror/view';
import type { EditorState, Extension } from '@codemirror/state';
import { docRelativeBase, textBlock } from '../fencedCode/fencedCodeBlockGeometry';
import { inSemanticBlockMode, semanticBlockMode } from './semanticBlockMode';
import { selectedSemanticBlocks } from './semanticBlockRanges';
import './semanticBlockPaint.css';

const WIDGET_KINDS = new Set(['Table', 'Embed', 'Image']);

/** Mixed inline media may break a paragraph's geometry into independent
 * surfaces. Keep native paint for mixed-line media; standalone atomic
 * units can use their existing widget tint or the measured raw-source
 * rectangle. Never stack two painters for the same rendered widget. */
export function canPaintSemanticBlocks(state: EditorState): boolean {
  if (!inSemanticBlockMode(state)) return false;
  const blocks = selectedSemanticBlocks(state);
  if (!blocks) return false;
  for (const block of blocks) {
    if (WIDGET_KINDS.has(block.kind)) continue;
    let mixed = false;
    syntaxTree(state).iterate({
      from: block.from, to: block.to,
      enter(node) {
        if (WIDGET_KINDS.has(node.name)) {
          mixed = true;
          return false;
        }
      },
    });
    if (mixed) return false;
  }
  return true;
}

function markers(view: EditorView): RectangleMarker[] {
  if (!canPaintSemanticBlocks(view.state)) return [];
  const blocks = selectedSemanticBlocks(view.state) ?? [];
  const content = view.contentDOM.getBoundingClientRect();
  const base = docRelativeBase(view);
  const result: RectangleMarker[] = [];
  const widgets = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('[data-block-range-from][data-block-range-to]'))
    .filter(element => element.closest('.cm-editor') === view.dom);
  for (const block of blocks) {
    // Existing root widget tint remains the sole painter for media and tables.
    if (!view.visibleRanges.some(range => range.from < block.to && range.to > block.from)) continue;
    if (WIDGET_KINDS.has(block.kind) && widgets.some(element =>
      Number(element.dataset.blockRangeFrom) < block.to &&
      Number(element.dataset.blockRangeTo) > block.from)) continue;
    const top = textBlock(view.lineBlockAt(block.from)).top;
    const bottom = textBlock(view.lineBlockAt(block.to - 1)).bottom;
    if (bottom <= top || content.width <= 0) continue;
    result.push(new RectangleMarker('cm-semantic-block-bg', content.left - base.left,
      top, content.width, bottom - top));
  }
  return result;
}

export function semanticBlockPaint(): Extension {
  return [
    EditorView.editorAttributes.compute([semanticBlockMode, 'selection', 'doc'], state => ({
      'data-semantic-block-paint': canPaintSemanticBlocks(state) ? 'semantic' : 'native',
    })),
    layer({
      above: false,
      class: 'cm-semantic-block-layer',
      markers,
      update(update) {
        return update.selectionSet || update.docChanged || update.viewportChanged ||
          (inSemanticBlockMode(update.state) && update.transactions.length > 0) ||
          update.startState.field(semanticBlockMode, false) !== update.state.field(semanticBlockMode, false) ||
          syntaxTree(update.startState) !== syntaxTree(update.state);
      },
    }),
  ];
}
