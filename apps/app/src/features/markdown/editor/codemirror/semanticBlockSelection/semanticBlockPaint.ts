import { syntaxTree } from '@codemirror/language';
import { EditorView, layer, RectangleMarker } from '@codemirror/view';
import type { EditorState, Extension } from '@codemirror/state';
import { docRelativeBase } from '../editorGeometry';
import { readBlockRange, rootBlockRangeElements } from '../blockRangeSelection';
import { semanticPaintSurfaces, semanticSurfaceBounds } from './semanticBlockGeometry';
import { isReplacementBlockKind } from '../blockOwnership/sourceBlockPartition';
import { inSemanticBlockMode, semanticBlockMode } from './semanticBlockMode';
import type { SelectionProjection } from './semanticBlockRanges';
import './semanticBlockPaint.css';

/** Semantic intent owns the paint for its entire lifetime. Encountering
 * an embedded widget must never switch the other selected units back
 * to CodeMirror's ordinary continuous range highlight. */
export function canPaintSemanticBlocks(state: EditorState): boolean {
  return inSemanticBlockMode(state);
}

function markers(view: EditorView, projection: SelectionProjection, wholeFolds: boolean): RectangleMarker[] {
  if (!canPaintSemanticBlocks(view.state)) return [];
  const surfaces = semanticPaintSurfaces(view.state, projection, wholeFolds);
  const content = view.contentDOM.getBoundingClientRect();
  const base = docRelativeBase(view);
  const result: RectangleMarker[] = [];
  const widgets = rootBlockRangeElements(view).map(element => ({ element, ...readBlockRange(element) }));
  for (const surface of surfaces) {
    const { first, last } = surface;
    const from = first.from, to = last.to;
    // Existing root widget tint remains the sole painter for media and tables.
    if (!view.visibleRanges.some(range => from === to
      ? range.from <= from && range.to >= to
      : range.from < to && range.to > from)) continue;
    if (first === last && isReplacementBlockKind(first.kind) && widgets.some(widget =>
      widget.from < to && widget.to > from)) continue;
    const { top, bottom } = semanticSurfaceBounds(view, surface);
    if (bottom <= top || content.width <= 0) continue;
    // A selected containing unit (e.g. a genuine nested list item)
    // can include rendered media. Existing widgets paint their own tint.
    // Exclude their measured full-width vertical bands from the root
    // background, rather than stack tints or fall back to native paint.
    const excluded = widgets.filter(widget =>
      widget.from >= from && widget.to <= to && widget.from < widget.to
    ).map(({ element }) => {
      const rect = element.getBoundingClientRect();
      return { top: Math.max(top, rect.top - base.top),
        bottom: Math.min(bottom, rect.bottom - base.top) };
    }).filter(rect => rect.bottom > rect.top).sort((a, b) => a.top - b.top);
    let cursor = top;
    const paint = (from: number, to: number) => {
      if (to > from) result.push(new RectangleMarker('cm-semantic-block-bg',
        content.left - base.left, from, content.width, to - from));
    };
    for (const rect of excluded) {
      paint(cursor, rect.top);
      cursor = Math.max(cursor, rect.bottom);
    }
    paint(cursor, bottom);
  }
  return result;
}

export function semanticBlockPaint(projection: SelectionProjection = 'hierarchical', wholeFolds = false): Extension {
  return [
    EditorView.editorAttributes.compute([semanticBlockMode, 'selection', 'doc'], state => ({
      'data-semantic-block-paint': canPaintSemanticBlocks(state) ? 'semantic' : 'native',
    })),
    layer({
      above: false,
      class: 'cm-semantic-block-layer',
      markers: view => markers(view, projection, wholeFolds),
      update(update) {
        return update.selectionSet || update.docChanged || update.viewportChanged || update.geometryChanged ||
          (inSemanticBlockMode(update.state) && update.transactions.length > 0) ||
          update.startState.field(semanticBlockMode, false) !== update.state.field(semanticBlockMode, false) ||
          syntaxTree(update.startState) !== syntaxTree(update.state);
      },
    }),
  ];
}
