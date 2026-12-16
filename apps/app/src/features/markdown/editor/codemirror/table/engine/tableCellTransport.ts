import { ChangeSet, EditorSelection, EditorState, StateField, Text, type ChangeSpec, type Extension, type Range, type Transaction, type TransactionSpec } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { sharedTableCellParser } from '@core/presentation/sharedMarkdownParser';
import { tableCellBreakRanges } from '../../../../render/inlineSpan';
import { encodeWikiLinkTableSource } from '@core/vault/ingest/grammar/wikiLinkScanner';
import { recordClipboardText } from '@shared/clipboard/clipboardProvenance';
import { selectedTextCut } from '../../paste/selectedTextCut';

import { projectTableCellSource as projection, logicalCellText } from '@core/vault/ingest/grammar/tableCellSourceProjection';
export { logicalCellText };

/** Recognise only the same parsed break tags as the static renderer. */
export function cellLineBreaks(raw: string): { from: number; to: number }[] {
  return /<br[\s/>]/i.test(raw) ? tableCellBreakRanges(sharedTableCellParser.parse(raw).topNode, raw) : [];
}

/** The child is a transient editing projection of the exact root cell.
 * Existing pipe transport is retained in the child; only recognised
 * HTML breaks become physical LF characters. The boundary map preserves
 * the spelling and width of untouched source tags, including <BR />.
 * No independent persistence or undo history is introduced. */
export function projectCellEditingSource(raw: string) {
  const offsets = [0];
  const editingOffsets = [0];
  let text = '';
  let from = 0;
  for (const range of cellLineBreaks(raw)) {
    while (from < range.from) {
      text += raw[from++];
      offsets.push(from);
      editingOffsets.push(text.length);
    }
    text += '\n';
    // Interior source positions belong to the preceding break boundary.
    while (from < range.to) {
      from++;
      editingOffsets.push(from === range.to ? text.length : text.length - 1);
    }
    offsets.push(from);
  }
  while (from < raw.length) {
    text += raw[from++];
    offsets.push(from);
    editingOffsets.push(text.length);
  }
  return { raw, text, offsets, editingOffsets };
}

/** Translate a child ChangeSet at its exact root revision. New physical
 * lines become canonical BR tags; unchanged gaps keep their exact bytes.
 * Reject a proposed edit if it would not round-trip through the shared
 * semantic break admission (e.g. a newline inside inline code). */
export function mapCellEditingChanges(raw: string, before: string, changes: ChangeSet):
  { changes: ChangeSet; nextRaw: string } | null {
  const projection = projectCellEditingSource(raw);
  if (projection.text !== before || changes.length !== before.length) return null;
  const specs: ChangeSpec[] = [];
  changes.iterChanges((from, to, _fromB, _toB, insert) => {
    specs.push({ from: projection.offsets[from]!, to: projection.offsets[to]!,
      insert: insert.toString().replace(/\n/g, '<br>') });
  });
  const mapped = ChangeSet.of(specs, raw.length);
  const nextRaw = mapped.apply(Text.of([raw])).toString();
  const nextText = changes.apply(Text.of(before.split('\n'))).toString();
  if (projectCellEditingSource(nextRaw).text !== nextText) return null;
  return { changes: mapped, nextRaw };
}

function buildDecorationSets(raw: string): { hidden: DecorationSet; atomic: DecorationSet } {
  const p = projection(raw);
  const hidden: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  if (p.canonical) {
    for (const from of p.hidden) {
      hidden.push(Decoration.replace({}).range(from, from + 1));
      atomic.push(Decoration.mark({}).range(from, from + 2));
    }
  }
  return { hidden: Decoration.set(hidden, true), atomic: Decoration.set(atomic, true) };
}

/** CM6 owns real line creation, caret layout, motion and deletion.
 * Root admission still decides whether the edit can be stored as Markdown. */
export function insertCellLineBreak(view: EditorView): boolean {
  if (view.composing) return false;
  if (view.state.readOnly) return true;
  view.dispatch({ ...view.state.replaceSelection('\n'), userEvent: 'input.type.lineBreak' });
  return true;
}

const transportRanges = StateField.define({
  create: state => buildDecorationSets(state.doc.toString()),
  update: (value, tr) => tr.docChanged ? buildDecorationSets(tr.newDoc.toString()) : value,
  provide: field => [
    EditorView.decorations.from(field, value => value.hidden),
    EditorView.atomicRanges.of(view => view.state.field(field).atomic),
  ],
});

type Projection = ReturnType<typeof projection>;
function floor(p: Projection, raw: number): number {
  return p.logicalOffsets[raw]!;
}
function ceil(p: Projection, raw: number): number {
  const logical = floor(p, raw);
  return p.rawOffsets[logical] === raw ? logical : logical + 1;
}

/** Atomic ranges handle CM6 cursor motion/deletion. This also sanitizes
 * pointer/native or explicit selection positions that land inside a pair.
 * Range direction is preserved; selection alone never changes the source.
 */
function snapSelection(tr: Transaction): TransactionSpec | readonly TransactionSpec[] {
  if (!tr.selection) return tr;
  const p = projection(tr.newDoc.toString());
  if (!p.canonical || !p.hidden.size) return tr;
  const selection = EditorSelection.create(tr.newSelection.ranges.map(range => {
    if (range.empty) {
      const offset = range.head >= tr.startState.selection.main.head ? ceil(p, range.head) : floor(p, range.head);
      return EditorSelection.cursor(p.rawOffsets[offset]!, range.assoc);
    }
    const from = p.rawOffsets[floor(p, range.from)]!;
    const to = p.rawOffsets[ceil(p, range.to)]!;
    return range.anchor <= range.head ? EditorSelection.range(from, to) : EditorSelection.range(to, from);
  }), tr.newSelection.mainIndex);
  return selection.eq(tr.newSelection) ? tr : [tr, { selection, sequential: true }];
}

