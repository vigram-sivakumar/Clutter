import { EditorState, type Extension } from '@codemirror/state';
import { snapRootSelection } from './tableRootSelectionQueries';
import { validatesNativeReductionCommit } from '../../indent/nativeReductionCommit';

/** Final root endpoint admission for projected tables and structural
 * separators. Register before the semantic and source repair filters:
 * CM6 runs transaction filters in reverse registration order, so this
 * owner sees their final composed proposal. Do not reorder it without
 * checking the full editable/readonly/passive extension composition.
 *
 * Native atomicRanges alone cannot prevent a collapsed caret at a block
 * replacement's exact start or last hidden line end. Nonempty ranges
 * may retain exact table boundaries; a strictly interior endpoint must
 * snap out. EOF is the neutral landing when no further line exists.
 * Check the resulting document, including explicit doc-changing
 * selections and mapped whitespace candidates that acquire a reserved
 * separator role. The shared table projection decides actual eligibility.
 *
 * Intentional cell entry belongs to the existing table navigation and
 * cell controller. This filter never activates a cell, changes source,
 * reveals a fold or requests focus. snapRootSelection is also the pure
 * endpoint projection used by command-level final admission.
 */
export function tableRootSelectionSnap(): Extension {
  return EditorState.transactionFilter.of(tr => {
    // Native prefix reductions have no command-level final dispatch
    // guard. Inspect their admitted transaction after the existing
    // source/numbering owners, before publishing the normal endpoint snap.
    if (!validatesNativeReductionCommit(tr)) return [];
    const selection = tr.newSelection;
    const explicit = tr.selection !== undefined;
    // A mapped caret may acquire a structural role after a source edit
    // even if its producer did not specify a new selection.
    if (!explicit && !selection.ranges.some(range =>
      /^[ \t]*$/.test(tr.newDoc.lineAt(range.anchor).text) ||
      /^[ \t]*$/.test(tr.newDoc.lineAt(range.head).text))) return tr;
    const pointer = explicit && !tr.docChanged && !tr.startState.readOnly &&
      tr.isUserEvent('select.pointer');
    const snapped = snapRootSelection(tr.state, selection, explicit, pointer);
    return snapped === selection ? tr : [tr, { selection: snapped, sequential: true }];
  });
}
