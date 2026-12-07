import { completionStatus } from '@codemirror/autocomplete';
import { invertedEffects } from '@codemirror/commands';
import { forceParsing, syntaxTree } from '@codemirror/language';
import { resolveFencedCodeTextRange } from '../fencedCode/fencedCodeInfoRange';
import { EditorSelection, EditorState, Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap, type Command, type KeyBinding } from '@codemirror/view';
import { hasOpenOverlay } from '../../../../../components/overlay/hooks/useEscape';
import { embedObjectSelectionChanged, embedObjectSelectionField, selectInsertedEmbeds } from '../embed/embedObjectSelection';
import { tableDeletionSelectionField } from '../table/tableDeletionSelection';
import {
  allSemanticSelection, applySemanticSelection, enterSemanticBlockMode,
  inSemanticBlockMode, leaveSemanticBlockMode, nextSemanticSelection, semanticBlockMode, setSemanticBlockMode,
} from './semanticBlockMode';
import { planSemanticBlockOperation, preservesUnselectedBlocks, runSemanticBlockOperation } from './semanticBlockOperations';
import { semanticBlockPaint } from './semanticBlockPaint';
import { semanticBlockMouseSelection } from './semanticBlockMouseSelection';
import { semanticBlockSpan, semanticBlocks, selectedSemanticBlocks, selectionForAtomicSources, type SemanticBlockRange } from './semanticBlockRanges';
import { embedCompletionPresentation } from '../image/imageUiState';
import { concealedMediaSource, concealedMediaProjection } from '../blockRangeSelection';
import { tableAtCaret } from '../table/tableRootSelectionSnap';
import { newMarkdownTableSource, tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { tableCellEditor } from '../table-engine/tableCellEditor';

/** Only the editable root content may enter/operate this mode. A
 * completion, overlay, embed object, table-arm or nested cell retains
 * its own input and Escape semantics. */
function ownsRootInput(view: EditorView): boolean {
  return !view.state.readOnly && !view.composing &&
    view.dom.ownerDocument.activeElement === view.contentDOM &&
    completionStatus(view.state) === null && !hasOpenOverlay() &&
    view.state.field(embedObjectSelectionField, false) == null &&
    view.state.field(tableDeletionSelectionField, false) == null;
}

const escape: Command = view => {
  if (!ownsRootInput(view)) return false;
  return inSemanticBlockMode(view.state)
    ? enterText(view, false)
    : enterSemanticBlockMode(view);
};

function whenActive(command: Command): Command {
  return view => ownsRootInput(view) && inSemanticBlockMode(view.state) && command(view);
}

function move(direction: -1 | 1, extend: boolean): Command {
  return whenActive(view => {
    // A single media object retains its established arrow-to-editable-line
    // behavior. Extended or disjoint selections navigate whole blocks.
    if (!extend && navigateSelectedMedia(view, direction)) return true;
    applySemanticSelection(view, nextSemanticSelection(view.state, direction, extend));
    // At a boundary/fold, stay in mode instead of falling through to
    // ordinary arrow movement and silently losing the selected unit.
    return true;
  });
}

/** Enter at a real editable edge, never a caret on a replaced block.
 * A selected table hands off to its existing first-cell command.
 * With only atomic media and no editable position, retain a native
 * range rather than exposing hidden Markdown implicitly.
 */
function enterText(view: Parameters<Command>[0], enterTable = true): boolean {
  const main = view.state.selection.main;
  const selected = selectedSemanticBlocks(view.state);
  if (enterTable && selected?.length && selected.every(unit => unit.kind === 'Embed' || unit.kind === 'Image')) {
    // Preserve the accepted embed Enter contract: always insert a fresh
    // editable line below the final selected object, even at EOF.
    const end = selected[selected.length - 1].to;
    view.dispatch({ changes: { from: end, insert: '\n' }, selection: EditorSelection.cursor(end + 1),
      effects: setSemanticBlockMode.of(false), userEvent: 'input.semanticBlock.enter', scrollIntoView: true });
    return true;
  }
  const table = tableAtCaret(view.state, main.head);
  if (enterTable && view.state.selection.ranges.length === 1 && table && main.from === table.from && main.to === table.to) {
    leaveSemanticBlockMode(view);
    view.plugin(tableCellEditor)?.enterCell(table.from, { row: 0, col: 0 }, 'start');
    return true;
  }
  const units = semanticBlocks(view.state);
  const unit = units?.find(block => main.head === block.from || main.head === block.to);
  if (!unit || ['Table', 'Embed', 'Image'].includes(unit.kind)) {
    // Prefer the nearest actual line outside the entire selected span.
    // No implicit source reveal and no invented blank line.
    const before = view.state.doc.lineAt(main.from).number - 1;
    const after = view.state.doc.lineAt(main.to).number + 1;
    const ordered = main.head >= main.anchor ? [after, before] : [before, after];
    for (const number of ordered) {
      if (number < 1 || number > view.state.doc.lines) continue;
      const line = view.state.doc.line(number);
      const owner = units?.find(block => block.from <= line.to && block.to >= line.from);
      if (owner && ['Table', 'Embed', 'Image'].includes(owner.kind)) continue;
      if (owner && view.contentDOM.querySelectorAll('[data-block-range-from][data-block-range-to]').length) {
        // A nonblank adjacent mixed-media line needs an explicit caret
        // gesture from the existing widget owner.
        if (line.text.trim()) continue;
      }
      const anchor = number === before ? line.to : line.from;
      view.dispatch({ selection: EditorSelection.cursor(anchor), effects: setSemanticBlockMode.of(false),
        scrollIntoView: true, userEvent: 'select.semanticBlock.exit' });
      return true;
    }
    return leaveSemanticBlockMode(view);
  }
  // A mixed inline-media paragraph may end at an object. Let the
  // existing owner handle the next explicit caret gesture instead.
  const touchesWidget = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('[data-block-range-from][data-block-range-to]'))
    .some(element => element.closest('.cm-editor') === view.dom &&
      Number(element.dataset.blockRangeFrom) <= main.head && Number(element.dataset.blockRangeTo) >= main.head);
  if (touchesWidget) return leaveSemanticBlockMode(view);
  view.dispatch({ selection: EditorSelection.cursor(main.head),
    effects: setSemanticBlockMode.of(false), scrollIntoView: true,
    userEvent: 'select.semanticBlock.exit' });
  return true;
}


