// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { history, undo, redo, undoDepth, redoDepth, toggleTabFocusMode } from '@codemirror/commands';
import { EditorSelection, EditorState, StateEffect, Transaction } from '@codemirror/state';
import { codeFolding, foldEffect, unfoldEffect, foldedRanges } from '@codemirror/language';
import { BlockType, EditorView, runScopeHandlers } from '@codemirror/view';
import { completionStatus, startCompletion } from '@codemirror/autocomplete';
import { buildEditorExtensions, buildSwitchableEditorExtensions, switchEditorMode, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { inSemanticBlockMode, applySemanticSelection, selectAtomicBlock, semanticExitPosition, nearestSemanticTextEdge, safeTextPosition } from './semanticBlockMode';
import { isFencedCodeEngaged } from '../fenced-code/fencedCodeInfoRange';
import { canPaintSemanticBlocks } from './semanticBlockPaint';
import { blockSelectionForSweep } from './semanticBlockMouseSelection';
import { semanticPaintSurfaces, semanticSurfaceBounds } from './semanticBlockGeometry';
import { getFoldRange } from '../fold/foldSemantics';
import { focusEditorAtPoint } from '../editorBottomClick';
import { semanticBlockSpan, selectionForBlocks, selectedSemanticBlocks, intersectsSemanticFold } from './semanticBlockRanges';
import { isStructuralSeparatorAt, sourceBoundaryRoles, sourceBlockScopes } from '../block-ownership/sourceBlockPartition';
import { planStructuralNormalization } from '../block-ownership/structuralNormalization';
import { createTableTransaction } from '../table/engine/tableTransaction';
import { createOwnedBlockMutationTransaction } from './ownedBlockTransaction';
import { getTaskCheckboxActivation } from '../task/taskCheckboxActivation';
import { findTaskMarkerAt } from '../task/taskEngagement';
import { toggleWrap } from '../format/formatShortcutsKeymap';
import { markdownIndentLess, markdownIndentMore } from '../indent/markdownIndentKeymap';
import { planTargetedBlockRemoval, commitTargetedBlockRemoval } from './targetedBlockRemoval';
import { removeEmbed } from '../media-presentation/embedRemovalRange';
import { commitFencedCodeRemoval } from '../fenced-code/fencedCodeActionCommit';
import { commitMediaPresentation, liveMediaActionSource, toggleMediaSource } from '../media-presentation/mediaPresentationCommit';
import { computeImagePresentationUpdate, getImagePresentation } from '../media-presentation/mediaPresentationUpdate';
import { commitFencedCodeEdit } from '../fenced-code/fencedCodeActionCommit';
import { resolveFencedCodeInfoRange, resolveFencedCodeTextRange } from '../fenced-code/fencedCodeInfoRange';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { insertedEmbedEffects } from '../embed/insertedEmbedEffects';
import { embedObjectSelectionChanged, embedObjectSelectionField, selectEmbedObject } from '../embed/embedObjectSelection';
import { embedInsertionSelection, selectInsertedEmbeds } from '../embed/embedSelectionIntent';
import { tableDeletionSelectionField } from '../table/integration/tableDeletionSelection';
import { tableCellEditor } from '../table/engine/tableCellEditor';
import { blockEntryReveal } from '../caretReveal';
import { selectNewMarkdownTable, tableSelectionHistory } from '../table/engine/tableSelectionHistory';
import { tableSelectionTransition } from '../table/engine/tableSelectionIntent';
import { markdownLanguageExtension } from '../markdownLanguage';
import { captureEditorHistory, createEditorView, syncMarkdownIntoView } from '../createEditorView';
import { ambiguousSyncRange, externalSync } from '../externalMarkdownSync';
import { structuralExitLineAdmission } from '../block-ownership/tableExitLineAdmission';
import { pasteTableBoundaryAdmission } from '../paste/pasteTableBoundaries';
import { nativeTerminalLineAdmission } from '../block-ownership/nativeTerminalLineAdmission';
import { pasteTerminalLineAdmission } from '../paste/pasteTerminalLineAdmission';
import { semanticBlockSelection } from './semanticBlockSelection';
import { tableRootSelectionSnap } from '../table/integration/tableRootSelectionSnap';
import { runSemanticBlockOperation } from './semanticBlockOperations';
import { semanticSelectionTransition } from './semanticBlockHistory';
import { semanticHistoryProof, semanticReplayIntent } from './semanticHistoryIntent';
import { obstructedRootTextCaret, planRootCaretRepair } from './rootCaretAdmission';
import { registerOverlayFocusScope, overlayFocusScopeForTarget } from '@components/overlay/overlayFocusScope';
import { attachTableOutsideClickHandling } from '../table/integration/tableOutsideClick';
import { insertRichMarkdown } from '../paste/rootPasteTransaction';
import { DEFAULT_IMAGE_UI_STATE, getImageUiState, setImageUiState, embedCompletionPresentation, validEmbedCompletionPresentation } from '../image/imageUiState';

const required: Omit<BuildEditorExtensionsOptions, 'readOnly' | 'hostPageId'> = {
  resolveWikiLink: () => undefined, resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
  resolveEmbedPdf: () => undefined, onImageClick: () => undefined,
  onOpenImageMenu: () => undefined, onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined, resolveImageSrc: () => undefined,
  resolveTag: () => undefined, resolveDate: () => undefined,
};
const views: EditorView[] = [];
const fixtures: HTMLElement[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); for (const fixture of fixtures.splice(0)) fixture.remove(); vi.restoreAllMocks(); });
function mount(doc: string, readOnly = false, admit = true, parent: HTMLElement = document.body,
  options: Partial<BuildEditorExtensionsOptions> = {}) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc, extensions: [history(), EditorState.allowMultipleSelections.of(true), ...(readOnly ? [] : [codeFolding()]),
        buildEditorExtensions({ ...required, ...options, readOnly, hostPageId: 'semantic-test' })],
    }),
    dispatchTransactions(transactions, view) {
      if (admit || !transactions.some(tr => tr.docChanged)) view.update(transactions);
    },
  });
  views.push(view);
  return view;
}
function mountReadOnlyRoot(doc: string, options: Partial<BuildEditorExtensionsOptions> = {}) {
  const view = createEditorView({
    doc, parent: document.body, readOnly: true, enableFolding: true,
    extensions: buildSwitchableEditorExtensions({ ...required, ...options, hostPageId: 'readonly-root' }, true),
  });
  views.push(view);
  return view;
}
/** Observe the actual admitted root transactions, not geometry in jsdom. */
function observeSemanticScroll(view: EditorView): boolean[] {
  const requests: boolean[] = [];
  view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
    for (const tr of update.transactions) {
      if (tr.annotation(Transaction.userEvent) === 'select.semanticBlock') requests.push(tr.scrollIntoView);
    }
  })) });
  return requests;
}

describe('production editor Tab-focus mode', () => {
  it('lets forward and reverse Tab leave editing ownership without changing Markdown or history, then resumes indentation', () => {
    const prefix = 'Parent\n';
    const doc = prefix + 'First paragraph';
    const view = createEditorView({
      doc, parent: document.body,
      extensions: buildSwitchableEditorExtensions({ ...required, hostPageId: 'tab-focus-mode' }, false),
    });
    views.push(view);
    view.focus();
    expect(document.activeElement).toBe(view.contentDOM);
    const pressTab = (shiftKey = false) => {
      // CodeMirror's real input layer checks the browser keyCode for
      // Tab-focus mode. runScopeHandlers alone bypasses that layer.
      const event = new KeyboardEvent('keydown', {
        key: 'Tab', code: 'Tab', keyCode: 9, shiftKey, bubbles: true, cancelable: true,
      });
      view.contentDOM.dispatchEvent(event);
      return event.defaultPrevented;
    };
    view.dispatch({ selection: { anchor: prefix.length } });
    const selection = view.state.selection;
    const historyDepth = undoDepth(view.state);
    expect(toggleTabFocusMode(view)).toBe(true);
    expect(pressTab()).toBe(false);
    expect(pressTab(true)).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(historyDepth);
    expect(inSemanticBlockMode(view.state)).toBe(false);

    expect(toggleTabFocusMode(view)).toBe(true);
    expect(pressTab()).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix + '    First paragraph');
    expect(pressTab(true)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    // jsdom proves event admission, not actual browser focus movement.
  });
});

describe('semantic block selection production wiring', () => {
  it('installs semantic mode on selectable roots, not passive previews, without an artificial lane', () => {
    const root = mount('One\n\nTwo');
    const readonly = mount('One', true);
    expect(root.dom.dataset.semanticBlockSelection).toBe('inactive');
    expect(root.dom.querySelector('.cm-semantic-selection-lane')).toBeNull();
    expect(readonly.dom.querySelector('.cm-semantic-selection-lane')).toBeNull();
    expect(readonly.dom.dataset.semanticBlockSelection).toBeUndefined();
    expect(inSemanticBlockMode(readonly.state)).toBe(false);
    const selectable = mountReadOnlyRoot('One\n\nTwo');
    expect(selectable.dom.dataset.semanticBlockSelection).toBe('inactive');
    expect(selectable.contentDOM.tabIndex).toBe(0);
  });
  it('uses one root history event and restores selected source on undo', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 6, 6))).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\n\nThree');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\n\nThree');
  });
  it.each(['delete', 'duplicate'] as const)('edits an independently selected nested native fold through the mounted command (%s)', operation => {
    const fence = '    ~~~js\n    literal\n    ~~~';
    const source = '- Parent\n\n' + fence + '\n\n    - Sibling\n- Outside';
    const view = mount(source);
    const opening = view.state.doc.line(3);
    const fold = getFoldRange(view.state, opening);
    expect(fold).not.toBeNull();
    view.dispatch({ effects: foldEffect.of(fold!) });
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, opening.from, opening.from))).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([fence]);
    expect(runSemanticBlockOperation(view, operation)).toBe(true);
    const expected = view.state.doc.toString();
    expect(expected.split(fence).length - 1).toBe(operation === 'duplicate' ? 2 : 0);
    expect(expected.startsWith('- Parent\n')).toBe(true);
    expect(expected.endsWith('    - Sibling\n- Outside')).toBe(true);
    expect(foldedRanges(view.state).size).toBe(operation === 'duplicate' ? 2 : 0);
    expect(inSemanticBlockMode(view.state)).toBe(operation === 'duplicate');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each(['delete', 'duplicate'] as const)('uses the live independent child selection for %s and native replay', operation => {
    const source = '- Parent\n    - Child\n        - Grandchild\n    - Sibling\n- Outside';
    const view = mount(source);
    const from = view.state.doc.line(2).from;
    const members = () => selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to));
    const child = '    - Child\n        - Grandchild';
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
    expect(members()).toEqual([child]);
    const selection = view.state.selection;
    expect(runSemanticBlockOperation(view, operation)).toBe(true);
    const expected = operation === 'delete' ? '- Parent\n    - Sibling\n- Outside' :
      '- Parent\n' + child + '\n' + child + '\n    - Sibling\n- Outside';
    expect(view.state.doc.toString()).toBe(expected);
    expect(inSemanticBlockMode(view.state)).toBe(operation === 'duplicate');
    if (operation === 'duplicate') expect(members()).toEqual([child]);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(members()).toEqual([child]);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(inSemanticBlockMode(view.state)).toBe(operation === 'duplicate');
  });

  it('preserves the selected list item across live indent, outdent and native history', () => {
    const source = '- Parent\n- Child\n- Outside';
    const view = mount(source);
    const from = view.state.doc.line(2).from;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
    expect(markdownIndentMore(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\n    - Child\n- Outside');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['    - Child']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\n    - Child\n- Outside');
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['- Child']);
  });

  it.each(['delete', 'duplicate', 'paste'] as const)('uses live whole-fold selection for %s and refuses invented collapse on history replay', operation => {
    const section = '# Section\nBody';
    const source = section + '\n# Next\nVisible';
    const view = mount(source);
    const fold = getFoldRange(view.state, view.state.doc.line(1))!;
    expect(fold).not.toBeNull();
    view.dispatch({ effects: foldEffect.of(fold) });
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(section);
    expect(foldedRanges(view.state).size).toBe(1);
    if (operation === 'paste') expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '# New\nText' }])).toBe(true);
    else expect(runSemanticBlockOperation(view, operation)).toBe(true);
    const expected = operation === 'delete' ? '# Next\nVisible' :
      operation === 'duplicate' ? section + '\n' + source : '# New\nText\n# Next\nVisible';
    expect(view.state.doc.toString()).toBe(expected);
    expect(foldedRanges(view.state).size).toBe(operation === 'duplicate' ? 2 : 0);
    expect(inSemanticBlockMode(view.state)).toBe(operation !== 'delete');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    // Native undo may not restore a consumed fold. Selection is only
    // restored if the existing native collapse is still exact.
    const restored = foldedRanges(view.state).size === 1;
    expect(inSemanticBlockMode(view.state)).toBe(restored);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    if (operation === 'duplicate' && foldedRanges(view.state).size !== 2)
      expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('admits an exact proven disjoint selection before the replay reaches view listeners', () => {
    const doc = 'First\nSecond\nThird\nFourth';
    const view = mount(doc);
    expect(applySemanticSelection(view, EditorSelection.create([
      EditorSelection.range(5, 0),
      EditorSelection.range(13, 18),
    ], 0))).toBe(true);
    const selected = view.state.selection;
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('Second\nFourth');
    expect(undo({ state: view.state, dispatch: replay => {
      expect(replay.newSelection.eq(selected)).toBe(true);
      expect(inSemanticBlockMode(replay.state)).toBe(true);
      view.update([replay]);
    } })).toBe(true);
    expect(view.state.selection.eq(selected)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undo(view)).toBe(true);
    expect(view.state.selection.eq(selected)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it.each([false, true])('repairs a concealed embed history caret while retaining intentional source editing (revealed=%s)', revealed => {
    const embed = '![[Missing]]';
    const doc = 'Before\n' + embed + '\nAfter';
    const view = mount(doc);
    const from = doc.indexOf(embed);
    const caret = from + 3;
    view.dispatch({ selection: { anchor: caret }, effects: setImageUiState.of({
      pos: from, to: from + embed.length, state: { ...DEFAULT_IMAGE_UI_STATE, revealed: true },
    }) });
    view.dispatch({ changes: { from: caret, to: caret + 1, insert: 'X' },
      selection: { anchor: caret + 1 }, userEvent: 'input.type' });
    if (!revealed) view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(safeTextPosition(view.state, view.state.selection.main.head)).toBe(true);
    if (revealed) {
      expect(getImageUiState(view.state, from, from + embed.length).revealed).toBe(true);
      expect(view.state.selection.main.head).toBe(caret);
    } else {
      expect(getImageUiState(view.state, from, from + embed.length).revealed).toBe(false);
      expect(view.state.selection.main.head < from || view.state.selection.main.head > from + embed.length).toBe(true);
    }
    expect(undoDepth(view.state)).toBe(0);
    expect(redoDepth(view.state)).toBe(1);
  });

  it('does not promote native whole-paragraph history selection without semantic proof', () => {
    const view = mount('First\nSecond');
    const selection = EditorSelection.single(0, 5);
    view.dispatch({ selection });
    view.dispatch({ changes: { from: 0, to: 5, insert: 'Other' },
      selection: { anchor: 5 }, userEvent: 'input.type' });
    expect(undo(view)).toBe(true);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.dom.dataset.semanticBlockPaint).toBe('native');
  });
  it('restores semantic history when a passive bookkeeping transaction follows replay in a batch', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 5, 5))).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(undo({ state: view.state, dispatch: replay => {
      const bookkeeping = replay.state.update({ annotations: Transaction.addToHistory.of(false) });
      view.update([replay, bookkeeping]);
    } })).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Two');
  });

  it('does not restore an earlier history selection over a newer explicit caret in a batch', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 5, 5))).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(undo({ state: view.state, dispatch: replay => {
      const caret = replay.state.update({ selection: { anchor: 1 }, userEvent: 'select.pointer' });
      view.update([replay, caret]);
    } })).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.head).toBe(1);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });

  it('retains state, selection and history when host admission refuses a block mutation', () => {
    const view = mount('One\n\nTwo', false, false);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 1, 1))).toBe(true);
    const before = view.state;
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('replaces a single semantic selection with rich Markdown through one admitted paste and undo', () => {
    const onSelectionBlocked = vi.fn(), importFile = vi.fn(), onFailed = vi.fn();
    const view = mount('Before\n\nAfter', false, true, document.body, {
      pasteAssets: () => ({ onSelectionBlocked, importFile, onFailed }),
    });
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [], getData: (type: string) => type === 'text/html'
        ? '<p><strong>Bold</strong></p><p>Another paragraph</p>'
        : type === 'text/plain' ? 'Bold\n\nAnother paragraph' : '' },
    });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('**Bold**\nAnother paragraph\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('**Bold**\nAnother paragraph');
    expect(onSelectionBlocked).not.toHaveBeenCalled();
    expect(importFile).not.toHaveBeenCalled();
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it.each([0, 1])('replaces all disjoint semantic runs once at the last document-order run (main %i)', mainIndex => {
    const doc = 'A\nB\nC\nD\nE';
    const view = mount(doc);
    view.focus();
    const selection = EditorSelection.create([EditorSelection.range(3, 2), EditorSelection.range(7, 6)], mainIndex);
    expect(applySemanticSelection(view, selection)).toBe(true);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      files: [], getData: (type: string) => type === 'text/plain' ? 'First\nSecond' : '',
    } });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('A\nC\nFirst\nSecond\nE');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('First\nSecond');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('A\nC\nFirst\nSecond\nE');
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('First\nSecond');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it('uses the same last-run destination for text-only rich HTML', () => {
    const view = mount('A\nB\nC\nD\nE');
    view.focus();
    const selection = EditorSelection.create([EditorSelection.range(3, 2), EditorSelection.range(7, 6)], 0);
    expect(applySemanticSelection(view, selection)).toBe(true);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      files: [], getData: (type: string) => type === 'text/html' ? '<p><strong>First</strong></p><p>Second</p>'
        : type === 'text/plain' ? 'First\nSecond' : '',
    } });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('A\nC\n**First**\nSecond\nE');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('**First**\nSecond');
    expect(undoDepth(view.state)).toBe(1);
  });

  it('consumes an unsafe disjoint semantic paste without partial deletion or native replication', () => {
    const doc = 'A\nB\nC\nD\nE';
    const view = mount(doc);
    view.focus();
    const selection = EditorSelection.create([EditorSelection.range(3, 2), EditorSelection.range(7, 6)], 0);
    expect(applySemanticSelection(view, selection)).toBe(true);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      files: [], getData: (type: string) => type === 'text/plain' ? '```js' : '',
    } });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('reports a blocked image-bearing rich paste once without starting an asset import', () => {
    const onSelectionBlocked = vi.fn(), importFile = vi.fn(), onFailed = vi.fn();
    const view = mount('Before\n\nAfter', false, true, document.body, {
      pasteAssets: () => ({ onSelectionBlocked, importFile, onFailed }),
    });
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [], getData: (type: string) => type === 'text/html'
        ? '<p><strong>Bold</strong></p><img src="data:image/png;base64,AAAA">'
        : type === 'text/plain' ? 'Bold' : '' },
    });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onSelectionBlocked).toHaveBeenCalledTimes(1);
    expect(importFile).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe('Before\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it('rejects native typing over semantic ranges and unsafe pasted fences', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 6, 6))).toBe(true);
    view.dispatch({ changes: { from: 5, to: 8, insert: 'x' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    view.dispatch({ changes: { from: 5, to: 8, insert: '```js' }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    view.dispatch({ changes: { from: 5, to: 8, insert: 'Safe' }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe('One\n\nSafe\n\nThree');
  });
});

describe('atomic widget migration on the editable root', () => {
  const press = (view: EditorView, key: string) => {
    view.focus();
    return runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor');
  };
  it('selects an inserted standalone embed as an actual native range in its insertion transaction', () => {
    const view = mount('');
    const source = '![[missing-note]]';
    const changes = { from: 0, insert: source };
    const scratch = view.state.update({ changes }).state;
    view.dispatch({ changes, selection: { anchor: source.length },
      effects: insertedEmbedEffects(scratch, 0, source.length), userEvent: 'input.complete' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.empty).toBe(false);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(source);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(undoDepth(view.state)).toBe(1);
  });
  it('selects a rendered embed through its original widget entry point, then deletes only its reference', () => {
    const source = '![[missing-note]]';
    const view = mount(source + '\n\nUnrelated');
    selectEmbedObject(view, 0, source.length);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('\nUnrelated');
  });
  it('uses the shared root owner for explicit whole-table selection, without mounting a nested cell', () => {
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const view = mount(table + '\n\nAfter');
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectBlock(0)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(table.length);
    expect(controller.nested).toBeNull();
  });
  it('selects a canonical embed by pointer without requesting scroll, and reveals on keyboard navigation', () => {
    const embed = '![[Missing]]';
    const doc = 'Before\n\n' + embed + '\n\nAfter';
    const view = mount(doc);
    const requests = observeSemanticScroll(view);
    const from = doc.indexOf(embed);
    const widget = view.contentDOM.querySelector<HTMLElement>('.cm-media-block[data-block-range-from]')!;
    expect(widget).not.toBeNull();
    widget.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    // Missing widgets may own either pointerdown or click. Only deliver
    // the latter when the pointerdown did not already select the block.
    if (!inSemanticBlockMode(view.state)) {
      widget.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    }
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(from);
    expect(view.state.selection.main.to).toBe(from + embed.length);
    expect(requests).toEqual([false]);
    expect(view.hasFocus).toBe(true);
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
    expect(requests).toEqual([false, true]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([{metaKey: true, ctrlKey: false}, {metaKey: false, ctrlKey: true}])(
    'replaces rather than toggles atomic selection with modifiers and keeps Shift extension', modifier => {
      const embed = '![[Missing]]';
      const doc = embed + '\n\nText\n\n' + embed;
      const view = mount(doc);
      const requests = observeSemanticScroll(view);
      const last = doc.lastIndexOf(embed);
      expect(selectAtomicBlock(view, 0, embed.length)).toBe(true);
      expect(requests).toEqual([true]);
      expect(selectAtomicBlock(view, last, doc.length, { ...modifier, shiftKey: false })).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.from)).toEqual([last]);
      expect(requests).toEqual([true, false]);
      expect(selectAtomicBlock(view, last, doc.length, { ...modifier, shiftKey: false })).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.from)).toEqual([last]);
      expect(requests).toEqual([true, false, false]);
      expect(selectAtomicBlock(view, 0, embed.length, { metaKey: false, ctrlKey: false, shiftKey: true })).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.length).toBe(5);
      expect(requests).toEqual([true, false, false, false]);
      expect(view.state.doc.toString()).toBe(doc);
      expect(undoDepth(view.state)).toBe(0);
    });

  it('extends root block selection to a table via Shift-click on its frame', () => {
    const table = '| A | B |\n| --- | --- |\n| x | y |';
    const source = 'Before\n\n' + table + '\n\nAfter';
    const view = mount(source);
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const requests = observeSemanticScroll(view);
    const frame = view.dom.querySelector('.cm-table-wrapper')!;
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, shiftKey: true });
    frame.dispatchEvent(event);
    expect(requests).toEqual([false]);
    expect(event.defaultPrevented).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Table']);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(source.indexOf(table) + table.length);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not hand a protected canonical atomic block back to the legacy owner', () => {
    const embed = '![[Missing]]', doc = '# Heading\n\n' + embed + '\n\nAfter';
    const view = mount(doc);
    const from = doc.indexOf(embed), to = from + embed.length;
    view.dispatch({ effects: foldEffect.of({ from: view.state.doc.line(1).to, to }) });
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    selectEmbedObject(view, from, to);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('selects a genuinely independent nested embed without a legacy object lane', () => {
    const embed = '![[Nested]]', doc = 'Before\n\n- Parent\n\n    ' + embed + '\n\nAfter';
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 1, 1))).toBe(true);
    const from = doc.indexOf(embed), to = from + embed.length;
    selectEmbedObject(view, from, to);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['    ' + embed]);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([
    ['    ~~~\n    body\n    ~~~', 'FencedCode'],
    ['    ***', 'HorizontalRule'],
    ['    ![[Nested]]', 'Embed'],
  ] as const)('arms only the independently owned nested object in both directions: %s', (object, kind) => {
    for (const key of ['Backspace', 'Delete']) {
      const doc = '- Parent\n    # Before\n' + (kind === 'HorizontalRule' ? '\n' : '') + object + '\n    # After\n\nEnd';
      const view = mount(doc);
      const child = sourceBlockScopes(view.state)?.find(scope =>
        scope.parent && scope.range.kind === kind && view.state.sliceDoc(scope.range.from, scope.range.to) === object);
      expect(child).toBeDefined();
      const at = key === 'Backspace' ? view.state.doc.toString().indexOf('    # After') :
        view.state.doc.toString().indexOf('    # Before') + '    # Before'.length;
      view.dispatch({ selection: { anchor: at } });
      expect(view.state.selection.main.head).toBe(at);
      const depth = undoDepth(view.state);
      expect(press(view, key)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([object]);
      expect(view.state.doc.toString()).toBe(doc);
      expect(undoDepth(view.state)).toBe(depth);
      expect(press(view, key)).toBe(true);
      expect(view.state.doc.toString()).toBe('- Parent\n    # Before\n    # After\n\nEnd');
      expect(undoDepth(view.state)).toBe(depth + 1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([object]);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('- Parent\n    # Before\n    # After\n\nEnd');
    }
  });

  it('removes one genuine nested editable blank while selecting only the adjacent child', () => {
    const object = '    ~~~\n    body\n    ~~~';
    const doc = '- Parent\n    # Before\n' + object + '\n\n\n    # After\n\nEnd';
    const view = mount(doc);
    const scopes = sourceBlockScopes(view.state)!;
    const fence = scopes.find(scope => scope.range.kind === 'FencedCode')!;
    const blank = scopes.find(scope => scope.parent === fence.parent && scope.range.kind === 'BlankLine' &&
      scope.range.from > fence.range.to && scope.range.from < view.state.doc.toString().indexOf('    # After'))!;
    expect(blank).toBeDefined();
    view.dispatch({ selection: { anchor: blank.range.from } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([object]);
    expect(view.state.doc.toString()).toBe(doc.replace('\n\n\n    # After', '\n\n    # After'));
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([object]);
  });

  it('rejects partial canonical source provenance instead of selecting the enclosing block', () => {
    const source = '![[Missing]]';
    const view = mount(source + '\n\nAfter');
    selectEmbedObject(view, 0, source.length - 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
  });

  it('does not widen a mixed inline image to the entire paragraph', () => {
    const image = '![alt](https://example.test/image.png)';
    const view = mount('Before ' + image + ' after');
    expect(selectAtomicBlock(view, 7, 7 + image.length)).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
  });
  it('retains internal disjoint source projection for standalone embeds and fences', () => {
    const embed = '![[missing-note]]', fence = '```js\nconst x = 1\n```';
    const source = embed + '\n\nBetween\n\n' + fence;
    const view = mount(source);
    const units = sourceBoundaryRoles(view.state)!.selectable;
    const first = units.find(unit => unit.kind === 'Embed')!, last = units.find(unit => unit.kind === 'FencedCode')!;
    expect(applySemanticSelection(view, selectionForBlocks(view.state, [first, last], last))).toBe(true);
    expect(view.state.selection.ranges.length).toBe(2);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Embed', 'FencedCode']);
  });
});

describe('completed media paste in the real root editor', () => {
  function pasteText(view: EditorView, text: string) {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [], getData: (type: string) => type === 'text/plain' ? text : '' },
    });
    view.contentDOM.dispatchEvent(event);
    return event;
  }

  it('converts a recognised image URL directly to a selected image in one history event', () => {
    const view = mount('');
    const url = 'https://example.com/photo.png?width=800';
    const image = '![](' + url + ')';
    expect(pasteText(view, url).defaultPrevented).toBe(true);
    expect(view.state.doc.toString().trimEnd()).toBe(image);
    expect(getImageUiState(view.state, 0, image.length).pendingFirstLeave).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(block => block.kind)).toEqual(['Image']);
    expect(view.dom.querySelector('.cm-media-block')).not.toBeNull();
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(block => block.kind)).toEqual(['Image']);
  });

  it.each(['![[Assets/photo.png]]', '![[Assets/report.pdf]]', '![](https://example.com/photo.png)'])(
    'renders complete pasted source, but not manually typed source: %s', media => {
      const view = mount('');
      view.dispatch({ changes: { from: 0, insert: media }, selection: { anchor: media.length }, userEvent: 'input.paste' });
      expect(getImageUiState(view.state, 0, media.length).pendingFirstLeave).toBe(false);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(undoDepth(view.state)).toBe(1);
      const typed = mount('');
      typed.dispatch({ changes: { from: 0, insert: media }, selection: { anchor: media.length }, userEvent: 'input.type' });
      expect(getImageUiState(typed.state, 0, media.length).pendingFirstLeave).toBe(true);
      expect(inSemanticBlockMode(typed.state)).toBe(false);
    });

  it.each([['photo.png', 'image/png'], ['report.pdf', 'application/pdf']])(
    'imports and selects a local %s at the caret in one undoable transaction', async (name, type) => {
      const importFile = vi.fn(async () => 'Assets/' + name);
      const view = mount('', false, true, document.body, {
        pasteAssets: () => ({ importFile, onFailed: vi.fn() }),
      });
      const bytes = new Uint8Array([1, 2, 3]);
      const file = new File([bytes], name, { type });
      Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { files: [file], getData: () => '' } });
      view.contentDOM.dispatchEvent(event);
      await new Promise(resolve => setTimeout(resolve, 0));
      const source = '![[Assets/' + name + ']]';
      expect(importFile).toHaveBeenCalledTimes(1);
      expect(view.state.doc.toString().trimEnd()).toBe(source);
      expect(getImageUiState(view.state, 0, source.length).pendingFirstLeave).toBe(false);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Embed']);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('');
      expect(redo(view)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(true);
    });

  it('does not auto-render a URL pasted into an unfinished image destination', () => {
    const view = mount('![Text]()');
    const url = 'https://example.com/photo.png';
    view.dispatch({ selection: { anchor: 8 } });
    // Classification tests cover the native fallback. Exercise CM6's
    // actual partial-source transaction without dispatching the paste twice.
    view.dispatch({ changes: { from: 8, insert: url }, selection: { anchor: 8 + url.length }, userEvent: 'input.paste' });
    expect(getImageUiState(view.state, 0, view.state.doc.line(1).to).pendingFirstLeave).toBe(true);
  });
});

describe('atomic entrypoint interaction parity', () => {
  function press(view: EditorView, key: string): boolean {
    view.focus();
    return runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor');
  }
  it('navigates text, media and actual blank blocks with all four arrow keys', () => {
    const embed = '![[Missing]]', doc = 'Before\n\n' + embed + '\n\nAfter';
    const view = mount(doc);
    const from = doc.indexOf(embed);
    const source = () => selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to));
    expect(selectAtomicBlock(view, from, from + embed.length)).toBe(true);
    expect(press(view, 'ArrowDown')).toBe(true);
    expect(source()).toEqual(['']);
    expect(press(view, 'ArrowDown')).toBe(true);
    expect(source()).toEqual(['After']);
    expect(press(view, 'ArrowLeft')).toBe(true);
    expect(source()).toEqual(['']);
    expect(press(view, 'ArrowLeft')).toBe(true);
    expect(source()).toEqual([embed]);
    expect(press(view, 'ArrowUp')).toBe(true);
    expect(source()).toEqual(['']);
    expect(press(view, 'ArrowUp')).toBe(true);
    expect(source()).toEqual(['Before']);
    expect(press(view, 'ArrowRight')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(source()).toEqual(['']);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([{metaKey: true}, {ctrlKey: true}])('does not create native secondary cursors on modifier-click', modifier => {
    const doc = 'Before\n\nAfter';
    // createEditorView, rather than the lower-level extension stack,
    // installs the native secondary-cursor policy in production.
    const view = createEditorView({ doc, parent: document.body,
      extensions: buildEditorExtensions({ ...required, readOnly: false, hostPageId: 'modifier-click' }) });
    views.push(view);
    const event = new MouseEvent('mousedown', { button: 0, ...modifier });
    const policies = view.state.facet(EditorView.clickAddsSelectionRange);
    expect(policies).toHaveLength(1);
    expect(policies[0]!(event)).toBe(false);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, doc.length))).toBe(true);
    // Exercise the existing native pointer transaction boundary. Native
    // layout/caret hit testing is checked in the real app, not jsdom.
    view.dispatch({ selection: { anchor: 2 }, userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.ranges).toHaveLength(1);
    expect(view.state.selection.main.head).toBe(2);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('selects canonical Markdown images on click and opens them on double-click', () => {
    const source = '![alt](https://example.test/image.png)';
    const open = vi.fn();
    const view = mount(source + '\n\nAfter', false, true, document.body, { onImageClick: () => open });
    const button = view.contentDOM.querySelector<HTMLButtonElement>('.cm-image-button')!;
    expect(button).not.toBeNull();
    const requests = observeSemanticScroll(view);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(requests).toEqual([false]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(open).not.toHaveBeenCalled();
    button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    expect(open).toHaveBeenCalledTimes(1);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
    expect(open).toHaveBeenCalledTimes(2);
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
  });

  it.each(['![alt](https://example.test/image.png)', '![[image.png]]'])(
    'preserves the writing caret through a media double-click (%s)', source => {
      const open = vi.fn();
      const view = mount(source + '\n\n> First quote\n\nAfter', false, true, document.body, {
        onImageClick: () => open,
        resolveEmbedImage: () => () => ({
          status: 'image', url: 'https://example.test/image.png', copyUrl: 'image.png', alt: 'Image',
        }),
      });
      view.focus();
      const doc = view.state.doc;
      view.dispatch({ selection: { anchor: doc.length } });
      const original = view.state.selection;
      const historyDepth = undoDepth(view.state);
      const click = (type: string, detail: number) => view.contentDOM.querySelector<HTMLButtonElement>('.cm-image-button')!
        .dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail, button: 0 }));
      click('click', 1);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(open).not.toHaveBeenCalled();
      click('click', 2);
      click('dblclick', 2);
      expect(open).toHaveBeenCalledTimes(1);
      expect(view.state.selection.eq(original)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.doc).toBe(doc);
      expect(undoDepth(view.state)).toBe(historyDepth);
    },
  );

  it('does not replace an explicitly selected image with an earlier writing caret on a later viewing gesture', () => {
    const source = '![alt](https://example.test/image.png)';
    const open = vi.fn();
    const view = mount(source + '\n\nAfter', false, true, document.body, { onImageClick: () => open });
    view.focus();
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    const click = (type: string, detail: number) => view.contentDOM.querySelector<HTMLButtonElement>('.cm-image-button')!
      .dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail, button: 0 }));
    click('click', 1);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    const selected = view.state.selection;
    click('click', 1);
    click('click', 2);
    click('dblclick', 2);
    expect(open).toHaveBeenCalledTimes(1);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(selected)).toBe(true);
  });

  it('does not restore a stale writing caret when the source changes between media clicks', () => {
    const image = '![alt](https://example.test/image.png)';
    const source = image + '\n\nAfter';
    const open = vi.fn();
    const view = mount(source, false, true, document.body, { onImageClick: () => open });
    view.focus();
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    const originalDoc = view.state.doc;
    const click = (type: string, detail: number) => view.contentDOM.querySelector<HTMLButtonElement>('.cm-image-button')!
      .dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail, button: 0 }));
    click('click', 1);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    const changed = source + ' changed';
    syncMarkdownIntoView(view, changed);
    expect(view.state.doc).not.toBe(originalDoc);
    expect(view.state.doc.toString()).toBe(changed);
    click('click', 2);
    const selected = view.state.selection;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    click('dblclick', 2);
    expect(open).toHaveBeenCalledTimes(1);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(selected)).toBe(true);
    expect(view.state.doc.toString()).toBe(changed);
  });

  it('keeps read-only wiki image double-click and ordinary image single-click viewing actions', () => {
    const open = vi.fn();
    const options: Partial<BuildEditorExtensionsOptions> = {
      onImageClick: () => open,
      resolveEmbedImage: () => () => ({
        status: 'image', url: 'https://example.test/image.png', copyUrl: 'image.png', alt: 'Image',
      }),
    };
    const wiki = mount('![[image.png]]', true, true, document.body, options);
    const wikiButton = wiki.contentDOM.querySelector<HTMLButtonElement>('.cm-image-button')!;
    expect(wikiButton).not.toBeNull();
    wikiButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(open).not.toHaveBeenCalled();
    wikiButton.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    expect(open).toHaveBeenCalledTimes(1);
    const markdown = mount('![alt](https://example.test/image.png)', true, true, document.body, options);
    markdown.contentDOM.querySelector<HTMLButtonElement>('.cm-image-button')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(open).toHaveBeenCalledTimes(2);
    expect(inSemanticBlockMode(wiki.state)).toBe(false);
    expect(inSemanticBlockMode(markdown.state)).toBe(false);
  });

  it('first Backspace arms the whole table, second deletes only the selected source', () => {
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const doc = table + '\nAfter';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: table.length + 1 } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(tableDeletionSelectionField, false)).toBeNull();
    expect(press(view, 'Delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('After');
  });
  it('Escape enters and exits block selection without a scroll request', () => {
    const doc = ['First block', ...Array.from({ length: 60 }, (_, i) => 'Paragraph ' + i)].join('\n\n');
    const view = mount(doc);
    view.focus();
    view.dispatch({ selection: { anchor: 2 } });
    const requests = observeSemanticScroll(view);
    expect(press(view, 'Escape')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(requests).toEqual([false]);
    expect(press(view, 'Escape')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.hasFocus).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it.each(['Escape', 'Enter'])('%s exits semantic selection with its own scroll intent', key => {
    const doc = ['First block', ...Array.from({ length: 60 }, (_, i) => 'Paragraph ' + i)].join('\n\n');
    const view = mount(doc);
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0), 'preserve')).toBe(true);
    const expected = semanticExitPosition(view.state);
    const requests: boolean[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) {
        if (tr.annotation(Transaction.userEvent) === 'select.semanticBlock.exit') requests.push(tr.scrollIntoView);
      }
    })) });
    view.scrollDOM.scrollTop = 600;
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true,
    }), 'editor')).toBe(true);
    expect(requests).toEqual([key === 'Enter']);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.hasFocus).toBe(key === 'Enter');
    expect(view.state.selection.main.head).toBe(expected);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('uses the same safe text exit for Escape even with unrelated rendered widgets', () => {
    const embed = '![[Missing]]', doc = 'Before\n' + embed + '\nAfter\n\n![[Other]]';
    const view = mount(doc);
    const from = doc.indexOf(embed), to = from + embed.length;
    expect(view.contentDOM.querySelectorAll('.cm-media-block').length).toBe(2);
    expect(selectAtomicBlock(view, from, to)).toBe(true);
    expect(semanticExitPosition(view.state)).toBe(to + 1);
    expect(press(view, 'Escape')).toBe(true);
    expect(view.state.selection.main.head).toBe(to + 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.hasFocus).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not exit onto the concealed source of another widget', () => {
    const a = '![[First]]', b = '![[Second]]';
    const view = mount(a + '\n' + b);
    expect(selectAtomicBlock(view, 0, a.length)).toBe(true);
    expect(semanticExitPosition(view.state)).toBeNull();
    expect(press(view, 'Escape')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.hasFocus).toBe(false);
    expect(view.state.doc.toString()).toBe(a + '\n' + b);
  });

  it('selects a terminal embed without removing its sole editable line', () => {
    const embed = '![[missing-note]]';
    const view = mount(embed + '\n');
    view.dispatch({ selection: { anchor: embed.length + 1 } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe(embed + '\n');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(undoDepth(view.state)).toBe(0);
    expect(press(view, 'Escape')).toBe(true);
    expect(view.state.doc.toString()).toBe(embed + '\n');
    expect(view.state.selection.main.head).toBe(embed.length + 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.hasFocus).toBe(false);
  });
  it('preserves table creation bookmark identity when composing a selection-only correction', () => {
    const state = EditorState.create({ doc: 'Text' });
    const effect = tableSelectionTransition.of({ before: null,
      after: { tableFrom: 0, interaction: { kind: 'table', cell: { row: 0, col: 0 } } } });
    expect(effect.map(state.changes())).toBe(effect);
    const mapped = effect.map(state.changes({ from: 0, insert: 'Before\\n\\n' }));
    expect(mapped).not.toBe(effect);
    expect(mapped?.value.after?.tableFrom).toBe(0);
  });
  it.each(['Before', '![Photo|fit](https://example.com/a.jpg)', '![[photo.jpg|fit]]'])('creates and selects a shortcut table adjacent to %s', before => {
    const doc = before + '\n|-|\nAfter';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: before.length + 4 } });
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe(before + '\n\n|   |   |   |\n|---|---|---|\n|   |   |   |\n\nAfter');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.dom.querySelector('.cm-table-widget')).not.toBeNull();
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
  });
  it('creates a table through the grid paste owner and publishes its root selection in one edit', () => {
    const view = mount('');
    expect(view.plugin(tableCellEditor)?.pasteNewTable([['Name', 'Role'], ['Sam', 'Designer']])).toBe(true);
    expect(view.state.doc.toString()).toContain('| Sam | Designer |\n');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toContain('| Sam | Designer |\n');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
    expect(undoDepth(view.state)).toBe(1);
    expect(redoDepth(view.state)).toBe(0);
    // The owner is history intent, not the selection/focus at the time
    // of undo. Dismissing selection must not downgrade creation to a grid.
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
  });
  it('restores root creation history independently of the table controller and projection', () => {
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: '',
        extensions: [history(), tableRootSelectionSnap(), semanticBlockSelection(),
          markdownLanguageExtension(), tableSelectionHistory, selectNewMarkdownTable],
      }),
    });
    views.push(view);
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    expect(view.plugin(tableCellEditor)).toBeNull();
    view.dispatch({ changes: { from: 0, insert: table }, selection: { anchor: table.length }, userEvent: 'input.paste' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    // History must restore the admitted block even after a later caret move.
    view.dispatch({ selection: { anchor: table.length } });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('');
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(table + '\n');
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(table);
      expect(undoDepth(view.state)).toBe(1);
      expect(redoDepth(view.state)).toBe(0);
    }
    expect(view.plugin(tableCellEditor)).toBeNull();
  });
  it('selects a newly pasted table at document scope rather than selecting its cells', () => {
    const view = mount('');
    const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    view.dispatch({ changes: { from: 0, insert: table }, selection: { anchor: table.length }, userEvent: 'input.paste' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(table + '\n');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(undoDepth(view.state)).toBe(1);
  });
});

