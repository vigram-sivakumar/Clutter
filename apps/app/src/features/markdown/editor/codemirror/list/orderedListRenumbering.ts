import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

/** A marker digit rewrite in the provisional source coordinates. */
export interface RenumberEdit {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/** Read an actual ListMark, not marker-like prose. */
export function listItemLiteralNumber(
  state: EditorState,
  item: SyntaxNode
): { readonly marker: SyntaxNode; readonly digits: string; readonly literal: number } | null {
  if (item.name !== 'ListItem') return null;
  const marker = item.firstChild;
  if (!marker || marker.name !== 'ListMark') return null;
  const digitMatch = /^(\d+)(?=[.)])/.exec(state.doc.sliceString(marker.from, marker.to));
  if (!digitMatch) return null;
  const digits = digitMatch[1]!;
  return { marker, digits, literal: Number(digits) };
}
