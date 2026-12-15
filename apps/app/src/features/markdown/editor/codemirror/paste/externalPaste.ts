import { ChangeSet, countColumn, type EditorState, type Extension } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { MARKDOWN_INDENT_COLUMNS, leadingIndentColumns } from '@shared/markdownIndentation';
import { createMarkdownProofState } from '../markdownLanguage';
import { sourceBlockScopes, sourceScopeAt, type SourceBlockScope } from '../blockOwnership/sourceBlockPartition';
import { listItemAtMarker, listItemMarker, separatorRangeAfter } from '../blockOwnership/listMarkerSource';
import { lineOwnsListIndent } from '../list/listLineOwnership';
import { EditorView } from '@codemirror/view';

import { pasteContextAt } from './pasteContext';
import { describeClipboardText, traceClipboard } from '@shared/helpers/clipboardDiagnostics';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { planSemanticBlockOperation } from '../semanticBlockSelection/semanticBlockOperations';
import { selectedSemanticBlocks, type SelectionProjection } from '../semanticBlockSelection/semanticBlockRanges';
import { preservesClipboardText, recordClipboardText } from '@shared/helpers/clipboardProvenance';
import { selectedTextCut } from './selectedTextCut';

import { normalizeExternalPaste } from './clipboardMarkdown';

/** Remove an actual list container's inherited prefix, never a
 * guessed common whitespace prefix. An independently selected list
 * item becomes a root marker; a non-list child retains any remaining
 * indentation beyond its parent's actual content column (including
 * the four literal columns of a nested indented code block).
 * Ambiguous lazy source or partial tab stops are not rewritten.
 */
function inheritedPrefixEdits(state: EditorState, scope: SourceBlockScope, offset: number) {
  const parent = scope.parent;
  if (!parent || parent.range.kind !== 'ListItem') return null;
  const parentLine = state.doc.lineAt(parent.range.from);
  const item = listItemAtMarker(state, parentLine.from + /^[ \t]*/.exec(parentLine.text)![0].length);
  const marker = item && listItemMarker(item);
  const separator = marker && separatorRangeAfter(state, marker);
  if (!item || !separator) return null;
  const first = state.doc.lineAt(scope.range.from);
  const base = scope.range.kind === 'ListItem' ? leadingIndentColumns(first.text)
    : countColumn(state.sliceDoc(parentLine.from, separator.to), MARKDOWN_INDENT_COLUMNS);
  if (base <= 0) return null;
  const spaces = ' '.repeat(base);
  const edits: { from: number; to: number; insert: string }[] = [];
  for (let n = first.number; n <= state.doc.lineAt(scope.range.to).number; n++) {
    const line = state.doc.line(n);
    if (!line.text) continue;
    const prefix = /^[ \t]*/.exec(line.text)![0];
    if (!prefix.startsWith(spaces) || (prefix.includes('\t') && base % MARKDOWN_INDENT_COLUMNS !== 0) ||
        (line.text.trim() && !lineOwnsListIndent(state, item, line))) return null;
    edits.push({ from: line.from - offset, to: line.from - offset + base, insert: '' });
  }
  return edits;
}

/** Pure source serializer shared by native copy and selected cut.
 * Root transport stays byte-exact, including the existing linewise
 * blank convention. Nested transport is admitted only after the
 * mounted grammar proves standalone scope, internal parent relations
 * and mapped syntax occurrences in the complete clipboard payload.
 * Explicit whole-fold admission uses the same canonical members and
 * original Markdown bytes; collapse presentation is not clipboard data.
 * Live hierarchical callers retain fold protection until whole-fold activation.
 * No source transaction or persistent clipboard metadata is created.
 */
