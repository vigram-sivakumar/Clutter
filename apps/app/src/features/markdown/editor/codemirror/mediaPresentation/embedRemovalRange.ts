import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { inSemanticBlockMode, semanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { planDirectRootRemoval } from '../semanticBlockSelection/semanticDeletionLanding';
import { commitTargetedBlockRemoval } from '../semanticBlockSelection/targetedBlockRemoval';
import { findMediaNodeEndingAt } from './mediaPresentationUpdate';
import { dispatchEditorTransaction } from '../editorTransactionAdmission';

export interface MediaSourceRange {
  readonly from: number;
  readonly to: number;
}

/** A destructive object command must prove its exact current source span.
 * Refuse stale, partial, non-media, multiline or unparsed ranges; a position
 * on a line alone never authorises deletion. Use the active grammar, not a
 * second recognizer, and fail closed if its tree cannot reach the range. */
export function isExactMediaSourceRange(state: EditorState, range: MediaSourceRange): boolean {
  const { from, to } = range;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from ||
      to > state.doc.length || to > state.doc.lineAt(from).to) return false;
  const tree = ensureSyntaxTree(state, to, 100);
  if (!tree) return false;
  let valid = false;
  tree.iterate({
    from, to,
    enter(node) {
      if ((node.name === 'Image' || node.name === 'Embed') &&
          node.from === from && node.to === to) {
        valid = true;
        return false;
      }
    },
  });
  return valid;
}

/** Exact, ordered occurrence membership; shared by selection admission
 * and destructive planning. An aggregate span is never itself proof. */
export function exactMediaSelectionMembers(
  state: EditorState,
  selection: MediaSourceRange & { readonly members?: readonly MediaSourceRange[] },
): readonly MediaSourceRange[] | null {
  const members = selection.members ?? [selection];
  if (!members.length || members[0]!.from !== selection.from ||
      members[members.length - 1]!.to !== selection.to ||
      members.some((member, index) => !isExactMediaSourceRange(state, member) ||
        (index > 0 && members[index - 1]!.to > member.from))) return null;
  return members;
}

/** Validate an ordered exact-object selection and preserve its deletion
 * policy: whitespace-only gaps are removed together, but intervening
 * content must never be consumed. No selection state is stored here. */
export function exactMediaDeletionRanges(
  state: EditorState,
  selection: MediaSourceRange & { readonly members?: readonly MediaSourceRange[] },
): readonly MediaSourceRange[] | null {
  const members = exactMediaSelectionMembers(state, selection);
  if (!members) return null;
  return members.some((member, index) => index > 0 &&
    /\S/.test(state.sliceDoc(members[index - 1]!.to, member.from)))
    ? members.map(({ from, to }) => ({ from, to }))
    : [{ from: selection.from, to: selection.to }];
}

/** Menu Remove preserves the approved standalone whitespace cleanup,
 * but only if the validated occurrence owns its entire source line.
 * Mixed lines lose exactly the syntax span, never neighbouring prose,
 * list markers, links, other images, or formatting. */
export function computeEmbedRemovalRange(state: EditorState, source: MediaSourceRange): MediaSourceRange | null {
  if (state.readOnly || !isExactMediaSourceRange(state, source)) return null;
  const nodeFrom = source.from;
  const embedLine = state.doc.lineAt(nodeFrom);
  if (!/^[ \t]*$/.test(state.sliceDoc(embedLine.from, source.from)) ||
      !/^[ \t]*$/.test(state.sliceDoc(source.to, embedLine.to))) return source;
  const isFirstLine = embedLine.number === 1;
  const isLastLine = embedLine.number === state.doc.lines;

  if (isFirstLine && isLastLine) {
    return { from: 0, to: state.doc.length };
  }

  if (isLastLine) {
    // Trim backward through every consecutive blank line immediately
    // before the embed, then one more character to consume the newline
    // connecting that run to whatever real content precedes it (skipped
    // only if that would go negative, i.e. the run reaches the very start
    // of the document).
    let from = embedLine.from;
    for (let n = embedLine.number - 1; n >= 1; n--) {
      const line = state.doc.line(n);
      if (line.length !== 0) {
        break;
      }
      from = line.from;
    }
    if (from > 0) {
      from -= 1;
    }
    return { from, to: embedLine.to };
  }

  if (isFirstLine) {
    // Symmetric: trim forward through every consecutive blank line
    // immediately after the embed, plus the newline connecting that run
    // to whatever real content follows it.
    let to = embedLine.to;
    for (let n = embedLine.number + 1; n <= state.doc.lines; n++) {
      const line = state.doc.line(n);
      if (line.length !== 0) {
        break;
      }
      to = line.to;
    }
    if (to < state.doc.length) {
      to += 1;
    }
    return { from: 0, to };
  }

  const prevLine = state.doc.line(embedLine.number - 1);
  if (prevLine.length === 0) {
    return { from: prevLine.from, to: lineEndInclusive(state, embedLine) };
  }

  const nextLine = state.doc.line(embedLine.number + 1);
  if (nextLine.length === 0) {
    return { from: embedLine.from, to: lineEndInclusive(state, nextLine) };
  }

  return { from: embedLine.from, to: lineEndInclusive(state, embedLine) };
}

/** A line's own end position, extended by one to also consume its trailing `\n` when it isn't the document's last line. */
function lineEndInclusive(state: EditorState, line: { number: number; to: number }): number {
  return line.number < state.doc.lines ? line.to + 1 : line.to;
}

/** The common Remove action: one document edit, never a source-file operation. */
export function removeEmbed(view: EditorView, source: MediaSourceRange): void {
  const state = view.state;
  if (state.readOnly || !isExactMediaSourceRange(state, source)) return;
  if (inSemanticBlockMode(state)) {
    const node = findMediaNodeEndingAt(state, source.to);
    if (node?.from !== source.from) return;
    commitTargetedBlockRemoval(view, { ...source, source: state.sliceDoc(source.from, source.to) }, node.kind);
    return; // a refused canonical removal never falls back to legacy cleanup
  }
  const range = computeEmbedRemovalRange(state, source);
  if (!range) return;
  if (state.field(semanticBlockMode, false) !== undefined) {
    const tr = planDirectRootRemoval(state, state.changes({ ...range, insert: '' }));
    if (tr) dispatchEditorTransaction(view, tr);
    return;
  }
  view.dispatch({ changes: { ...range, insert: '' } });
}

/** Every menu and invalid-card action is anchored to its actual widget.
 * markBlockRange already keeps this source span current on DOM reuse.
 * Never act on a detached anchor or a nested editor's widget; do not fall
 * back to a captured offset that may now refer to another line. */
export function removeEmbedAtWidget(view: EditorView, anchor: HTMLElement | null): void {
  const widget = anchor?.closest<HTMLElement>('[data-block-range-from][data-block-range-to]');
  if (!widget || !view.contentDOM.contains(widget) || widget.closest('.cm-editor') !== view.dom) return;
  removeEmbed(view, { from: Number(widget.dataset.blockRangeFrom), to: Number(widget.dataset.blockRangeTo) });
}