function navigateSelectedMedia(view: Parameters<Command>[0], direction: -1 | 1): boolean {
  const selected = selectedSemanticBlocks(view.state);
  if (selected?.length !== 1 || !['Embed', 'Image'].includes(selected[0].kind)) return false;
  const block = selected[0], doc = view.state.doc;
  const edge = direction < 0 ? block.from : block.to;
  const number = doc.lineAt(edge).number + direction;
  if (number < 1) return true;
  if (number > doc.lines) {
    // The previous embed navigation contract creates an editable line
    // on moving beyond the document's final rendered embed.
    view.dispatch({ changes: { from: doc.length, insert: '\n' },
      selection: EditorSelection.cursor(doc.length + 1), effects: setSemanticBlockMode.of(false),
      userEvent: 'input.semanticBlock.enter', scrollIntoView: true });
    return true;
  }
  const line = doc.line(number);
  const adjacent = semanticBlocks(view.state)?.find(unit => unit.from <= line.to && unit.to >= line.from &&
    ['Embed', 'Image', 'Table'].includes(unit.kind));
  if (adjacent) {
    applySemanticSelection(view, selectionForAtomicSources(view.state, [adjacent]));
    return true;
  }
  view.dispatch({ selection: EditorSelection.cursor(direction < 0 ? line.to : line.from),
    effects: setSemanticBlockMode.of(false), userEvent: 'select.semanticBlock.exit', scrollIntoView: true });
  return true;
}

/** Expand from actual selection coverage, never a keypress counter.
 * Ordinary text starts at the active document line (including visual
 * wraps), then expands directly to all document blocks. Fenced code
 * has its own inner content scope. The existing source resolver
 * and fold/atomic guards remain the authority for every block stage. */
