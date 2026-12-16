import type { EditorState, Line } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { taskContentBoundaryAfter } from '../block-ownership/listMarkerSource';
import type { SyntaxNode } from '@lezer/common';

import {
  findAtRestTokenAt,
  findTokenAt,
  type TokenNodeRange,
} from '../semantic-token/tokenEngagement';

export type TaskMarkerNodeRange = TokenNodeRange;

/** The one Task-specific fact the generic semantic-token mechanisms need: which Lezer node names count as a task checkbox marker. */
export const isTaskMarkerNode = (nodeName: string): boolean => nodeName === 'TaskMarker';

export function findTaskMarkerAt(state: EditorState, pos: number): TaskMarkerNodeRange | null {
  return findTokenAt(state, pos, isTaskMarkerNode);
}

/** Same as {@link findTaskMarkerAt}, but only returns a node that is currently at rest (not engaged). */
export function findAtRestTaskMarkerAt(
  state: EditorState,
  pos: number
): TaskMarkerNodeRange | null {
  return findAtRestTokenAt(state, pos, isTaskMarkerNode);
}

/**
 * `TaskMarker` is always exactly 3 characters — `[`, one state character,
 * `]` — confirmed directly against the installed `@lezer/markdown@1.7.2`'s
 * `TaskList` extension. Read leniently (`x` or `X`, matching
 * `TaskExtractor.ts`'s own `TASK_LINE_PATTERN`), so an existing `[X]` in a
 * vault is recognized as checked without ever being rewritten just because
 * it was read (docs/decisions/editor-decision-log.md's "lenient reader,
 * strict writer").
 */
export function isTaskMarkerChecked(raw: string): boolean {
  return raw[1]?.toLowerCase() === 'x';
}

/**
 * The `TaskMarker` child of a `ListItem`, if it has one — `ListItem`'s
 * `firstChild` is `ListMark`, and a task item's `ListMark.nextSibling` is
 * a `Task` node whose own `firstChild` is `TaskMarker` (confirmed against
 * the installed `@lezer/markdown@1.7.2` grammar, which registers
 * `TaskList` in `markdownGrammarExtensions.ts`: `ListItem[ListMark,
 * Task[TaskMarker, ...raw content...]]`, identical shape for bullet and
 * ordered markers alike). Returns `null` for every other `ListItem` shape
 * (plain paragraph content, or a malformed `[ ]`/`[x]` the parser never
 * recognized as `TaskMarker` at all).
 *
 * Moved here (2026-08-31, task visual-rendering slice) from its original
 * home in `enter/markdownEnterKeymap.ts` — this file is the designated
 * shared owner of "which node is a task's checkbox" facts
 * (`isTaskMarkerNode`/`findTaskMarkerAt`/`isTaskMarkerChecked` already
 * live here), and the new checkbox-decoration ViewPlugin needs the exact
 * same structural walk the Enter/Backspace commands already established,
 * not a second, independently-maintained copy of it — both call sites
 * import this one definition, logic unchanged.
 */
export function taskMarkerOfListItem(listItem: SyntaxNode, state: EditorState): SyntaxNode | null {
  const marker = listItem.firstChild;
  if (!marker || marker.name !== 'ListMark') {
    return null;
  }
  const taskNode = marker.nextSibling;
  if (!taskNode || taskNode.name !== 'Task') {
    return null;
  }
  const taskMarker = taskNode.firstChild;
  if (!taskMarker || !isTaskMarkerNode(taskMarker.name) || isChainedOnMarkerLine(listItem, marker, state)) {
    return null;
  }
  return taskMarker;
}

/** The actual task opening on this physical row, never a same-line
 * chained checkbox or an inherited parent's marker. */
export function taskMarkerOnLine(state: EditorState, line: Line): SyntaxNode | null {
  const tree = ensureSyntaxTree(state, line.to, 100);
  let marker: SyntaxNode | null = null;
  tree?.iterate({ from: line.from, to: line.to, enter(ref) {
    if (ref.name !== 'ListItem') return;
    const task = taskMarkerOfListItem(ref.node, state);
    if (task && state.doc.lineAt(task.from).from === line.from) marker = task;
  } });
  return marker;
}