describe('native pointer range promotion at rendered root atoms', () => {
  const media: Partial<BuildEditorExtensionsOptions> = {
    resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
    resolveEmbedPdf: () => path => path.endsWith('.pdf')
      ? { status: 'unresolved', title: 'Missing PDF' } : { status: 'non-pdf' },
  };
  const pointer = (view: EditorView, anchor: number, head: number) =>
    view.dispatch({ selection: { anchor, head }, userEvent: 'select.pointer' });

  it.each([
    ['Embed', '![[Missing]]'],
    ['Embed', '![[Missing.pdf]]'],
    ['Embed', '![[Missing.unknown]]'],
    ['Image', '![alt](https://example.test/image.png)'],
    ['Table', '| A | B |\n| --- | --- |\n| 1 | 2 |'],
  ])('promotes on the near edge, spans full blocks, and reverses to native text: %s', (kind, atom) => {
    const before = 'Before text', after = 'After text';
    const doc = before + '\n\n' + atom + '\n\n' + after;
    const view = mount(doc, false, true, document.body, media);
    const start = before.length + 2, end = start + atom.length, afterStart = end + 2;
    const forwardAnchor = 2, reverseAnchor = afterStart + 4;
    expect(view.contentDOM.querySelector(kind === 'Table' ? '.cm-table-widget' : '.cm-media-block')).not.toBeNull();

    pointer(view, forwardAnchor, before.length);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    pointer(view, forwardAnchor, start);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(view.state.selection.main.anchor).toBe(0);
    expect(view.state.selection.main.head).toBe(end);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(kind === 'Table' ? ['Paragraph', kind] : ['Paragraph', 'BlankLine', kind]);
    pointer(view, forwardAnchor, afterStart + 2);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(kind === 'Table' ? ['Paragraph', kind, 'Paragraph'] : ['Paragraph', 'BlankLine', kind, 'BlankLine', 'Paragraph']);
    pointer(view, forwardAnchor, before.length - 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.dom.dataset.semanticBlockPaint).toBe('native');
    expect(view.state.selection.main.anchor).toBe(forwardAnchor);
    expect(view.state.selection.main.head).toBe(before.length - 1);

    pointer(view, reverseAnchor, end);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.anchor).toBe(doc.length);
    expect(view.state.selection.main.head).toBe(start);
    pointer(view, reverseAnchor, 3);
    expect(view.state.selection.main.anchor).toBe(doc.length);
    expect(view.state.selection.main.head).toBe(0);
    pointer(view, reverseAnchor, afterStart + 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.anchor).toBe(reverseAnchor);
    expect(view.state.selection.main.head).toBe(afterStart + 1);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['\x60\x60\x60\n\n\x60\x60\x60', '\x60\x60\x60js\nlet x = 1;\n\x60\x60\x60'])(
    'promotes a drag from concealed fence markers across the table above and keeps promotion on subsequent moves', fence => {
      const task = '- [ ] Task with text';
      const table = '| A | B |\n| --- | --- |\n|   |   |';
      const doc = task + '\n\n' + table + '\n\n' + fence;
      const view = mount(doc);
      const fenceFrom = doc.indexOf(fence), tableFrom = doc.indexOf(table);
      // At-rest fence: the opening marker is replaced. The shared marker
      // filter must retain pointer provenance when snapping this anchor.
      view.dispatch({ selection: { anchor: 4 } });
      const first = view.state.update({
        selection: { anchor: fenceFrom + 1, head: tableFrom + table.length },
        userEvent: 'select.pointer',
      });
      expect(first.isUserEvent('select.pointer')).toBe(true);
      view.dispatch(first);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table', 'FencedCode']);
      expect(view.state.selection.main.anchor).toBe(doc.length);
      expect(view.state.selection.main.head).toBe(tableFrom);
      // The next raw pointer update still carries the original anchor,
      // even though semantic paint conceals the fence markers.
      pointer(view, fenceFrom + 1, 5);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['ListItem', 'Table', 'FencedCode']);
      expect(view.state.selection.main.anchor).toBe(doc.length);
      expect(view.state.selection.main.head).toBe(0);
      expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
      // Return to the fence without the table: text mode, not a sticky
      // block selection. No source mutation or undo entry.
      pointer(view, fenceFrom + 1, fenceFrom + 4);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.dom.dataset.semanticBlockPaint).toBe('native');
      expect(view.state.doc.toString()).toBe(doc);
      expect(undoDepth(view.state)).toBe(0);
    });

  it('preserves promotion when dragging from prose through a table into an at-rest fence', () => {
    const fence = '\x60\x60\x60\n\n\x60\x60\x60';
    const table = '| A | B |\n| --- | --- |\n|   |   |';
    const doc = 'Before\n\n' + table + '\n\n' + fence;
    const view = mount(doc);
    const from = doc.indexOf(fence);
    pointer(view, 2, from + 1);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Table', 'FencedCode']);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(doc.length);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not promote a raw, unsupported resource reference', () => {
    const doc = 'Before\n\n![[Raw.file]]\n\nAfter';
    const view = mount(doc, false, true, document.body, {
      resolveEmbedImage: () => () => ({ status: 'non-image' }),
      resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
    });
    expect(view.contentDOM.querySelector('.cm-media-block')).toBeNull();
    pointer(view, 2, doc.length - 2);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('keeps explicit source editing, ordinary text ranges and read-only selection native', () => {
    const atom = '![[Missing]]', doc = 'Before\n\n' + atom + '\n\nAfter';
    const from = 'Before\n\n'.length, to = from + atom.length;
    const view = mount(doc, false, true, document.body, media);
    view.dispatch({ selection: { anchor: from + 2 }, effects: setImageUiState.of({
      pos: from, to, state: { ...DEFAULT_IMAGE_UI_STATE, revealed: true },
    }) });
    pointer(view, from + 2, from + 5);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.anchor).toBe(from + 2);
    expect(view.state.selection.main.head).toBe(from + 5);
    const readOnly = mount(doc, true, true, document.body, media);
    pointer(readOnly, 2, doc.length - 2);
    expect(inSemanticBlockMode(readOnly.state)).toBe(false);
    const prose = mount('Before\n\nAfter');
    pointer(prose, 1, 10);
    expect(inSemanticBlockMode(prose.state)).toBe(false);
  });

  it('keeps non-pointer selection and collapsed pointer clicks on their existing paths', () => {
    const doc = 'Before\n\n![[Missing]]\n\nAfter';
    const view = mount(doc, false, true, document.body, media);
    view.dispatch({ selection: { anchor: 2, head: doc.length - 2 }, userEvent: 'select' });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    pointer(view, 2, 2);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
  });
});

