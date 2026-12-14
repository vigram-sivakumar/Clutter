import { MARKDOWN_INDENT_COLUMNS, leadingIndentColumns } from '@shared/markdownIndentation';
import { isHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { listItemMarker } from '../blockOwnership/listMarkerSource';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';

/** Editing and display share the grammar's four-column unit. Source
 * offsets are not columns; a literal tab advances to the next stop.
 * Native CM6 commands retain their configured alignment arithmetic. */
export const INDENT_STEP_SPACES = MARKDOWN_INDENT_COLUMNS;
export const MAX_INDENT_COLUMNS = 5 * INDENT_STEP_SPACES;

/**
 * `INDENT_STEP_SPACES` literal space characters, as a string — the exact
 * value `createEditorView.ts` configures CM6's `indentUnit` facet to, and
 * the only place that string is constructed. No other file should build
 * its own `' '.repeat(...)` string meant to represent "one indentation
 * level" — call sites that need the per-line growth/shrink *amount*
 * (`markdownIndentKeymap.ts`) use `INDENT_STEP_SPACES` directly instead,
 * since they're adding/removing a number, not inserting a fixed string.
 */
export const INDENT_UNIT_STRING = ' '.repeat(INDENT_STEP_SPACES);

/**
 * What `markdownIndentKeymap.ts` needs to know about one physical
 * document line before deciding whether/how Tab or Shift-Tab should
 * change it. Deliberately narrow — only the two kinds this milestone
 * actually implements (`paragraph`, `list`) carry a payload; every other
 * kind (`heading`, `code`, `unhandled` — which covers blockquote, tables,
 * thematic breaks, HTML blocks, and blank lines) is a plain marker with
 * no fields, since `markdownIndentKeymap.ts` treats all of them
 * identically (this milestone does not touch them — see that file's own
 * doc comment for why "not handled" means "fall through to whatever
 * already handles Tab," not "silently no-op").
 */
export type LineIndentContext =
  | { readonly kind: 'paragraph' }
  | { readonly kind: 'list'; readonly markerFrom: number }
  | { readonly kind: 'heading' }
  | { readonly kind: 'code' }
  | { readonly kind: 'unhandled' };



/** Source offset for syntax probes, never a visual or grammar column. */
export function firstNonWhitespaceOffset(text: string): number {
  return text.length - text.trimStart().length;
}

/** Presentation grouping compares indentation columns, not offsets.
 * Genuine list ownership is separately proved by parsed list markers. */
export function isIndentedPastColumn(line: Line, ownerColumn: number): boolean {
  return leadingIndentColumns(line.text) > ownerColumn;
}

/**
 * Resolves what `line` structurally *is*, for indentation purposes, from
 * the current syntax tree alone — never from how the line's own
 * whitespace got there. Probes at the line's first non-whitespace
 * character (the same probe position `blockquoteLineDecoration.ts`/the
 * deleted `listLineDecoration.ts` already used for the identical
 * "which construct owns this physical line" question), so a blank line
 * (`line.text.trim() === ''`) has nothing to probe and is always
 * `unhandled`.
 *
 * `list` is only returned when *this exact physical line* carries the
 * `ListItem`'s own `ListMark` (i.e. `state.doc.lineAt(marker.from).from
 * === line.from`) — a continuation line of a multi-line item (a second
 * paragraph, a nested block, a lazy-continuation row with no marker of
 * its own) resolves to whatever *that line's own* content is instead
 * (its own `Paragraph`, `code`, etc., or `unhandled` if none applies),
 * never to `list`. This keeps the milestone scoped to single-line list
 * items, matching "start with plain bullet lists" — multi-paragraph
 * items are a later phase's question, not silently guessed at here.
 * An `EmojiListMark`-led item resolves to `list` exactly like a
 * `ListMark`-led one (`listItemMarker`, shared with the marker and
 * hanging-indent code); a task's checkbox is a second, later child, not
 * the marker itself, so it never changes the answer.
 *
 * A `FencedCode`/`CodeBlock` ancestor is checked *before* `ListItem`/
 * `Blockquote`, so a fence's own content line inside a list item resolves
 * to `code`, not `list` — per this milestone's design, code content
 * always gets ordinary indentation regardless of its enclosing structure.
 *
 * `Blockquote` resolves to `unhandled`, deliberately — blockquote Tab is
 * an explicitly out-of-scope, separately-designed later milestone (it
 * needs to insert a literal `>`, not adjust whitespace, per the earlier
 * design pass); treating it as `unhandled` here means Tab on a
 * blockquote line falls through to whatever already handles Tab, exactly
 * preserving today's behavior rather than silently changing it.
 */
export function resolveLineIndentContext(state: EditorState, line: Line): LineIndentContext {
  if (line.text.trim() === '') {
    return { kind: 'unhandled' };
  }

  const probePos = line.from + firstNonWhitespaceOffset(line.text);
  const leaf = syntaxTree(state).resolveInner(probePos, 1);

  for (let node: SyntaxNode | null = leaf; node; node = node.parent) {
    if (node.name === 'FencedCode' || node.name === 'CodeBlock') {
      return { kind: 'code' };
    }
    if (node.name === 'ListItem') {
      const marker = listItemMarker(node);
      if (marker && state.doc.lineAt(marker.from).from === line.from) {
        return { kind: 'list', markerFrom: marker.from };
      }
      break;
    }
    if (isQuoteNodeName(node.name)) {
      return { kind: 'unhandled' };
    }
  }

  for (let node: SyntaxNode | null = leaf; node; node = node.parent) {
    if (isHeadingNode(node.name)) {
      return { kind: 'heading' };
    }
    if (node.name === 'Paragraph') {
      return { kind: 'paragraph' };
    }
  }

  return { kind: 'unhandled' };
}

/** One explicit source-local step. Rewrite only the targeted leading
 * prefix, preserving odd columns, the growth ceiling and the zero floor.
 * The grammar admission owner decides whether the proposal is safe. */
export function computeIndentChange(line: Line, direction: 1 | -1):
  { from: number; to: number; insert: string } | null {
  const prefix = /^[ \t]*/.exec(line.text)![0];
  const current = leadingIndentColumns(prefix);
  const target = direction === 1
    ? Math.max(current, Math.min(current + INDENT_STEP_SPACES, MAX_INDENT_COLUMNS))
    : Math.max(0, current - INDENT_STEP_SPACES);
  return target === current ? null :
    { from: line.from, to: line.from + prefix.length, insert: ' '.repeat(target) };
}