export function serializeSemanticClipboardText(state: EditorState, selection = state.selection,
  projection: SelectionProjection = 'hierarchical', wholeFolds = false): string | null {
  const blocks = selectedSemanticBlocks(state, selection, projection, wholeFolds);
  if (!blocks?.length) return null;
  if (blocks.every(block => block.kind === 'BlankLine')) {
    return blocks.map(block => state.sliceDoc(block.from, block.to) + state.lineBreak).join('');
  }
  const parts = selection.ranges.map(range => state.sliceDoc(range.from, range.to));
  const join = (previous: string, part: string) => previous.trim() && part.trim() ? '\n\n' : '\n';
  const exact = () => parts.reduce((out, part, index) => index === 0 ? part :
    out + join(parts[index - 1]!, part) + part, '');
  if (projection === 'root') return exact();
  const scopes = sourceBlockScopes(state);
  if (!scopes) return null;
  const selected = blocks.map(block => sourceScopeAt(state, block.from));
  if (selected.some((scope, i) => scope?.range !== blocks[i])) return null;
  if (selected.every(scope => !scope!.parent)) return exact();

  const expected: { from: number; to: number; kind: string; parentFrom: number | null }[] = [];
  const pieces: { from: number; to: number; offset: number; mapping: ChangeSet }[] = [];
  const transportBlanks = new Set<number>();
  let output = '';
  for (const [index, range] of selection.ranges.entries()) {
    const members = selected.filter(scope => scope!.range.from >= range.from && scope!.range.to <= range.to);
    const edits: { from: number; to: number; insert: string }[] = [];
    for (const scope of members) {
      if (!scope!.parent) continue;
      const prefix = inheritedPrefixEdits(state, scope!, range.from);
      if (!prefix) return null;
      edits.push(...prefix);
    }
    const mapping = ChangeSet.of(edits, range.to - range.from);
    const part = mapping.apply(state.doc.slice(range.from, range.to)).toString();
    if (index) {
      const gap = join(parts[index - 1]!, part);
      if (gap.length === 2) transportBlanks.add(output.length + 1);
      output += gap;
    }
    const offset = output.length;
    pieces.push({ from: range.from, to: range.to, offset, mapping });
    const selectedRoots = new Set(members);
    for (const scope of scopes) {
      if (!members.some(root => scope.range.from >= root!.range.from && scope.range.to <= root!.range.to)) continue;
      expected.push({
        from: offset + mapping.mapPos(scope.range.from - range.from, -1),
        to: offset + mapping.mapPos(scope.range.to - range.from, 1),
        kind: scope.range.kind,
        parentFrom: selectedRoots.has(scope) ? null
          : offset + mapping.mapPos(scope.parent!.range.from - range.from, -1),
      });
    }
    output += part;
  }
  const proof = createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert: output }));
  const actual = proof && sourceBlockScopes(proof);
  if (!proof || !actual) return null;
  const byStart = new Map(expected.map(unit => [unit.from, unit]));
  if (actual.some(scope => {
    const member = byStart.get(scope.range.from);
    if (!member) return scope.range.kind !== 'BlankLine' || !!scope.parent || !transportBlanks.has(scope.range.from);
    byStart.delete(scope.range.from);
    return member.to !== scope.range.to || member.kind !== scope.range.kind ||
      member.parentFrom !== (scope.parent?.range.from ?? null);
  }) || byStart.size) return null;

  // Compare real syntax occurrences too: block kind alone would miss
  // a changed inline token, list marker or literal code structure.
  // Document/list/paragraph wrappers can legitimately change when an
  // independent source run leaves its original enclosing container.
  const syntax = (source: EditorState, from: number, to: number, map: (pos: number, assoc: -1 | 1) => number) => {
    const tokens: string[] = [];
    syntaxTree(source).iterate({ from, to, enter(node) {
      if (node.from < from || node.to > to || node.name === 'Document' ||
          node.name === 'Paragraph' || isListContainerNode(node.name)) return;
      tokens.push(node.name + ':' + map(node.from, 1) + ':' + map(node.to, -1));
    } });
    return tokens;
  };
  for (const piece of pieces) {
    const before = syntax(state, piece.from, piece.to,
      (pos, assoc) => piece.offset + piece.mapping.mapPos(pos - piece.from, assoc));
    const after = syntax(proof, piece.offset, piece.offset + piece.mapping.newLength, pos => pos);
    if (before.length !== after.length || before.some((token, i) => token !== after[i])) return null;
  }
  return output;
}

function serializeRootClipboardText(text: string, state: EditorState): string | null {
  return inSemanticBlockMode(state) ? serializeSemanticClipboardText(state) : text;
}

/** The same text conversion for native input and a source-admitted
 * plain-text structural replacement. Clipboard equality is transport
 * compatibility only; destination admission never depends on it. */
export function normalizeRootClipboardInput(text: string, state: EditorState): string {
  const context = pasteContextAt(state, state.selection.main.from);
  const literal = !inSemanticBlockMode(state) && context === 'code';
  const matchesLastCopy = preservesClipboardText(text);
  const output = literal || matchesLastCopy ? text : normalizeExternalPaste(text, {
    recognizeTextGrids: context === null && !inSemanticBlockMode(state),
  });
  traceClipboard('editor.input-filter', () => ({ literal, matchesLastCopy,
    input: describeClipboardText(text), output: describeClipboardText(output), changed: text !== output }));
  return output;
}

export function externalPasteNormalization(): Extension {
  return [
    selectedTextCut(serializeRootClipboardText, state => inSemanticBlockMode(state)
      ? planSemanticBlockOperation(state, 'delete') : undefined),
    // CM6's output filter must return a string. Refuse an unproven
    // semantic payload before native copy/drag can write it; cut
    // already performs the same check before writing/deleting.
    EditorView.domEventHandlers({
      copy(event, view) {
        if (!inSemanticBlockMode(view.state) || serializeSemanticClipboardText(view.state) !== null) return false;
        event.preventDefault();
        return true;
      },
      dragstart(event, view) {
        if (!inSemanticBlockMode(view.state) || serializeSemanticClipboardText(view.state) !== null) return false;
        event.preventDefault();
        return true;
      },
    }),
    // Observers identify actual clipboard events without consuming
    // native copy/cut/drag. A filter call alone cannot prove a write.
    EditorView.domEventObservers({
      copy(_event, view) {
        traceClipboard('editor.native-copy', () => ({ ranges: view.state.selection.ranges.length,
          linewise: view.state.selection.ranges.every(range => range.empty) }));
      },
      dragstart(_event, view) {
        traceClipboard('editor.native-drag', () => ({ ranges: view.state.selection.ranges.length }));
      },
    }),
    EditorView.clipboardOutputFilter.of((text, state) => {
      const output = serializeRootClipboardText(text, state) ?? '';
      recordClipboardText(output, 'source');
      traceClipboard('editor.output-filter', () => ({ output: describeClipboardText(output),
        semantic: inSemanticBlockMode(state), ranges: state.selection.ranges.length }));
      return output;
    }),
    EditorView.clipboardInputFilter.of(normalizeRootClipboardInput),
  ];
}
