import { StateEffect } from '@codemirror/state';
import type { TableInteraction } from './tableInteraction';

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