describe('empty page drag ownership', () => {
  function pageFixture() {
    const page = document.createElement('div');
    page.className = 'page__content';
    const body = document.createElement('main');
    body.className = 'page__body';
    const host = document.createElement('div');
    host.className = 'markdown__editor';
    page.append(body); body.append(host);
    document.body.append(page); fixtures.push(page);
    const view = mount('One\n\nTwo\n\nThree', false, true, host);
    // jsdom has no layout. Stub only the public CM6 geometry at this
    // boundary; gesture handling and all selection transactions are real.
    vi.spyOn(view, 'documentTop', 'get').mockReturnValue(100);
    const source = [{ from: 0, to: 3, top: 0 }, { from: 4, to: 4, top: 20 },
      { from: 5, to: 8, top: 40 }, { from: 9, to: 9, top: 60 }, { from: 10, to: 15, top: 80 }];
    const block = (i: number) => ({ ...source[i]!, bottom: source[i]!.top + 20, height: 20,
      length: source[i]!.to - source[i]!.from, type: BlockType.Text }) as ReturnType<EditorView['lineBlockAt']>;
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => block(Math.max(0,
      source.findIndex(item => pos >= item.from && pos <= item.to))));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y =>
      block(Math.max(0, Math.min(source.length - 1, Math.floor(y / 20)))));
    return { view, body };
  }
  const mouse = (target: EventTarget, type: string, x: number, y: number, buttons: number) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0,
      buttons, clientX: x, clientY: y, detail: 1 }));

  it.each([
    'One', 'A long paragraph with wrapped text', '# Heading',
    '- Bullet', '1. Numbered', '- [ ] Task', '> Quote', '- [ ]',
  ])('leaves the entire non-empty editable source line to native text selection: %s', source => {
    const view = mount(source + '\n\nAfter');
    const line = view.contentDOM.querySelector<HTMLElement>('.cm-line')!;
    expect(line).not.toBeNull();
    expect(view.state.doc.lineAt(view.posAtDOM(line, 0)).text).toBe(source);
    // Observe the actual document capture owner before jsdom would need
    // native layout to compute a caret. Both ordinary and selected states
    // must decline a press anywhere on a non-empty text line.
    for (const selected of [false, true]) {
      if (selected) expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
      for (const x of [10, 500, 950]) {
        let reached = false;
        const observe = (event: MouseEvent) => {
          reached = true;
          expect(event.defaultPrevented).toBe(false);
          event.stopPropagation();
        };
        document.addEventListener('mousedown', observe, { capture: true, once: true });
        mouse(line, 'mousedown', x, 105, 1);
        document.removeEventListener('mousedown', observe, true);
        expect(reached).toBe(true);
        expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
      }
    }
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([{metaKey: true}, {ctrlKey: true}])('modifier-click on a blank line exits block selection at the clicked caret', modifier => {
    const { view } = pageFixture();
    const line = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.cm-line'))
      .find(element => view.posAtDOM(element, 0) === 4)!;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, view.state.doc.length))).toBe(true);
    vi.spyOn(view, 'posAtCoords').mockReturnValue(4);
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0,
      buttons: 1, clientX: 500, clientY: 125, detail: 1, ...modifier });
    expect(line.dispatchEvent(event)).toBe(false);
    mouse(document, 'mouseup', 500, 125, 0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.ranges).toHaveLength(1);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe(4);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['caret', 'blank block', 'all blocks'] as const)(
    'places an editable caret on a blank-line click from %s', initial => {
      const { view } = pageFixture();
      const line = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.cm-line'))
        .find(element => view.posAtDOM(element, 0) === 4)!;
      expect(line).toBeTruthy();
      if (initial === 'blank block') {
        expect(applySemanticSelection(view, semanticBlockSpan(view.state, 4, 4))).toBe(true);
      } else if (initial === 'all blocks') {
        expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, view.state.doc.length))).toBe(true);
      } else {
        view.dispatch({ selection: { anchor: 0 } });
      }
      vi.spyOn(view, 'posAtCoords').mockReturnValue(4);
      expect(mouse(line, 'mousedown', 500, 125, 1)).toBe(false);
      mouse(document, 'mouseup', 500, 125, 0);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.selection.main.empty).toBe(true);
      expect(view.state.selection.main.head).toBe(4);
      expect(view.hasFocus).toBe(true);
      expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
      expect(undoDepth(view.state)).toBe(0);
      view.dispatch({ changes: { from: 4, insert: 'Typed' },
        selection: { anchor: 9 }, userEvent: 'input.type' });
      expect(view.state.doc.toString()).toBe('One\nTyped\nTwo\n\nThree');
      expect(inSemanticBlockMode(view.state)).toBe(false);
    },
  );

  it.each([
    [150, ['', 'Two']],
    [105, ['One', '']],
  ] as const)('selects blocks when dragging from a blank line to y=%s', (endY, expected) => {
    const { view } = pageFixture();
    const line = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.cm-line'))
      .find(element => view.posAtDOM(element, 0) === 4)!;
    expect(line).toBeTruthy();
    expect(mouse(line, 'mousedown', 500, 125, 1)).toBe(false);
    mouse(document, 'mousemove', 500, endY, 1);
    mouse(document, 'mouseup', 500, endY, 0);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(expected);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
  });

  it('resolves a background dismissal before any selection transaction and admits only the final caret', () => {
    const { view, body } = pageFixture();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const initial = view.state.selection;
    const observed: { head: number; empty: boolean; reveal: boolean }[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) if (tr.selection) observed.push({
        head: tr.newSelection.main.head, empty: tr.newSelection.main.empty, reveal: tr.scrollIntoView,
      });
    })) });
    const point = vi.spyOn(view, 'posAtCoords').mockImplementation(() => {
      // Model the native geometry changing if the old intermediate exit
      // transaction has already run. The real selection owner must call
      // this while the original directed selection is still active.
      return inSemanticBlockMode(view.state) && view.state.selection.eq(initial) ? 6 : 15;
    });
    expect(mouse(body, 'mousedown', 900, 145, 1)).toBe(false);
    mouse(document, 'mouseup', 900, 145, 0);
    expect(point).toHaveBeenCalledTimes(1);
    expect(observed).toEqual([{ head: 6, empty: true, reveal: false }]);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.head).toBe(6);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
  });

  it('dismisses directly into one new bottom line without keyboard clearance', () => {
    const { view, body } = pageFixture();
    const end = view.state.doc.length + 1;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const observed: { head: number; reveal: boolean; changed: boolean }[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) if (tr.selection) observed.push({
        head: tr.newSelection.main.head, reveal: tr.scrollIntoView, changed: tr.docChanged,
      });
    })) });
    const point = vi.spyOn(view, 'posAtCoords');
    mouse(body, 'mousedown', 900, 240, 1);
    mouse(document, 'mouseup', 900, 240, 0);
    expect(observed).toEqual([{ head: end, reveal: false, changed: true }]);
    expect(point).not.toHaveBeenCalled();
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree\n');
    expect(undoDepth(view.state)).toBe(1); // Exactly one bottom insertion.
  });

  it.each([false, true])('leaves caret or block selection and focus unchanged on a separator click (selected=%s)', selected => {
    const { view } = pageFixture();
    const separator = view.contentDOM.querySelector<HTMLElement>('.cm-block-separator')!;
    expect(separator).not.toBeNull();
    view.focus();
    view.dispatch({ selection: { anchor: 2 } });
    if (selected) expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const point = vi.spyOn(view, 'posAtCoords').mockReturnValue(5);
    const initial = view.state.selection;
    const focused = document.activeElement;
    expect(mouse(separator, 'mousedown', 500, 130, 1)).toBe(false);
    expect(view.state.selection.eq(initial)).toBe(true);
    mouse(document, 'mouseup', 500, 130, 0);
    expect(point).not.toHaveBeenCalled();
    expect(inSemanticBlockMode(view.state)).toBe(selected);
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(document.activeElement).toBe(focused);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
  });

  it('starts a structural sweep from a separator without placing a caret', () => {
    const { view } = pageFixture();
    const separator = view.contentDOM.querySelector<HTMLElement>('.cm-block-separator')!;
    expect(separator).not.toBeNull();
    expect(mouse(separator, 'mousedown', 500, 130, 1)).toBe(false);
    mouse(document, 'mousemove', 520, 150, 1);
    expect(document.querySelector('.cm-semantic-block-marquee')).not.toBeNull();
    mouse(document, 'mouseup', 520, 150, 0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['', 'Two']);
    expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
  });

  it('captures either body gutter, selects whole blocks, never writes or adds history', () => {
    const { view, body } = pageFixture();
    expect(mouse(body, 'mousedown', 900, 105, 1)).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    mouse(document, 'mousemove', 900, 150, 1);
    mouse(document, 'mouseup', 900, 150, 0);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['One', '', 'Two']);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
    expect(undoDepth(view.state)).toBe(0);
    mouse(body, 'mousedown', 10, 185, 1);
    mouse(document, 'mousemove', 10, 105, 1);
    mouse(document, 'mouseup', 10, 105, 0);
    expect(view.state.selection.main.anchor).toBe(15);
    expect(view.state.selection.main.head).toBe(0);
  });

  it('shows a transient marquee only while dragging, and preserves the selected blocks on release', () => {
    const { view, body } = pageFixture();
    const marquee = () => document.querySelector<HTMLElement>('.cm-semantic-block-marquee');
    mouse(body, 'mousedown', 900, 105, 1);
    expect(marquee()).toBeNull();
    mouse(document, 'mousemove', 700, 150, 1);
    expect(marquee()?.getAttribute('aria-hidden')).toBe('true');
    expect(marquee()?.style.left).toBe('700px');
    expect(marquee()?.style.top).toBe('105px');
    expect(marquee()?.style.width).toBe('200px');
    expect(marquee()?.style.height).toBe('45px');
    mouse(document, 'mouseup', 700, 150, 0);
    expect(marquee()).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([1, 2, 3])('shows the shared marquee only while a native text drag is promoted, including reversal and release (click count %s)', detail => {
    const source = 'Before\n\n![[Missing]]\n\nAfter';
    const view = mount(source, false, true, document.body, {
      resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
    });
    const from = source.indexOf('!'), to = from + '![[Missing]]'.length;
    const line = view.contentDOM.querySelector<HTMLElement>('.cm-line')!;
    const marquee = () => document.querySelector<HTMLElement>('.cm-semantic-block-marquee');
    const pointer = (head: number) =>
      view.dispatch({ selection: { anchor: 2, head }, userEvent: 'select.pointer' });

    // jsdom cannot resolve native mouse coordinates; the real document
    // capture observer runs, then CM6's pointer transactions are supplied
    // at their public boundary. No mock semantic selection state.
    const stopBeforeNativeLayout = (event: MouseEvent) => {
      expect(event.defaultPrevented).toBe(false);
      event.stopPropagation();
    };
    document.addEventListener('mousedown', stopBeforeNativeLayout, { capture: true, once: true });
    expect(line.dispatchEvent(new MouseEvent('mousedown', {
      bubbles: true, cancelable: true, button: 0, buttons: 1, detail, clientX: 250, clientY: 105,
    }))).toBe(true);
    document.removeEventListener('mousedown', stopBeforeNativeLayout, true);
    pointer(2);
    expect(marquee()).toBeNull();
    expect(mouse(document, 'mousemove', 300, 110, 1)).toBe(true);
    pointer(5);
    expect(marquee()).toBeNull();
    expect(mouse(document, 'mousemove', 400, 150, 1)).toBe(true);
    pointer(from);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(marquee()?.getAttribute('aria-hidden')).toBe('true');
    const first = marquee();
    pointer(to + 3);
    expect(marquee()).toBe(first);
    expect(mouse(document, 'mousemove', 300, 110, 1)).toBe(true);
    pointer(4);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(marquee()).toBeNull();
    expect(mouse(document, 'mousemove', 410, 155, 1)).toBe(true);
    pointer(from);
    expect(marquee()).not.toBeNull();
    expect(mouse(document, 'mouseup', 410, 155, 0)).toBe(true);
    expect(marquee()).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.to).toBe(to);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);

    // A pointer-tagged transaction alone cannot paint a marquee when
    // there is no live observed mouse press.
    pointer(to + 3);
    expect(marquee()).toBeNull();
  });

  it('removes the marquee on window blur and on editor destruction', () => {
    const { view, body } = pageFixture();
    const marquee = () => document.querySelector('.cm-semantic-block-marquee');
    mouse(body, 'mousedown', 900, 105, 1);
    mouse(document, 'mousemove', 700, 150, 1);
    expect(marquee()).not.toBeNull();
    window.dispatchEvent(new Event('blur'));
    expect(marquee()).toBeNull();
    mouse(body, 'mousedown', 900, 105, 1);
    mouse(document, 'mousemove', 700, 150, 1);
    expect(marquee()).not.toBeNull();
    views.splice(views.indexOf(view), 1);
    view.destroy();
    expect(marquee()).toBeNull();
  });

  it('does not select a phantom block when dragging only below the document', () => {
    const { view, body } = pageFixture();
    expect(blockSelectionForSweep(view, 120, 160)).toBeNull();
    mouse(body, 'mousedown', 900, 220, 1);
    mouse(document, 'mousemove', 900, 260, 1);
    mouse(document, 'mouseup', 900, 260, 0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nThree');
  });

  it('does not expand a marquee hit on the fourth item into detached prose', () => {
    const doc = '1. Buller list created here\n2. Buller list created here\n3. Number 2\n4. Buller list created here\nQuote block line 1 Line 2 Line 3\n    This is another line here';
    const view = mount(doc);
    const info = (n: number) => {
      const line = view.state.doc.line(n);
      return { from: line.from, to: line.to, top: (n - 1) * 20,
        bottom: n * 20, height: 20, length: line.length, type: BlockType.Text } as ReturnType<EditorView['lineBlockAt']>;
    };
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => info(view.state.doc.lineAt(pos).number));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y =>
      info(Math.max(1, Math.min(view.state.doc.lines, Math.floor(y / 20) + 1))));
    const selected = (origin: number, current: number) => {
      const selection = blockSelectionForSweep(view, origin, current);
      expect(selection).not.toBeNull();
      return selectedSemanticBlocks(view.state, selection!, 'hierarchical')?.map(unit =>
        view.state.sliceDoc(unit.from, unit.to));
    };
    const fourth = view.state.doc.line(4).text;
    const first = view.state.doc.line(5).text;
    const second = view.state.doc.line(6).text;
    expect(selected(105, 115)).toEqual([second]);
    expect(selected(115, 85)).toEqual([first, second]);
    expect(selected(65, 75)).toEqual([fourth]);
    expect(selected(115, 65)).toEqual([fourth, first, second]);
    const selection = blockSelectionForSweep(view, 65, 75)!;
    expect(applySemanticSelection(view, selection)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual([fourth]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc.replace(fourth + '\n', ''));
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
  });

  it('distinguishes a nested marquee hit from the continuous parent subtree paint', () => {
    const doc = '- A\n    - B\n        - C\n    - D\n- E';
    const view = mount(doc);
    const info = (n: number) => {
      const line = view.state.doc.line(n);
      return { from: line.from, to: line.to, top: (n - 1) * 20,
        bottom: n * 20, height: 20, length: line.length, type: BlockType.Text } as ReturnType<EditorView['lineBlockAt']>;
    };
    // Only layout is doubled. Use the mounted grammar, the existing
    // source ownership resolver and the real native range builder.
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => info(view.state.doc.lineAt(pos).number));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y =>
      info(Math.max(1, Math.min(view.state.doc.lines, Math.floor(y / 20) + 1))));
    const selected = (origin: number, current: number) => {
      const selection = blockSelectionForSweep(view, origin, current);
      expect(selection).not.toBeNull();
      return selectedSemanticBlocks(view.state, selection!, 'hierarchical')?.map(unit =>
        view.state.sliceDoc(unit.from, unit.to));
    };
    const parent = '- A\n    - B\n        - C\n    - D';
    const child = '    - B\n        - C';
    expect(selected(24, 35)).toEqual([child]);
    expect(selected(44, 55)).toEqual(['        - C']);
    expect(selected(24, 75)).toEqual([child, '    - D']);
    expect(selected(75, 24)).toEqual([child, '    - D']);
    const reverse = blockSelectionForSweep(view, 75, 24)!;
    expect(reverse.main.head).toBe(view.state.doc.line(2).from);
    expect(reverse.main.anchor).toBe(view.state.doc.line(4).to);
    expect(selected(5, 15)).toEqual([parent]);
    expect(selected(5, 55)).toEqual([parent]);
    const parentSelection = blockSelectionForSweep(view, 5, 55)!;
    const parentState = view.state.update({ selection: parentSelection, filter: false }).state;
    const parentSurfaces = semanticPaintSurfaces(parentState);
    expect(parentSurfaces).toHaveLength(1);
    expect(semanticSurfaceBounds(view, parentSurfaces[0]!)).toEqual({ top: 0, bottom: 80 });
    const childSelection = blockSelectionForSweep(view, 24, 35)!;
    const childState = view.state.update({ selection: childSelection, filter: false }).state;
    const childSurfaces = semanticPaintSurfaces(childState);
    expect(childSurfaces).toHaveLength(1);
    expect(semanticSurfaceBounds(view, childSurfaces[0]!)).toEqual({ top: 20, bottom: 60 });
    expect(blockSelectionForSweep(view, 105, 125)).toBeNull();
    // The actual live hit enters the existing semantic owner.
    expect(applySemanticSelection(view, childSelection)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual([child]);
    expect(applySemanticSelection(view, parentSelection)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual([parent]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('uses one measured surface for a folded heading and never hits its hidden children independently', () => {
    const doc = '# Section\nBody\n## Child\nHidden\n# Next\nVisible';
    const view = mount(doc);
    for (const line of [3, 1]) {
      const fold = getFoldRange(view.state, view.state.doc.line(line));
      expect(fold).not.toBeNull();
      view.dispatch({ effects: foldEffect.of(fold!) });
    }
    const info = (n: number) => {
      // A native folded visual row covers the original hidden source.
      const first = n <= 4 ? 1 : n, last = n <= 4 ? 4 : n;
      const row = n <= 4 ? 0 : n - 4;
      return { from: view.state.doc.line(first).from, to: view.state.doc.line(last).to,
        top: row * 20, bottom: (row + 1) * 20, height: 20,
        length: view.state.doc.line(last).to - view.state.doc.line(first).from,
        type: BlockType.Text } as ReturnType<EditorView['lineBlockAt']>;
    };
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => info(view.state.doc.lineAt(pos).number));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y => info(y < 20 ? 1 : y < 40 ? 5 : 6));
    const selection = blockSelectionForSweep(view, 4, 15);
    expect(selection?.main.from).toBe(0);
    expect(selection?.main.to).toBe(view.state.doc.line(4).to);
    const state = view.state.update({ selection: selection!, filter: false }).state;
    const surfaces = semanticPaintSurfaces(state);
    expect(surfaces).toHaveLength(1);
    expect(semanticSurfaceBounds(view, surfaces[0]!)).toEqual({ top: 0, bottom: 20 });
    const next = blockSelectionForSweep(view, 24, 35);
    expect(next?.main.from).toBe(view.state.doc.line(5).from);
    const reverse = blockSelectionForSweep(view, 35, 5);
    expect(reverse?.main.head).toBe(0);
    expect(reverse?.main.anchor).toBe(view.state.doc.line(5).to);
    expect(applySemanticSelection(view, selection)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(view.state.doc.toString()).toBe(doc);
    expect(foldedRanges(view.state).size).toBe(2);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('uses the same measured nested fold surface for child and containing parent selection', () => {
    const fence = '    ~~~js\n    literal\n    ~~~';
    const doc = '- Parent\n\n' + fence + '\n\n    - Sibling\n- Outside';
    const view = mount(doc);
    const opening = view.state.doc.line(3);
    const fold = getFoldRange(view.state, opening);
    expect(fold).not.toBeNull();
    view.dispatch({ effects: foldEffect.of(fold!) });
    const info = (n: number) => {
      const first = n >= 3 && n <= 5 ? 3 : n;
      const last = first === 3 ? 5 : n;
      const row = first <= 3 ? first - 1 : first - 3;
      return { from: view.state.doc.line(first).from, to: view.state.doc.line(last).to,
        top: row * 20, bottom: (row + 1) * 20, height: 20,
        length: view.state.doc.line(last).to - view.state.doc.line(first).from,
        type: BlockType.Text } as ReturnType<EditorView['lineBlockAt']>;
    };
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => info(view.state.doc.lineAt(pos).number));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y => {
      const row = Math.max(0, Math.min(5, Math.floor(y / 20)));
      return info(row <= 2 ? row + 1 : row + 3);
    });
    const child = blockSelectionForSweep(view, 44, 55);
    expect(child).not.toBeNull();
    expect(applySemanticSelection(view, child)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([fence]);
    const surfaces = semanticPaintSurfaces(view.state);
    expect(surfaces).toHaveLength(1);
    expect(semanticSurfaceBounds(view, surfaces[0]!)).toEqual({ top: 40, bottom: 60 });
    const parent = blockSelectionForSweep(view, 5, 55);
    expect(applySemanticSelection(view, parent)).toBe(true);
    const parentSurfaces = semanticPaintSurfaces(view.state);
    expect(parentSurfaces).toHaveLength(1);
    expect(semanticSurfaceBounds(view, parentSurfaces[0]!)).toEqual({ top: 0, bottom: 100 });
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([
      '- Parent\n\n' + fence + '\n\n    - Sibling',
    ]);
    expect(view.state.doc.toString()).toBe(doc);
    expect(foldedRanges(view.state).size).toBe(1);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('starts a marquee on shared page scroll padding without creating a source line', () => {
    const { view, body } = pageFixture();
    const page = body.parentElement!;
    Object.defineProperty(page, 'clientWidth', { value: 1000 });
    Object.defineProperty(page, 'clientHeight', { value: 600 });
    vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({ bottom: 200 } as DOMRect);
    const before = view.state.doc.toString();
    mouse(page, 'mousedown', 500, 240, 1);
    mouse(document, 'mousemove', 500, 145, 1);
    mouse(document, 'mouseup', 500, 145, 0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Two', '', 'Three']);
    expect(view.state.doc.toString()).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('clicks the shared scroll padding to create one bottom caret line', () => {
    const { view, body } = pageFixture();
    const page = body.parentElement!;
    Object.defineProperty(page, 'clientWidth', { value: 1000 });
    Object.defineProperty(page, 'clientHeight', { value: 600 });
    vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({ bottom: 200 } as DOMRect);
    const before = view.state.doc.toString();
    const revealRequests: boolean[] = [];
    view.dispatch({effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) if (tr.isUserEvent('input.editor.bottom')) revealRequests.push(tr.scrollIntoView);
    }))});
    mouse(page, 'mousedown', 500, 240, 1);
    expect(view.state.doc.toString()).toBe(before);
    mouse(document, 'mouseup', 500, 240, 0);
    expect(view.state.doc.toString()).toBe(before + '\n');
    expect(revealRequests).toEqual([false]);
    expect(undoDepth(view.state)).toBe(1);
  });

  it('can drag from below the document back across its last two blocks', () => {
    const { view, body } = pageFixture();
    mouse(body, 'mousedown', 900, 220, 1);
    mouse(document, 'mousemove', 900, 145, 1);
    mouse(document, 'mouseup', 900, 145, 0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Two', '', 'Three']);
    expect(view.state.selection.main.anchor).toBe(15);
    expect(view.state.selection.main.head).toBe(5);
  });

  it('starts in title control gaps but leaves the actual control and stationary click alone', () => {
    const { view, body } = pageFixture();
    const header=document.createElement('header');
    header.className='page__header';
    header.innerHTML='<div class="page-title-section"><div class="page-header-controls"><button><span>Control</span></button><div class="gap"></div></div><div contenteditable="true">Title</div></div>';
    body.before(header);
    const gap=header.querySelector('.gap')!;
    const initial=view.state.selection;
    mouse(gap,'mousedown',900,60,1);
    mouse(document,'mouseup',900,60,0);
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(mouse(header.querySelector('button span')!,'mousedown',900,60,1)).toBe(true);
    expect(mouse(header.querySelector('[contenteditable]')!,'mousedown',900,60,1)).toBe(true);
    mouse(gap,'mousedown',900,60,1);
    mouse(document,'mousemove',700,150,1);
    expect(document.querySelector('.cm-semantic-block-marquee')).not.toBeNull();
    mouse(document,'mouseup',700,150,0);
    expect(selectedSemanticBlocks(view.state)?.map(unit=>view.state.sliceDoc(unit.from,unit.to))).toEqual(['One','','Two']);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not capture unrelated controls on the page', () => {
    const { view, body } = pageFixture();
    const button = document.createElement('button');
    body.append(button);
    expect(mouse(button, 'mousedown', 900, 105, 1)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
});

describe('semantic selection paint across media', () => {
  it('keeps rounded block paint on a selected task followed by standalone media', () => {
    const task = '- [ ] Finish the auto update [[Test]]';
    const source = 'First\n\n' + task + '\n![[Features]]\n![[Test]]';
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, source.indexOf(task)))).toBe(true);
    expect(view.state.selection.main.to).toBe(source.indexOf(task) + task.length);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, source.length - 1))).toBe(true);
    expect(canPaintSemanticBlocks(view.state)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
  });

  it('does not fall back to native text paint for an intentionally selected containing block', () => {
    const view = mount('Before\n\n- Parent\n  ![[Nested]]\n  - Child');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, view.state.doc.length - 1))).toBe(true);
    expect(canPaintSemanticBlocks(view.state)).toBe(true);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    view.dispatch({ selection: { anchor: 1, head: 4 }, userEvent: 'select.pointer' });
    expect(view.dom.dataset.semanticBlockPaint).toBe('native');
  });
});