const progressiveSelectAll: Command = view => {
  if (!ownsRootInput(view)) return false;
  if (!semanticBlocks(view.state)) forceParsing(view, view.state.doc.length, 100);
  const state = view.state;
  const { main, ranges } = state.selection;
  if (inSemanticBlockMode(state)) {
    const all = allSemanticSelection(state);
    if (all && !state.selection.eq(all)) applySemanticSelection(view, all, false);
    return true;
  }
  if (!state.doc.length) return true;
  // A fully selected root takes priority over the caret's containing
  // scope. A reverse range is equally complete.
  if (ranges.length === 1 && main.from === 0 && main.to === state.doc.length) {
    applySemanticSelection(view, allSemanticSelection(state), false);
    return true;
  }
  const fence = ranges.length === 1 && semanticBlocks(state)?.find(block =>
    block.kind === 'FencedCode' && main.from >= block.from && main.to <= block.to);
  if (fence) {
    // Locate the real parser node (the canonical unit may also own
    // leading indentation). Reuse the existing Copy/Format resolver.
    let node = syntaxTree(state).resolveInner(Math.min(fence.from + 1, fence.to), 1);
    for (; node && node.name !== 'FencedCode'; node = node.parent!) { /* ascend */ }
    const content = node?.name === 'FencedCode' ? resolveFencedCodeTextRange(state, node.from) : null;
    if (content && content.from < content.to &&
        !(main.from === content.from && main.to === content.to)) {
      view.dispatch({ selection: EditorSelection.single(content.from, content.to), userEvent: 'select' });
      return true;
    }
    // Empty fence or complete code content: go straight to the block.
    applySemanticSelection(view, selectionForAtomicSources(state, [fence]), false);
    return true;
  }
  const line = state.doc.lineAt(main.head);
  const withinLine = ranges.length === 1 && main.from >= line.from && main.to <= line.to;
  // Do not shrink an existing multi-line/multi-range text selection.
  // An empty or already selected line has no larger local text scope.
  if (!withinLine || line.from === line.to ||
      (main.from === line.from && main.to === line.to)) {
    applySemanticSelection(view, allSemanticSelection(state), false);
    return true;
  }
  view.dispatch({ selection: EditorSelection.single(line.from, line.to), userEvent: 'select' });
  return true;
};

/** A boundary press may arm a whole structural unit; it is never an
 * ordinary character deletion within the unit. Existing legacy owners
 * remain available for isolated/ambiguous objects, not a second path
 * for canonical rendered blocks. */
function deleteAtBlockBoundary(direction: -1 | 1): Command {
  return view => {
    if (!ownsRootInput(view)) return false;
    if (inSemanticBlockMode(view.state)) return runSemanticBlockOperation(view, 'delete');
    const state = view.state;
    const { main, ranges } = state.selection;
    if (ranges.length !== 1 || !main.empty) return false;
    const line = state.doc.lineAt(main.head);
    if (main.head !== (direction < 0 ? line.from : line.to)) return false;
    const adjacent = line.number + direction;
    if (adjacent < 1 || adjacent > state.doc.lines) return false;
    if (!semanticBlocks(state)) forceParsing(view, state.doc.length, 100);
    const current = view.state;
    const block = semanticBlocks(current)?.find(unit =>
      ['Embed', 'Image', 'Table', 'FencedCode'].includes(unit.kind) &&
      current.doc.lineAt(direction < 0 ? unit.to - 1 : unit.from).number === adjacent);
    if (!block) return false;
    // Respect the accepted first-empty-line forward merge contract for
    // tables; ordinary fence editing within the block never enters here.
    if (block.kind === 'Table' && line.number === 1 && !line.length) return false;
    if (block.kind === 'Table' && !tableAtCaret(current, block.from)) return false;
    if (block.kind === 'Embed' || block.kind === 'Image') {
      // Only a concealed, rendered occurrence is atomic. The live
      // widget supplies exact provenance, including Markdown images.
      const rendered = Array.from(view.contentDOM.querySelectorAll<HTMLElement>(
        '.cm-media-block[data-block-range-from][data-block-range-to]'))
        .map(element => concealedMediaSource(view, element))
        .find(source => source && source.from >= block.from && source.to <= block.to &&
          /^[ \t]*$/.test(current.sliceDoc(block.from, source.from)) &&
          /^[ \t]*$/.test(current.sliceDoc(source.to, block.to)));
      if (!rendered) return false;
      if (/^[ \t]*$/.test(line.text)) {
        // Preserve the existing blank-line removal + selection contract
        // for embeds and extend it to standalone Markdown images. Same
        // insertion-selection effect and one admitted root transaction.
        const { from: sourceFrom, to: sourceTo } = rendered;
        const from = direction < 0 ? current.doc.line(adjacent).to : line.from;
        const to = direction < 0 ? line.to : current.doc.line(adjacent).from;
        const changes = current.changes({ from, to });
        const source = { from: changes.mapPos(sourceFrom, 1), to: changes.mapPos(sourceTo, -1) };
        const tr = current.update({ changes, selection: EditorSelection.cursor(from),
          effects: selectInsertedEmbeds([source]), scrollIntoView: true,
          userEvent: direction < 0 ? 'delete.backward' : 'delete.forward' });
        // A failed canonical transition must never perform a partial
        // deletion or leave a hidden-source caret.
        if (inSemanticBlockMode(tr.state) && selectedSemanticBlocks(tr.state)?.length === 1) view.dispatch(tr);
        return true;
      }
    }
    // All canonical kinds converge on the same exact source selection
    // and second-press validated delete command. A protected fold is
    // consumed rather than falling through to destructive text merging.
    applySemanticSelection(view, semanticBlockSpan(current, block.from, block.from));
    return true;
  };
}

