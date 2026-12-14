import { ChangeSet, EditorState, type Extension } from '@codemirror/state';
import { planEmbedBlockBoundaries } from '../embed/embedBlockBoundaries';
import { externalSync } from '../externalMarkdownSync';
import { planImportedQuoteExits, planListProseExits, planRequiredStructuralSeparators, planStructuralTypeTransition } from './blockInsertionBoundaries';

/** One source normalization entry point. First resolve the approved
 * incoming-source interpretation of legacy quote exits; then isolate
 * eligible media; finally enforce the shared directional gap policy on
 * the resulting canonical source. Scratch states are never dispatched.
 * A null changed range is explicit admitted incoming source, never raw sync/history.
 */
export function planStructuralNormalization(state: EditorState, changed: ChangeSet | null, spaceExit?: number): ChangeSet {
  if (state.readOnly) return state.changes([]);
  const quotes = changed === null ? planImportedQuoteExits(state) : state.changes([]);
  const afterQuotes = quotes.empty ? state : state.update({ changes: quotes, filter: false }).state;
  const listExits = planListProseExits(afterQuotes, changed === null ? null : changed.compose(quotes));
  const exits = quotes.compose(listExits);
  const afterExits = listExits.empty ? afterQuotes : afterQuotes.update({ changes: listExits, filter: false }).state;
  const media = planEmbedBlockBoundaries(afterExits, changed === null ? null : changed.compose(exits),
    spaceExit === undefined ? undefined : exits.mapPos(spaceExit, 1));
  const normalized = exits.compose(media);
  const afterMedia = media.empty ? afterExits : afterExits.update({ changes: media, filter: false }).state;
  const gaps = planRequiredStructuralSeparators(afterMedia, changed === null ? null : changed.compose(normalized));
  return normalized.compose(gaps);
}

/** Final proof for explicit indentation: any downstream source delta
 * beyond the admitted whitespace/numbering plan must be exactly the
 * composition of the existing transition and normalization owners.
 * Use the same source-only plans in root filter order. No dispatch,
 * filter replay, new gap decision or provenance state. Ordinary edits
 * with no downstream changes need no additional scratch revision.
 * The caller still proves all physical content, protected syntax,
 * selection and final canonical roles; this is not mutation admission.
 */
export function admittedIndentationStructuralRepair(old: EditorState, planned: ChangeSet, actual: ChangeSet):
  { transition: ChangeSet | undefined; normalization: ChangeSet } | null {
  const equal = (a: ChangeSet, b: ChangeSet) => JSON.stringify(a.toJSON()) === JSON.stringify(b.toJSON());
  if (equal(planned, actual)) return { transition: undefined, normalization: ChangeSet.empty(planned.newLength) };
  const repair = planIndentationStructuralRepair(old, planned);
  return repair && equal(repair.changes, actual) ? repair : null;
}

/** Explicit semantic indentation needs final coordinates before
 * publishing selection intent. Reuse exactly the same transition/gap
 * composition as the ordinary indentation readback proof. */
export function planIndentationStructuralRepair(old: EditorState, planned: ChangeSet) {
  const provisional = old.update({ changes: planned, filter: false }).state;
  const transition = planStructuralTypeTransition(old, planned, provisional, { inferIndentedCode: false });
  if (transition === null) return null;
  const composed = transition ? planned.compose(transition) : planned;
  const repaired = transition && !transition.empty
    ? provisional.update({ changes: transition, filter: false }).state : provisional;
  const normalized = planStructuralNormalization(repaired, composed);
  return { transition, normalization: normalized, changes: composed.compose(normalized) };
}

/** Explicit insertion producers need final positions before constructing
 * post-change occurrence effects. Use exactly the root normalization plan. */
export function normalizeStructuralInsertion(state: EditorState, changes: ChangeSet) {
  const provisional = state.update({ changes, filter: false }).state;
  const boundaries = planStructuralNormalization(provisional, changes);
  return { provisional, boundaries, changes: changes.compose(boundaries) };
}

/** Native typing, text paste, formatting and deletion use the shared plan in one root CM6
 * transaction. Initial state construction stays pure; no filter for external sync, undo/redo or
 * in-progress IME composition. Explicit insertion producers already plan
 * their boundaries before creating post-change effects. */
export function structuralBlockNormalization(): Extension {
  return EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || tr.startState.readOnly || tr.annotation(externalSync) === true ||
        tr.isUserEvent('input.type.compose') ||
        !(tr.isUserEvent('input') || tr.isUserEvent('delete'))) return tr;
    let spaceExit: number | undefined;
    if (tr.isUserEvent('input.type') && tr.startState.selection.ranges.length === 1 &&
        tr.startState.selection.main.empty && tr.newSelection.main.empty) {
      let count = 0;
      tr.changes.iterChanges((fromA, toA, _fromB, toB, inserted) => {
        count++;
        if (fromA === toA && fromA === tr.startState.selection.main.head &&
            inserted.toString() === ' ' && tr.newSelection.main.head === toB) spaceExit = toB;
      });
      if (count !== 1) spaceExit = undefined;
    }
    const changes = planStructuralNormalization(tr.state, tr.changes, spaceExit);
    return changes.empty ? tr : [tr, { changes, sequential: true }];
  });
}
