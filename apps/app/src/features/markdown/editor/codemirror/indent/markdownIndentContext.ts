import { MARKDOWN_INDENT_COLUMNS, leadingIndentColumns } from '@shared/markdownIndentation';
import { isHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { listItemMarker } from '../block-ownership/listMarkerSource';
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

/** Physical-line grammar context. This is a source fact, not an
 * indentation permission: direct capabilities, whole-owner scope and
 * final admission belong to markdownIndentAdmission and the keymap. */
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

/** Resolve the physical line's parsed context. A list context requires
 * the actual marker on this line; continuation prose is not a list
 * marker. Code is checked first. Quote and blank contexts carry no
 * marker payload: their independent source owner or blank role is
 * resolved by the shared admission and hierarchy projection. */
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