/** A pointer endpoint at the near edge already touches an atom.
 * Use canonical root ownership, not raw node names or viewport DOM. */
function renderedAtomic(state: EditorState, block: SemanticBlockRange): boolean {
  if (block.kind === 'Table') return !!tableAtCaret(state, block.from);
  if (block.kind !== 'Image' && block.kind !== 'Embed') return false;
  let rendered = false;
  syntaxTree(state).iterate({ from: block.from, to: block.to, enter(node) {
    if (node.name !== block.kind || node.from < block.from || node.to > block.to ||
        !/^[ \t]*$/.test(state.sliceDoc(block.from, node.from)) ||
        !/^[ \t]*$/.test(state.sliceDoc(node.to, block.to))) return;
    rendered = state.facet(concealedMediaProjection).some(projects => projects(state, node.node));
    return false;
  } });
  return rendered;
}

function pointerBlockPromotion(state: EditorState, selection: EditorSelection): EditorSelection | null | undefined {
  const { main, ranges } = selection;
  if (state.readOnly || ranges.length !== 1 || main.empty) return undefined;
  const blocks = semanticBlocks(state);
  if (!blocks) return undefined;
  const touched = blocks.filter(block => block.from <= main.to && block.to >= main.from);
  if (!touched.some(block => renderedAtomic(state, block))) return undefined;
  const first = touched[0], last = touched[touched.length - 1];
  return main.anchor <= main.head
    ? semanticBlockSpan(state, first.from, last.from)
    : semanticBlockSpan(state, last.from, first.from);
}

const bindings: readonly KeyBinding[] = [
  { key: 'Escape', run: escape },
  { key: 'ArrowLeft', run: whenActive(view => navigateSelectedMedia(view, -1)) },
  { key: 'ArrowRight', run: whenActive(view => navigateSelectedMedia(view, 1)) },
  { key: 'ArrowUp', run: move(-1, false) },
  { key: 'ArrowDown', run: move(1, false) },
  { key: 'Shift-ArrowUp', run: move(-1, true) },
  { key: 'Shift-ArrowDown', run: move(1, true) },
  { key: 'Mod-a', run: progressiveSelectAll },
  { key: 'Enter', run: whenActive(view => enterText(view)) },
  { key: 'Shift-Enter', run: whenActive(view =>
    selectedSemanticBlocks(view.state)?.every(unit => unit.kind === 'Embed' || unit.kind === 'Image') ?? false) },
  { key: 'Mod-Shift-ArrowUp', run: whenActive(view => runSemanticBlockOperation(view, 'moveUp')) },
  { key: 'Mod-Shift-ArrowDown', run: whenActive(view => runSemanticBlockOperation(view, 'moveDown')) },
  { key: 'Backspace', run: deleteAtBlockBoundary(-1) },
  { key: 'Delete', run: deleteAtBlockBoundary(1) },
  { key: 'Mod-d', run: whenActive(view => runSemanticBlockOperation(view, 'duplicate')) },
];

/**
 * Explicitly mountable candidate. Keep this root-editable extension out
 * of the shared read-only rendering list. Native copy/paste retain their
 * existing owners with block-specific source validation. Cut is declined when the same
 * structural deletion plan would be rejected; successful cut remains
 * the existing CM6 clipboard owner, not a new writer.
 */