describe('progressive Select All at the root', () => {
  const selectAllKey = (view: EditorView) => {
    view.focus();
    const mac = /Mac|iPhone|iPad/i.test(navigator.platform);
    return runScopeHandlers(view, new KeyboardEvent('keydown', {
      key: 'a', code: 'KeyA', keyCode: 65, metaKey: mac, ctrlKey: !mac,
      bubbles: true, cancelable: true,
    }), 'editor');
  };

  it.each([{ anchor: 7 }, { anchor: 7, head: 9 }])(
    'selects the active line text before switching to all blocks', selection => {
      const view = mount('First\n\nSecond\n\nThird');
      view.dispatch({ selection });
      expect(selectAllKey(view)).toBe(true);
      expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Second');
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(selectAllKey(view)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(selectedSemanticBlocks(view.state)).toHaveLength(5);
      const all = view.state.selection;
      expect(selectAllKey(view)).toBe(true);
      expect(view.state.selection.eq(all)).toBe(true);
      expect(view.state.doc.toString()).toBe('First\n\nSecond\n\nThird');
      expect(undoDepth(view.state)).toBe(0);
    });

  it('skips the local text stage on an empty line', () => {
    const view = mount('First\n\nSecond');
    view.dispatch({ selection: { anchor: 6 } });
    expect(selectAllKey(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)).toHaveLength(3);
  });

  it('selects code content without fences, then the fence block, then all editor blocks', () => {
    const code = 'let x = 1;\nlet y = 2;';
    const fence = '```js\n' + code + '\n```';
    const source = 'Before\n\n' + fence + '\n\nAfter';
    const view = mount(source);
    view.dispatch({ selection: { anchor: source.indexOf(code) + 2 } });
    expect(selectAllKey(view)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(code);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(selectAllKey(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(fence);
    expect(selectAllKey(view)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'FencedCode', 'BlankLine', 'Paragraph']);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('skips code text when the fence is empty', () => {
    const fence = '```js\n\n```';
    const source = 'Before\n\n' + fence + '\n\nAfter';
    const view = mount(source);
    view.dispatch({ selection: { anchor: source.indexOf(fence) + 6 } });
    expect(selectAllKey(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['FencedCode']);
  });
});

describe('native fenced code editing after semantic selection', () => {
  it.each(['let x = 1;', '', '    indented'])('does not intercept an editable code-line click: %s', code => {
    const fence = '```js\n' + code + '\n```';
    const source = 'Before\n\n' + fence + '\n\nAfter';
    const view = mount(source);
    const from = source.indexOf(fence);
    const to = from + fence.length;
    const caret = from + 6 + Math.min(2, code.length);
    const line = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.cm-code-block-line'))
      .find(element => !element.classList.contains('cm-code-block-line--first') &&
        !element.classList.contains('cm-code-block-line--last'))!;
    expect(line).toBeTruthy();
    // Capture-only listener registered after the actual selection owner.
    // Stop before CM6's DOM hit testing (jsdom has no layout), but observe
    // whether the block gesture owner took or declined this press.
    for (const all of [false, true]) {
      expect(applySemanticSelection(view, all
        ? semanticBlockSpan(view.state, 0, source.length - 1)
        : semanticBlockSpan(view.state, from, from))).toBe(true);
      expect(isFencedCodeEngaged(view.state, { from, to })).toBe(false);
      let reached = false;
      const observe = (event: MouseEvent) => {
        reached = true;
        expect(event.defaultPrevented).toBe(false);
        event.stopPropagation();
      };
      document.addEventListener('mousedown', observe, { capture: true, once: true });
      line.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true,
        button: 0, buttons: 1, detail: 1, clientX: 500, clientY: 110 }));
      document.removeEventListener('mousedown', observe, true);
      expect(reached).toBe(true);
      expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
      // CM6's actual pointer transaction is the only editor selection owner.
      view.dispatch({ selection: { anchor: caret }, userEvent: 'select.pointer' });
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.selection.main.empty).toBe(true);
      expect(view.state.selection.main.head).toBe(caret);
      expect(isFencedCodeEngaged(view.state, { from, to })).toBe(true);
      expect(view.dom.dataset.semanticBlockPaint).toBe('native');
    }
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('shared two-step deletion for canonical blocks', () => {
  const press = (view: EditorView, key: string) => {
    view.focus();
    return runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor');
  };
  const blocks = [
    ['Embed', '![[Missing]]'],
    ['Image', '![alt](https://example.test/a.png)'],
    ['Table', '| A | B |\n| --- | --- |\n| x | y |'],
    ['FencedCode', '```js\nlet x = 1;\n```'],
  ];
  it.each(blocks)('arms and deletes %s from either boundary using the root selection', (kind, block) => {
    for (const direction of [-1, 1]) {
      const source = 'Before\n' + block + '\nAfter';
      const view = mount(source);
      const from = 'Before\n'.length, to = from + block.length;
      view.dispatch({ selection: { anchor: direction < 0 ? to + 1 : from - 1 } });
      expect(press(view, direction < 0 ? 'Backspace' : 'Delete')).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual([kind]);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(undoDepth(view.state)).toBe(0);
      expect(press(view, direction < 0 ? 'Delete' : 'Backspace')).toBe(true);
      expect(view.state.doc.toString()).toBe('Before\nAfter');
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(inSemanticBlockMode(view.state)).toBe(true);
    }
  });
  const boundaryMedia: Partial<BuildEditorExtensionsOptions> = {
    resolvePageEmbed: () => path => path === 'Other Note'
      ? { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Nested content.', icon: 'note', emoji: null }
      : { status: 'unresolved', displayLabel: path },
    // Existing resources classified as non-image must remain raw unless
    // the PDF resolver claims them. A page has no resource entry, so use
    // the unresolved resource path, matching production note resolution.
    resolveEmbedImage: () => path => path.endsWith('.png')
      ? { status: 'image', url: 'https://example.test/image.png', copyUrl: path, alt: 'Image' }
      : path.endsWith('.pdf')
        ? { status: 'non-image' }
        : { status: 'unresolved', alt: '' },
    resolveEmbedPdf: () => path => path.endsWith('.pdf')
      ? { status: 'pdf', url: 'https://example.test/file.pdf', path, title: path, resourceId: 'pdf' }
      : { status: 'non-pdf' },
  };
  it('exposes only the root content to application Tab order, even with interactive document widgets', () => {
    const doc = 'Before\n\n# Heading\n\n- [ ] Task\n\n![[Other Note]]\n\n![[image.png]]\n\n![[file.pdf]]\n\n![[Missing Note]]\n\n| A | B |\n| --- | --- |\n| x | y |\n\n```js\nlet x = 1;\n```\n\nAfter';
    const view = createEditorView({
      doc, parent: document.body, enableFolding: true,
      extensions: buildSwitchableEditorExtensions({ ...required, ...boundaryMedia, hostPageId: 'tab-admission' }, false),
    });
    views.push(view);
    for (const selector of ['.cm-task-checkbox', '.cm-note-embed', '.cm-image-button', '.cm-pdf-control', '.cm-table-quick-add', '.cm-code-block-copy', '.cm-code-block-actions']) {
      expect(view.dom.querySelector(selector), selector).not.toBeNull();
    }
    const candidates = () => Array.from(view.dom.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex], [contenteditable="true"]'))
      .filter(element => element.tabIndex >= 0);
    expect(candidates()).toEqual([view.contentDOM]);
    expect(view.state.doc.toString()).toBe(doc);
    // A later projection update must not introduce additional stops.
    view.dispatch({ changes: { from: doc.length, insert: '\n\n- [x] Later task' } });
    expect(candidates()).toEqual([view.contentDOM]);
  });
  it.each(['---', '***', '___', '~---~', '=---=', '.---.', '--- Chapter ---'])(
    'selects a rendered divider from either external boundary before deleting it (%s)', divider => {
      const doc = '# Before\n\n' + divider + '\n# After';
      for (const key of ['Backspace', 'Delete']) {
        const view = mount(doc);
        const from = doc.indexOf(divider), to = from + divider.length;
        view.dispatch({ selection: { anchor: key === 'Backspace' ? to + 1 : '# Before'.length } });
        expect(press(view, key)).toBe(true);
        expect(inSemanticBlockMode(view.state)).toBe(true);
        expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(divider);
        expect(view.state.doc.toString()).toBe(doc);
        expect(undoDepth(view.state)).toBe(0);
        expect(press(view, key)).toBe(true);
        expect(view.state.doc.toString()).toBe('# Before\n# After');
        expect(undoDepth(view.state)).toBe(1);
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(inSemanticBlockMode(view.state)).toBe(true);
        expect(redo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe('# Before\n# After');
      }
    });
  it('removes an editable blank beside a divider and retains semantic selection in one history event', () => {
    const doc = '# Before\n\n\n***\n# After';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: view.state.doc.line(2).from } });
    expect(press(view, 'Delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('# Before\n\n***\n# After');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('***');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('retains rendered divider paint during native range promotion and reversal', () => {
    const doc = '# Before\n\n***\n# After';
    const view = mount(doc);
    const at = doc.indexOf('***');
    view.dispatch({ selection: { anchor: 2 } });
    expect(view.contentDOM.querySelector('.cm-hr-line')).not.toBeNull();
    view.dispatch({ selection: { anchor: 2, head: at + 1 }, userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.contentDOM.querySelector('.cm-hr-line')).not.toBeNull();
    view.dispatch({ selection: { anchor: 2, head: doc.length - 1 }, userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    view.dispatch({ selection: { anchor: 2, head: 4 }, userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.from).toBe(2);
    expect(view.state.selection.main.to).toBe(4);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('inserts a fresh writing line after a single selected divider', () => {
    const doc = '# Before\n\n***\n# After';
    const view = mount(doc);
    const at = doc.indexOf('***');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
    expect(press(view, 'Enter')).toBe(true);
    expect(view.state.doc.toString()).toBe('# Before\n\n***\n\n# After');
    expect(view.state.selection.main.head).toBe(at + 4);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  const blankBoundaryBlocks = [
    ['Note', '![[Other Note]]', 'Embed'],
    ['Image embed', '![[image.png]]', 'Embed'],
    ['PDF', '![[file.pdf]]', 'Embed'],
    ['Markdown image', '![alt](https://example.test/a.png)', 'Image'],
    ['Table', '| A | B |\n| --- | --- |\n| x | y |', 'Table'],
    ['Fenced code', '```js\nlet x = 1;\n```', 'FencedCode'],
  ] as const;
  it.each(blankBoundaryBlocks)('preserves the terminal editable line and selects %s from either boundary', (_label, block, kind) => {
    for (const [key, source, caret] of [
      ['Backspace', block + '\n', block.length + 1],
      ['Delete', '\n' + block, 0],
      ['Backspace', '\n' + block, 0],
    ] as const) {
      const view = mount(source, false, true, document.body, boundaryMedia);
      if (_label === 'Note') {
        expect(view.contentDOM.querySelector('.cm-note-embed .cm-note-embed__content .cm-editor')).not.toBeNull();
      }
      view.dispatch({ selection: { anchor: caret } });
      expect(press(view, key)).toBe(true);
      const retained = block + '\n';
      const movedBlank = source !== retained;
      expect(view.state.doc.toString()).toBe(retained);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.selection.main.empty).toBe(false);
      expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(block);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual([kind]);
      expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
      expect(view.state.field(tableDeletionSelectionField, false)).toBeNull();
      expect(undoDepth(view.state)).toBe(movedBlank ? 1 : 0);
      expect(press(view, key === 'Backspace' ? 'Delete' : 'Backspace')).toBe(true);
      expect(view.state.doc.toString()).toBe('');
      expect(undoDepth(view.state)).toBe(movedBlank ? 2 : 1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(retained);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      if (movedBlank) {
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(source);
        expect(view.state.selection.main.head).toBe(caret);
        expect(view.state.selection.main.empty).toBe(true);
        expect(inSemanticBlockMode(view.state)).toBe(false);
        expect(redo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(retained);
        expect(inSemanticBlockMode(view.state)).toBe(true);
      }
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('');
    }
  });
  it.each(blankBoundaryBlocks)('removes only one interior blank beside %s and keeps the other separator', (_label, block, kind) => {
    const source = '# Before\n\n\n' + block + '\n\n\n# After';
    for (const key of ['Backspace', 'Delete']) {
      const view = mount(source, false, true, document.body, boundaryMedia);
      if (_label === 'Note') {
        expect(view.contentDOM.querySelector('.cm-note-embed .cm-note-embed__content .cm-editor')).not.toBeNull();
      }
      const from = source.indexOf(block), to = from + block.length;
      view.dispatch({ selection: { anchor: key === 'Backspace' ? to + (kind === 'Table' ? 2 : 1) : from - (kind === 'Table' ? 2 : 1) } });
      expect(press(view, key)).toBe(true);
      expect(view.state.doc.toString()).toBe(key === 'Backspace'
        ? '# Before\n\n\n' + block + '\n\n# After'
        : '# Before\n\n' + block + '\n\n\n# After');
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual([kind]);
      expect(undoDepth(view.state)).toBe(1);
    }
  });
  it.each(['Backspace', 'Delete'])('retains a necessary separator between two tables via %s', key => {
    const table = '| A | B |\n| --- | --- |\n| x | y |';
    const source = table + '\n\n' + table;
    const view = mount(source);
    // Normal admission skips the reserved separator. Exercise the
    // boundary command with a legacy caret, as in the Enter fixture.
    view.dispatch({ selection: { anchor: table.length + 1 }, filter: false });
    expect(view.state.selection.main.head).toBe(table.length + 1);
    expect(press(view, key)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(key === 'Backspace' ? 0 : table.length + 2);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('preserves the source and caret if the host refuses the blank removal', () => {
    const source = '```js\nabc\n```\n\n';
    const view = mount(source, false, false);
    view.dispatch({ selection: { anchor: source.length - 1 } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.main.head).toBe(source.length - 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('selects the complete folded fence without removing its required writing line on first Backspace', () => {
    const block = '```js\nabc\n```';
    const source = block + '\n';
    const view = mount(source);
    const fold = getFoldRange(view.state, view.state.doc.line(1))!;
    view.dispatch({ effects: foldEffect.of(fold), selection: { anchor: source.length } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([block]);
    expect(foldedRanges(view.state).size).toBe(1);
    expect(undoDepth(view.state)).toBe(0);
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(foldedRanges(view.state).size).toBe(0);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });
  it.each(['Backspace', 'Delete'])('retains ordinary leading-line removal before prose via %s', key => {
    const view = mount('\nHello');
    expect(press(view, key)).toBe(true);
    expect(view.state.doc.toString()).toBe('Hello');
    expect(view.state.selection.main.empty).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
  it('keeps ordinary deletion inside code as text editing', () => {
    const view = mount('```js\nabc\n```');
    view.dispatch({ selection: { anchor: 8 } });
    // Native text deletion is deliberately not claimed by the block keymap.
    press(view, 'Backspace');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
  });
});

describe('standalone media line click ownership', () => {
  it.each(['![[Missing]]', '![alt](https://example.test/image.png)', '| A | B |\n| --- | --- |\n| 1 | 2 |'])(
    'does not admit a background caret on concealed source boundaries: %s', atom => {
      const doc = 'Before\n\n' + atom + '\n\nAfter';
      const view = mount(doc);
      const from = doc.indexOf(atom), to = from + atom.length;
      expect(selectAtomicBlock(view, from, to)).toBe(true);
      const initial = view.state.selection;
      vi.spyOn(view, 'documentTop', 'get').mockReturnValue(100);
      vi.spyOn(view, 'lineBlockAt').mockReturnValue({
        from: doc.length - 5, to: doc.length, top: 100, bottom: 120, height: 20, length: 5, type: BlockType.Text,
      } as ReturnType<EditorView['lineBlockAt']>);
      const point = vi.spyOn(view, 'posAtCoords');
      for (const pos of [from, from + 1, to]) {
        point.mockReturnValue(pos);
        focusEditorAtPoint(view, 900, 150);
        expect(inSemanticBlockMode(view.state)).toBe(true);
        expect(view.state.selection.eq(initial)).toBe(true);
      }
      point.mockReturnValue(doc.length);
      focusEditorAtPoint(view, 900, 150);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.selection.main.head).toBe(doc.length);
      expect(view.state.doc.toString()).toBe(doc);
      expect(undoDepth(view.state)).toBe(0);
    }
  );


  it('selects a rendered embed only inside its own line; page margin click dismisses and drag still selects', () => {
    const page = document.createElement('div');
    page.className = 'page__content';
    const body = document.createElement('main');
    body.className = 'page__body';
    const host = document.createElement('div');
    page.append(body); body.append(host); document.body.append(page); fixtures.push(page);
    const source = 'Before\n\n![[Missing]]\n\nAfter';
    const view = mount(source, false, true, host);
    const from = source.indexOf('!'), to = from + '![[Missing]]'.length;
    const widget = view.contentDOM.querySelector<HTMLElement>('.cm-media-block[data-block-range-from]')!;
    expect(widget).not.toBeNull();
    const line = widget.closest<HTMLElement>('.cm-line')!;
    expect(widget.parentElement).toBe(line);
    vi.spyOn(view, 'documentTop', 'get').mockReturnValue(100);
    const info = { from, to, top: 40, bottom: 100, height: 60,
      length: to - from, type: BlockType.Text } as ReturnType<EditorView['lineBlockAt']>;
    vi.spyOn(view, 'lineBlockAt').mockReturnValue(info);
    vi.spyOn(view, 'lineBlockAtHeight').mockReturnValue(info);
    const mouse = (target: EventTarget, type: string, x: number, y: number, buttons: number) =>
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
        button: 0, buttons, clientX: x, clientY: y, detail: 1 }));
    mouse(body, 'mousedown', 950, 150, 1);
    mouse(document, 'mouseup', 950, 150, 0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    const requests = observeSemanticScroll(view);
    mouse(line, 'mousedown', 500, 150, 1);
    mouse(document, 'mouseup', 500, 150, 0);
    expect(requests).toEqual([false]);
    expect(selectedSemanticBlocks(view.state)?.map(block => block.kind)).toEqual(['Embed']);
    expect(view.state.selection.main.from).toBe(from);
    expect(view.state.selection.main.to).toBe(to);
    mouse(body, 'mousedown', 950, 150, 1);
    mouse(document, 'mouseup', 950, 150, 0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.head).not.toBe(from);
    mouse(body, 'mousedown', 950, 145, 1);
    mouse(document, 'mousemove', 900, 170, 1);
    mouse(document, 'mouseup', 900, 170, 0);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(block => block.kind)).toEqual(['Embed']);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('read-only top-level semantic selection', () => {
  it('promotes pointer ranges across atomic embeds and selects without changing source', () => {
    const doc = 'Before\n\n![[Missing]]\n\nAfter';
    const view = mountReadOnlyRoot(doc);
    expect(view.state.readOnly).toBe(true);
    view.dispatch({ selection: { anchor: 2, head: doc.length - 2 }, userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Embed', 'BlankLine', 'Paragraph']);
    const before = view.state.selection;
    for (const operation of ['delete', 'duplicate'] as const) runSemanticBlockOperation(view, operation);
    view.dispatch({ changes: { from: 0, insert: 'forbidden' }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('selects a static table from its frame without a nested editor', () => {
    const table = '| A | B |\n| --- | --- |\n| x | y |';
    const view = mountReadOnlyRoot(table + '\n\nAfter');
    const requests = observeSemanticScroll(view);
    const frame = view.contentDOM.querySelector('.cm-table-wrapper')!;
    frame.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    expect(requests).toEqual([false]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(table);
    expect(view.plugin(tableCellEditor)).toBeNull();
  });

  it('keeps canonical image selection and double-click viewing in read-only roots', () => {
    const doc = '![alt](https://example.test/image.png)';
    const open = vi.fn();
    const view = mountReadOnlyRoot(doc, { onImageClick: () => open });
    const button = view.contentDOM.querySelector('.cm-image-button')!;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(open).not.toHaveBeenCalled();
    button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('copies exact Markdown using the native clipboard owner and refuses cut/paste', () => {
    const doc = 'Before\n\n![[Missing]]\n\nAfter';
    const view = mountReadOnlyRoot(doc);
    view.focus();
    expect(selectAtomicBlock(view, 8, 20)).toBe(true);
    const setData = vi.fn();
    const copy = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(copy, 'clipboardData', { value: { setData, clearData: vi.fn() } });
    view.contentDOM.dispatchEvent(copy);
    expect(setData).toHaveBeenCalledWith('text/plain', '![[Missing]]');
    for (const type of ['cut', 'paste']) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      view.contentDOM.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('supports progressive select-all and arrow selection without mutation bindings', () => {
    const view = mountReadOnlyRoot('One\n\nTwo');
    view.dispatch({ selection: { anchor: 1 } });
    view.focus();
    const press = (key: string, modifiers: KeyboardEventInit = {}) =>
      runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }), 'editor');
    expect(press('Escape')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(press('ArrowDown')).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
    expect(press('ArrowUp', { shiftKey: true })).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.length).toBe(2);
    expect(press('Escape')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe('One\n\nTwo');
  });

  it('preserves stable media presentation state and installs the table controller only in editable root mode', () => {
    const embed = '![[Missing]]';
    const doc = 'Before\n\n' + embed + '\n\nAfter';
    const view = mountReadOnlyRoot(doc);
    const options = { ...required, hostPageId: 'readonly-root' };
    const from = doc.indexOf(embed), to = from + embed.length;
    view.dispatch({ effects: setImageUiState.of({
      pos: from, to, state: { ...DEFAULT_IMAGE_UI_STATE, collapsed: true },
    }) });
    expect(getImageUiState(view.state, from, to).collapsed).toBe(true);
    expect(view.plugin(tableCellEditor)).toBeNull();
    const selection = view.state.selection;
    const passive = mount(doc, true);
    expect(passive.dom.dataset.semanticBlockSelection).toBeUndefined();
    expect(passive.plugin(tableCellEditor)).toBeNull();

    switchEditorMode(view, options, false);
    expect(view.state.readOnly).toBe(false);
    expect(view.plugin(tableCellEditor)).not.toBeNull();
    expect(getImageUiState(view.state, from, to).collapsed).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);

    switchEditorMode(view, options, true);
    expect(view.state.readOnly).toBe(true);
    expect(view.plugin(tableCellEditor)).toBeNull();
    expect(getImageUiState(view.state, from, to).collapsed).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
  });

  it('retains the selection capability during live mode changes', () => {
    const view = mountReadOnlyRoot('One\n\nTwo');
    const options = { ...required, hostPageId: 'readonly-root' };
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 1, 1))).toBe(true);
    switchEditorMode(view, options, false);
    expect(view.state.readOnly).toBe(false);
    expect(view.dom.dataset.semanticBlockSelection).toBeDefined();
    switchEditorMode(view, options, true);
    expect(view.state.readOnly).toBe(true);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 6, 6))).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Two');
  });
});

describe('bidirectional fence and atomic-origin pointer selection', () => {
  it.each([false, true])('promotes across either fence boundary but not within one fence (readOnly=%s)', readOnly => {
    const fence = '```js\nconst value = 1;\n```';
    const doc = 'Before\n\n' + fence + '\n\nAfter\n\n' + fence;
    const view = readOnly ? mountReadOnlyRoot(doc) : mount(doc);
    const from = doc.indexOf(fence), to = from + fence.length;
    const other = doc.lastIndexOf(fence);
    const drag = (anchor: number, head: number) => view.dispatch({
      selection: { anchor, head }, userEvent: 'select.pointer',
    });
    const expectKinds = (kinds: string[]) =>
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(kinds);
    drag(2, from + 8);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expectKinds(['Paragraph', 'BlankLine', 'FencedCode']);
    drag(2, 5);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    drag(from + 8, 2);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expectKinds(['Paragraph', 'BlankLine', 'FencedCode']);
    expect(view.state.selection.main.anchor).toBe(to);
    expect(view.state.selection.main.head).toBe(0);
    drag(from + 8, from + 12);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    drag(from + 8, other + 8);
    expectKinds(['FencedCode', 'BlankLine', 'Paragraph', 'BlankLine', 'FencedCode']);
    drag(other + 8, from + 8);
    expectKinds(['FencedCode', 'BlankLine', 'Paragraph', 'BlankLine', 'FencedCode']);
    expect(view.state.selection.main.anchor).toBe(doc.length);
    expect(view.state.selection.main.head).toBe(from);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([false, true])('extends a drag originating on an embed to prose in both directions (readOnly=%s)', readOnly => {
    const doc = 'Before\n\n![[Missing]]\n\nAfter';
    const view = readOnly ? mountReadOnlyRoot(doc) : mount(doc);
    const from = doc.indexOf('!'), to = from + '![[Missing]]'.length;
    const widget = view.contentDOM.querySelector<HTMLElement>('.cm-media-block[data-block-range-from]')!;
    expect(widget).not.toBeNull();
    vi.spyOn(view, 'documentTop', 'get').mockReturnValue(100);
    const spans = [{ from: 0, to: from - 2, top: 0, bottom: 20 },
      { from, to, top: 40, bottom: 80 },
      { from: to + 2, to: doc.length, top: 100, bottom: 120 }];
    const info = (i: number) => ({ ...spans[i]!, height: spans[i]!.bottom - spans[i]!.top,
      length: spans[i]!.to - spans[i]!.from, type: BlockType.Text }) as ReturnType<EditorView['lineBlockAt']>;
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos =>
      info(pos < from ? 0 : pos < to ? 1 : 2));
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y => info(y < 40 ? 0 : y < 80 ? 1 : 2));
    const pointer = (target: EventTarget, type: string, y: number, buttons: number) =>
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
        button: 0, buttons, clientX: 250, clientY: y, detail: 1 }));
    pointer(widget, 'pointerdown', 160, 1);
    pointer(document, 'pointermove', 210, 1);
    expect(document.querySelector('.cm-semantic-block-marquee')).not.toBeNull();
    pointer(document, 'pointerup', 210, 0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Embed', 'BlankLine', 'Paragraph']);
    expect(view.state.selection.main.from).toBe(from);
    expect(view.state.selection.main.to).toBe(doc.length);
    expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    widget.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    pointer(widget, 'pointerdown', 160, 1);
    pointer(document, 'pointermove', 110, 1);
    pointer(document, 'pointerup', 110, 0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Embed']);
    expect(view.state.selection.main.anchor).toBe(to);
    expect(view.state.selection.main.head).toBe(0);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });
});


describe('semantic selection media lifecycle', () => {
  it('retains both mounted media widgets and the nested editor across actual semantic transitions', () => {
    const note = '![[Other Note]]';
    const image = '![Alt](https://example.com/image.png)';
    const doc = 'Before\n\n' + note + '\n\n' + image + '\n\nAfter';
    // Exercise createEditorView as well as the Markdown extensions.
    // A bare EditorView fixture misses baseline line decorations.
    const view = createEditorView({
      doc, parent: document.body, readOnly: false, enableFolding: true,
      extensions: buildSwitchableEditorExtensions({
        ...required, hostPageId: 'semantic-test',
        resolvePageEmbed: () => path => path === 'Other Note'
          ? { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Nested content.', icon: 'note', emoji: null }
          : { status: 'unresolved', displayLabel: path },
      }, false),
    });
    views.push(view);
    expect(view.contentDOM.querySelector('.cm-activeLine')).toBeNull();
    const noteDom = view.contentDOM.querySelector('.cm-note-embed')!;
    const nested = noteDom.querySelector('.cm-editor');
    const imageDom = view.contentDOM.querySelector('.cm-image-container')!;
    expect(noteDom).not.toBeNull();
    expect(nested).not.toBeNull();
    expect(imageDom).not.toBeNull();
    for (const source of [note, image, note, image]) {
      const from = doc.indexOf(source);
      expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
      expect(view.contentDOM.querySelector('.cm-activeLine')).toBeNull();
      expect(view.contentDOM.querySelector('.cm-note-embed')).toBe(noteDom);
      expect(noteDom.querySelector('.cm-editor')).toBe(nested);
      expect(view.contentDOM.querySelector('.cm-image-container')).toBe(imageDom);
      expect(noteDom.classList.contains('cm-block-range-selected')).toBe(source === note);
      expect(imageDom.classList.contains('cm-block-range-selected')).toBe(source === image);
    }
    view.dispatch({ selection: { anchor: doc.length } });
    expect(view.contentDOM.querySelector('.cm-note-embed')).toBe(noteDom);
    expect(view.contentDOM.querySelector('.cm-image-container')).toBe(imageDom);
    expect(noteDom.classList.contains('cm-block-range-selected')).toBe(false);
    expect(imageDom.classList.contains('cm-block-range-selected')).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('semantic pointer root focus ownership', () => {
  it('retains existing root focus without invoking focus again, and reacquires it from a control', () => {
    const source = '![[Missing]]';
    const view = mount(source + '\n\nAfter');
    const button = document.createElement('button');
    document.body.append(button);
    fixtures.push(button);
    view.focus();
    expect(view.root.activeElement).toBe(view.contentDOM);
    const focus = vi.spyOn(view, 'focus');
    const gesture = new MouseEvent('click', { button: 0, detail: 1 });
    expect(selectAtomicBlock(view, 0, source.length, gesture)).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    expect(inSemanticBlockMode(view.state)).toBe(true);
    button.focus();
    expect(view.root.activeElement).toBe(button);
    expect(selectAtomicBlock(view, 0, source.length, gesture)).toBe(true);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(view.root.activeElement).toBe(view.contentDOM);
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
  });
});

describe('independent embed insertion selection intent', () => {
  it('distinguishes insertion provenance from direct legacy selection', () => {
    const source = '![[Missing]]';
    const view = mount(source + '\n\nAfter');
    const intent = selectInsertedEmbeds([{ from: 0, to: source.length }]);
    expect(intent.is(embedInsertionSelection)).toBe(true);
    expect(intent.is(embedObjectSelectionChanged)).toBe(false);
    view.dispatch({ effects: intent });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(source);
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
  });
});


describe('normal caret navigation across rendered blocks', () => {
  const media = ['![[Other Note]]', '![[missing.png]]', '![[missing.pdf]]', '![[invalid.zzz]]', '![alt](https://example.test/image.png)'];
  function press(view: EditorView, key: string): boolean {
    view.focus();
    return runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor');
  }

  it.each(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])('skips consecutive media lines with %s without selecting blocks', key => {
    const source = ['Before', ...media, 'After text'].join('\n');
    const view = mount(source, false, true, document.body, {
      resolvePageEmbed: () => path => path === 'Other Note'
        ? { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Nested content.', icon: 'note', emoji: null }
        : { status: 'unresolved', displayLabel: path },
      resolveEmbedPdf: () => path => path.endsWith('.pdf')
        ? { status: 'unresolved', title: path } : { status: 'non-pdf' },
    });
    const forward = key === 'ArrowRight' || key === 'ArrowDown';
    const vertical = key === 'ArrowDown' || key === 'ArrowUp';
    const beforeEnd = 'Before'.length;
    const afterStart = source.indexOf('After text');
    const start = vertical ? (forward ? 2 : afterStart + 2) : (forward ? beforeEnd : afterStart);
    const target = vertical ? (forward ? afterStart + 2 : 2) : (forward ? afterStart : beforeEnd);
    // jsdom cannot measure actual widget heights. Stub the native motion
    // result; the source-backed skip policy itself runs through live wiring.
    if (vertical) {
      vi.spyOn(view, 'coordsAtPos').mockReturnValue(null);
      vi.spyOn(view, 'moveVertically').mockReturnValue(EditorSelection.cursor(target));
    }
    view.dispatch({ selection: { anchor: start } });
    expect(press(view, key)).toBe(true);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe(target);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['ArrowRight', 'ArrowLeft'])('does not create lines when media reaches the document edge (%s)', key => {
    const forward = key === 'ArrowRight';
    const source = forward ? 'Text\n![[Missing]]' : '![[Missing]]\nText';
    const view = mount(source);
    const pos = forward ? 4 : source.indexOf('Text');
    view.dispatch({ selection: { anchor: pos } });
    expect(press(view, key)).toBe(true);
    expect(view.state.selection.main.head).toBe(pos);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it.each(media)('Escape conceals explicit %s source without block selection or editor focus', atom => {
    const doc = 'Before\n' + atom + '\nAfter';
    const view = mount(doc, false, true, document.body, {
      resolvePageEmbed: () => path => path === 'Other Note'
        ? { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Nested content.', icon: 'note', emoji: null }
        : { status: 'unresolved', displayLabel: path },
      resolveEmbedPdf: () => path => path.endsWith('.pdf')
        ? { status: 'unresolved', title: path } : { status: 'non-pdf' },
    });
    const from = 'Before\n'.length, to = from + atom.length;
    const widget = view.dom.querySelector<HTMLElement>('.cm-content > .cm-line > .cm-media-block')!;
    expect(widget).not.toBeNull();
    const revealRequests: boolean[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      for (const tr of update.transactions) if (tr.isUserEvent('select.mediaSource.toggle')) revealRequests.push(tr.scrollIntoView);
    })) });
    expect(toggleMediaSource(view, widget)).toBe(true);
    expect(revealRequests).toEqual([false]);
    expect(getImageUiState(view.state, from, to).revealed).toBe(true);
    view.dispatch({ selection: { anchor: from + 3 } });
    const transitions: Transaction[] = [];
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(update => {
      transitions.push(...update.transactions.filter(tr => tr.isUserEvent('select.mediaSource.dismiss')));
    })) });
    expect(press(view, 'Escape')).toBe(true);
    expect(transitions).toHaveLength(1);
    expect(getImageUiState(transitions[0]!.state, from, to).revealed).toBe(false);
    expect(transitions[0]!.scrollIntoView).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.hasFocus).toBe(false);
    expect(getImageUiState(view.state, from, to).revealed).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('Escape dismisses edited embed source without reverting it or adding an undo event', () => {
    const atom = '![[Missing]]', doc = 'Before\n' + atom + '\nAfter';
    const view = mount(doc);
    const from = 'Before\n'.length, to = from + atom.length;
    expect(toggleMediaSource(view, view.dom.querySelector<HTMLElement>('.cm-content > .cm-line > .cm-media-block'))).toBe(true);
    view.focus();
    view.dispatch({ changes: { from: from + 3, to: from + 4, insert: 'X' },
      selection: { anchor: from + 4 }, userEvent: 'input.type' });
    expect(getImageUiState(view.state, from, to).revealed).toBe(true);
    const edited = view.state.doc.toString(), depth = undoDepth(view.state);
    expect(edited).not.toBe(doc);
    expect(depth).toBe(1);
    // Editing a reference can activate completion even while its source
    // is explicitly revealed. The existing completion owner has first
    // Escape refusal, including a pending query before the popup paints.
    if (completionStatus(view.state) === null) startCompletion(view);
    expect(completionStatus(view.state)).not.toBeNull();
    expect(press(view, 'Escape')).toBe(true);
    expect(completionStatus(view.state)).toBeNull();
    expect(getImageUiState(view.state, from, to).revealed).toBe(true);
    expect(view.state.doc.toString()).toBe(edited);
    expect(undoDepth(view.state)).toBe(depth);

    // Once completion is dismissed, blur may publish an effects-only
    // transaction before source dismissal. Do not abandon that reveal.
    let blurDispatched = false;
    view.contentDOM.addEventListener('blur', () => {
      blurDispatched = true;
      view.dispatch({ effects: StateEffect.appendConfig.of([]) });
    }, { once: true });
    expect(press(view, 'Escape')).toBe(true);
    expect(blurDispatched).toBe(true);
    expect(getImageUiState(view.state, from, to).revealed).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.hasFocus).toBe(false);
    expect(view.state.doc.toString()).toBe(edited);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('does not skip explicitly revealed media source or mixed inline prose', () => {
    const source = 'Before\n![[Missing]]\nAfter';
    const view = mount(source);
    const from = source.indexOf('![[');
    view.dispatch({ selection: { anchor: from + 2 }, effects: setImageUiState.of({
      pos: from, to: from + '![[Missing]]'.length, state: { ...DEFAULT_IMAGE_UI_STATE, revealed: true },
    }) });
    expect(press(view, 'ArrowRight')).toBe(false);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    const mixed = mount('Before ![alt](https://example.test/image.png) after');
    mixed.dispatch({ selection: { anchor: 3 } });
    expect(press(mixed, 'ArrowRight')).toBe(false);
  });

  it('enters a table after skipping a concealed embed', () => {
    const source = 'Before\n![[Missing]]\n| A | B |\n| --- | --- |\n| 1 | 2 |\n';
    const view = mount(source);
    view.dispatch({ selection: { anchor: 6 } });
    expect(press(view, 'ArrowRight')).toBe(true);
    const nested = view.plugin(tableCellEditor)?.nested;
    expect(nested?.state.doc.toString()).toBe('A');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])(
    'skips a rendered divider without changing source or history (%s)', key => {
      const doc = '# Before\n\n---\n# After';
      const view = mount(doc);
      const forward = key === 'ArrowRight' || key === 'ArrowDown';
      const vertical = key === 'ArrowDown' || key === 'ArrowUp';
      const after = doc.indexOf('# After');
      const start = vertical ? (forward ? 2 : after + 2) : (forward ? 8 : after);
      const target = vertical ? (forward ? after + 2 : 2) : (forward ? after : 8);
      if (vertical) {
        vi.spyOn(view, 'coordsAtPos').mockReturnValue(null);
        vi.spyOn(view, 'moveVertically').mockReturnValue(EditorSelection.cursor(target));
      }
      view.dispatch({ selection: { anchor: start } });
      expect(press(view, key)).toBe(true);
      expect(view.state.selection.main.head).toBe(target);
      expect(view.state.selection.main.empty).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.doc.toString()).toBe(doc);
      expect(undoDepth(view.state)).toBe(0);
    });
  it.each(['---', '***', '___', '- - -', '~---~', '=---=', '.---.', '---Label---', '~---Label---~'])
    ('Backspace at the engaged source start joins %s into preceding editable prose', divider => {
      const doc = 'Before\n\n' + divider + '\nAfter';
      const view = mount(doc);
      const at = view.state.doc.line(3).from;
      view.dispatch({ selection: { anchor: at } });
      expect(view.state.selection.main.head).toBe(at);
      expect(press(view, 'Backspace')).toBe(true);
      expect(view.state.doc.toString()).toBe('Before' + divider + '\nAfter');
      expect(view.state.selection.main.head).toBe('Before'.length);
      expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(0);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.main.head).toBe(at);
      expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Before' + divider + '\nAfter');
    });

  it('removes an intentional editable blank first, then joins the engaged divider', () => {
    const doc = 'Before\n\n\n---\nAfter';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: view.state.doc.line(4).from } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n---\nAfter');
    expect(view.state.selection.main.head).toBe(view.state.doc.line(3).from);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe('Before---\nAfter');
  });

  it('uses the same literal divider join for proven nested siblings', () => {
    const doc = '- Parent\n    # Before\n\n    ~---~\n    # After';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: view.state.doc.line(4).from } });
    expect(press(view, 'Backspace')).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\n    # Before~---~\n    # After');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('retains ordinary source editing inside an engaged divider and does not treat Setext as a divider', () => {
    const divider = mount('# Before\n\n***\n# After');
    const pos = divider.state.doc.line(3).from + 1;
    divider.dispatch({ selection: { anchor: pos } });
    expect(press(divider, 'ArrowRight')).toBe(false);
    expect(divider.state.selection.main.head).toBe(pos);
    expect(inSemanticBlockMode(divider.state)).toBe(false);
    const heading = mount('Title\n---\nAfter');
    heading.dispatch({ selection: { anchor: 5 } });
    expect(press(heading, 'ArrowRight')).toBe(false);
    expect(inSemanticBlockMode(heading.state)).toBe(false);
    expect(heading.state.doc.toString()).toBe('Title\n---\nAfter');
  });
  const fence = '```js\nfirst\n\nlast\n```';
  it.each(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])('skips an entire fence from outside with %s, including blank code lines', key => {
    for (const middle of [fence, '![[Missing]]\n' + fence + '\n~~~\nother code\n~~~\n![[Missing]]']) {
      const source = 'Before\n' + middle + '\nAfter text';
      const view = mount(source);
      const forward = key === 'ArrowRight' || key === 'ArrowDown';
      const vertical = key === 'ArrowDown' || key === 'ArrowUp';
      const after = source.indexOf('After text');
      const start = vertical ? (forward ? 2 : after + 2) : (forward ? 6 : after);
      const target = vertical ? (forward ? after + 2 : 2) : (forward ? after : 6);
      if (vertical) {
        vi.spyOn(view, 'coordsAtPos').mockReturnValue(null);
        vi.spyOn(view, 'moveVertically').mockReturnValue(EditorSelection.cursor(target));
      }
      view.dispatch({ selection: { anchor: start } });
      expect(press(view, key)).toBe(true);
      expect(view.state.selection.main.head).toBe(target);
      expect(view.state.selection.main.empty).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(0);
    }
  });

  it.each(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])('leaves native movement inside an engaged fence to CM6 (%s)', key => {
    const source = 'Before\n' + fence + '\nAfter';
    const view = mount(source);
    // Test a code character for horizontal motion and the interior blank
    // line for vertical motion, with another line of the same fence next.
    const vertical = key === 'ArrowDown' || key === 'ArrowUp';
    const pos = vertical ? view.state.doc.line(4).from : source.indexOf('first') + 2;
    view.dispatch({ selection: { anchor: pos } });
    expect(press(view, key)).toBe(false);
    expect(view.state.selection.main.head).toBe(pos);
    expect(isFencedCodeEngaged(view.state, { from: source.indexOf(fence), to: source.indexOf(fence) + fence.length })).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['ArrowRight', 'ArrowLeft'])('does not create a line or enter an edge fence (%s)', key => {
    const forward = key === 'ArrowRight';
    const source = forward ? 'Text\n' + fence : fence + '\nText';
    const view = mount(source);
    const pos = forward ? 4 : source.indexOf('Text');
    view.dispatch({ selection: { anchor: pos } });
    expect(press(view, key)).toBe(true);
    expect(view.state.selection.main.head).toBe(pos);
    expect(view.state.selection.main.empty).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['ArrowRight', 'ArrowLeft'])('skips a folded fence without expanding it (%s)', key => {
    const source = 'Before\n' + fence + '\nAfter';
    const view = mount(source);
    const from = view.state.doc.line(2).to, to = view.state.doc.line(6).to;
    view.dispatch({ effects: foldEffect.of({ from, to }) });
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    const forward = key === 'ArrowRight';
    view.dispatch({ selection: { anchor: forward ? 6 : source.indexOf('After') } });
    expect(press(view, key)).toBe(true);
    expect(view.state.selection.main.head).toBe(forward ? source.indexOf('After') : 6);
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('does not hand a bare arrow to a concealed table inside a heading fold', () => {
    const doc = '# Section\n| A | B |\n| --- | --- |\n| x | y |\n# Next';
    const view = mount(doc);
    const from = view.state.doc.line(1).to, to = view.state.doc.line(4).to;
    view.dispatch({ effects: foldEffect.of({ from, to }), selection: { anchor: from } });
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    // The full root's structural walker must defer to native fold-aware
    // movement rather than open a cell from the hidden table's policy.
    // mount() installs the structural owner, not createEditorView's
    // lower-precedence native keymap; false is the correct handoff.
    expect(press(view, 'ArrowRight')).toBe(false);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(from);
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('enters a table after skipping an entire fence', () => {
    const source = 'Before\n' + fence + '\n| A | B |\n| --- | --- |\n| 1 | 2 |\n';
    const view = mount(source);
    view.dispatch({ selection: { anchor: 6 } });
    expect(press(view, 'ArrowRight')).toBe(true);
    expect(view.plugin(tableCellEditor)?.nested?.state.doc.toString()).toBe('A');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
  });

  const boundaryTable = '| A | B |\n| --- | --- |\n| x | y |';
  it.each(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])('leaves a live table cell across adjacent media and fences via %s', key => {
    const run = '![[Missing]]\n' + fence + '\n![alt](https://example.test/a.png)';
    const source = 'Before\n' + run + '\n' + boundaryTable + '\n' + run + '\nAfter';
    const view = mount(source);
    const forward = key === 'ArrowRight' || key === 'ArrowDown';
    const controller = view.plugin(tableCellEditor)!;
    const from = source.indexOf(boundaryTable);
    // Deliberately park the root caret on the opposite side; the active
    // table source, not this caret, must own the exit origin.
    view.dispatch({ selection: { anchor: forward ? 0 : source.indexOf('After') } });
    expect(controller.enterCell(from, { row: forward ? 1 : 0, col: key === 'ArrowRight' ? 1 : 0 },
      key === 'ArrowRight' ? 'end' : 'start')).toBe(true);
    expect(press(controller.nested!, key)).toBe(true);
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(forward ? source.indexOf('After') : 'Before'.length);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.root.activeElement).toBe(view.contentDOM);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.field(embedObjectSelectionField, false)).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['ArrowLeft', 'ArrowRight'])('retains the live cell if the only remaining blocks are skippable (%s)', key => {
    const forward = key === 'ArrowRight';
    const source = forward ? boundaryTable + '\n![[Missing]]' : '![[Missing]]\n' + boundaryTable;
    const view = mount(source);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.enterCell(source.indexOf(boundaryTable), { row: forward ? 1 : 0, col: forward ? 1 : 0 },
      forward ? 'end' : 'start')).toBe(true);
    const nested = controller.nested!;
    expect(press(nested, key)).toBe(true);
    expect(controller.nested).toBe(nested);
    expect(view.root.activeElement).toBe(nested.contentDOM);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('lands on a real intervening blank line when leaving a table', () => {
    const source = 'Before\n![[Missing]]\n\n' + boundaryTable + '\n\n\n![[Missing]]\nAfter';
    const view = mount(source);
    const controller = view.plugin(tableCellEditor)!;
    const from = source.indexOf(boundaryTable);
    expect(controller.enterCell(from, { row: 1, col: 1 }, 'end')).toBe(true);
    expect(press(controller.nested!, 'ArrowRight')).toBe(true);
    expect(controller.nested).toBeNull();
    expect(view.state.selection.main.head).toBe(from + boundaryTable.length + 2);
    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('');
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'])('requests native caret reveal on the nested editor when entering via %s', key => {
    const source = 'Before\n' + boundaryTable + '\nAfter';
    const view = mount(source);
    const forward = key === 'ArrowRight' || key === 'ArrowDown';
    const parked = forward ? 'Before'.length : source.indexOf('After');
    view.dispatch({ selection: { anchor: parked } });
    // Observe real admitted transactions, not scroll geometry in jsdom.
    const updates = vi.spyOn(EditorView.prototype, 'update');
    expect(press(view, key)).toBe(true);
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested).not.toBeNull();
    expect(updates.mock.calls.some(([transactions], i) =>
      updates.mock.contexts[i] === nested && transactions.some(tr =>
        tr.isUserEvent('select.keyboard') && tr.scrollIntoView && !tr.docChanged &&
        tr.effects.some(effect => effect.is(blockEntryReveal) && effect.value === (forward ? 'forward' : 'backward'))))).toBe(true);
    expect(view.state.selection.main.head).toBe(parked);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each([1, 2, 3, 4, 5, 6])('enters a table from the start of H%s with a decorated-line boundary hit', level => {
    const heading = '#'.repeat(level) + ' **Remaining work**';
    const source = heading + '\n\n' + boundaryTable + '\n\nAfter';
    const view = mount(source);
    view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(0, -1)]) });
    vi.spyOn(view.contentDOM, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 300, 100));
    // Boundary doubles reproduce a failed horizontal end hit on an
    // otherwise single visual row. Actual parser, separator admission,
    // keyboard dispatcher and nested table activation remain live.
    vi.spyOn(view, 'moveToLineBoundary').mockReturnValue(EditorSelection.cursor(heading.length - 2));
    vi.spyOn(view, 'coordsAtPos').mockImplementation(() => ({
      left: 100, right: 100, top: 20, bottom: 44,
    }));
    expect(press(view, 'ArrowDown')).toBe(true);
    const nested = view.plugin(tableCellEditor)?.nested;
    expect(nested?.state.doc.toString()).toBe('A');
    expect(view.root.activeElement).toBe(nested?.contentDOM);
    expect(view.state.selection.main.head).toBe(0);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['ArrowDown', 'ArrowUp'])('transfers the goal to the correct physical and visual line on table entry (%s)', key => {
    const table = '| Alpha<br>Beta<br>Gamma | B |\n| --- | --- |\n| One<br>Two<br>Three | Y |';
    const source = 'Before\n' + table + '\nAfter';
    const view = mount(source);
    const forward = key === 'ArrowDown';
    const parked = forward ? 3 : source.indexOf('After') + 3;
    view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(parked, 1, undefined, 24)]) });
    // jsdom supplies no real visual geometry. Stub only CM6's DOM boundary
    // APIs, keeping the actual nested editor creation and handoff command.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 300, 100));
    vi.spyOn(view, 'moveToLineBoundary').mockReturnValue(EditorSelection.cursor(
      forward ? view.state.doc.line(1).to : view.state.doc.line(view.state.doc.lines).from));
    vi.spyOn(EditorView.prototype, 'coordsAtPos').mockImplementation(function (this: EditorView, pos: number) {
      const number = this.state.doc.lineAt(pos).number;
      return { left: 100, right: 100, top: number * 20, bottom: number * 20 + 20 };
    });
    vi.spyOn(EditorView.prototype, 'posAndSideAtCoords').mockImplementation(function (this: EditorView, coords) {
      const number = Math.max(1, Math.min(this.state.doc.lines, Math.floor((coords.y - 10) / 20)));
      const line = this.state.doc.line(number);
      return { pos: Math.min(line.to, line.from + 2), assoc: 1 };
    });
    expect(press(view, key)).toBe(true);
    const nested = view.plugin(tableCellEditor)!.nested!;
    expect(nested.state.doc.toString()).toBe(forward ? 'Alpha\nBeta\nGamma' : 'One\nTwo\nThree');
    const target = nested.state.doc.line(forward ? 1 : 3);
    expect(nested.state.selection.main.head).toBe(target.from + 2);
    expect(nested.state.selection.main.goalColumn).toBe(24);
    expect(view.state.selection.main.head).toBe(parked);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('still selects a fence when navigating in semantic block mode', () => {
    const source = 'Before\n' + fence + '\nAfter';
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(press(view, 'ArrowDown')).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['FencedCode']);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(fence);
    expect(press(view, 'ArrowDown')).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('After');
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
});


describe('empty block clipboard', () => {
  it('copies and cuts a selected zero-width line through the existing clipboard adapters', () => {
    const view = mount('One\n\nTwo');
    view.focus();
    const blank = view.state.doc.line(2).from;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, blank, blank))).toBe(true);
    for (const type of ['copy', 'cut']) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const setData = vi.fn();
      Object.defineProperty(event, 'clipboardData', { value: { setData, clearData: vi.fn() } });
      view.contentDOM.dispatchEvent(event);
      expect(setData).toHaveBeenCalledWith('text/plain', '\n');
      expect(view.state.doc.toString()).toBe(type === 'copy' ? 'One\n\nTwo' : 'One\nTwo');
    }
    expect(undo(view)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
  });

  it('does not delete a blank block when the clipboard write throws', () => {
    const view = mount('One\n\nTwo');
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 4, 4))).toBe(true);
    const event = new Event('cut', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData() { throw Error('denied'); }, clearData() {} } });
    view.contentDOM.dispatchEvent(event);
    expect(view.state.doc.toString()).toBe('One\n\nTwo');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
  });
});

describe('shared semantic edit history', () => {
  it.each([
    ['duplicate', '1. Apple\n2. Orange\n3. Orange\n4. Banana', '3. Orange'],
    ['delete', '1. Apple\n2. Banana', null],
  ] as const)('normalizes exact ordered occurrences on %s in one native history event', (operation, expected, selected) => {
    const doc = '5. Apple\n6. Orange\n7. Banana';
    const view = mount(doc);
    const line = view.state.doc.line(2);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    const before = view.state.selection;
    expect(runSemanticBlockOperation(view, operation)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(inSemanticBlockMode(view.state)).toBe(selected !== null);
    if (selected !== null) expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual([selected]);
    const after = view.state.selection;
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(after)).toBe(true);
  });

  it('maps the copied selection through a marker digit-width change', () => {
    const prefix = Array.from({ length: 7 }, (_, i) => `${i + 1}. Previous\n`).join('');
    const doc = prefix + '8. Apple\n9. Orange\n10. Banana';
    const view = mount(doc);
    const line = view.state.doc.line(9);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix + '8. Apple\n9. Orange\n10. Orange\n11. Banana');
    expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual(['10. Orange']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual(['10. Orange']);
  });

  it('refuses a numbered copy whose digit growth can detach its descendants', () => {
    const prefix = Array.from({ length: 8 }, (_, i) => `${i + 1}. Previous\n`).join('');
    const doc = prefix + '9. Parent\n   - Child\n10. Outside';
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, prefix.length, prefix.length))).toBe(true);
    const before = view.state.selection;
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('preserves neighbouring structural separators while numbering a copied occurrence', () => {
    const table = '| A |\n| --- |\n| X |';
    const doc = '5. Apple\n6. Orange\n7. Banana\n\n' + table + '\n\nAfter';
    const view = mount(doc);
    const line = view.state.doc.line(3);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    expect(view.state.doc.toString()).toBe('1. Apple\n2. Orange\n3. Banana\n4. Banana\n\n' + table + '\n\nAfter');
    expect(selectedSemanticBlocks(view.state)?.map(unit =>
      view.state.sliceDoc(unit.from, unit.to))).toEqual(['4. Banana']);
  });

  it('duplicates disjoint reverse ranges locally and restores their exact occurrence selection', () => {
    const doc = 'First\nSame\nSame\nLast';
    const view = mount(doc);
    const first = view.state.doc.line(1), secondSame = view.state.doc.line(3);
    const before = EditorSelection.create([
      EditorSelection.range(first.to, first.from),
      EditorSelection.range(secondSame.to, secondSame.from),
    ], 1);
    expect(applySemanticSelection(view, before)).toBe(true);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    expect(view.state.doc.toString()).toBe('First\nFirst\nSame\nSame\nSame\nLast');
    const after = view.state.selection;
    expect(after.mainIndex).toBe(1);
    expect(after.ranges.map(range => view.state.doc.lineAt(range.from).number)).toEqual([2, 5]);
    expect(after.ranges.every(range => range.head < range.anchor)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\nFirst\nSame\nSame\nSame\nLast');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(after)).toBe(true);
  });

  it.each(['duplicate', 'delete'] as const)(
    'restores exact selection after %s even after the selection is dismissed', operation => {
      const view = mount('One\nTwo\nThree');
      const line = view.state.doc.line(2);
      expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
      const before = view.state.selection;
      expect(runSemanticBlockOperation(view, operation)).toBe(true);
      const changed = view.state.doc.toString();
      expect(changed).not.toBe('One\nTwo\nThree');
      const after = inSemanticBlockMode(view.state) ? view.state.selection : null;
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('One\nTwo\nThree');
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.selection.eq(before)).toBe(true);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(changed);
      expect(inSemanticBlockMode(view.state)).toBe(after !== null);
      if (after) expect(view.state.selection.eq(after)).toBe(true);
    },
  );

});

describe('unified root paste selection', () => {
  const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const mixed = '# Heading\n\nText\n\n' + table + '\n\n![[Missing]]\n\n~~~js\ncode\n~~~';
  it('selects all inserted mixed blocks in one root transaction with no legacy selection effect', () => {
    const view = mount('Before\n\nAfter');
    view.dispatch({ selection: { anchor: 8 } });
    const text = mixed + '\n\n';
    const tr = view.state.update({ changes: { from: 8, insert: text },
      selection: { anchor: 8 + text.length }, userEvent: 'input.paste' });
    expect(tr.effects.some(effect => effect.is(semanticSelectionTransition))).toBe(true);
    expect(tr.effects.some(effect => effect.is(tableSelectionTransition) || effect.is(embedInsertionSelection))).toBe(false);
    view.dispatch(tr);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(mixed);
    expect(selectedSemanticBlocks(view.state)?.map(block => block.kind)).toEqual([
      'ATXHeading1', 'BlankLine', 'Paragraph', 'Table', 'Embed', 'BlankLine', 'FencedCode',
    ]);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
    expect(undoDepth(view.state)).toBe(1);
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\nAfter');
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(mixed);
  });

  it('selects newly pasted compact physical lines separately and replays the same selection', () => {
    const view = mount('After');
    view.dispatch({ selection: { anchor: 0 } });
    const source = 'First\nSecond\nThird';
    const insert = source + '\n';
    view.dispatch({ changes: { from: 0, insert }, selection: { anchor: insert.length }, userEvent: 'input.paste' });
    const units = () => selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to));
    expect(units()).toEqual(['First', 'Second', 'Third']);
    expect(view.state.doc.toString()).toBe(insert + 'After');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('After');
    expect(redo(view)).toBe(true);
    expect(units()).toEqual(['First', 'Second', 'Third']);
  });

  it('preserves native text insertion and never widens into an existing paragraph', () => {
    for (const [source, at, text] of [['', 0, 'Plain'], ['BeforeAfter', 6, 'new\n\nparagraph']] as const) {
      const view = mount(source);
      view.dispatch({ selection: { anchor: at } });
      view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: 'input.paste' });
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.selection.main.empty).toBe(true);
    }
  });

  it.each(['\n', '\n\n'])('canonicalizes a copied third item in an existing list (%j)', gap => {
    const doc = ['1. Text', '2. Text', '3. Old', '4. Text'].join(gap);
    const view = mount(doc);
    const from = doc.indexOf('3. Old');
    const to = from + '3. Old'.length;
    view.dispatch({ selection: EditorSelection.range(from, to) });
    const before = view.state.selection;
    view.dispatch({ changes: { from, to, insert: '8. Text' },
      selection: { anchor: from + '8. Text'.length }, userEvent: 'input.paste' });
    const expected = ['1. Text', '2. Text', '3. Text', '4. Text'].join(gap);
    expect(view.state.doc.toString()).toBe(expected);
    expect(undoDepth(view.state)).toBe(1);
    const after = view.state.selection;
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(after)).toBe(true);
  });

  it('selects only the pasted ordered items, not a renumbered retained sibling', () => {
    const doc = '1. One\n2. Old\n3. Tail';
    const view = mount(doc);
    const at = view.state.doc.line(2).from;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
    const before = view.state.selection;
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '8. First\n9. Second' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('1. One\n2. First\n3. Second\n4. Tail');
    const selected = () => selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to));
    expect(selected()).toEqual(['2. First', '3. Second']);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(selected()).toEqual(['2. First', '3. Second']);
  });

  it('replaces an independent child through the existing rich paste writer and replays its exact scope', () => {
    const source = '- Parent\n    - Old\n    - Sibling\n- Outside';
    const view = mount(source);
    const from = view.state.doc.line(2).from;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '- First\n- Second' }])).toBe(true);
    const expected = '- Parent\n    - First\n    - Second\n    - Sibling\n- Outside';
    expect(view.state.doc.toString()).toBe(expected);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['    - First', '    - Second']);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['    - Old']);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['    - First', '    - Second']);
  });

  it('selects even a single paragraph when replacing a whole selected block', () => {
    const view = mount('Before\n\nAfter');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: 'Replacement' }])).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Replacement');
    expect(view.state.doc.toString()).toBe('Replacement\n\nAfter');
    expect(undo(view)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Before');
    expect(redo(view)).toBe(true);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Replacement');
  });
});

