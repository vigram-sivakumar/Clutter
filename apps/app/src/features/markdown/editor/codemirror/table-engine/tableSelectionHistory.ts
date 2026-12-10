import { invertedEffects } from '@codemirror/commands';
import { EditorState, StateEffect, Transaction } from '@codemirror/state';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { projectableTableSnapshot } from './tableModel';
import { semanticBlockMode, inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { type TableInteraction } from './tableInteraction';
import { externalSync } from '../externalMarkdownSync';

export interface SelectionBookmark {
  readonly tableFrom: number;
  readonly interaction: TableInteraction;
}
export interface SelectionTransition {
  /** Creation owner is persisted with the root history event, not inferred from the live caret. */
  readonly creation?: 'table' | 'semantic';
  readonly before: SelectionBookmark | null;
  readonly after: SelectionBookmark | null;
  /** Exact table source on each side, captured by the native history owner. */
  readonly beforeSource?: string;
  readonly afterSource?: string;
}

/** A bookmark is view intent, not a second document or undo stack.
 * Editing is restored as caret-free cell selection, never as a live editor.
 */
export function bookmark(tableFrom: number, interaction: TableInteraction): SelectionBookmark | null {
  if (interaction.kind === 'none') return null;
  return { tableFrom, interaction: interaction.kind === 'editing' ? { kind: 'cell', cell: interaction.cell } : interaction };
}
export const tableSelectionTransition = StateEffect.define<SelectionTransition>({
  map(value, changes) {
    // Selection-only transaction composition must preserve the exact
    // bookmark effect required by validatedRootEdit. A real document
    // mapping still remaps both endpoints through the existing owner.
    if (changes.empty) return value;
    const map = (mark: SelectionBookmark | null) => mark && ({ ...mark, tableFrom: changes.mapPos(mark.tableFrom, -1) });
    return { ...value, before: map(value.before), after: map(value.after) };
  },
});
/** A coordinate alone cannot prove that a history bookmark still belongs
 * to the restored table. Use the same top-level table projection as the
 * engine; no persistent table ID or second history store. */
function bookmarkSource(source: string, mark: SelectionBookmark | null): string | undefined {
  if (!mark) return undefined;
  let exact: string | undefined;
  sharedMarkdownParser.parse(source).iterate({ enter(node) {
    if (node.name !== 'Table') return;
    if (node.from === mark.tableFrom) exact = projectableTableSnapshot(source, node.node)?.source;
    return false;
  } });
  return exact;
}

export const tableSelectionHistory = invertedEffects.of(tr => {
  const replay = tr.isUserEvent('undo') || tr.isUserEvent('redo');
  return tr.effects.flatMap(effect => {
    if (!effect.is(tableSelectionTransition)) return [];
    const value = effect.value;
    return [tableSelectionTransition.of({
      ...value,
      // Keep semantic creation ownership sticky across replay and rebases.
      ...(value.creation === 'table' && inSemanticBlockMode(tr.state)
        ? { creation: 'semantic' as const } : {}),
      before: value.after, after: value.before,
      beforeSource: replay ? value.afterSource : bookmarkSource(tr.newDoc.toString(), value.after),
      afterSource: replay ? value.beforeSource : bookmarkSource(tr.startState.doc.toString(), value.before),
    })];
  });
});

/** A single newly formed top-level table from ordinary user input (e.g.
 * pasted Markdown or a command inserting Markdown) gets the same selection
 * bookmark. Never select an existing table, external refresh, or ambiguous
 * multi-table insertion. Explicit engine transactions already own intent. */
export function newMarkdownTableSource(tr: Transaction): { from: number; to: number } | null {
  if (!tr.docChanged || tr.startState.readOnly || tr.annotation(externalSync) === true || !tr.isUserEvent('input') || tr.isUserEvent('input.semanticBlock') ||
      (tr.isUserEvent('input.paste') && tr.startState.field(semanticBlockMode, false) !== undefined) ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.effects.some(effect => effect.is(tableSelectionTransition))) return null;
  const ranges: { from: number; to: number }[] = [];
  tr.changes.iterChanges((_a, _b, from, to, inserted) => {
    if (/[|:\-]/.test(inserted.toString())) ranges.push({ from, to });
  });
  if (!ranges.length) return null;
  const oldSource = tr.startState.doc.toString();
  const source = tr.newDoc.toString();
  const oldRanges: { from: number; to: number }[] = [];
  sharedMarkdownParser.parse(oldSource).iterate({ enter(node) {
    if (node.name !== 'Table') return;
    const table = projectableTableSnapshot(oldSource, node.node);
    if (table) oldRanges.push({
      from: tr.changes.mapPos(table.from, 1),
      to: tr.changes.mapPos(table.to, -1),
    });
    return false;
  } });
  const candidates: { from: number; to: number }[] = [];
  sharedMarkdownParser.parse(source).iterate({ enter(node) {
    if (node.name !== 'Table') return;
    const table = projectableTableSnapshot(source, node.node);
    if (table && ranges.some(r => r.from < table.to && r.to > table.from) &&
        !oldRanges.some(r => r.from < table.to && r.to > table.from)) {
      candidates.push({ from: table.from, to: table.to });
    }
    return false;
  } });
  return candidates.length === 1 ? candidates[0]! : null;
}

export const selectNewMarkdownTable = EditorState.transactionExtender.of(tr => {
  // Every creation needs a history bookmark, including canonical root
  // selection. The controller will not activate a grid while root mode owns it.
  const candidate = newMarkdownTableSource(tr);
  if (!candidate) return null;
  return { effects: tableSelectionTransition.of({
    creation: 'table',
    before: null,
    after: bookmark(candidate.from, { kind: 'table', cell: { row: 0, col: 0 } }),
  }) };
});

/** Undefined means an ordinary history event with no table intent.
 * Null means an explicit request to clear table selection.
 */
export function restoredSelectionTransition(tr: Transaction): SelectionTransition | undefined {
  if (!tr.isUserEvent('undo') && !tr.isUserEvent('redo')) return undefined;
  let last: SelectionTransition | undefined;
  let admitted: SelectionTransition | undefined;
  let semanticCreation = false;
  let source: string | undefined;
  const provenSources = new Map<number, string | undefined>();
  const currentSource = (mark: SelectionBookmark) => {
    if (!provenSources.has(mark.tableFrom)) {
      source ??= tr.newDoc.toString();
      provenSources.set(mark.tableFrom, bookmarkSource(source, mark));
    }
    return provenSources.get(mark.tableFrom);
  };
  for (const effect of tr.effects) {
    if (!effect.is(tableSelectionTransition)) continue;
    const value = effect.value;
    last = value;
    semanticCreation ||= value.creation === 'semantic';
    // Grouped typing can carry several intermediate inverse records.
    // Keep the existing last-record ordering among proven destinations;
    // intermediate table revisions are not the restored source.
    if (!value.after || (value.afterSource !== undefined &&
        currentSource(value.after) === value.afterSource)) admitted = value;
  }
  const result = admitted ?? (last ? { ...last, after: null, afterSource: undefined } : undefined);
  return result && semanticCreation ? { ...result, creation: 'semantic' } : result;
}

/** Legacy address query retained for existing non-root consumers.
 * Root semantic history no longer restores selection from this address. */
export function semanticCreationSource(transition: SelectionTransition | undefined): number | undefined {
  return transition?.creation === 'semantic' ? transition.after?.tableFrom : undefined;
}

export function restoredSelection(tr: Transaction): SelectionBookmark | null | undefined {
  return restoredSelectionTransition(tr)?.after;
}
