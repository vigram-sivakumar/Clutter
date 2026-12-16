import type { EditorState, Line } from '@codemirror/state';

import { resolveLineIndentContext } from '../indent/markdownIndentContext';
import { ownedListSourceRange } from '../block-ownership/sourceLineBoundaries';
import { listItemAtMarker, listItemMarker } from '../block-ownership/listMarkerSource';

/**
 * Shared structural boundary for list editing. CommonMark lazy continuation
 * may extend a ListItem past its genuine descendants. Use the parsed node
 * as an upper bound and use the same protected endpoint as semantic
 * selection. This is an editing adapter, not a folding extension.
 */
/** Genuine descendant range beyond the marker line, or null for a single-line item. */
export function computeListItemDescendantRange(state: EditorState, line: Line): { from: number; to: number } | null {
  const context = resolveLineIndentContext(state, line);
  if (context.kind !== 'list') {
    return null;
  }

  const node = listItemAtMarker(state, context.markerFrom);
  const marker = node && listItemMarker(node);
  if (!node || !marker || state.doc.lineAt(marker.from).from !== line.from || node.to <= line.to) return null;
  const scope = ownedListSourceRange(state, node);
  return scope.to > line.to ? { from: line.to, to: scope.to } : null;
}