describe('media resize handles retain pointer ownership against root frame selection', () => {
  it.each(['markdown', 'wiki'] as const)('preserves semantic paint when resizing a selected %s image', kind => {
    const source = kind === 'markdown' ? '![Photo](https://example.com/photo.jpg)' : '![[photo.jpg]]';
    const view = mount(source, false, true, document.body, {
      resolveEmbedImage: () => () => ({ status: 'image', url: 'https://example.com/photo.jpg', copyUrl: 'photo.jpg', alt: 'Photo' }),
    });
    expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    const container = view.dom.querySelector<HTMLElement>('.cm-image-container')!;
    const handle = container.querySelector<HTMLElement>('.cm-media-resize-handle--corner-right')!;
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => new DOMRect(
      40, 100, parseFloat(container.style.width) || 300, parseFloat(container.style.height) || 400));
    const pointer = (type: string, x: number, y: number, buttons: number) =>
      handle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0,
        buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y }));
    try {
      pointer('pointerdown', 340, 500, 1);
      pointer('pointermove', 380, 525, 1);
      expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
      expect(container.classList.contains('cm-block-range-selected')).toBe(true);
      expect(container.hasAttribute('data-media-width-default')).toBe(false);
      pointer('pointerup', 380, 525, 0);
      expect(view.state.doc.toString()).toContain('340,425');
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
      expect(view.state.selection.main.from).toBe(0);
      expect(view.state.selection.main.to).toBe(view.state.doc.length - 1);
      expect(view.state.doc.toString().endsWith('\n')).toBe(true);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(redo(view)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(true);
    } finally { pointer('pointercancel', 380, 525, 0); }
  });

  it.each(['markdown', 'wiki'] as const)('resizes a %s image without entering a semantic marquee', kind => {
    const source = kind === 'markdown' ? '![Photo](https://example.com/photo.jpg)' : '![[photo.jpg]]';
    const view = mount(source, false, true, document.body, {
      resolveEmbedImage: () => () => ({ status: 'image', url: 'https://example.com/photo.jpg', copyUrl: 'photo.jpg', alt: 'Photo' }),
    });
    const container = view.dom.querySelector<HTMLElement>('.cm-image-container')!;
    expect(container).not.toBeNull();
    const handle = container.querySelector<HTMLElement>('.cm-media-resize-handle--corner-right')!;
    expect(handle).not.toBeNull();
    vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => new DOMRect(
      40, 100, parseFloat(container.style.width) || 300, parseFloat(container.style.height) || 400));
    const pointer = (type: string, x: number, y: number, buttons: number) =>
      handle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0,
        buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y }));
    try {
      pointer('pointerdown', 340, 500, 1);
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0,
        buttons: 1, clientX: 340, clientY: 500, detail: 1 }));
      pointer('pointermove', 380, 525, 1);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
      expect(container.style.width).toBe('340px');
      expect(container.style.height).toBe('425px');
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(0);
      pointer('pointerup', 380, 525, 0);
      expect(view.state.doc.toString()).toContain('340,425');
      expect(undoDepth(view.state)).toBe(1);
      expect(inSemanticBlockMode(view.state)).toBe(false);
    } finally {
      // Release any still-owned gesture even when an assertion fails.
      pointer('pointercancel', 380, 525, 0);
    }
  });
});

describe('table controls retain gesture ownership against root frame selection', () => {
  const source = '| A | B | C | D |\n| --- | --- | --- | --- |\n| a | b | c | d |\n| e | f | g | h |\n| i | j | k | l |';
  const pointer = (target: EventTarget, type: string, x: number, y: number, buttons: number) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: y, detail: 1 }));

  it.each(['row', 'column'] as const)('keeps a %s dot press and held-pointer drag inside the table range', axis => {
    const doc = 'Before\n\n' + source + '\n\nAfter';
    const view = mount(doc);
    const from = doc.indexOf(source);
    const controller = view.plugin(tableCellEditor)!;
    const table = view.dom.querySelector('table')!;
    Array.from(table.rows).forEach((row, r) => {
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 100 + r * 40, 400, 40));
      Array.from(row.cells).forEach((cell, c) => vi.spyOn(cell, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(40 + c * 100, 100 + r * 40, 100, 40)));
    });
    vi.spyOn(view, 'documentTop', 'get').mockReturnValue(0);
    expect(controller.selectAxis(from, axis === 'row' ? { row: 1, col: 0 } : { row: 0, col: 1 }, axis)).toBe(true);
    const dot = view.dom.querySelector('.cm-table-axis-dot-end')!;
    const x = 240, y = 180;
    pointer(dot, 'pointerdown', x, y, 1);
    pointer(dot, 'mousedown', x, y, 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(controller.currentAxisSelection()?.kind).toBe(axis);
    pointer(document, 'pointermove', axis === 'column' ? 320 : x, axis === 'row' ? 210 : y, 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
    expect(controller.currentAxisSelection()).toEqual(axis === 'row'
      ? { kind: 'row', tableFrom: from, rowIndex: 1, rangeEnd: 2 }
      : { kind: 'column', tableFrom: from, columnIndex: 1, rangeEnd: 2 });
    pointer(document, 'pointerup', axis === 'column' ? 320 : x, axis === 'row' ? 210 : y, 0);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('keeps a shared active handle drag in table reorder rather than starting a root sweep', () => {
    const view = mount(source);
    const controller = view.plugin(tableCellEditor)!;
    expect(controller.selectAxis(0, {row: 0, col: 1}, 'column')).toBe(true);
    expect(controller.resizeAxis(0, 'column', 1, 2)).toBe(true);
    const handle = view.dom.querySelector('.cm-table-axis-active-handle')!;
    pointer(handle, 'pointerdown', 180, 30, 1);
    pointer(handle, 'mousedown', 180, 30, 1);
    pointer(view.dom.querySelectorAll('thead th')[3]!, 'pointermove', 380, 30, 1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(view.dom.querySelector('.cm-table-drag-ghost')).not.toBeNull();
    pointer(document, 'pointerup', 380, 30, 0);
    expect(controller.currentAxisSelection()).toEqual({kind:'column',tableFrom:0,columnIndex:2,rangeEnd:3});
    expect(view.state.doc.toString()).toBe('| A | D | B | C |\n| --- | --- | --- | --- |\n| a | d | b | c |\n| e | h | f | g |\n| i | l | j | k |\n');
    expect(undoDepth(view.state)).toBe(1);
  });
});

describe('bottom-right cell-range grip', () => {
  const source = '| A | B | C | D |\n| --- | --- | --- | --- |\n| a | b | c | d |\n| e | f | g | h |\n| i | j | k | l |';
  const pointer = (target: EventTarget, type: string, x: number, y: number, buttons: number) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: y, detail: 1 }));
  it('extends a reverse range horizontally, vertically and diagonally, with no root sweep or history entry', () => {
    const view = mount(source);
    const controller = view.plugin(tableCellEditor)!;
    const table = view.dom.querySelector('table')!;
    Array.from(table.rows).forEach((row, r) => {
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 100 + r * 40, 400, 40));
      Array.from(row.cells).forEach((cell, c) => vi.spyOn(cell, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(40 + c * 100, 100 + r * 40, 100, 40)));
    });
    const outline = view.dom.querySelector('.cm-table-selection-overlay')!;
    expect(controller.selectAxis(0, {row:2,col:2}, 'row')).toBe(true);
    expect(outline.hasAttribute('data-cell-range')).toBe(false);
    // Real controller shift-click creates a reverse ordinary rectangle.
    const host = view.dom.querySelector('[data-cell="1,1"]')!;
    host.dispatchEvent(new MouseEvent('mousedown', {bubbles:true,cancelable:true,button:0,shiftKey:true}));
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:2,left:1,right:2});
    expect(outline.hasAttribute('data-axis')).toBe(false);
    expect(outline.hasAttribute('data-cell-range')).toBe(true);
    const dot = outline.querySelector('.cm-table-axis-dot-end')!;
    pointer(dot,'pointerdown',340,220,1);
    pointer(dot,'mousedown',340,220,1);
    pointer(document,'pointermove',400,220,1);
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:2,left:1,right:3});
    pointer(document,'pointermove',340,250,1);
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:3,left:1,right:2});
    pointer(document,'pointermove',400,250,1);
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:3,left:1,right:3});
    pointer(document,'pointermove',170,150,1);
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:1,left:1,right:1});
    expect(outline.hasAttribute('data-cell-range')).toBe(false);
    pointer(document,'pointermove',340,220,1);
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:2,left:1,right:2});
    expect(outline.hasAttribute('data-cell-range')).toBe(true);
    pointer(document,'pointerup',340,220,0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(document.querySelector('.cm-semantic-block-marquee')).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
    expect(controller.currentAxisSelection()).toBeNull();
    controller.close();
    expect(outline.hasAttribute('data-cell-range')).toBe(false);
  });

  it.each(['pointerup', 'pointercancel', 'Escape', 'blur'])('normalises a collapsed grip on %s and keeps single-cell typing', ending => {
    const view = mount(source);
    const controller = view.plugin(tableCellEditor)!;
    const table = view.dom.querySelector('table')!;
    Array.from(table.rows).forEach((row, r) => {
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 100 + r * 40, 400, 40));
      Array.from(row.cells).forEach((cell, c) => vi.spyOn(cell, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(40 + c * 100, 100 + r * 40, 100, 40)));
    });
    expect(controller.selectAxis(0, {row:2,col:2}, 'row')).toBe(true);
    const host = view.dom.querySelector<HTMLElement>('[data-cell="1,1"]')!;
    host.dispatchEvent(new MouseEvent('mousedown', {bubbles:true,cancelable:true,button:0,shiftKey:true}));
    const outline = view.dom.querySelector('.cm-table-selection-overlay')!;
    const dot = outline.querySelector('.cm-table-axis-dot-end')!;
    pointer(dot,'pointerdown',340,220,1);
    const bars = Array.from(view.dom.querySelectorAll<HTMLButtonElement>('.cm-table-quick-add'));
    expect(bars).toHaveLength(2);
    expect(bars.every(bar => bar.disabled)).toBe(true);
    bars.forEach(bar => bar.click());
    expect(view.state.doc.toString()).toBe(source);
    pointer(document,'pointermove',170,150,1);
    expect(controller.currentCellRange(0)).toEqual({top:1,bottom:1,left:1,right:1});
    expect(controller.currentActiveCell(0)).toBeNull();
    expect(outline.hasAttribute('data-cell-range')).toBe(false);
    const focused = document.activeElement;
    if (ending === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true,cancelable:true}));
    else if (ending === 'blur') window.dispatchEvent(new Event('blur'));
    else pointer(document,ending,170,150,0);
    expect(controller.currentCellRange(0)).toBeNull();
    expect(controller.currentActiveCell(0)).toEqual({row:1,col:1});
    expect(bars.every(bar => !bar.disabled)).toBe(true);
    expect(outline.hasAttribute('data-cell-range')).toBe(false);
    expect(document.activeElement).toBe(focused);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
    host.dispatchEvent(new KeyboardEvent('keydown', {key:'x',bubbles:true,cancelable:true}));
    expect(view.state.doc.toString()).toBe(source.replace('| a | b | c | d |','| a | x | c | d |') + '\n');
    expect(undoDepth(view.state)).toBe(1);
  });

  it('does not expose a corner grip on a single cell, whole-table block or read-only projection', () => {
    const view = mount(source);
    const controller = view.plugin(tableCellEditor)!;
    const host = view.dom.querySelector('[data-cell="1,1"]')!;
    host.dispatchEvent(new MouseEvent('mousedown', {bubbles:true,cancelable:true,button:0}));
    const outline = view.dom.querySelector('.cm-table-selection-overlay')!;
    expect(outline.hasAttribute('data-cell-range')).toBe(false);
    controller.close();
    expect(controller.selectBlock(0)).toBe(true);
    expect(view.dom.querySelector('.cm-table-selection-overlay[data-cell-range]')).toBeNull();
    const readOnly = mountReadOnlyRoot(source);
    expect(readOnly.dom.querySelector('.cm-table-axis-dot')).toBeNull();
  });
});