export function semanticBlockSelection(): Extension {
  return [
    semanticBlockMode,
    semanticBlockPaint(),
    semanticBlockMouseSelection,
    invertedEffects.of(tr => tr.docChanged && (inSemanticBlockMode(tr.startState) ||
      tr.effects.some(effect => effect.is(setSemanticBlockMode)))
      ? [setSemanticBlockMode.of(inSemanticBlockMode(tr.startState))] : []),
    EditorState.transactionFilter.of(tr => {
      // CM6 retains the original text drag anchor and recomputes the raw
      // range on each move. Publish snapped ranges and intent atomically.
      // Reversing past the last atom returns to native selection naturally.
      if (!tr.docChanged && tr.selection && tr.isUserEvent('select.pointer') &&
          !tr.effects.some(effect => effect.is(setSemanticBlockMode))) {
        const promoted = pointerBlockPromotion(tr.startState, tr.selection);
        if (promoted === null) return []; // protected fold: refuse unsafe widening
        if (promoted) return [tr, { selection: promoted, effects: setSemanticBlockMode.of(true), sequential: true }];
      }
      // Existing autocomplete, asset import and blank-line boundary
      // deletion producers carry post-change embed ranges. Translate
      // their exact provenance into the native selection in the same
      // transaction, after the existing normalization filters.
      const inserted = tr.effects.find(effect => effect.is(embedObjectSelectionChanged));
      const restored = tr.effects.find(effect => effect.is(embedCompletionPresentation));
      const sources = inserted?.is(embedObjectSelectionChanged) && inserted.value
        ? inserted.value.members ?? [inserted.value]
        : restored?.is(embedCompletionPresentation) && restored.value.mode === 'selected' &&
          (tr.isUserEvent('undo') || tr.isUserEvent('redo')) ? [restored.value] : null;
      if (sources) {
        const selection = selectionForAtomicSources(tr.state, sources);
        if (selection && (!inSemanticBlockMode(tr.startState) || !tr.docChanged ||
            tr.isUserEvent('undo') || tr.isUserEvent('redo') || preservesUnselectedBlocks(tr))) {
          return [tr, { selection, effects: setSemanticBlockMode.of(true), sequential: true }];
        }
        // Preserve the existing object owner for a nested or otherwise
        // ambiguous source until that contract is explicitly migrated.
      }
      // New table creation is an explicit document-level selection, not
      // the cell controller's Cmd+A grid selection. Keep the table's
      // creation/history effect intact; suppress the grid restoration
      // while the native block selection is active.
      if (tr.docChanged && !tr.isUserEvent('input.semanticBlock')) {
        const transition = tr.effects.find(effect => effect.is(tableSelectionTransition));
        const created = transition?.is(tableSelectionTransition) &&
          transition.value.before === null && transition.value.after?.interaction.kind === 'table'
          ? tableAtCaret(tr.state, transition.value.after.tableFrom) : null;
        const source = created ?? newMarkdownTableSource(tr);
        if (source && (!inSemanticBlockMode(tr.startState) || preservesUnselectedBlocks(tr))) {
          const selection = selectionForAtomicSources(tr.state, [source]);
          if (selection) return [tr, { selection, effects: setSemanticBlockMode.of(true), sequential: true }];
        }
      }
      if (!tr.docChanged || !inSemanticBlockMode(tr.startState)) return tr;
      if (tr.isUserEvent('delete.cut')) return planSemanticBlockOperation(tr.startState, 'delete') ?? [];
      if (tr.isUserEvent('input.semanticBlock') || tr.isUserEvent('delete.semanticBlock')) return tr;
      if (tr.isUserEvent('input.paste')) {
        if (!preservesUnselectedBlocks(tr)) return [];
        return tr.newSelection.ranges.length > 1 ? [tr, {
          selection: EditorSelection.create([tr.newSelection.main]), sequential: true,
        }] : tr;
      }
      // Ordinary typing/IME, formatting and native deletion must not
      // silently overwrite a structural selection. Undo/redo, external
      // sync and existing non-input programmatic transactions stay owned
      // by their existing paths and clear intent on document change.
      if (tr.isUserEvent('input') || tr.isUserEvent('delete')) return [];
      return tr.newSelection.ranges.length > 1 && !tr.isUserEvent('undo') && !tr.isUserEvent('redo')
        ? [tr, { selection: EditorSelection.create([tr.newSelection.main]), sequential: true }] : tr;
    }),
    Prec.highest(keymap.of(bindings)),
    EditorView.domEventHandlers({
      cut(event, view) {
        if (!inSemanticBlockMode(view.state) || planSemanticBlockOperation(view.state, 'delete')) return false;
        event.preventDefault();
        return true;
      },
      dragstart(event, view) {
        if (!inSemanticBlockMode(view.state)) return false;
        event.preventDefault();
        return true;
      },
      blur(_event, view) {
        // Only clear semantic intent, never write or relocate the root caret.
        leaveSemanticBlockMode(view);
        return false;
      },
    }),
  ];
}