/** Preserve unchanged raw characters between disjoint logical edits.
 * Re-encode a neighbouring run only if the edit changes its transport width.
 * This avoids a full-cell replacement and retains the exact root history
 * and source-span contract.
 */
function rawChanges(before: Projection, after: Projection, changes: ChangeSet): ChangeSet {
  const specs: ChangeSpec[] = [];
  let oldEnd = 0;
  let newEnd = 0;
  function flush(oldTo: number, newTo: number) {
    const removed = before.raw.slice(oldEnd, oldTo);
    const inserted = after.raw.slice(newEnd, newTo);
    if (removed !== inserted) specs.push({ from: oldEnd, to: oldTo, insert: inserted });
  }
  changes.iterGaps((oldAt, newAt, length) => {
    for (let i = 0; i < length; i++) {
      const a = before.rawOffsets[oldAt + i]!;
      const b = before.rawOffsets[oldAt + i + 1]!;
      const c = after.rawOffsets[newAt + i]!;
      const d = after.rawOffsets[newAt + i + 1]!;
      if (before.raw.slice(a, b) !== after.raw.slice(c, d)) continue;
      flush(a, c);
      oldEnd = b;
      newEnd = d;
    }
  });
  flush(before.raw.length, after.raw.length);
  return ChangeSet.of(specs, before.raw.length);
}

/** Translate an actual user edit to logical characters, then encode it
 * before the existing full-document root preflight. Raw/programmatic
 * transactions stay raw and must still pass that preflight.
 */
function normalizeInput(tr: Transaction): TransactionSpec | readonly TransactionSpec[] {
  if (!tr.docChanged || !(tr.isUserEvent('input.type') || tr.isUserEvent('input.paste') ||
    tr.isUserEvent('input.format') || tr.isUserEvent('delete'))) return snapSelection(tr);
  const raw = tr.startState.doc.toString();
  const proposed = tr.newDoc.toString();
  if (!raw.includes('|') && !proposed.includes('|')) return tr;
  const before = projection(raw);
  if (!before.canonical) return tr;

  const logicalSpecs: ChangeSpec[] = [];
  const consumed = new Set<number>();
  let lastTo = 0;
  let overlap = false;
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const a = floor(before, from);
    const b = from === to ? a : ceil(before, to);
    if (a < lastTo) overlap = true;
    lastTo = b;
    for (let i = a; i < b; i++) consumed.add(i);
    logicalSpecs.push({ from: a, to: b, insert: inserted });
  });
  if (overlap) return [];
  const logicalChanges = ChangeSet.of(logicalSpecs, before.logical.length);

  // The proposed transaction's new selection is expressed in raw offsets
  // plus the newly inserted logical text. Remove surviving old transport
  // bytes, including any half-pair left by a native single-char deletion,
  // to recover its logical position before encoding the new run widths.
  const removals: ChangeSpec[] = [];
  tr.changes.iterGaps((oldAt, newAt, length) => {
    for (let i = 0; i < length; i++) {
      const pos = oldAt + i;
      if (before.hidden.has(pos) || consumed.has(floor(before, pos))) {
        removals.push({ from: newAt + i, to: newAt + i + 1 });
      }
    }
  });
  const remove = ChangeSet.of(removals, tr.newDoc.length);
  const logical = logicalChanges.apply(Text.of(before.logical.split('\n'))).toString();
  if (remove.apply(tr.newDoc).toString() !== logical) return [];
  const after = projection(encodeWikiLinkTableSource(logical));
  const mapped = tr.newSelection.map(remove);
  const selection = EditorSelection.create(mapped.ranges.map(range =>
    range.empty ? EditorSelection.cursor(after.rawOffsets[range.head]!, range.assoc) :
      EditorSelection.range(after.rawOffsets[range.anchor]!, after.rawOffsets[range.head]!)), mapped.mainIndex);

  const changes = rawChanges(before, after, logicalChanges);
  // Compose within the original transaction; preserve its annotations,
  // effects and history intent. The root still validates the final bytes.
  const correction = tr.changes.invert(tr.startState.doc).compose(changes);
  if (proposed === after.raw && selection.eq(tr.newSelection)) return tr;
  return [tr, { changes: correction, selection, sequential: true }];
}

/** Text selection exports the editing projection, not storage-level
 * BR tags. Decode pipe transport against the full cell so a selection
 * inside a slash run cannot export hidden storage bytes. */
function serializeCellClipboardText(text: string, state: EditorState): string {
  const p = projection(state.doc.toString());
  const range = state.selection.main;
  if (p.canonical && !range.empty && text === state.sliceDoc(range.from, range.to)) {
    return p.logical.slice(floor(p, range.from), ceil(p, range.to));
  }
  return logicalCellText(text);
}

export function tableCellTransport(): Extension {
  return [
    transportRanges,
    EditorState.transactionFilter.of(normalizeInput),
    selectedTextCut(serializeCellClipboardText),
    EditorView.clipboardOutputFilter.of((text, state) => {
      const logical = serializeCellClipboardText(text, state);
      recordClipboardText(logical, 'source');
      return logical;
    }),
  ];
}