describe('table structural boundary command admission', () => {
  const first = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const second = '| C | D |\n| --- | --- |\n| 3 | 4 |';
  function selectTable(view: EditorView, source: string) {
    const from = view.state.doc.toString().indexOf(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
  }
  it.each([
    ['Before\n\n' + first + '\n\nAfter', first, 'Before\nAfter'],
    [first + '\n\n' + second, first, second + '\n'],
    [first + '\n\n' + second, second, first + '\n'],
    ['Before\n\n' + first + '\n\n' + second + '\n\nAfter', first, 'Before\n\n' + second + '\n\nAfter'],
    ['Before\n\n\n' + first + '\n\nAfter', first, 'Before\n\nAfter'],
  ])('deletes only the selected table and obsolete separators in %s', (doc, target, expected) => {
    const view = mount(doc);
    selectTable(view, target);
    const selection = view.state.selection;
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it('recalculates separators for duplication in one history event', () => {
    const doc = 'Before\n\n' + first + '\n\nAfter';
    const view = mount(doc);
    selectTable(view, first);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    const expected = 'Before\n\n' + first + '\n\n' + first + '\n\nAfter';
    expect(view.state.doc.toString()).toBe(expected);
    expect(sourceBoundaryRoles(view.state)?.editable.filter(unit => unit.kind === 'BlankLine').length)
      .toBe(0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it('uses the same separator policy for a table engine deletion', () => {
    const doc = first + '\n\n' + second;
    const view = mount(doc);
    const tr = createTableTransaction(view.state, 0, { kind: 'deleteTable' }, sharedMarkdownParser.parse);
    expect(tr).not.toBeNull();
    view.dispatch(tr!);
    expect(view.state.doc.toString()).toBe(second + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
});


describe('logical table separator selection wiring', () => {
  const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  it('skips structural separators in semantic keyboard navigation and keeps source in Shift selections', () => {
    const doc = 'Before\n\n' + table + '\n\nAfter';
    const view = mount(doc);
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const press = (key: string, shiftKey = false) =>
      runScopeHandlers(view, new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }), 'editor');
    expect(press('ArrowDown')).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(press('ArrowDown', true)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table', 'Paragraph']);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe(table + '\n\nAfter');
    expect(press('ArrowUp', true)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(press('ArrowUp')).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not select a structural separator during a marquee sweep confined to its measured area', () => {
    const doc = 'Before\n\n' + table + '\n\nAfter';
    const view = mount(doc);
    const raw = sourceBoundaryRoles(view.state)!.raw;
    const geometry = raw.map((unit, i) => ({
      from: unit.from, to: unit.to, top: i * 20, bottom: (i + 1) * 20,
      height: 20, length: unit.to - unit.from, type: BlockType.Text,
    } as ReturnType<EditorView['lineBlockAt']>));
    vi.spyOn(view, 'lineBlockAt').mockImplementation(pos => geometry[raw.findIndex(unit => pos >= unit.from && pos <= unit.to)]!);
    vi.spyOn(view, 'lineBlockAtHeight').mockImplementation(y => geometry[Math.max(0, Math.min(geometry.length - 1, Math.floor(y / 20)))]!);
    expect(blockSelectionForSweep(view, 22, 38)).toBeNull();
    const selection = blockSelectionForSweep(view, 5, 95)!;
    expect(selectedSemanticBlocks(view.state, selection)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Table', 'Paragraph']);
    expect(view.state.sliceDoc(selection.main.from, selection.main.to)).toBe(doc);
  });
});


describe('retired block-reordering shortcuts', () => {
  function mountKeyboard(doc: string) {
    const view = createEditorView({
      doc, parent: document.body, enableFolding: true,
      extensions: buildSwitchableEditorExtensions({ ...required, hostPageId: 'navigation-only' }, false),
    });
    views.push(view);
    view.focus();
    return view;
  }
  const press = (view: EditorView, key: string, modifiers: KeyboardEventInit = { altKey: true }) =>
    runScopeHandlers(view, new KeyboardEvent('keydown', { key, ...modifiers, bubbles: true, cancelable: true }), 'editor');

  const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  it.each([
    'One\nTwo\nThree',
    '- Parent\n    - Child A\n    - Child B\nLast',
    'Before\n\n' + table + '\n\nAfter',
    'Before\n~~~\ncode\n~~~\nAfter',
    'Before\n![[Missing]]\nAfter',
    'Before\n\n> Quote\n\nAfter',
    'Before\n\n---\n\nAfter',
    '![[Missing]]\n',
  ])('does not reorder Markdown or create an undo event for ordinary or semantic selection: %s', doc => {
    for (const key of ['ArrowUp', 'ArrowDown']) {
      for (const semantic of [false, true]) {
        const view = mountKeyboard(doc);
        // Use an interior address when one exists, so the retired
        // native move would have been able to change this fixture.
        const pos = doc.includes('Two') ? doc.indexOf('Two') + 1 :
          doc.includes('Child A') ? doc.indexOf('Child A') + 1 :
          doc.includes('After') ? doc.indexOf('After') + 1 : 0;
        if (semantic) expect(applySemanticSelection(view, semanticBlockSpan(view.state, pos, pos))).toBe(true);
        else view.dispatch({ selection: { anchor: pos } });
        const before = view.state.doc.toString(), depth = undoDepth(view.state);
        press(view, key);
        expect(view.state.doc.toString()).toBe(before);
        expect(undoDepth(view.state)).toBe(depth);
      }
    }
  });

  it.each(['ArrowUp', 'ArrowDown'])('retires the alternate Mod-Shift-%s block move', key => {
    const doc = 'One\nTwo\nThree';
    const view = mountKeyboard(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 4, 4))).toBe(true);
    const before = undoDepth(view.state);
    const mac = /Mac/.test(navigator.platform);
    press(view, key, { shiftKey: true, metaKey: mac, ctrlKey: !mac });
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(before);
  });

  it.each(['ArrowUp', 'ArrowDown'])('keeps folds and distinct embed collapse states unchanged on %s', key => {
    const embed = '![[Same Note]]';
    const doc = '# Heading\nHidden\n# Next\n' + embed + '\nCurrent\n' + embed + '\nAfter';
    const view = mountKeyboard(doc);
    const first = view.state.doc.line(4), last = view.state.doc.line(6);
    view.dispatch({ effects: [
      foldEffect.of({ from: view.state.doc.line(1).to, to: view.state.doc.line(2).to }),
      setImageUiState.of({ pos: first.from, to: first.to, state: { ...DEFAULT_IMAGE_UI_STATE, collapsed: true } }),
      setImageUiState.of({ pos: last.from, to: last.to, state: DEFAULT_IMAGE_UI_STATE }),
    ], selection: { anchor: view.state.doc.line(5).from + 2 } });
    const foldAddresses = () => {
      const result: [number, number][] = [];
      foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => { result.push([from, to]); });
      return result;
    };
    const foldsBefore = foldAddresses();
    expect(foldsBefore).toHaveLength(1);
    const before = undoDepth(view.state);
    press(view, key);
    expect(view.state.doc.toString()).toBe(doc);
    expect(foldAddresses()).toEqual(foldsBefore);
    expect([getImageUiState(view.state, first.from).collapsed, getImageUiState(view.state, last.from).collapsed]).toEqual([true, false]);
    expect(undoDepth(view.state)).toBe(before);
  });
});



describe('table boundary Enter and deletion', () => {
  const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const press = (view: EditorView, key: string, shiftKey = false) => {
    view.focus();
    return runScopeHandlers(view, new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }), 'editor');
  };
  it.each(['Backspace', 'Delete'])('arms a table across a required separator, without removing it, via %s', key => {
    const doc = 'Before\n\n' + grid + '\n\nAfter';
    const view = mount(doc);
    view.dispatch({ selection: { anchor: key === 'Backspace' ? doc.indexOf('After') : 'Before'.length } });
    expect(press(view, key)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(undoDepth(view.state)).toBe(0);
    expect(press(view, key)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\nAfter');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
  });
  it.each([false, true])('creates a real editable line at a compact boundary via Enter (shift=%s)', shift => {
    const doc = 'Before\n' + grid;
    const view = mount(doc);
    view.dispatch({ selection: { anchor: 'Before'.length } });
    expect(press(view, 'Enter', shift)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n\n' + grid);
    expect(view.state.selection.main.head).toBe('Before\n'.length);
    const roles = sourceBoundaryRoles(view.state)!;
    expect(roles.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Table']);
    expect(roles.structural.size).toBe(1);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
  it('keeps selected embed Enter editable before a compact table', () => {
    const embed = '![[Missing]]';
    const view = mount(embed + '\n' + grid);
    expect(selectAtomicBlock(view, 0, embed.length)).toBe(true);
    expect(press(view, 'Enter')).toBe(true);
    expect(view.state.doc.toString()).toBe(embed + '\n\n\n' + grid);
    expect(view.state.selection.main.head).toBe(embed.length + 1);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual(['Embed', 'BlankLine', 'Table']);
    expect(undoDepth(view.state)).toBe(1);
  });
  it('creates an intentional blank if a legacy caret still addresses a reserved line', () => {
    const doc = 'Before\n\n' + grid;
    const view = mount(doc);
    const at = 'Before\n'.length;
    // Explicitly bypass admission to simulate a legacy parked caret.
    view.dispatch({ selection: { anchor: at }, filter: false });
    expect(press(view, 'Enter')).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n\n' + grid);
    expect(view.state.selection.main.head).toBe(at);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'BlankLine', 'Table']);
  });
});


describe('clipboard structural table boundaries', () => {
  const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  it.each([false, true])('replaces a selected table with prose without leaving its separators (rich=%s)', rich => {
    const doc = 'Before\n\n' + grid + '\n\nAfter';
    const view = mount(doc);
    const from = doc.indexOf(grid);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
    if (rich) expect(insertRichMarkdown(view, [{ kind: 'markdown', text: 'Replacement' }])).toBe(true);
    else view.dispatch({ changes: { from, to: from + grid.length, insert: 'Replacement' },
      selection: { anchor: from + 'Replacement'.length }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe('Before\nReplacement\nAfter');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('Replacement');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
  });
  it('preserves an intentional blank when replacing a table with prose', () => {
    const doc = 'Before\n\n\n' + grid + '\n\nAfter';
    const view = mount(doc);
    const from = doc.indexOf(grid);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, from, from))).toBe(true);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: 'Replacement' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\nReplacement\nAfter');
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual(['Paragraph', 'BlankLine', 'Paragraph', 'Paragraph']);
  });
  it('retains the shared separator required by an unselected neighbouring table', () => {
    const doc = grid + '\n\n' + grid + '\n\nAfter';
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: 'Replacement' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('Replacement\n\n' + grid + '\n\nAfter');
    expect(view.dom.querySelectorAll('.cm-table-widget')).toHaveLength(1);
  });
  it('reserves a new separator rather than consuming an unselected intentional blank during grid paste', () => {
    const doc = 'Before\n\nReplace\n\nAfter';
    const view = mount(doc);
    const at = doc.indexOf('Replace');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
    expect(view.plugin(tableCellEditor)?.pasteNewTable([['A', 'B'], ['1', '2']], grid)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n\n' + grid + '\n\n\nAfter');
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual(['Paragraph', 'BlankLine', 'Table', 'BlankLine', 'Paragraph']);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('incoming structural normalization with semantic selection', () => {
  it('releases detached imported prose without rewriting or adding history', () => {
    const source = '- Smaller\n- Larger\n    Keep A\nOutside\n    Keep B\n    Keep C';
    const view = mount(source);
    expect(planStructuralNormalization(view.state, null).empty).toBe(true);
    view.dispatch({ changes: planStructuralNormalization(view.state, null), userEvent: 'input.normalize.structure' });
    expect(view.state.doc.toString()).toBe(source);
    const members = sourceBoundaryRoles(view.state)?.editable;
    expect(members?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([
      '- Smaller', '- Larger\n    Keep A', 'Outside', '    Keep B', '    Keep C',
    ]);
    for (const unit of members!) {
      expect(applySemanticSelection(view, semanticBlockSpan(view.state, unit.from, unit.from))).toBe(true);
      expect(selectedSemanticBlocks(view.state)).toEqual([unit]);
    }
    expect(undoDepth(view.state)).toBe(0);
  });

  // Still exercise an admitted real source-gap repair, independently of
  // the retired automatic list-prose split.
  const source = 'Keep\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n# Tail';
  const normalized = 'Keep\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n# Tail';
  const applyRepair = (view: EditorView) => view.dispatch({
    changes: planStructuralNormalization(view.state, null),
    userEvent: 'input.normalize.structure',
  });

  it('keeps reverse disjoint members and restores their exact intent through native history', () => {
    const view = mount(source);
    const tail = source.indexOf('# Tail');
    const before = EditorSelection.create([EditorSelection.range(4, 0), EditorSelection.range(tail, tail + '# Tail'.length)], 0);
    expect(applySemanticSelection(view, before)).toBe(true);
    expect(planStructuralNormalization(view.state, null).apply(view.state.doc).toString()).toBe(normalized);
    applyRepair(view);
    expect(view.state.doc.toString()).toBe(normalized);
    const after = EditorSelection.create([EditorSelection.range(4, 0), EditorSelection.range(tail + 1, tail + 1 + '# Tail'.length)], 0);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(after)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(normalized);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(after)).toBe(true);
  });

  it('keeps imported lazy quote text and reverse disjoint selection unchanged', () => {
    const lazy = 'Keep\n\n> Quote\nOutside\n\nTail';
    const view = mount(lazy);
    const tail = lazy.indexOf('Tail');
    const before = EditorSelection.create([EditorSelection.range(4, 0), EditorSelection.range(tail, tail + 4)], 0);
    expect(applySemanticSelection(view, before)).toBe(true);
    expect(planStructuralNormalization(view.state, null).empty).toBe(true);
    applyRepair(view);
    expect(view.state.doc.toString()).toBe(lazy);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('refuses a retired list-prose split carrying the normalization event', () => {
    const ambiguous = '- Smaller\n- Larger\n    Keep A\nOutside\n    Keep B\n    Keep C';
    const view = mount(ambiguous);
    const at = ambiguous.indexOf('- Larger');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to)))
      .toEqual(['- Larger\n    Keep A']);
    const before = view.state.selection;
    expect(planStructuralNormalization(view.state, null).empty).toBe(true);
    view.dispatch({ changes: { from: ambiguous.indexOf('Outside'), insert: '\n' },
      userEvent: 'input.normalize.structure' });
    expect(view.state.doc.toString()).toBe(ambiguous);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not grant permission to unrelated edits carrying the normalization event', () => {
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const before = view.state.selection;
    view.dispatch({ changes: { from: source.indexOf('Tail'), to: source.length, insert: 'Changed' },
      userEvent: 'input.normalize.structure' });
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('refuses an optional repair inside a fold without changing source or history', () => {
    const view = mount(source);
    const from = source.indexOf('| 1 |');
    const to = source.indexOf('# Tail') + '# Tail'.length;
    view.dispatch({ effects: foldEffect.of({ from, to }) });
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    expect(planStructuralNormalization(view.state, null).apply(view.state.doc).toString()).toBe(normalized);
    applyRepair(view);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('clipboard structural quote boundaries', () => {
  it.each(['# Heading', '- Item', '2. Item', '***', '~---~'])
    ('reconciles the quote gap when replacing independent prose with %s', insert => {
      const source = '> Quote\n\nText';
      const view = mount(source);
      const at = source.indexOf('Text');
      expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
      view.dispatch({ changes: { from: at, to: at + 4, insert },
        selection: { anchor: at + insert.length }, userEvent: 'input.paste' });
      const divider = insert === '***' || insert === '~---~';
      const canonical = insert === '2. Item' ? '1. Item' : insert;
      const expected = '> Quote' + (divider ? '\n\n' : '\n') + canonical + (divider ? '\n' : '');
      expect(view.state.doc.toString()).toBe(expected);
      expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(divider ? 1 : 0);
      expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([canonical]);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(expected);
      view.dispatch({ ...view.state.replaceSelection('Text'), userEvent: 'input.paste' });
      expect(view.state.doc.toString()).toBe(source + (divider ? '\n' : ''));
      expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
      expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(expected);
    });

  it('preserves intentional whitespace when replacing prose beside a quote', () => {
    const source = '> Quote\n\n \t\nText';
    const view = mount(source);
    const at = source.indexOf('Text');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '# Heading' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('> Quote\n \t\n# Heading');
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(0);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual(['Blockquote', 'BlankLine', 'ATXHeading1']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each(['>'])('preserves an untouched editable blank when replacing prose with a quote and back (%s)', marker => {
    const source = 'Before\n\nReplace\n \t\nAfter';
    const quote = marker + ' Quote';
    const expected = 'Before\n\n' + quote + '\n\n \t\nAfter';
    const view = mount(source);
    const at = source.indexOf('Replace');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, at, at))).toBe(true);
    view.dispatch({ changes: { from: at, to: at + 'Replace'.length, insert: quote },
      selection: { anchor: at + quote.length }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe(expected);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind))
      .toEqual(['Blockquote']);
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual(['Paragraph', 'BlankLine', 'Blockquote', 'BlankLine', 'Paragraph']);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: 'Replace' }])).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(0);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each(['>'])('retains a separator required by an unselected following table (%s)', marker => {
    const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const source = marker + ' Quote\n\n' + grid + '\n\nAfter';
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: 'Replacement' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('Replacement\n\n' + grid + '\n\nAfter');
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(2);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });
});

describe('measured structural gaps in the production root', () => {
  const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  it('keeps a single measured gap on either side of the table replacement', () => {
    const doc = 'Before\n\n' + grid + '\n\nAfter';
    const view = mount(doc);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(2);
    expect(view.contentDOM.querySelectorAll('.cm-table-widget')).toHaveLength(1);
    expect(Array.from(view.contentDOM.children).filter(el => el.classList.contains('cm-line'))).toHaveLength(2);
    for (const unit of sourceBoundaryRoles(view.state)!.structural) {
      const measured = view.lineBlockAt(unit.from);
      const parts = Array.isArray(measured.type) ? measured.type : [measured];
      const gap = parts.find(part => part.type === BlockType.WidgetRange);
      expect(gap?.from).toBe(unit.from);
      expect(gap?.to).toBe(unit.to);
      expect(gap?.height).toBe(12);
      expect(parts.some(part => part.type === BlockType.Text)).toBe(false);
    }
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('editable text after a table', () => {
  const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const type = (view: EditorView, text: string, userEvent = 'input.type') =>
    view.dispatch({ ...view.state.replaceSelection(text), userEvent });
  it.each(['|', 'Ordinary text', '漢字'])('preserves an independent editable line on first input (%s)', text => {
    const initial = 'Before\n\n' + grid + '\n';
    const view = mount(initial);
    view.dispatch({ selection: { anchor: initial.length } });
    type(view, text);
    expect(view.state.doc.toString()).toBe(initial + '\n' + text);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    const roles = sourceBoundaryRoles(view.state)!;
    expect(roles.editable.map(unit => unit.kind)).toEqual(['Paragraph', 'Table', 'Paragraph']);
    expect(roles.structural.size).toBe(2);
    expect(view.state.sliceDoc(roles.editable[1]!.from, roles.editable[1]!.to)).toBe(grid);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(initial);
    expect(view.state.selection.main.head).toBe(initial.length);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(initial + '\n' + text);
  });
  it('creates a second table from the ordinary pipe shortcut', () => {
    const view = mount(grid + '\n');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    for (const char of '|-|') type(view, char);
    expect(view.state.doc.toString()).toBe(grid + '\n\n|-|');
    view.focus();
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }), 'editor')).toBe(true);
    const roles = sourceBoundaryRoles(view.state)!;
    expect(roles.editable.map(unit => unit.kind)).toEqual(['Table', 'Table', 'BlankLine']);
    expect(roles.selectable.map(unit => unit.kind)).toEqual(['Table', 'Table']);
    expect(roles.terminal).toBe(roles.editable[2]);
    expect(roles.structural.size).toBe(1);
    expect(view.state.sliceDoc(roles.editable[0]!.from, roles.editable[0]!.to)).toBe(grid);
  });
  it('removes the obsolete separator when the final paragraph is cleared', () => {
    const view = mount(grid + '\n\n|');
    const end = view.state.doc.length;
    view.dispatch({ selection: { anchor: end } });
    view.dispatch({ changes: { from: end - 1, to: end }, selection: { anchor: end - 1 }, userEvent: 'delete.backward' });
    expect(view.state.doc.toString()).toBe(grid + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind)).toEqual(['Table', 'BlankLine']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(grid + '\n\n|');
  });
  it('preserves earlier intentional EOF blanks when typing turns the gap interior', () => {
    const initial = grid + '\n\n\n';
    const view = mount(initial);
    view.dispatch({ selection: { anchor: initial.length } });
    type(view, '|');
    expect(view.state.doc.toString()).toBe(initial + '\n|');
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind))
      .toEqual(['Table', 'BlankLine', 'BlankLine', 'Paragraph']);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });
  it('reuses an existing reserved separator and leaves ordinary whitespace typing alone', () => {
    const view = mount(grid + '\n');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    type(view, ' ');
    expect(view.state.doc.toString()).toBe(grid + '\n ');
    type(view, '|');
    expect(view.state.doc.toString()).toBe(grid + '\n\n |');
    type(view, ' next');
    expect(view.state.doc.toString()).toBe(grid + '\n\n | next');
  });
  it('applies to tagged plain-text paste at the editable EOF line', () => {
    const view = mount(grid + '\n');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    type(view, '|', 'input.paste');
    expect(view.state.doc.toString()).toBe(grid + '\n\n|');
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind)).toEqual(['Table', 'Paragraph']);
  });
});

describe('validated table commands with semantic block selection', () => {
  const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const initial = 'Before\n\n' + grid + '\n\nAfter';
  it.each(['row', 'column'] as const)('quick-adds a %s and keeps the updated table selected', axis => {
    const view = mount(initial);
    view.focus();
    const from = initial.indexOf(grid);
    expect(selectAtomicBlock(view, from, from + grid.length)).toBe(true);
    const original = view.state.selection;
    const command = axis === 'row' ? { kind: 'insertRow' as const, index: 2 } : { kind: 'insertColumn' as const, index: 2 };
    expect(view.plugin(tableCellEditor)!.structural(from, command, true)).toBe(true);
    const selected = selectedSemanticBlocks(view.state)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selected.map(unit => unit.kind)).toEqual(['Table']);
    expect(view.state.selection.main.from).toBe(selected[0]!.from);
    expect(view.state.selection.main.to).toBe(selected[0]!.to);
    expect(view.state.selection.main.to).toBeGreaterThan(original.main.to);
    expect(view.state.doc.toString().startsWith('Before\n\n')).toBe(true);
    expect(view.state.doc.toString().endsWith('\n\nAfter')).toBe(true);
    expect(view.root.activeElement).toBe(view.contentDOM);
    expect(undoDepth(view.state)).toBe(1);
    const updated = view.state.doc.toString(), selection = view.state.selection;
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(initial);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(original)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(updated);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(selection)).toBe(true);
  });
  it('preserves reverse and disjoint selection membership', () => {
    const view = mount(initial);
    const from = initial.indexOf(grid), end = initial.length;
    const selection = EditorSelection.create([EditorSelection.range(from + grid.length, from),
      EditorSelection.range(end - 5, end)], 0);
    expect(applySemanticSelection(view, selection)).toBe(true);
    expect(view.plugin(tableCellEditor)!.structural(from, { kind: 'insertRow', index: 2 }, true)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table', 'Paragraph']);
    expect(view.state.selection.mainIndex).toBe(0);
    expect(view.state.selection.main.anchor).toBeGreaterThan(view.state.selection.main.head);
    expect(view.state.selection.ranges[1]!.to).toBe(view.state.doc.length);
  });
  it('refuses unproven input but preserves selection during a validated independent table command', () => {
    const view = mount(initial);
    const from = initial.indexOf(grid);
    expect(selectAtomicBlock(view, from, from + grid.length)).toBe(true);
    view.dispatch({ changes: { from, to: from + grid.length, insert: 'Changed' }, userEvent: 'input.table' });
    expect(view.state.doc.toString()).toBe(initial);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    view.dispatch({ ...view.state.replaceSelection('x'), userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe(initial);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const selected = selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to));
    expect(view.plugin(tableCellEditor)!.structural(from, { kind: 'insertRow', index: 2 }, true)).toBe(true);
    expect(view.state.doc.toString()).not.toBe(initial);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(selected);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });
});

describe('shared block-owned transaction admission', () => {
  const initial = 'Before\n\nMiddle\n\nAfter';
  it('keeps a reverse disjoint selection when a canonical unselected block changes', () => {
    const view = mount(initial);
    const selection = EditorSelection.create([EditorSelection.range(6, 0), EditorSelection.range(16, 21)], 0);
    expect(applySemanticSelection(view, selection)).toBe(true);
    const tr = createOwnedBlockMutationTransaction(view.state, {
      kind: 'Paragraph', scope: 'canonical', targetPolicy: 'preserve-other-selection',
      before: { from: 8, to: 14, source: 'Middle' },
      changes: { from: 8, to: 14, insert: 'Updated middle' }, userEvent: 'input.owned.test',
    });
    expect(tr).not.toBeNull();
    view.dispatch(tr!);
    expect(view.state.doc.toString()).toBe('Before\n\nUpdated middle\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Before', 'After']);
    expect(view.state.selection.main.anchor).toBe(6);
    expect(view.state.selection.main.head).toBe(0);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('refuses stale snapshots, out-of-owner edits, and changes to canonical partition', () => {
    const view = mount(initial);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 8, 8))).toBe(true);
    const before = { from: 8, to: 14, source: 'Middle' };
    const request = { kind: 'Paragraph', scope: 'canonical' as const, targetPolicy: 'selected-only' as const,
      before, changes: { from: 8, to: 14, insert: 'Updated' }, userEvent: 'input.owned.test' };
    expect(createOwnedBlockMutationTransaction(view.state, { ...request, before: { ...before, source: 'Stale' } })).toBeNull();
    expect(createOwnedBlockMutationTransaction(view.state, { ...request, changes: { from: 0, to: 6, insert: 'Other' } })).toBeNull();
    expect(createOwnedBlockMutationTransaction(view.state, { ...request, changes: { from: 8, to: 14, insert: '# Heading' } })).toBeNull();
    expect(createOwnedBlockMutationTransaction(view.state, { ...request, changes: { from: 8, to: 14, insert: 'One\n\nTwo' } })).toBeNull();
    expect(view.state.doc.toString()).toBe(initial);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('shared presentation and fenced code commands', () => {
  it('preserves a selected image during alignment and rejects detached anchors', () => {
    const source = '![Photo](https://example.com/photo.jpg)';
    const view = mount(source);
    expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    const widget = view.contentDOM.querySelector<HTMLElement>('.cm-image-container')!;
    const target = liveMediaActionSource(view, widget)!;
    expect(target).not.toBeNull();
    const changes = computeImagePresentationUpdate(view.state, target.to, { ...getImagePresentation(view.state, target.to), alignment: 'center' });
    expect(commitMediaPresentation(view, target, changes)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.to).toBe(view.state.doc.length - 1);
    expect(view.state.doc.toString().endsWith('\n')).toBe(true);
    expect(view.state.doc.toString()).toContain('|center');
    expect(commitMediaPresentation(view, target, changes)).toBe(false);
    expect(liveMediaActionSource(view, widget.cloneNode(true) as HTMLElement)).toBeNull();
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('preserves the complete fence after language and body changes', () => {
    const source = '```js\nlet x=1\n```';
    const view = mount(source + '\n\nAfter');
    expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    const info = resolveFencedCodeInfoRange(view.state, 0)!;
    expect(commitFencedCodeEdit(view, { from: 0, to: source.length, source },
      { from: info.from, to: info.to, insert: 'javascript' })).toBe(true);
    const fence = selectedSemanticBlocks(view.state)![0]!;
    const before = { from: fence.from, to: fence.to, source: view.state.sliceDoc(fence.from, fence.to) };
    const body = resolveFencedCodeTextRange(view.state, 0)!;
    expect(commitFencedCodeEdit(view, before, { ...body, insert: 'let x = 1;' })).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['FencedCode']);
    expect(view.state.doc.toString()).toBe('```javascript\nlet x = 1;\n```\n\nAfter');
    expect(undoDepth(view.state)).toBe(2);
    expect(undo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
  });
});

describe('targeted block removal and conversion', () => {
  it('removes only the chosen image from a disjoint selection and restores intent through history', () => {
    const image = '![[photo.jpg]]';
    const initial = 'Before\n\n' + image + '\n\nAfter';
    const view = mount(initial);
    const from = initial.indexOf(image);
    const original = EditorSelection.create([EditorSelection.range(6, 0), EditorSelection.range(from, from + image.length),
      EditorSelection.range(initial.length - 5, initial.length)], 1);
    expect(applySemanticSelection(view, original)).toBe(true);
    removeEmbed(view, { from, to: from + image.length });
    expect(view.state.doc.toString()).toBe('Before\n\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Before', 'After']);
    expect(view.state.selection.ranges[0]!.anchor).toBe(6);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(initial);
    expect(view.state.selection.eq(original)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('preserves a selected blank when deleting a different block', () => {
    const image = '![[photo.jpg]]';
    const initial = image + '\n\nAfter';
    const view = mount(initial);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, image.length + 1, image.length + 1))).toBe(true);
    expect(commitTargetedBlockRemoval(view, { from: 0, to: image.length, source: image }, 'Embed')).toBe(true);
    expect(view.state.doc.toString()).toBe('\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
  });
  it('exits only when no selected source remains, with undo restoring the removed fence', () => {
    const source = '```js\nlet x=1\n```';
    const view = mount(source);
    expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    expect(commitFencedCodeRemoval(view, { from: 0, to: source.length, source })).toBe(true);
    expect(view.state.doc.length).toBe(0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
  it('replans structural table separators while keeping all surviving selected members', () => {
    const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const initial = 'Before\n\n' + grid + '\n\nAfter';
    const view = mount(initial);
    const from = initial.indexOf(grid);
    const original = EditorSelection.create([EditorSelection.range(0, 6), EditorSelection.range(from, from + grid.length)], 1);
    expect(applySemanticSelection(view, original)).toBe(true);
    const tr = createTableTransaction(view.state, from, { kind: 'deleteTable' }, source => sharedMarkdownParser.parse(source));
    expect(tr).not.toBeNull();
    view.dispatch(tr!);
    expect(view.state.doc.toString()).toBe('Before\nAfter');
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Before']);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('rejects stale or noncanonical removal requests without mutating selection', () => {
    const source = '![[photo.jpg]]';
    const view = mount(source + '\n\nAfter');
    expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    expect(planTargetedBlockRemoval(view.state, { from: 0, to: source.length, source: '![[other.jpg]]' }, 'Embed')).toBeNull();
    expect(planTargetedBlockRemoval(view.state, { from: 1, to: source.length, source: source.slice(1) }, 'Embed')).toBeNull();
    expect(view.state.doc.toString()).toBe(source + '\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('remaps the selected embed to its exact WikiLink paragraph; refuses arbitrary kind replacement', () => {
    const source = '![[Note]]';
    const view = mount(source + '\n\nAfter');
    expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    const request = { kind: 'Embed', scope: 'canonical' as const, transition: 'embed-to-wikilink' as const,
      targetPolicy: 'preserve-other-selection' as const, before: { from: 0, to: source.length, source },
      changes: { from: 0, to: 1, insert: '' }, userEvent: 'input.embed.convert' };
    expect(createOwnedBlockMutationTransaction(view.state, { ...request, changes: { from: 0, to: source.length, insert: 'Other' } })).toBeNull();
    const tr = createOwnedBlockMutationTransaction(view.state, request);
    expect(tr).not.toBeNull();
    view.dispatch(tr!);
    expect(view.state.doc.toString()).toBe('[[Note]]\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
    expect(undo(view)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Embed']);
    expect(redo(view)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph']);
  });
});

describe('semantic inline command ownership', () => {
  it('toggles a selected or independent task while retaining selection and history', () => {
    const initial = '- [ ] First\n\n- [ ] Second';
    const view = mount(initial);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const selection = view.state.selection;
    const save = vi.fn();
    getTaskCheckboxActivation(view, findTaskMarkerAt(view.state, 3)!, save)?.();
    getTaskCheckboxActivation(view, findTaskMarkerAt(view.state, initial.lastIndexOf('[ ]') + 1)!, save)?.();
    expect(view.state.doc.toString()).toBe('- [x] First\n\n- [x] Second');
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
    expect(undoDepth(view.state)).toBe(2);
    expect(undo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it('does not flush a refused task mutation', () => {
    const view = mount('- [ ] First', false, false);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const save = vi.fn();
    getTaskCheckboxActivation(view, findTaskMarkerAt(view.state, 3)!, save)?.();
    expect(save).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe('- [ ] First');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it.each(['**', '*', '`'])('formats independent selected paragraphs in one history event (%s)', marker => {
    const initial = 'Before\n\n![[Photo]]\n\nAfter';
    const view = mount(initial);
    const selection = EditorSelection.create([EditorSelection.range(6, 0), EditorSelection.range(8, 18),
      EditorSelection.range(initial.length - 5, initial.length)], 0);
    expect(applySemanticSelection(view, selection)).toBe(true);
    expect(toggleWrap(marker)(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(marker + 'Before' + marker + '\n\n![[Photo]]\n\n' + marker + 'After' + marker);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Embed', 'Paragraph']);
    expect(view.state.selection.main.anchor).toBeGreaterThan(view.state.selection.main.head);
    expect(undoDepth(view.state)).toBe(1);
    expect(toggleWrap(marker)(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(initial);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it.each(['  First\n- List', '  First\n![[Missing]]', '  - Bullet\n  1. Ordered', '  - Bullet\n  - [ ] Task'])(
    'consumes both indentation directions on mixed semantic types without changing source or history: %s', doc => {
      const view = mount(doc);
      const selection = semanticBlockSpan(view.state, 0, view.state.doc.length);
      expect(applySemanticSelection(view, selection)).toBe(true);
      const original = view.state.selection, depth = undoDepth(view.state);
      expect(markdownIndentMore(view)).toBe(true);
      expect(markdownIndentLess(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(original)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(undoDepth(view.state)).toBe(depth);
    });
  it.each(['> Quote', '> First\n> Second\n> Third'])('indents and dedents a selected independent quote under its actual list parent: %s', quote => {
    const source = '- Parent\n' + quote;
    const nested = quote.split('\n').map(line => '    ' + line).join('\n');
    const view = mount(source);
    const line = view.state.doc.line(2);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, line.from, line.to))).toBe(true);
    const before = view.state.selection;
    expect(markdownIndentMore(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\n' + nested);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([nested]);
    const after = view.state.selection;
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.selection.eq(after)).toBe(true);
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([quote]);
  });

  it.each(['  > First\n\n> Second', '  > First\n  > Continued\n\n> Second'])(
    'refuses to widen a selected quote into an unselected neighbouring quote on dedent: %s', source => {
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const selection = view.state.selection, depth = undoDepth(view.state);
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
  });

  it('dedents a selected quote through the shared source proof and restores the exact selection through native history', () => {
    const original = '  > Quote';
    const view = mount(original);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const before = view.state.selection;
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('> Quote');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Blockquote']);
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(view.state.doc.length);
    const after = view.state.selection;
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(original);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('> Quote');
    expect(view.state.selection.eq(after)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
  it.each([
    ['    literal', '        literal', 'CodeBlock'],
    ['    First\n    Second', '        First\n        Second', 'CodeBlock'],
  ] as const)('uses shared literal indentation for a selected code block: %s', (doc, after, kind) => {
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const before = view.state.selection;
    expect(markdownIndentMore(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(after);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual([kind]);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    const selected = view.state.selection;
    expect(undo(view)).toBe(true);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.selection.eq(selected)).toBe(true);
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual([kind]);
  });

  it.each([
    ['    literal', 'literal', ['Paragraph']],
    ['    # Title', '# Title', ['ATXHeading1']],
    ['    First\n    Second', 'First\nSecond', ['Paragraph', 'Paragraph']],
  ] as const)('dedents selected literal code into exact resulting source members: %s', (doc, after, kinds) => {
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const before = view.state.selection;
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(after);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(kinds);
    const selected = view.state.selection;
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(before)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(after);
    expect(view.state.selection.eq(selected)).toBe(true);
  });

  it('uses the ordinary editable blank capability in semantic selection', () => {
    const view = mount('First\n\nSecond');
    const blank = view.state.doc.line(2);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, blank.from, blank.to))).toBe(true);
    expect(markdownIndentMore(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\n    \nSecond');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\n\nSecond');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
    expect(undoDepth(view.state)).toBe(2);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\n    \nSecond');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\n\nSecond');
  });

  it('does not publish a semantic indent when an additional filter rewrites selected source', () => {
    const view = mount('  First');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.transactionFilter.of(tr =>
      tr.isUserEvent('delete.dedent.markdown.block')
        ? [tr, { changes: { from: 0, to: tr.newDoc.length, insert: 'Other' }, sequential: true }]
        : tr)) });
    const selection = view.state.selection, depth = undoDepth(view.state);
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('  First');
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(depth);
  });
  it('admits same-kind dedent and refuses indentation that changes the root block kind', () => {
    const view = mount('  First\n\nSecond');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(markdownIndentLess(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\n\nSecond');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(markdownIndentMore(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('First\n\nSecond');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });
});

describe('semantic focus and portalled control ownership', () => {
  const tick = () => Promise.resolve();
  function menu(view: EditorView) {
    const anchor = document.createElement('button');
    view.contentDOM.append(anchor);
    const portal = document.createElement('div');
    portal.className = 'overlay';
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay__backdrop';
    const surface = document.createElement('div');
    surface.className = 'overlay__surface';
    const control = document.createElement('button');
    surface.append(control); portal.append(backdrop, surface); document.body.append(portal);
    fixtures.push(portal);
    const release = registerOverlayFocusScope(portal, anchor);
    return { anchor, portal, backdrop, control, release };
  }
  it('keeps the selection while focus moves to an owned menu, and restores root focus on close', async () => {
    const view = mount('First\n\nSecond');
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const original = view.state.selection;
    const m = menu(view);
    const detach = attachTableOutsideClickHandling(view);
    try {
      vi.spyOn(view, 'posAtCoords').mockReturnValue(1);
      m.control.focus();
      await tick();
      m.control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      m.backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.selection.eq(original)).toBe(true);
      m.portal.remove(); m.release();
      await tick();
      expect(view.root.activeElement).toBe(view.contentDOM);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.selection.eq(original)).toBe(true);
    } finally { detach(); m.release(); }
  });
  it('inherits scope for a nested portal and never restores while its parent remains open', async () => {
    const view = mount('First\n\nSecond');
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const parent = menu(view);
    const child = document.createElement('div'); child.className = 'overlay';
    const input = document.createElement('input'); child.append(input); document.body.append(child);
    fixtures.push(child);
    const release = registerOverlayFocusScope(child, parent.control);
    try {
      parent.control.focus(); input.focus(); await tick();
      expect(inSemanticBlockMode(view.state)).toBe(true);
      child.remove(); release(); await tick();
      expect(view.root.activeElement).not.toBe(view.contentDOM);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      parent.control.focus();
      parent.portal.remove(); parent.release(); await tick();
      expect(view.root.activeElement).toBe(view.contentDOM);
    } finally { release(); parent.release(); }
  });
  it('does not preserve selection for unrelated overlays or steal a newer focus owner', async () => {
    const view = mount('First\n\nSecond');
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const m = menu(view);
    const other = document.createElement('button'); document.body.append(other); fixtures.push(other);
    try {
      m.control.focus(); await tick();
      other.focus(); m.portal.remove(); m.release(); await tick();
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.root.activeElement).toBe(other);
    } finally { m.release(); }
  });
  it('exits a selected blank when ownership transfers to another editor', async () => {
    const view = mount('First\n\nSecond');
    const other = mount('Other');
    view.focus();
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 6, 6))).toBe(true);
    expect(view.state.selection.main.empty).toBe(true);
    other.focus(); await tick();
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(other.root.activeElement).toBe(other.contentDOM);
  });
});

describe('semantic selection reconciliation across folds and host sync', () => {
  it('maps exact surviving disjoint ranges through an unrelated external insertion without history', () => {
    const initial = 'Before\n\nMiddle\n\nAfter';
    const view = mount(initial);
    const selection = EditorSelection.create([EditorSelection.range(6, 0), EditorSelection.range(16, 21)], 1);
    expect(applySemanticSelection(view, selection)).toBe(true);
    syncMarkdownIntoView(view, 'Before\n\nNew\nMiddle\n\nAfter');
    expect(view.state.doc.toString()).toBe('Before\n\nNew\nMiddle\n\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Before', 'After']);
    expect(view.state.selection.mainIndex).toBe(1);
    expect(view.state.selection.ranges[0]!.anchor).toBe(6);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('drops changed members without selecting replacement or inserted content', () => {
    const view = mount('First\n\nSecond\n\nThird');
    const selection = EditorSelection.create([EditorSelection.range(0, 5), EditorSelection.range(7, 13), EditorSelection.range(15, 20)], 1);
    expect(applySemanticSelection(view, selection)).toBe(true);
    syncMarkdownIntoView(view, 'First\n\nReplacement\n\nThird');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['First', 'Third']);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('does not guess identity when repeated source admits multiple minimal deletions', () => {
    const view = mount('Same\nSame');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(ambiguousSyncRange('Same\nSame', 'Same', { from: 4, to: 9 })).toEqual({ from: 0, to: 9 });
    syncMarkdownIntoView(view, 'Same');
    expect(view.state.doc.toString()).toBe('Same');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
  });
  it('preserves visible members when folding and does not reselect hidden members on unfold', () => {
    const source = '# Heading\n\nHidden\n\n# Next\n\nVisible';
    const view = mount(source);
    const hidden = source.indexOf('Hidden'), visible = source.indexOf('Visible');
    const selection = EditorSelection.create([EditorSelection.range(hidden, hidden + 6), EditorSelection.range(visible + 7, visible)], 1);
    expect(applySemanticSelection(view, selection)).toBe(true);
    const range = { from: view.state.doc.line(1).to, to: hidden + 6 };
    view.dispatch({ effects: foldEffect.of(range) });
    let present = false;
    foldedRanges(view.state).between(range.from, range.to, (from, to) => { if (from === range.from && to === range.to) present = true; });
    expect(present).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Visible']);
    expect(view.state.selection.main.anchor).toBe(visible + 7);
    view.dispatch({ effects: unfoldEffect.of(range) });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Visible']);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('clears the mode if folding hides the last selected member', () => {
    const view = mount('# Heading\n\nHidden\n\n# Next');
    const hidden = view.state.doc.toString().indexOf('Hidden');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, hidden, hidden))).toBe(true);
    view.dispatch({ effects: foldEffect.of({ from: view.state.doc.line(1).to, to: hidden + 6 }) });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
    expect(intersectsSemanticFold(view.state, view.state.selection.main.head, view.state.selection.main.head)).toBe(false);
  });
  it('retains selection during authoritative sync and read/edit reconfiguration of a selectable root', () => {
    const view = mountReadOnlyRoot('First\n\nSecond');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 7, 7))).toBe(true);
    syncMarkdownIntoView(view, 'New first\n\nSecond');
    expect(view.state.doc.toString()).toBe('New first\n\nSecond');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Second']);
    const selection = view.state.selection;
    const options = { ...required, hostPageId: 'readonly-root' };
    switchEditorMode(view, options, false);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(selection)).toBe(true);
    switchEditorMode(view, options, true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(selection)).toBe(true);
  });
});

describe('single semantic history owner', () => {
  it('records final admitted creation intent even without a table controller or explicit pair', () => {
    const view = mount('Before\n\n|-|\nAfter');
    const start = view.state.doc.line(3).to;
    view.dispatch({ selection: { anchor: start } });
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    const selected = view.state.selection;
    const expected = view.state.doc.toString();
    view.dispatch({ selection: { anchor: 0 } });
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n|-|\nAfter');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.eq(selected)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });
  it('does not re-arm a semantic table creation from its rebased grid bookmark', () => {
    const view = mount('Before');
    const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    view.dispatch({ changes: { from: 6, insert: '\n\n' + grid },
      selection: { anchor: 8 + grid.length }, userEvent: 'input.paste' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    // Change only the unselected prefix. Removing the terminal writing
    // line in the same external snapshot would widen the minimal diff
    // across the table and invalidate occurrence identity.
    expect(view.state.doc.toString()).toBe('Before\n\n' + grid + '\n');
    syncMarkdownIntoView(view, 'Updated\n\n' + grid + '\n');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Updated');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Updated\n\n' + grid + '\n');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });
  it('does not assume table identity across a snapshot changing both prefix and terminal line', () => {
    const view = mount('Before');
    const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    view.dispatch({ changes: { from: 6, insert: '\n\n' + grid },
      selection: { anchor: 8 + grid.length }, userEvent: 'input.paste' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n' + grid + '\n');
    const next = 'Updated\n\n' + grid;
    syncMarkdownIntoView(view, next);
    expect(view.state.doc.toString()).toBe(next);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });
  it('retains only root ownership and invalidation flags when semantic history is rebased', () => {
    const state = EditorState.create({ doc: 'One\n\nTwo' });
    const selection = EditorSelection.single(0, 3);
    const effect = semanticSelectionTransition.of({ before: selection, after: null,
      beforeProof: [{ from: 0, to: 3, kind: 'Paragraph', source: 'One' }],
      afterRootCaret: 0 });
    const changes = state.changes({ from: 0, insert: 'Updated ' });
    const mapped = StateEffect.mapEffects([effect], changes)[0];
    expect(mapped?.is(semanticSelectionTransition)).toBe(true);
    expect(mapped?.value).toEqual({ before: null, after: null,
      beforeInvalidated: true, afterInvalidated: false });
    const remapped = StateEffect.mapEffects([mapped!], changes)[0];
    expect(remapped?.value).toEqual(mapped?.value);
  });
  it('keeps document undo available but discards semantic replay after a history rebase', () => {
    const view = mount('One\n\nTwo\n\nThree');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 5, 5))).toBe(true);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    const duplicated = view.state.doc.toString();
    syncMarkdownIntoView(view, duplicated.replace('Three', 'Updated'));
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('One\n\nTwo\n\nUpdated');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(duplicated.replace('Three', 'Updated'));
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.plugin(tableCellEditor)?.nested).toBeNull();
  });
  it('retains history effects across exact-document session restore without restoring active block paint', () => {
    const view = mount('One\n\nTwo');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 5, 5))).toBe(true);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    const expected = view.state.selection;
    const snapshot = captureEditorHistory(view);
    expect(snapshot.selection.main.empty).toBe(true);
    const restored = createEditorView({ doc: snapshot.doc, parent: document.body,
      restoreHistory: snapshot, extensions: buildEditorExtensions({ ...required, readOnly: false, hostPageId: 'semantic-test' }) });
    views.push(restored);
    expect(inSemanticBlockMode(restored.state)).toBe(false);
    expect(undo(restored)).toBe(true);
    expect(restored.state.doc.toString()).toBe('One\n\nTwo');
    expect(inSemanticBlockMode(restored.state)).toBe(true);
    expect(redo(restored)).toBe(true);
    expect(restored.state.selection.eq(expected)).toBe(true);
    expect(inSemanticBlockMode(restored.state)).toBe(true);
  });
});

describe('final lifecycle ownership audit', () => {
  it('registers the table-exit source repair before the later paste-boundary pass in reverse filter execution', () => {
    const view = mount('One');
    const filter = EditorState.transactionFilter;
    const exit = EditorState.create({ extensions: [structuralExitLineAdmission] }).facet(filter)[0]!;
    const paste = EditorState.create({ extensions: [pasteTableBoundaryAdmission] }).facet(filter)[0]!;
    const registered = view.state.facet(filter);
    expect(registered.indexOf(paste)).toBeGreaterThanOrEqual(0);
    expect(registered.indexOf(exit)).toBeGreaterThan(registered.indexOf(paste));
  });
  it('treats authoritative source sync as higher priority than an incidental input or delete event', () => {
    const grid = '| A | B |\n| --- | --- |\n| 1 | 2 |';
    const initial = grid + '\n\n|';
    const view = mount(initial);
    view.dispatch({
      changes: { from: initial.length - 1, to: initial.length },
      userEvent: 'delete.backward',
      annotations: [externalSync.of(true), Transaction.addToHistory.of(false)],
    });
    expect(view.state.doc.toString()).toBe(grid + '\n\n');
    expect(undoDepth(view.state)).toBe(0);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    const other = mount('');
    other.dispatch({
      changes: { from: 0, insert: grid },
      userEvent: 'input.paste',
      annotations: [externalSync.of(true), Transaction.addToHistory.of(false)],
    });
    expect(other.state.doc.toString()).toBe(grid);
    expect(inSemanticBlockMode(other.state)).toBe(false);
    expect(other.plugin(tableCellEditor)?.nested).toBeNull();
    expect(undoDepth(other.state)).toBe(0);
  });
  it('never treats a concealed fold position as a safe text exit', () => {
    const view = mount('# Heading\n\nHidden\n\n# Next\n\nVisible');
    const hidden = view.state.doc.toString().indexOf('Hidden');
    view.dispatch({ effects: foldEffect.of({ from: view.state.doc.line(1).to, to: hidden + 6 }) });
    expect(safeTextPosition(view.state, hidden)).toBe(false);
    const edge = nearestSemanticTextEdge(view.state, hidden);
    expect(edge).not.toBeNull();
    expect(intersectsSemanticFold(view.state, edge!, edge!)).toBe(false);
  });
  it('does not assign a passive nested editor overlay to its enclosing semantic root', () => {
    const view = mount('One');
    const nested = document.createElement('div'); nested.className = 'cm-editor';
    const button = document.createElement('button'); nested.append(button); view.contentDOM.append(nested);
    expect(overlayFocusScopeForTarget(button)).toBeNull();
    expect(overlayFocusScopeForTarget(view.contentDOM)).toBe(view.dom);
    nested.remove();
  });
  it('does not renumber authoritative external Markdown when a selected block survives', () => {
    const view = mount('Title\n\n1. First\n2. Second');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const next = 'Title\n\n1. First\n7. New\n2. Second';
    syncMarkdownIntoView(view, next);
    expect(view.state.doc.toString()).toBe(next);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['Title']);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('editable root landing after semantic deletion', () => {
  const dividers = ['---', '***', '___', '- - -', '~---~', '=---=', '.---.', '---Label---'];
  const sources = [
    ...dividers,
    '![[Missing]]',
    '![[image.png]]',
    '![[file.pdf]]',
    '![[Other Note]]',
    '![alt](https://example.test/a.png)',
    '```js\nlet x = 1;\n```',
    '| A | B |\n| --- | --- |\n| x | y |',
  ];
  it.each(sources)('preserves %s with a real editable trailing line and one history event', block => {
    const table = block.startsWith('|');
    const doc = 'Before' + (table || dividers.includes(block) ? '\n\n' : '\n') + block +
      (table ? '\n\n' : '\n') + 'After';
    const view = mount(doc);
    const units = sourceBoundaryRoles(view.state)!.selectable;
    const members = units.filter(unit => unit.from !== doc.indexOf(block));
    expect(applySemanticSelection(view, selectionForBlocks(view.state, members, members[members.length - 1]!))).toBe(true);
    const selection = view.state.selection;
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(block + '\n');
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe(block.length + 1);
    expect(safeTextPosition(view.state, block.length + 1)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(redo({ state: view.state, dispatch: tr => {
        expect(semanticReplayIntent(tr)).toEqual({ kind: 'native', rootCaret: block.length + 1 });
        view.dispatch(tr);
      } })).toBe(true);
      expect(view.state.doc.toString()).toBe(block + '\n');
      expect(view.state.selection.ranges).toHaveLength(1);
      expect(view.state.selection.main.empty).toBe(true);
      expect(view.state.selection.main.head).toBe(block.length + 1);
      expect(safeTextPosition(view.state, block.length + 1)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(undoDepth(view.state)).toBe(1);
      if (cycle === 0) {
        expect(undo(view)).toBe(true);
        expect(view.state.doc.toString()).toBe(doc);
        expect(view.state.selection.eq(selection)).toBe(true);
        expect(inSemanticBlockMode(view.state)).toBe(true);
      }
    }
  });

  it.each(dividers)('lands on the terminal writing line when only content below %s is selected', divider => {
    const prefix = 'Before\n\n' + divider;
    const doc = prefix + '\nAfter\nLast';
    const view = mount(doc);
    const units = sourceBoundaryRoles(view.state)!.selectable;
    const suffix = units.filter(unit => unit.from > prefix.length);
    expect(applySemanticSelection(view, selectionForBlocks(view.state, suffix, suffix[suffix.length - 1]!))).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(sourceBoundaryRoles(view.state)?.terminal?.from).toBe(view.state.doc.length);
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it.each(['Backspace', 'Delete', 'cut'])('uses the same safe landing for %s', action => {
    const block = '![[Missing]]';
    const doc = 'Before\n' + block + '\nAfter';
    const view = mount(doc);
    view.focus();
    const units = sourceBoundaryRoles(view.state)!.selectable;
    const members = units.filter(unit => unit.from !== doc.indexOf(block));
    expect(applySemanticSelection(view, selectionForBlocks(view.state, members, members[members.length - 1]!))).toBe(true);
    if (action === 'cut') {
      const event = new Event('cut', { bubbles: true, cancelable: true });
      const setData = vi.fn();
      Object.defineProperty(event, 'clipboardData', { value: { setData, clearData: vi.fn() } });
      view.contentDOM.dispatchEvent(event);
      expect(setData).toHaveBeenCalledWith('text/plain', 'Before\n\nAfter');
    } else {
      expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: action, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    }
    expect(view.state.doc.toString()).toBe(block + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
  });

  it('preserves multiple unselected atomic blocks and lands below the last one', () => {
    const blocks = '![[Missing]]\n![alt](https://example.test/a.png)';
    const doc = 'Before\n' + blocks + '\nAfter';
    const view = mount(doc);
    const units = sourceBoundaryRoles(view.state)!.selectable;
    const members = units.filter(unit => unit.kind !== 'Embed' && unit.kind !== 'Image');
    expect(applySemanticSelection(view, selectionForBlocks(view.state, members, members[members.length - 1]!))).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(blocks + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it.each(['![[Missing]]', '---', '~---~'])('reuses an existing EOF blank without accumulating another (%s)', atom => {
    const gap = atom === '![[Missing]]' ? '\n' : '\n\n';
    const view = mount('Before' + gap + atom + '\n');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(atom + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('lands in ordinary root text without inserting a trailing blank', () => {
    const doc = 'Before\n![[Missing]]\nAfter';
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe('![[Missing]]\nAfter');
    expect(view.state.selection.main.head).toBe('![[Missing]]\n'.length);
  });

  it('does not append inside an unclosed unselected fence or silently close it', () => {
    const doc = 'Before\n```js\nlet x = 1;';
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const selection = view.state.selection;
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(view.state)).toBe(0);
  });
});

describe('ordinary root caret admission across final editor transitions', () => {
  const block = '![[Missing]]';
  const doc = 'Before\n' + block + '\nAfter';

  it('repairs an obstructed native root caret without changing source or history', async () => {
    const view = mount(doc);
    const inside = doc.indexOf(block) + 3;
    expect(obstructedRootTextCaret(view.state, inside)).toBe(true);
    view.focus();
    view.dispatch({ selection: { anchor: inside }, userEvent: 'select' });
    await vi.waitFor(() => expect(safeTextPosition(view.state, view.state.selection.main.head)).toBe(true));
    expect(view.state.selection.main.empty).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['', '    '])('repairs a single native caret parked on an indented-code separator (%j)', async whitespace => {
    const source = 'Before\n' + whitespace + '\n    literal code';
    const view = mount(source);
    const gap = view.state.doc.line(2);
    expect(sourceBoundaryRoles(view.state)?.structural.size).toBe(1);
    expect(obstructedRootTextCaret(view.state, gap.to)).toBe(true);
    view.focus();
    // Simulate a caret restored through history or a role published
    // after the synchronous selection filter. No source edit.
    view.dispatch({ selection: { anchor: gap.to }, filter: false });
    expect(planRootCaretRepair(view.state)).toBeTruthy();
    await vi.waitFor(() => expect(planRootCaretRepair(view.state)).toBeUndefined());
    expect(safeTextPosition(view.state, view.state.selection.main.head)).toBe(true);
    expect(view.state.selection.main.empty).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('keeps an actually editable blank before indented code available for native editing', () => {
    const source = 'Before\n    \n\n    literal code';
    const view = mount(source);
    const gap = view.state.doc.line(2);
    view.dispatch({ selection: { anchor: gap.to }, filter: false });
    expect(obstructedRootTextCaret(view.state, gap.to)).toBe(false);
    expect(planRootCaretRepair(view.state)).toBeUndefined();
    expect(view.state.doc.toString()).toBe(source);
  });

  it('preserves explicit source editing and repairs an effects-only concealment', async () => {
    const view = mount(doc);
    const from = doc.indexOf(block), to = from + block.length, inside = from + 3;
    view.focus();
    view.dispatch({
      selection: { anchor: inside },
      effects: setImageUiState.of({ pos: from, to, state: { ...DEFAULT_IMAGE_UI_STATE, revealed: true } }),
    });
    await Promise.resolve();
    expect(view.state.selection.main.head).toBe(inside);
    expect(obstructedRootTextCaret(view.state, inside)).toBe(false);
    view.dispatch({ effects: setImageUiState.of({ pos: from, to, state: DEFAULT_IMAGE_UI_STATE }) });
    await vi.waitFor(() => expect(safeTextPosition(view.state, view.state.selection.main.head)).toBe(true));
    expect(view.state.selection.main.head).not.toBe(inside);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('repairs a native caret mapped into an existing concealed embed by authoritative sync', async () => {
    const view = mount(doc);
    view.focus();
    view.dispatch({ selection: { anchor: 'Before'.length } });
    const next = block + '\nAfter';
    syncMarkdownIntoView(view, next);
    await vi.waitFor(() => expect(view.state.selection.main.head).toBe(block.length + 1));
    expect(view.state.doc.toString()).toBe(next);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('admits a restored EOF caret only on root focus without rewriting the note', async () => {
    const source = 'Before\n' + block;
    const previous = mount(source);
    previous.dispatch({ selection: { anchor: source.length } });
    const snapshot = captureEditorHistory(previous);
    const restored = createEditorView({
      doc: source, parent: document.body, restoreHistory: snapshot,
      extensions: buildEditorExtensions({ ...required, readOnly: false, hostPageId: 'semantic-test' }),
    });
    views.push(restored);
    expect(restored.state.selection.main.head).toBe(source.length);
    restored.focus();
    await vi.waitFor(() => expect(restored.state.selection.main.head).toBe('Before'.length));
    expect(restored.state.doc.toString()).toBe(source);
    expect(undoDepth(restored.state)).toBe(0);
  });

  it('parks an atom-only legacy note without fabricating a line or selection intent', async () => {
    const view = mount(block);
    view.focus();
    await vi.waitFor(() => expect(view.root.activeElement).not.toBe(view.contentDOM));
    expect(view.state.doc.toString()).toBe(block);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not let a queued native repair overwrite a newer semantic selection', async () => {
    const view = mount(doc);
    const inside = doc.indexOf(block) + 3;
    view.focus();
    view.dispatch({ selection: { anchor: inside }, userEvent: 'select' });
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, inside, inside))).toBe(true);
    const expected = view.state.selection;
    await Promise.resolve();
    expect(view.state.selection.eq(expected)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('distinguishes folded interiors from native fold-boundary positions', () => {
    const view = mount('# Heading\n\nHidden\n\n# Next\n\nVisible');
    const from = view.state.doc.line(1).to, to = view.state.doc.toString().indexOf('Hidden') + 6;
    view.dispatch({ effects: foldEffect.of({ from, to }) });
    expect(obstructedRootTextCaret(view.state, from)).toBe(false);
    expect(obstructedRootTextCaret(view.state, to)).toBe(false);
    expect(obstructedRootTextCaret(view.state, from + 2)).toBe(true);
  });
});

describe('terminal line in root paste and table creation', () => {
  const atoms = [
    '![[Missing]]', '![[file.pdf]]', '![alt](https://example.test/a.png)',
    '```js\ncode\n```', '| A | B |\n| --- | --- |\n| x | y |',
    '---', '***', '___', '- - -', '~---~', '=---=', '.---.', '---Label---',
  ];
  it.each(atoms)('native paste adds an unselected editable line after %s', atom => {
    const view = mount('');
    view.dispatch({ changes: { from: 0, insert: atom },
      selection: { anchor: atom.length }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe(atom + '\n');
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([atom]);
    expect(safeTextPosition(view.state, view.state.doc.length)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(atom + '\n');
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([atom]);
  });

  it.each([false, true])('semantic replacement excludes generated trailing line (rich=%s)', rich => {
    const atom = '![[Missing]]';
    const view = mount('Replace');
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    if (rich) expect(insertRichMarkdown(view, [{ kind: 'markdown', text: atom }])).toBe(true);
    else view.dispatch({ changes: { from: 0, to: 7, insert: atom },
      selection: { anchor: atom.length }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe(atom + '\n');
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([atom]);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Replace');
    expect(inSemanticBlockMode(view.state)).toBe(true);
  });

  it('reuses an existing pasted trailing line and does not close an unfinished fence', () => {
    for (const source of ['![[Missing]]\n', '![[Missing]]\n\n', '---\n', '~---~\n\n', '```js\ncode']) {
      const view = mount('');
      view.dispatch({ changes: { from: 0, insert: source },
        selection: { anchor: source.length }, userEvent: 'input.paste' });
      expect(view.state.doc.toString()).toBe(source);
      expect(undoDepth(view.state)).toBe(1);
    }
  });

  it('creates an EOF shortcut table with a real unselected editable line in the same history event', () => {
    const view = mount('|-|');
    view.dispatch({ selection: { anchor: 3 } });
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe('|   |   |   |\n|---|---|---|\n|   |   |   |\n');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(safeTextPosition(view.state, view.state.doc.length)).toBe(true);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('|-|');
  });
});

describe('native and direct removal terminal line admission', () => {
  it.each(['![[Missing]]', '![alt](https://example.test/a.png)', '| A | B |\n| --- | --- |\n| x | y |',
    '---', '***', '___', '- - -', '~---~', '=---=', '.---.', '---Label---'])
    ('repairs a native suffix deletion after %s in the same transaction', atom => {
    for (const userEvent of ['delete.cut', 'delete.selection']) {
      const source = atom + (atom.startsWith('|') ? '\n\n' : '\n') + 'After';
      const view = mount(source);
      const from = atom.length;
      view.dispatch({ selection: { anchor: from, head: source.length }, filter: false });
      view.dispatch({ changes: { from, to: source.length }, selection: { anchor: from }, userEvent });
      expect(view.state.doc.toString()).toBe(atom + '\n');
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
      expect(sourceBoundaryRoles(view.state)?.terminal?.from).toBe(view.state.doc.length);
      expect(undoDepth(view.state)).toBe(1);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(source);
      expect(redo(view)).toBe(true);
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
    }
  });

  it.each([
    ['---', '-'],
    ['![[Missing]', ']'],
    ['![alt](https://example.test/a.png', ')'],
    ['```js\ncode\n``', '`'],
  ])('completes a terminal source without moving its intentional caret: %s', (before, typed) => {
    const view = mount(before);
    view.dispatch({ selection: { anchor: before.length } });
    const end = before.length + typed.length;
    view.dispatch({ changes: { from: before.length, insert: typed },
      selection: { anchor: end }, userEvent: 'input.type' });
    expect(view.state.doc.toString()).toBe(before + typed + '\n');
    expect(view.state.selection.main.head).toBe(end);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(before);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(before + typed + '\n');
  });

  it('retains source caret when native suffix removal also edits the divider itself', () => {
    const before = '----\nAfter';
    const view = mount(before);
    view.dispatch({ selection: { anchor: 3, head: before.length }, filter: false });
    view.dispatch({ changes: { from: 3, to: before.length },
      selection: { anchor: 3 }, userEvent: 'delete.selection' });
    expect(view.state.doc.toString()).toBe('---\n');
    expect(view.state.selection.main.head).toBe(3);
    expect(sourceBoundaryRoles(view.state)?.terminal?.from).toBe(4);
  });

  it.each(['![[Missing]]', '---', '~---~'])('refuses native deletion of the required terminal newline after %s', atom => {
    const view = mount(atom + '\n');
    view.dispatch({ changes: { from: atom.length, to: atom.length + 1 },
      selection: { anchor: atom.length }, userEvent: 'delete.backward' });
    expect(view.state.doc.toString()).toBe(atom + '\n');
    expect(undoDepth(view.state)).toBe(0);
  });

  it('does not append a source line during external sync or a live composition', () => {
    const source = '![[Missing]]';
    for (const event of ['input.type.compose', 'input.type'] as const) {
      const view = mount('');
      view.dispatch({ changes: { from: 0, insert: source },
        selection: { anchor: source.length }, userEvent: event,
        ...(event === 'input.type' ? { annotations: [externalSync.of(true), Transaction.addToHistory.of(false)] } : {}) });
      expect(view.state.doc.toString()).toBe(source);
    }
  });

  it.each([false, true])('removes terminal media and lands after a surviving embed (semantic=%s)', semantic => {
    const keep = '![[Keep]]', remove = '![[Remove]]';
    const doc = keep + '\n' + remove;
    const view = mount(doc);
    const from = keep.length + 1;
    if (semantic) expect(selectAtomicBlock(view, from, doc.length)).toBe(true);
    removeEmbed(view, { from, to: doc.length });
    expect(view.state.doc.toString()).toBe(keep + '\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(semantic);
  });

  it('keeps a surviving semantic member selected without selecting its generated blank', () => {
    const keep = '![[Keep]]', remove = '![[Remove]]';
    const doc = keep + '\n' + remove;
    const view = mount(doc);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, doc.length))).toBe(true);
    removeEmbed(view, { from: keep.length + 1, to: doc.length });
    expect(view.state.doc.toString()).toBe(keep + '\n');
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([keep]);
    expect(undoDepth(view.state)).toBe(1);
  });
});

describe('terminal ownership during in-place editing', () => {
  it.each([false, true])('adds the EOF affordance on an actual terminal fence edit (semantic=%s)', semantic => {
    const source = '```js\ncode\n```';
    const view = mount(source);
    if (semantic) expect(selectAtomicBlock(view, 0, source.length)).toBe(true);
    const info = resolveFencedCodeInfoRange(view.state, 0)!;
    expect(commitFencedCodeEdit(view, { from: 0, to: source.length, source },
      { from: info.from, to: info.to, insert: 'typescript' })).toBe(true);
    const updated = '```typescript\ncode\n```';
    expect(view.state.doc.toString()).toBe(updated + '\n');
    expect(inSemanticBlockMode(view.state)).toBe(semantic);
    if (semantic) expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual([updated]);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(updated + '\n');
  });

  it.each([false, true])('preserves a terminal table model during row insertion (semantic=%s)', semantic => {
    const grid = '| A | B |\n| --- | --- |\n| x | y |';
    const view = mount(grid);
    if (semantic) expect(selectAtomicBlock(view, 0, grid.length)).toBe(true);
    const tr = createTableTransaction(view.state, 0, { kind: 'insertRow', index: 2 }, sharedMarkdownParser.parse);
    expect(tr).not.toBeNull();
    view.dispatch(tr!);
    expect(view.state.doc.toString().endsWith('\n')).toBe(true);
    expect(sourceBoundaryRoles(view.state)?.editable.map(unit => unit.kind)).toEqual(['Table', 'BlankLine']);
    expect(inSemanticBlockMode(view.state)).toBe(semantic);
    if (semantic) expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Table']);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(grid);
  });

  it('does not normalize an untouched legacy terminal embed during unrelated formatting', () => {
    const source = 'Text\n![[Missing]]';
    const view = mount(source);
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, 0, 0))).toBe(true);
    const tr = createOwnedBlockMutationTransaction(view.state, {
      kind: 'Paragraph', scope: 'canonical', targetPolicy: 'selected-only',
      before: { from: 0, to: 4, source: 'Text' },
      changes: { from: 0, to: 4, insert: 'Changed' }, userEvent: 'input.owned.test',
    });
    expect(tr).not.toBeNull();
    view.dispatch(tr!);
    expect(view.state.doc.toString()).toBe('Changed\n![[Missing]]');
  });
});

describe('root multi-range admission and focus ownership', () => {
  const atom = '![[Missing]]';
  const doc = 'First\nMiddle\n' + atom + '\nAfter';
  const from = doc.indexOf(atom);
  it('repairs a secondary hidden caret while retaining the reverse main text range', async () => {
    const view = mount(doc);
    view.focus();
    const original = EditorSelection.create([
      EditorSelection.range(4, 1), EditorSelection.cursor(from + 2),
    ], 0);
    view.dispatch({ selection: original, filter: false });
    const planned = planRootCaretRepair(view.state);
    expect(planned).toBeTruthy();
    await vi.waitFor(() => expect(planRootCaretRepair(view.state)).toBeUndefined());
    expect(view.state.selection.ranges).toHaveLength(2);
    expect(view.state.selection.mainIndex).toBe(0);
    expect(view.state.selection.main.eq(original.main)).toBe(true);
    expect(view.state.selection.ranges[1]!.empty).toBe(true);
    expect(safeTextPosition(view.state, view.state.selection.ranges[1]!.head)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('refuses repair when it would merge two native cursors', () => {
    const view = mount(doc);
    view.dispatch({ selection: { anchor: from + 2 }, filter: false });
    const single = planRootCaretRepair(view.state);
    expect(single).toBeTruthy();
    const existing = single!.main.head;
    view.dispatch({ selection: EditorSelection.create([
      EditorSelection.cursor(existing), EditorSelection.cursor(from + 2),
    ]), filter: false });
    expect(planRootCaretRepair(view.state)).toBeNull();
    expect(view.state.selection.ranges).toHaveLength(2);
  });

  it('promotes disjoint pointer ranges only when all members have canonical intent', () => {
    const view = mount(doc);
    const raw = EditorSelection.create([
      EditorSelection.range(5, 0), EditorSelection.range(doc.length - 1, from + 3),
    ], 1);
    view.dispatch({ selection: raw, userEvent: 'select.pointer' });
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => view.state.sliceDoc(unit.from, unit.to))).toEqual(['First', atom, 'After']);
    expect(view.state.selection.mainIndex).toBe(1);
    expect(view.state.selection.main.anchor).toBe(doc.length);
    expect(view.state.selection.main.head).toBe(from);
    expect(view.state.selection.ranges[0]!.anchor).toBe(5);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('refuses mixed pointer intent rather than widening unrelated text', () => {
    const view = mount(doc);
    const initial = EditorSelection.single(1, 3);
    view.dispatch({ selection: initial });
    view.dispatch({ selection: EditorSelection.create([
      EditorSelection.range(1, 3), EditorSelection.range(from + 3, doc.length - 1),
    ], 1), userEvent: 'select.pointer' });
    expect(view.state.selection.eq(initial)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('leaves disjoint native text selections native', () => {
    const view = mount(doc);
    const selection = EditorSelection.create([
      EditorSelection.range(4, 1), EditorSelection.range(7, 10),
    ], 1);
    view.dispatch({ selection, userEvent: 'select.pointer' });
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
});

describe('nested reserved separators through the existing root owners', () => {
  const doc = '- Parent\n    > Quote\n\n    Text\n- Outside';
  const withExtra = '- Parent\n    > Quote\n\n \\t\n    Text\n- Outside'.replace('\\t', '\t');

  it('hides only the canonical nested separator and snaps native caret endpoints away from it', () => {
    const view = mount(withExtra);
    const gap = view.state.doc.line(3), extra = view.state.doc.line(4);
    expect(isStructuralSeparatorAt(view.state, gap.from)).toBe(true);
    expect(isStructuralSeparatorAt(view.state, extra.from)).toBe(false);
    expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(1);
    expect(safeTextPosition(view.state, extra.from)).toBe(true);
    view.focus();
    view.dispatch({ selection: { anchor: gap.from } });
    expect(isStructuralSeparatorAt(view.state, view.state.selection.main.head)).toBe(false);
    expect(view.state.doc.toString()).toBe(withExtra);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['Backspace', 'Delete'])('joins a compatible nested quote and prose through %s', key => {
    const view = mount(doc);
    view.focus();
    const caret = key === 'Delete' ? view.state.doc.line(2).to : view.state.doc.line(4).from;
    view.dispatch({ selection: { anchor: caret } });
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\n    > QuoteText\n- Outside');
    expect(view.state.selection.main.head).toBe('- Parent\n    > Quote'.length);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.main.head).toBe(caret);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- Parent\n    > QuoteText\n- Outside');
  });

  it.each(['Backspace', 'Delete'])('joins a compatible nested quote and heading through %s', key => {
    const source = '- Parent\n    > Quote\n    # Heading\n- Outside';
    const expected = '- Parent\n    > QuoteHeading\n- Outside';
    const view = mount(source);
    view.focus();
    const caret = key === 'Delete' ? view.state.doc.line(2).to : view.state.doc.line(3).from;
    view.dispatch({ selection: { anchor: caret } });
    expect(isStructuralSeparatorAt(view.state, view.state.doc.line(3).from)).toBe(false);
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.head).toBe('- Parent\n    > Quote'.length);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.main.head).toBe(caret);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.head).toBe('- Parent\n    > Quote'.length);
  });

  it.each(['Backspace', 'Delete'])('consumes a nested completed task and its hidden date through %s', key => {
    const source = '- Parent\n    > Quote\n\n    - [x] Done @completed:2026-08-31\n- Outside';
    const expected = '- Parent\n    > QuoteDone\n- Outside';
    const view = mount(source);
    view.focus();
    const caret = key === 'Delete' ? view.state.doc.line(2).to : view.state.doc.line(4).from;
    view.dispatch({ selection: { anchor: caret } });
    expect(isStructuralSeparatorAt(view.state, view.state.doc.line(3).from)).toBe(true);
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.head).toBe('- Parent\n    > Quote'.length);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.main.head).toBe(caret);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each(['Backspace', 'Delete'])('merges a nested task while retaining its visible due date through %s', key => {
    const incompatible = '- Parent\n    > Quote\n\n    - [x] Done @2026-08-31\n- Outside';
    const view = mount(incompatible);
    view.focus();
    const caret = key === 'Delete' ? view.state.doc.line(2).to : view.state.doc.line(4).from;
    view.dispatch({ selection: { anchor: caret } });
    expect(isStructuralSeparatorAt(view.state, view.state.doc.line(3).from)).toBe(true);
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    const expected = '- Parent\n    > QuoteDone @2026-08-31\n- Outside';
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.head).toBe('- Parent\n    > Quote'.length);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(incompatible);
    expect(view.state.selection.main.head).toBe(caret);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each(['Backspace', 'Delete'])('removes exactly the extra nested blank through %s without erasing the reserved gap', key => {
    const view = mount(withExtra);
    view.focus();
    const caret = key === 'Delete' ? view.state.doc.line(2).to : view.state.doc.line(4).from;
    view.dispatch({ selection: { anchor: caret } });
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(isStructuralSeparatorAt(view.state, view.state.doc.line(3).from)).toBe(true);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(2).to);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(withExtra);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('native range endpoint admission and keyboard provenance', () => {
  const atom = '![[Missing]]', doc = 'Before\n' + atom + '\nAfter';
  const from = doc.indexOf(atom), to = from + atom.length;

  it('trims only the concealed part of a reverse native range', async () => {
    const view = mount(doc);
    view.focus();
    view.dispatch({ selection: { anchor: from + 3, head: 1 }, filter: false });
    expect(planRootCaretRepair(view.state)?.main.eq(EditorSelection.range(from, 1))).toBe(true);
    await vi.waitFor(() => expect(view.state.selection.main.eq(EditorSelection.range(from, 1))).toBe(true));
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it('keeps an exact native occurrence selection native', () => {
    const view = mount(doc);
    const selection = EditorSelection.single(from, to);
    view.dispatch({ selection, filter: false });
    expect(planRootCaretRepair(view.state)).toBeUndefined();
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('refuses a wholly concealed partial selection instead of inventing a caret or block intent', () => {
    const view = mount(doc);
    view.dispatch({ selection: { anchor: from + 1, head: from + 3 }, filter: false });
    expect(planRootCaretRepair(view.state)).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('uses the actual Shift-arrow command scope to promote a range touching a concealed block', () => {
    const view = mount(doc);
    view.focus();
    view.dispatch({ selection: { anchor: 4 } });
    // Supply the native movement result, not a semantic selection;
    // jsdom has no reliable visual layout for a replaced block.
    vi.spyOn(view, 'moveByChar').mockReturnValue(EditorSelection.cursor(from + 2));
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', {
      key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true,
    }), 'editor')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Embed']);
    expect(view.state.doc.toString()).toBe(doc);
    expect(undoDepth(view.state)).toBe(0);
  });

  it.each(['ArrowLeft', 'ArrowRight', 'Enter'])('consumes Shift+%s without changing whole-block selection, source or history', key => {
    const view = mount('One\n\nTwo\n\nThree');
    view.focus();
    const selection = semanticBlockSpan(view.state, 0, 5)!;
    expect(applySemanticSelection(view, selection)).toBe(true);
    const before = view.state;
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', {
      key, shiftKey: true, bubbles: true, cancelable: true,
    }), 'editor')).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.eq(before.selection)).toBe(true);
    expect(view.state.doc.eq(before.doc)).toBe(true);
    expect(undoDepth(view.state)).toBe(undoDepth(before));
    expect(redoDepth(view.state)).toBe(redoDepth(before));
  });

  it('does not infer keyboard intent from an ordinary programmatic select transaction', () => {
    const view = mount(doc);
    view.dispatch({ selection: { anchor: 1, head: from + 3 }, userEvent: 'select', scrollIntoView: true });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(planRootCaretRepair(view.state)?.main.eq(EditorSelection.range(1, from))).toBe(true);
  });
});

describe('semantic history replay intent admission', () => {
  it('distinguishes exact semantic proof, native intent, missing proof and ambiguous records', () => {
    const view = mount('First\nSecond\nThird');
    const selection = EditorSelection.create([
      EditorSelection.range(5, 0), EditorSelection.range(13, 18),
    ], 1);
    const proof = semanticHistoryProof(view.state, selection);
    expect(proof).toHaveLength(2);
    const replay = (effects: StateEffect<unknown>[]) => view.state.update({
      selection, effects, userEvent: 'undo', filter: false,
    });
    const exact = semanticSelectionTransition.of({ before: null, after: selection, afterProof: proof });
    const tr = replay([exact]);
    expect(semanticReplayIntent(tr).kind).toBe('semantic');
    expect(inSemanticBlockMode(tr.state)).toBe(true);
    expect(tr.state.selection.eq(selection)).toBe(true);
    const native = replay([semanticSelectionTransition.of({ before: selection, after: null })]);
    expect(semanticReplayIntent(native).kind).toBe('native');
    expect(inSemanticBlockMode(native.state)).toBe(false);
    const missing = replay([semanticSelectionTransition.of({ before: null, after: selection })]);
    expect(semanticReplayIntent(missing).kind).toBe('invalid');
    expect(inSemanticBlockMode(missing.state)).toBe(false);
    const ambiguous = replay([exact, exact]);
    expect(semanticReplayIntent(ambiguous).kind).toBe('invalid');
    expect(inSemanticBlockMode(ambiguous.state)).toBe(false);
  });

  it('preserves disjoint reverse semantic selection across repeated delete undo and redo', () => {
    const doc = 'First\nSecond\nThird\nFourth';
    const view = mount(doc);
    const selection = EditorSelection.create([
      EditorSelection.range(5, 0), EditorSelection.range(18, 13),
    ], 1);
    expect(applySemanticSelection(view, selection)).toBe(true);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    const deleted = view.state.doc.toString();
    expect(deleted).toBe('Second\nFourth');
    for (let i = 0; i < 3; i++) {
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(deleted);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.selection.main.empty).toBe(true);
      expect(view.dom.dataset.semanticBlockPaint).toBe('native');
    }
    expect(undoDepth(view.state)).toBe(1);
  });

  it('does not convert an intentionally native replay range into a caret', () => {
    const view = mount('First\nSecond');
    const selection = EditorSelection.single(4, 1);
    view.dispatch({ selection, effects: semanticSelectionTransition.of({ before: null, after: null }),
      userEvent: 'undo', filter: false });
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
});

describe('media presentation provenance during history replay', () => {
  it.each(['![[Missing]]', '![alt](https://example.test/image.png)'])(
    'does not manufacture a new typing session on restoration of %s', atom => {
      const view = mount('Before\n' + atom + '\nAfter');
      const from = 'Before\n'.length, to = from + atom.length;
      view.dispatch({ selection: { anchor: from + 2 }, filter: false });
      view.dispatch({ changes: { from, to }, selection: { anchor: from },
        filter: false, userEvent: 'delete.selection' });
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('Before\n' + atom + '\nAfter');
      expect(getImageUiState(view.state, from, to).pendingFirstLeave).toBe(false);
      expect(getImageUiState(view.state, from, to).revealed).toBe(false);
      expect(safeTextPosition(view.state, view.state.selection.main.head)).toBe(true);
    });

  it('retains explicit wiki embed source editing when its closing delimiter is restored', () => {
    const atom = '![[Missing]]', doc = 'Before\n' + atom + '\nAfter';
    const view = mount(doc), from = 'Before\n'.length, to = from + atom.length;
    view.dispatch({ selection: { anchor: to }, effects: setImageUiState.of({
      pos: from, to, state: { ...DEFAULT_IMAGE_UI_STATE, revealed: true },
    }) });
    view.dispatch({ changes: { from: to - 1, to }, selection: { anchor: to - 1 },
      filter: false, userEvent: 'delete.backward' });
    expect(getImageUiState(view.state, from).revealed).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(getImageUiState(view.state, from, to).revealed).toBe(true);
    expect(view.state.selection.main.head).toBe(to);
  });

  it('rejects completion presentation with matching coordinates but different source', () => {
    const view = mount('![[Other]]');
    const value = { from: 0, to: view.state.doc.length, mode: 'raw' as const, source: '![[Wrong]]' };
    expect(validEmbedCompletionPresentation(view.state, value)).toBe(false);
    view.dispatch({ selection: { anchor: 4 }, effects: embedCompletionPresentation.of(value),
      userEvent: 'undo', filter: false });
    expect(getImageUiState(view.state, 0).pendingFirstLeave).toBe(false);
    expect(validEmbedCompletionPresentation(view.state, { ...value, source: '![[Other]]' })).toBe(true);
  });
});

describe('table history focus and visible root ownership', () => {
  const grid = '| A | B |\n| --- | --- |\n| x | y |';
  const source = '# Heading\n\n' + grid + '\n\nAfter';
  const from = source.indexOf(grid), to = from + grid.length;
  const effect = () => tableSelectionTransition.of({
    before: null, after: { tableFrom: from, interaction: { kind: 'cell', cell: { row: 1, col: 1 } } },
    afterSource: grid,
  });

  it('restores a valid root grid bookmark without mounting a nested editor', () => {
    const view = mount(source);
    view.focus();
    view.dispatch({ selection: { anchor: 0 }, effects: effect(), userEvent: 'undo', filter: false });
    const controller = view.plugin(tableCellEditor)!;
    controller.restoreHistory();
    expect(controller.currentActiveCell(from)).toEqual({ row: 1, col: 1 });
    expect(controller.nested).toBeNull();
    expect(view.root.activeElement?.closest('.cm-editor')).toBe(view.dom);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('does not acquire an unrelated control’s focus during table replay', () => {
    const view = mount(source);
    const button = document.createElement('button');
    document.body.append(button);
    fixtures.push(button);
    button.focus();
    view.dispatch({ selection: { anchor: 0 }, effects: effect(), userEvent: 'undo', filter: false });
    const controller = view.plugin(tableCellEditor)!;
    controller.restoreHistory();
    expect(document.activeElement).toBe(button);
    expect(controller.currentActiveCell(from)).toBeNull();
    expect(controller.nested).toBeNull();
  });

  it('does not activate a folded table from a restored bookmark', () => {
    const view = mount(source);
    view.focus();
    view.dispatch({ effects: foldEffect.of({ from: view.state.doc.line(1).to, to }) });
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    view.dispatch({ selection: { anchor: 0 }, effects: effect(), userEvent: 'undo', filter: false });
    const controller = view.plugin(tableCellEditor)!;
    controller.restoreHistory();
    expect(controller.currentActiveCell(from)).toBeNull();
    expect(controller.nested).toBeNull();
    expect(intersectsSemanticFold(view.state, from, to)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });
});

describe('terminal mutation scope and legacy source fidelity', () => {
  it.each(['input.type', 'input.paste', 'input', 'input.drop'])('does not rewrite an untouched legacy terminal embed (%s)', userEvent => {
    const atom = '![[Missing]]', doc = 'Before\n' + atom;
    const view = mount(doc);
    view.dispatch({ selection: { anchor: 3 } });
    view.dispatch({ changes: { from: 3, insert: 'x' }, selection: { anchor: 4 }, userEvent });
    expect(view.state.doc.toString()).toBe('Befxore\n' + atom);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('admits effect-free generic deletion that exposes a terminal atom', () => {
    const atom = '![[Missing]]', doc = atom + '\nAfter';
    const view = mount(doc);
    view.dispatch({ changes: { from: atom.length, to: doc.length },
      selection: { anchor: atom.length }, userEvent: 'delete' });
    expect(view.state.doc.toString()).toBe(atom + '\n');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('checks a terminal table header edit even though the final row is unchanged', () => {
    const doc = '| A | B |\n| --- | --- |\n| x | y |';
    // Exercise the source filter independently of the table UI owner.
    const state = EditorState.create({ doc, extensions: [
      markdownLanguageExtension(), nativeTerminalLineAdmission,
    ] });
    const tr = state.update({ changes: { from: 2, to: 3, insert: 'Name' },
      userEvent: 'input.type' });
    expect(tr.newDoc.toString()).toBe('| Name | B |\n| --- | --- |\n| x | y |\n');
  });

  it('does not add a terminal line to an untouched table shifted by an earlier paste', () => {
    const grid = '| A | B |\n| --- | --- |\n| x | y |';
    const doc = 'Before\n\n' + grid;
    const state = EditorState.create({ doc, selection: { anchor: 3 }, extensions: [
      markdownLanguageExtension(), pasteTerminalLineAdmission,
    ] });
    const tr = state.update({ changes: { from: 3, insert: 'x' }, userEvent: 'input.paste' });
    expect(tr.newDoc.toString()).toBe('Befxore\n\n' + grid);
  });
});


describe('native history inverse orientation', () => {
  it('stores the original five block proof on the undo destination and the native side on redo', () => {
    const prefix = '![[Surviving]]\n';
    const doc = prefix + 'T\n![[im]]\nT\n![[im]]\n\n';
    const view = mount(doc);
    const selection = EditorSelection.single(doc.length - 1, prefix.length);
    expect(applySemanticSelection(view, selection)).toBe(true);
    const proof = semanticHistoryProof(view.state, selection);
    expect(proof?.map(member => member.kind)).toEqual(['Paragraph', 'Embed', 'Paragraph', 'Embed', 'BlankLine']);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix);
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(undo({ state: view.state, dispatch: tr => {
        const record = tr.effects.find(effect => effect.is(semanticSelectionTransition));
        expect(record?.is(semanticSelectionTransition)).toBe(true);
        expect(record?.value.before).toBeNull();
        expect(record?.value.after?.eq(selection)).toBe(true);
        expect(record?.value.afterProof).toEqual(proof);
        expect(semanticReplayIntent(tr).kind).toBe('semantic');
        view.dispatch(tr);
      } })).toBe(true);
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
      expect(redo({ state: view.state, dispatch: tr => {
        const record = tr.effects.find(effect => effect.is(semanticSelectionTransition));
        expect(record?.value.before?.eq(selection)).toBe(true);
        expect(record?.value.after).toBeNull();
        expect(record?.value.beforeProof).toEqual(proof);
        expect(semanticReplayIntent(tr).kind).toBe('native');
        view.dispatch(tr);
      } })).toBe(true);
      expect(view.state.doc.toString()).toBe(prefix);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.selection.main.empty).toBe(true);
    }
  });
});

describe('reported mixed paragraph and invalid embed undo paint', () => {
  it.each(['Backspace', 'Delete'])('retains semantic intent through %s, undo and the next focus turn', async key => {
    const doc = 'Before\n\nT\n![[im]]\n';
    const view = createEditorView({
      doc, parent: document.body, readOnly: false, enableFolding: true,
      extensions: buildSwitchableEditorExtensions({ ...required, hostPageId: 'semantic-undo-mixed' }, false),
    });
    views.push(view);
    view.focus();
    const selection = semanticBlockSpan(view.state, doc.indexOf('T'), doc.indexOf('![[im]]'))!;
    expect(applySemanticSelection(view, selection)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Embed']);
    expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).not.toContain('![[im]]');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undo(view)).toBe(true);
    const assertRestored = () => {
      expect(view.state.doc.toString()).toBe(doc);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(view.dom.dataset.semanticBlockSelection).toBe('active');
      expect(view.dom.dataset.semanticBlockPaint).toBe('semantic');
    };
    assertRestored();
    await new Promise(resolve => setTimeout(resolve, 0));
    assertRestored();
    expect(redo(view)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });
});


describe('terminal writing line is editable but not selectable', () => {
  it('selects all content and duplicates it before the existing writing line', () => {
    const body = 'Paragraph\n![[Missing]]';
    const view = mount(body + '\n');
    view.focus();
    const mac = /Mac|iPhone|iPad/i.test(navigator.platform);
    const selectAll = () => runScopeHandlers(view, new KeyboardEvent('keydown', {
      key: 'a', code: 'KeyA', keyCode: 65, metaKey: mac, ctrlKey: !mac,
      bubbles: true, cancelable: true,
    }), 'editor');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(selectAll()).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.to).toBe(body.length);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Embed']);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    expect(view.state.doc.toString()).toBe(body + '\n' + body + '\n');
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['Paragraph', 'Embed']);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(body + '\n');
    expect(view.state.selection.main.to).toBe(body.length);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(body + '\n' + body + '\n');
  });
  it('preserves user-created blank lines and uses the final line for manual paste', () => {
    const atom = '![[Missing]]';
    const view = mount(atom + '\n\n');
    const extra = atom.length + 1;
    expect(applySemanticSelection(view, semanticBlockSpan(view.state, extra, extra))).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['BlankLine']);
    expect(semanticBlockSpan(view.state, view.state.doc.length, view.state.doc.length)).toBeNull();
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    view.dispatch({ changes: { from: view.state.doc.length, insert: 'Text' },
      selection: { anchor: view.state.doc.length + 4 }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe(atom + '\n\nText');
    expect(sourceBoundaryRoles(view.state)?.terminal).toBeNull();
    expect(sourceBoundaryRoles(view.state)?.selectable.map(unit => unit.kind)).toEqual(['Embed', 'BlankLine', 'Paragraph']);
  });
});


describe('terminal source admission for native text drop', () => {
  it.each([
    ['![[Missing]]'],
    ['![alt](https://example.test/a.png)'],
    ['~~~\nCode\n~~~'],
  ])('preserves one undo event for a dropped terminal atom: %s', atom => {
    const view = mount('Before\n\n');
    const from = view.state.doc.length;
    view.dispatch({ changes: { from, insert: atom },
      selection: { anchor: from, head: from + atom.length }, userEvent: 'input.drop' });
    expect(view.state.doc.toString()).toBe('Before\n\n' + atom + '\n');
    expect(sourceBoundaryRoles(view.state)?.terminal?.from).toBe(view.state.doc.length);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before\n\n' + atom + '\n');
  });

  it('leaves an unfinished fence editable without generating a line', () => {
    const view = mount('');
    const input = '~~~\nCode';
    view.dispatch({ changes: { from: 0, insert: input },
      selection: { anchor: input.length }, userEvent: 'input.drop' });
    expect(view.state.doc.toString()).toBe(input);
  });
});

describe('native text deletion of complete list parents', () => {
  const source = '1. First\n2. Second\n3. Removed\n    1. Removed child\n        1. Grandchild\n4. Last';
  it.each([
    ['delete.cut', false, false], ['delete.selection', true, false],
    ['delete.backward', false, true], ['delete.forward', true, true],
  ] as const)('promotes surviving original descendants without adopting the preceding item (%s reverse %s newline %s)', (userEvent, reverse, newline) => {
    const view = mount(source);
    const from = view.state.doc.line(3).from;
    const to = view.state.doc.line(4).to + (newline ? 1 : 0);
    const selection = EditorSelection.single(reverse ? to : from, reverse ? from : to);
    view.dispatch({ selection, filter: false });
    expect(inSemanticBlockMode(view.state)).toBe(false);
    view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent });
    const expected = '1. First\n2. Second\n' + (newline ? '' : '\n') + '3. Grandchild\n4. Last';
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe(from);
    const items = sourceBlockScopes(view.state)!.filter(scope => scope.range.kind === 'ListItem');
    expect(items).toHaveLength(4);
    expect(items.every(item => item.parent === null)).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(view.state.selection.eq(selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.selection.main.head).toBe(from);
  });

  it('copies just the selected Markdown through the native clipboard path before promotion', () => {
    const view = mount(source);
    view.focus();
    const from = view.state.doc.line(3).from, to = view.state.doc.line(4).to;
    view.dispatch({ selection: { anchor: from, head: to }, filter: false });
    const event = new Event('cut', { bubbles: true, cancelable: true });
    const setData = vi.fn();
    Object.defineProperty(event, 'clipboardData', { value: { setData, clearData: vi.fn() } });
    view.contentDOM.dispatchEvent(event);
    expect(setData).toHaveBeenCalledWith('text/plain', source.slice(from, to));
    expect(view.state.doc.toString()).toBe('1. First\n2. Second\n\n3. Grandchild\n4. Last');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it.each([
    ['1. Parent\n    1. Removed\n        1. Grandchild\n            - Deep\n    2. Existing\n2. Tail', 2, false,
      '1. Parent\n\n    1. Grandchild\n        - Deep\n    2. Existing\n2. Tail', '    1. Grandchild', '1. Parent'],
    ['- Before\n- Remove\n    - First\n        - Child\n    - Second\n- After', 2, true,
      '- Before\n- First\n    - Child\n- Second\n- After', '- First', null],
    ['- Before\n- Remove\n    Continuation\n- After', 2, false,
      '- Before\n\nContinuation\n- After', 'Continuation', null],
    ['- Remove\n    > Quote\n    > More\n- After', 1, true,
      '> Quote\n> More\n- After', '> Quote', null],
  ] as const)('preserves the old surviving ancestor and relative subtree source (%s)', (doc, n, newline, expected, promoted, originalParent) => {
    const view = mount(doc);
    const line = view.state.doc.line(n);
    const from = line.from, to = line.to + (newline ? 1 : 0);
    view.dispatch({ selection: { anchor: from, head: to }, filter: false });
    view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: 'delete.cut' });
    expect(view.state.doc.toString()).toBe(expected);
    const start = expected.indexOf(promoted);
    const root = sourceBlockScopes(view.state)!.find(scope => scope.range.from === start);
    expect(root).toBeDefined();
    expect(root?.parent?.range.from ?? null).toBe(originalParent === null ? null : expected.indexOf(originalParent));
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it.each([
    ['- Parent\n    - Child\n- After', 0, 5, 'delete.selection', '', 'ent\n    - Child\n- After'],
    ['- Parent\n    - Child\n- After', 2, 5, 'delete.selection', '', '- ent\n    - Child\n- After'],
    ['- Parent\n    - Child\n- After', 0, 8, 'input.type', '- New', '- New\n    - Child\n- After'],
    ['- Parent\n    - Child\n- After', 0, 21, 'delete.cut', '', '- After'],
    ['- Before\n- Remove\n\t- Kept\n- After', 9, 17, 'delete.cut', '', '- Before\n\n\t- Kept\n- After'],
    ['~~~\n- Parent\n    - Literal\n~~~', 4, 12, 'delete.selection', '', '~~~\n\n    - Literal\n~~~\n'],
  ] as const)('keeps ordinary raw edits and ambiguous/literal source on their existing path (%s)', (doc, from, to, userEvent, insert, expected) => {
    const view = mount(doc);
    view.dispatch({ selection: { anchor: from, head: to }, filter: false });
    view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent });
    expect(view.state.doc.toString()).toBe(expected);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });
});