/** Exact hidden completion occurrences on the task's own marker line.
 * The parser recognises the date shape globally; only a genuine task
 * owner authorises consuming it. Include its single preceding syntax
 * separator, never the task prefix or visible neighbouring text. */
export function taskCompletionRemovalRanges(state: EditorState, marker: SyntaxNode):
  { from: number; to: number; tokenFrom: number }[] {
  const line = state.doc.lineAt(marker.from);
  const start = taskContentBoundaryAfter(state, marker);
  const end = Math.min(line.to, marker.parent!.to);
  const ranges: { from: number; to: number; tokenFrom: number }[] = [];
  if (start >= end || !line.text.includes('@completed:')) return ranges;
  ensureSyntaxTree(state, end, 100)?.iterate({ from: start, to: end, enter(node) {
    if (node.name !== 'TaskCompletionMetadata' || node.from < start || node.to > end) return;
    const from = node.from > start && /[ \t]/.test(state.sliceDoc(node.from - 1, node.from))
      ? node.from - 1 : node.from;
    ranges.push({ from, to: node.to, tokenFrom: node.from });
  } });
  return ranges;
}

/** A retained task's trailing concealed suffix belongs after appended
 * visible text, just like a paired heading's closing delimiter. */
export function taskCompletionSuffixStart(state: EditorState, marker: SyntaxNode): number | undefined {
  const ranges = taskCompletionRemovalRanges(state, marker);
  let end = state.doc.lineAt(marker.from).to;
  let start: number | undefined;
  for (let i = ranges.length - 1; i >= 0; i--) {
    const range = ranges[i]!;
    if (!/^[ \t]*$/.test(state.sliceDoc(range.to, end))) break;
    start = range.from;
    end = range.from;
  }
  if (start === undefined) return undefined;
  const contentStart = taskContentBoundaryAfter(state, marker);
  return start - (/[ \t]*$/.exec(state.sliceDoc(contentStart, start))?.[0].length ?? 0);
}

/** Visible task end to physical line end for the existing boundary
 * Delete router. Do not route caret positions inside concealed dates. */
export function taskCompletionBoundaryAt(state: EditorState, pos: number): number | null {
  const line = state.doc.lineAt(pos);
  if (!line.text.includes('@completed:')) return null;
  const marker = taskMarkerOnLine(state, line);
  if (!marker) return null;
  const start = taskCompletionSuffixStart(state, marker);
  return start !== undefined && pos >= start && /^[ \t]*$/.test(state.sliceDoc(start, pos))
    ? line.to : null;
}

/**
 * Whether an enclosing `ListItem`'s own marker sits on this item's marker line, so this item's marker is not the
 * first on its physical line. `* - [ ] Buy groceries` parses as a bullet holding a nested task (CommonMark, and the
 * parser is global so that stays), but the editor treats everything after the first marker as literal text: the
 * list marker is drawn once (`listMarkerDecoration.ts`) and Enter continues the first marker
 * (`continueFirstSameLineListLevel`). A task on such a line is therefore not a task, with no checkbox and no task
 * editing. Only a same-line marker counts: `* Parent` / `  - [ ] Child` (a different line) is a real task.
 */
function isChainedOnMarkerLine(listItem: SyntaxNode, marker: SyntaxNode, state: EditorState): boolean {
  const lineFrom = state.doc.lineAt(marker.from).from;
  for (let ancestor = listItem.parent; ancestor; ancestor = ancestor.parent) {
    if (ancestor.name !== 'ListItem') {
      continue;
    }
    const outerMarker = ancestor.firstChild;
    if (outerMarker?.name === 'ListMark' && state.doc.lineAt(outerMarker.from).from === lineFrom) {
      return true;
    }
  }
  return false;
}

/**
 * The CSS class a completed task's rendered inline content composes onto
 * itself — the `cm-*` (editor/task state), not `tok-*` (Markdown syntax
 * identity), naming convention, matching `cm-task-checkbox`. Applied
 * solely by `taskCompletedContentDecoration.ts`'s own ancestor
 * `Decoration.mark` — see that file's own doc comment for why a second,
 * direct composition onto the widget family's own root elements (removed
 * 2026-09-13) was actively wrong, not merely redundant.
 */
export const TASK_COMPLETED_CLASS = 'cm-task-completed';
