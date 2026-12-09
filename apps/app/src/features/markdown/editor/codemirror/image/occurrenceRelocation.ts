import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { imageUiStateField, type ImageUiRelocation } from './imageUiState';

/** Read existing occurrence-local state in a moving source span.
 * Resolve actual parsed media rather than trusting a stored range's
 * end (the UI field may retain a zero-width entry after source exit).
 * The movement planner supplies the exact new start of the span.
 */
export function captureImageUiRelocations(state: EditorState,
  span: { readonly from: number; readonly to: number }, newFrom: number): ImageUiRelocation[] {
  const field = state.field(imageUiStateField, false);
  if (!field) return [];
  const result: ImageUiRelocation[] = [];
  field.between(span.from, span.to, (from, _to, value) => {
    if (from < span.from || from >= span.to) return;
    for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1); node; node = node.parent) {
      if (node.from !== from || (node.name !== 'Image' && node.name !== 'Embed')) continue;
      if (node.to > span.to) return;
      const shift = newFrom - span.from;
      result.push({
        before: { from, to: node.to },
        after: { from: from + shift, to: node.to + shift },
        kind: node.name, source: state.sliceDoc(from, node.to), state: value.state,
      });
      return;
    }
  });
  return result;
}
