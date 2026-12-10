import { isHeadingNode, headingNodeLevel } from '@core/vault/ingest/grammar/headingNodes';
import { foldable, foldedRanges, syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { firstNonWhitespaceOffset } from '../indent/markdownIndentContext';

/** Shared fold policy: only headings and fenced code own document folds.
 * Note-embed card collapse remains a separate widget-level affordance.
 * Native CM6 owns fold state and effects; generic paragraph/list fallback
 * is intentionally not exposed by Clutter.
 */
export interface FoldRange {
  readonly from: number;
  readonly to: number;
}





/** Only an actual opening line can own a fold; a list or quote marker
 * cannot borrow an enclosing heading or a descendant's eligibility. */
function foldOwner(state: EditorState, line: Line): SyntaxNode | null {
  if (line.text.trim() === '') return null;
  const probe = line.from + firstNonWhitespaceOffset(line.text);
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(probe, 1); node; node = node.parent) {
    if (isHeadingNode(node.name) || node.name === 'FencedCode') {
      return state.doc.lineAt(node.from).from === line.from ? node : null;
    }
    if (node.name === 'ListItem') return null;
  }
  return null;
}

export function resolveHeadingFoldClass(state: EditorState, linePos: number): string | null {
  const owner = foldOwner(state, state.doc.lineAt(linePos));
  const level = owner ? headingNodeLevel(owner.name) : undefined;
  return level === undefined ? null : `cm-fold-heading-${level}`;
}

/** The UI, shortcuts and restoration use the same positive allowlist. */
export function getFoldRange(state: EditorState, line: Line): FoldRange | null {
  if (!foldOwner(state, line)) return null;
  return foldable(state, line.from, line.to);
}

/** Only restore an exact currently eligible range, never a retired or
 * malformed fold that could hide arbitrary content. */
export function isRestorableFold(state: EditorState, from: number, to: number): boolean {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= to || to > state.doc.length) {
    return false;
  }
  const range = getFoldRange(state, state.doc.lineAt(from));
  return range !== null && range.from === from && range.to === to;
}

export function isFoldable(state: EditorState, line: Line): boolean {
  return getFoldRange(state, line) !== null;
}

/** Read the existing CM6 fold state without introducing a second owner. */
export function findFold(state: EditorState, from: number, to: number): FoldRange | null {
  let found: FoldRange | null = null;
  foldedRanges(state).between(from, to, (foldFrom, foldTo) => {
    if (!found || found.from > foldFrom) {
      found = { from: foldFrom, to: foldTo };
    }
  });
  return found;
}

/**
 * The exact same point-containment test `@codemirror/language`'s own
 * private `clearTouchedFolds` uses (`a < pos && b > pos` — strictly
 * inside, exclusive of both boundaries) confirmed against the installed
 * `@codemirror/language@6.12.4` source. Landing exactly *at* a fold's
 * own `from`/`to` is not "inside" it by this same definition either
 * there or here — both files agree a boundary position is a legitimate
 * place for the caret to rest without side effects.
 */
export function enclosingFold(state: EditorState, pos: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  foldedRanges(state).between(pos, pos, (from, to) => {
    if (from < pos && to > pos) {
      found = { from, to };
    }
  });
  return found;
}
