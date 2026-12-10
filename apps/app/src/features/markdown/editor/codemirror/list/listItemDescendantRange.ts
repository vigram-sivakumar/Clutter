import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { resolveLineIndentContext } from '../indent/markdownIndentContext';
import { ownedListEndLine } from '../blockOwnership/sourceLineBoundaries';
import { listItemMarker } from '../blockOwnership/listMarkerSource';

/**
 * Shared structural boundary for list editing. CommonMark lazy continuation
 * may extend a ListItem past its genuine descendants. Use the parsed node
 * as an upper bound and use the same protected endpoint as semantic
 * selection. This is an editing adapter, not a folding extension.
 */
function enclosingListItem(state: EditorState, linePos: number): SyntaxNode | null {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(linePos, 1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      return node;
    }
  }
  return null;
}

/** Genuine descendant range beyond the marker line, or null for a single-line item. */
export function computeListItemDescendantRange(state: EditorState, line: Line): { from: number; to: number } | null {
  const context = resolveLineIndentContext(state, line);
  if (context.kind !== 'list') {
    return null;
  }

  const node = enclosingListItem(state, context.markerFrom);
  const marker = node && listItemMarker(node);
  if (!node || !marker || state.doc.lineAt(marker.from).from !== line.from || node.to <= line.to) return null;
  const end = ownedListEndLine(state, node);
  return end > line.number ? { from: line.to, to: state.doc.line(end).to } : null;
}

