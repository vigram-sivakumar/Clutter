import { syntaxTree } from '@codemirror/language';
import { EditorView, layer, RectangleMarker } from '@codemirror/view';
import type { EditorState, Extension } from '@codemirror/state';
import { docRelativeBase, textBlock } from '../fencedCode/fencedCodeBlockGeometry';
import { inSemanticBlockMode, semanticBlockMode } from './semanticBlockMode';
import { selectedSemanticBlocks } from './semanticBlockRanges';
import './semanticBlockPaint.css';

const WIDGET_KINDS = new Set(['Table', 'Embed', 'Image']);

/** Mixed inline media may break a paragraph's geometry into independent
 * surfaces. Even a standalone source unit may currently be in explicit
 * raw-source mode. Until widget geometry and paint handoff are proven,
 * keep the normal root selection paint for ranges containing media/tables. */
export function canPaintSemanticBlocks(state: EditorState): boolean {
  if (!inSemanticBlockMode(state)) return false;
  const blocks = selectedSemanticBlocks(state);
  if (!blocks) return false;
  for (const block of blocks) {
    if (WIDGET_KINDS.has(block.kind)) return false;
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
  for (const block of blocks) {
    // Existing root widget tint remains the sole painter for media and tables.
    if (WIDGET_KINDS.has(block.kind) ||
        !view.visibleRanges.some(range => range.from < block.to && range.to > block.from)) continue;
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
          update.startState.field(semanticBlockMode, false) !== update.state.field(semanticBlockMode, false) ||
          syntaxTree(update.startState) !== syntaxTree(update.state);
      },
    }),
  ];
}
