import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';

/** Stable parser evidence only. Pending Shift+Enter is a presentation
 * concern and must never influence cached source ownership. */
export function parsedHardBreakLine(state: EditorState, node: { name: string; from: number; to: number }): number | null {
  if (node.name !== 'HardBreak') return null;
  const line = state.doc.lineAt(node.from);
  return line.number < state.doc.lines && node.to >= line.to ? line.number : null;
}

export function parsedHardBreakEndingLine(state: EditorState, line: Line): { from: number; to: number } | null {
  let result: { from: number; to: number } | null = null;
  syntaxTree(state).iterate({
    from: line.from, to: line.to,
    enter(node) {
      if (parsedHardBreakLine(state, node) === line.number) result = { from: node.from, to: node.to };
      return result === null;
    },
  });
  return result;
}
