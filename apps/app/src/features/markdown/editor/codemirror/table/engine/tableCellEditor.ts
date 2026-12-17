import { focusEditorIfNeeded } from '../../editorFocus';
import { navigateCaretFromBlock } from '../../caretNavigation';
import { atVisualLineEdge, captureCaretHandoff, landCaretHandoff, type CaretHandoff } from '../../caretHandoff';
import { blockEntryReveal, nestedCaretReveal, revealSelectedCell, type RevealDirection } from '../../caretReveal';
import { EditorSelection, EditorState, Facet, Prec, Transaction } from '@codemirror/state';
import { closeBrackets, closeBracketsKeymap, closeCompletion, completionStatus, insertBracket } from '@codemirror/autocomplete';
import { semanticCompletionExtensions } from '../../completion';
import type { GetWikiLinkSuggestions } from '../../wikilink/wikiLinkSuggestion';
import type { GetHeadingSuggestions } from '../../completion-popup/headingCompletion';
import type { GetTagSuggestions } from '../../tag/tagSuggestion';
import { inSemanticBlockMode, selectAtomicBlock, semanticBlockMode, leaveSemanticBlockMode } from '../../semantic-block-selection/semanticBlockMode';
import { isSemanticHistoryReplay } from '../../semantic-block-selection/semanticHistoryIntent';
import { intersectsSemanticFold } from '../../semantic-block-selection/semanticBlockRanges';
import { isPassiveSelectionTransaction } from '../../selectionTransactionOrdering';
import { tableDeletionSelectionChanged, tableDeletionSelectionField } from '../integration/tableDeletionSelection';
import { snapStructuralSeparatorPosition, tableAtCaret } from '../integration/tableRootSelectionQueries';
import { adjacentNonStructuralLineEdge, isStructuralSeparatorAt } from '../../block-ownership/sourceBlockPartition';
import type { PasteAssets } from '../../paste/assetPaste';
import { drawSelection, EditorView, keymap, tooltips, ViewPlugin } from '@codemirror/view';
import { completionPopupDOM } from '../../completion-popup/completionTooltipSpace';
import { isolateHistory, undo, redo, undoDepth, redoDepth, selectAll } from '@codemirror/commands';
import { editorDefaultKeymap } from '../../editorDefaultKeymap';
import { cspNonceExtension } from '../../cspNonce';
import { editorTheme } from '../../editorTheme';
import { urlPasteChoiceField } from '../../link/url-paste/urlPasteChoiceState';
import { urlPasteAnchorDecoration } from '../../link/url-paste/urlPasteAnchorDecoration';
import type { OnOpenUrlPasteMenu } from '../../link/url-paste/UrlPasteAnchorWidget';
import { formatShortcutsKeymap } from '../../format/formatShortcutsKeymap';
import { tableCellMarkdownLanguageExtension } from '../../markdownLanguage';
import type { ParticipantResolvers } from '../../highlight/inlineLivePreviewParticipants';
import { inlinePreviewExtensions, inlineTokenMouseExtensions } from '../../highlight/inlineLivePreviewRegion';
import { refreshInlinePresentation } from '../../highlight/refreshEditorPresentation';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { handleProjectedTokenPress, paintInlineMarkdown, renderInlineMarkdown } from '../integration/renderInlineMarkdown';
import { createActiveCellAppendTransaction, createCellTransaction, editableCell, type CellAddress } from './tableCellTransaction';
import { insertCellLineBreak, logicalCellText, mapCellEditingChanges, projectCellEditingSource, tableCellTransport } from './tableCellTransport';
import { readTable, TableEngineError } from './tableModel';
import { createTableTransaction, validatedRootEdit } from './tableTransaction';
import type { TableCommand } from './tableCommands';
import { restoredSelectionTransition } from './tableSelectionHistory';
import { bookmark, tableSelectionTransition, type SelectionBookmark } from './tableSelectionIntent';
import { axisBounds, axisInteraction, axisSelectionSpan, arrowInteraction, clampInteraction, extendInteraction, focusCell, isValidCell, noInteraction, resizeRangeInteraction, selectionBounds, tabInteraction,
  type Direction, type TableInteraction } from './tableInteraction';
import { clearSelectedCommand, pasteSelectedCommand, pastedGridInteraction, selectedGrid, writeGrid, type Grid } from './tableClipboard';
import { captureClipboard } from '@shared/clipboard/clipboardSnapshot';
import { ClipboardResourceError } from '@shared/clipboard/clipboardLimits';
import { reportClipboardRejection } from '../../paste/clipboardFeedback';
import { representationsFromSnapshot } from '../../paste/clipboardRepresentations';
import { chooseCellRepresentation } from '../../paste/clipboardRepresentationPolicy';
import { dispatchEditorTransaction } from '../../editorTransactionAdmission';
import { describeClipboard, traceClipboard } from '@shared/clipboard/clipboardDiagnostics';
import { createPastedTable } from './tableCreatePaste';
import { TableDragSelection } from './tableDragSelection';
import type { TableHandleMenuSelection, OnTableHandleMenuChange } from '../integration/tableHandleMenuSync';
import { TABLE_CONTROL_SELECTOR, tableQuickAddSuppressed } from '../integration/tableControlTargets';

const parse = (source: string) => sharedMarkdownParser.parse(source);

/** Dependencies of the table editor. */
export const tableEngineIntegration = Facet.define<{
  readonly getPasteAssets?: () => PasteAssets | undefined;
  readonly resolvers?: ParticipantResolvers;
  readonly getTagSuggestions?: () => GetTagSuggestions | undefined;
  readonly getWikiLinkSuggestions?: () => GetWikiLinkSuggestions | undefined;
  readonly getHeadingSuggestions?: () => GetHeadingSuggestions | undefined;
  readonly getOnOpenUrlPasteMenu?: () => OnOpenUrlPasteMenu | undefined;
}>();

interface ActiveCell { tableFrom: number; cell: CellAddress; from: number; to: number }

/** At most one live nested view per root, scoped to a single cell activation. */
export class TableCellEditor {
  nested: EditorView | null = null;
  private active: ActiveCell | null = null;
  private forwarding = false;
  // Only populated during a synchronous accepted append, never a second source owner.
  private quickAppendRebase: { transaction: Transaction; active: ActiveCell; from: number; to: number } | null = null;
  private forwardingCellPointer = false;

  // The interaction owns logical selection. The active source span above is
  // only the mapped address of the mounted nested document.
  private interaction: TableInteraction = noInteraction;
  private interactionTable: number | null = null;
  private pendingHistory: SelectionBookmark | null | undefined;
  private pendingHistoryFocusRevision = 0;
  private historyFocus: SelectionBookmark | null = null;
  private focusRevision = 0;
  private readonly keyboardSelectionRevealKey = {};

  // Body/root focus can be transient during WebKit reconciliation. Any
  // other actual focus acquisition invalidates earlier deferred repairs,
  // even if that new owner blurs again before the microtask runs.
  private noteFocusAcquisition = (event: FocusEvent): void => {
    const target = event.composedPath()[0];
    if (target !== this.root.contentDOM && target !== this.root.dom.ownerDocument.body) {
      this.focusRevision++;
    }
  };
  private handleMenu: { selection: TableHandleMenuSelection; notify: OnTableHandleMenuChange } | null = null;

  private readonly drag = new TableDragSelection((widget, anchor, head) => {
    if (!this.root.dom.contains(widget)) return false;
    const tableFrom = Number(widget.dataset.tableFrom);
    try {
      return this.select(tableFrom, { kind: 'range', anchor, head }, true);
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }, widget => {
    if (this.root.dom.contains(widget)) this.finishCellRange(Number(widget.dataset.tableFrom));
  });

  beginDrag(event: PointerEvent, widget: HTMLElement): void {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TABLE_CONTROL_SELECTOR) || target?.closest('.cm-tooltip')) return;
    const host = target?.closest<HTMLElement>('[data-cell]') ??
      target?.closest('th, td')?.querySelector<HTMLElement>(':scope > [data-cell]') ?? null;
    if (!host || host.closest('[data-table-engine-cells="true"]') !== widget) return;
    const [row, col] = host.dataset.cell!.split(',').map(Number);
    if (!Number.isInteger(row) || !Number.isInteger(col)) return;
    this.drag.begin(event, widget, host, { row: row!, col: col! });
  }

  consumeDragClick(widget: HTMLElement, event: MouseEvent): void { this.drag.consumeClick(widget, event); }
  cancelDrag(widget?: HTMLElement): void { this.drag.cancel(widget); }

  constructor(readonly root: EditorView) {
    root.dom.ownerDocument.addEventListener('mousedown', this.outsideClick, true);
    root.dom.ownerDocument.addEventListener('keydown', this.historyKey, true);
    root.dom.ownerDocument.addEventListener('beforeinput', this.nativeHistory, true);
    root.contentDOM.addEventListener('focus', this.repairRootFocus);
    root.dom.ownerDocument.addEventListener('focusin', this.noteFocusAcquisition, true);
  }

  /** A root selection must always exist in CM6, even while a widget owns
   * focus. If the root actually regains focus on a parked, hidden position,
   * move to real text or neutral widget focus rather than selecting it.
   * Defer until after CM6's focus/selection update and widget reconciliation. */
  repairRootFocus = (): void => {
    if (this.root.root.activeElement !== this.root.contentDOM) return;
    const revision = this.focusRevision;
    queueMicrotask(() => {
      if (revision !== this.focusRevision || !this.root.dom.isConnected || this.root.state.readOnly ||
          this.root.root.activeElement !== this.root.contentDOM) return;
      const range = this.root.state.selection.main;
      // The table-specific parking contract is for a single root caret.
      // Multi-range repair is owned by the root selection admission;
      // dispatching a single anchor here would discard the other ranges.
      if (inSemanticBlockMode(this.root.state) || !range.empty ||
          this.root.state.selection.ranges.length !== 1) return;
      const safe = snapStructuralSeparatorPosition(this.root.state, range.head);
      if (safe !== range.head) this.root.dispatch({ selection: { anchor: safe }, scrollIntoView: false });
      const table = tableAtCaret(this.root.state, this.root.state.selection.main.head);
      if (table) this.dismissTableSpace(table.from, this.root.state.selection.main.head >= table.to);
    });
  };

  /** Native WebKit can deliver Undo/Redo as beforeinput rather than a
   * keydown. Both routes must target the one root history, never browser
   * history for a contenteditable nested document or its projection. */
  private ownsHistoryTarget(target: EventTarget | null): boolean {
    const doc = this.root.dom.ownerDocument;
    // Neutral focus after a non-cell click or quick-add still belongs to
    // this editor's single root history, not native browser history.
    if (target instanceof HTMLElement && target === doc.activeElement &&
        target.matches('.cm-table-widget[data-table-engine-cells="true"]') &&
        target.closest('.cm-editor') === this.root.dom) return true;
    if (this.interactionTable === null || this.interaction.kind === 'none') return false;
    const cell = focusCell(this.interaction);
    const host = cell && this.hostAt(this.interactionTable, cell);
    if (target instanceof Node && host?.contains(target)) return true;
    if (!this.historyFocus) return false;
    return (target === doc.body && doc.activeElement === doc.body) ||
      (target === this.root.contentDOM && (doc.activeElement === this.root.contentDOM || doc.activeElement === doc.body || !!host?.contains(doc.activeElement)));
  }

  private historyKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.altKey ||
      !(event.metaKey || event.ctrlKey) || (event.code !== 'KeyZ' && event.key.toLowerCase() !== 'z') ||
      !this.ownsHistoryTarget(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    this.stepHistory(!event.shiftKey);
  };

  private nativeHistory = (event: InputEvent): void => {
    if (event.defaultPrevented || !event.cancelable || event.isComposing ||
        (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') ||
        !this.ownsHistoryTarget(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    this.stepHistory(event.inputType === 'historyUndo');
  };

  /** Tab and arrow selection, not only restored history, may lose DOM
   * focus during WebKit reconciliation. Repair only our own selection,
   * and never take focus from an unrelated control. */
  private repairSelectionFocus(mark: SelectionBookmark): void {
    const doc = this.root.dom.ownerDocument;
    const active = this.root.root.activeElement;
    // Do not schedule a new repair for a background source update while
    // another control owns focus. A selected cell may be remapped shortly.
    if (active !== doc.body && active !== this.root.contentDOM &&
        !(active instanceof Element && active.closest('.cm-editor') === this.root.dom &&
          active.closest('[data-cell]'))) return;
    const revision = this.focusRevision;
    queueMicrotask(() => {
      if (revision !== this.focusRevision || this.historyFocus !== mark ||
          !this.root.dom.isConnected || this.root.state.readOnly) return;
      const active = this.root.root.activeElement;
      if (active !== doc.body && active !== this.root.contentDOM) return;
      const cell = focusCell(mark.interaction);
      if (cell) this.hostAt(mark.tableFrom, cell)?.focus({ preventScroll: true });
    });
  }

  private outsideClick = (event: MouseEvent): void => {
    const target = event.target;
    // A separator press is inert until the root sweep actually starts.
    // The sweep owner closes this cell only after the drag threshold.
    if (target instanceof Element && target.closest('.cm-block-separator') &&
        target.closest('.cm-editor') === this.root.dom) return;
    // The active cell's CM6 tooltip lives outside the scrollport. Its
    // mousedown must reach CM6's option handler before outside dismissal.
    if (target instanceof Node && this.nested && completionPopupDOM(this.nested)?.contains(target)) return;
    // Root semantic-capable editors select the table frame. Isolated
    // grid consumers retain their original neutral whitespace dismissal.
    const widget = target instanceof Element
      ? target.closest<HTMLElement>('[data-table-engine-cells="true"]') : null;
    const semantic = this.root.state.field(semanticBlockMode, false) !== undefined;
    const extend = event.shiftKey && inSemanticBlockMode(this.root.state);
    if (event.button === 0 && !event.altKey && (!event.shiftKey || extend) && widget && widget.closest('.cm-editor') === this.root.dom &&
        target instanceof Element && !target.closest(`th, td, ${TABLE_CONTROL_SELECTOR}`)) {
      // Leave native scrollbar gestures alone; the scrollport's padding
      // above a scrollbar is still ordinary surrounding whitespace.
      if (target instanceof HTMLElement && target.classList.contains('cm-table-scroll')) {
        const rect = target.getBoundingClientRect();
        if (target.offsetHeight > target.clientHeight + target.clientTop &&
            event.clientY >= rect.top + target.clientTop + target.clientHeight) return;
      }
      const tableFrom = Number(widget.dataset.tableFrom);
      const handled = semantic ? this.selectBlock(tableFrom, event) : this.dismissTableSpace(tableFrom);
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (this.interactionTable === null) return;
    if (target instanceof Element && target.closest('.cm-table-handle-menu')) return;
    if (this.nested && target instanceof Element && target.closest('.cm-url-paste-menu')) return;
    // The portaled backdrop is a sibling of the menu surface, not a
    // descendant of the menu. Its mousedown precedes Overlay's click-to-
    // dismiss callback. Let that callback close only the menu, not the
    // selected axis. Other overlays and ordinary outside clicks are not
    // exempt.
    if (this.handleMenu && target instanceof Element) {
      const backdrop = target.closest('.overlay__backdrop');
      if (backdrop?.parentElement?.querySelector(':scope > .overlay__surface .cm-table-handle-menu')) return;
    }
    if (this.nested && target instanceof Element) {
      const backdrop = target.closest('.overlay__backdrop');
      if (backdrop?.parentElement?.querySelector(':scope > .overlay__surface .cm-url-paste-menu')) return;
    }
    if (target instanceof Element &&
      this.root.dom.contains(target) && target.closest('[data-table-engine-cells="true"]')) return;
    this.cancelDrag();
    this.close();
  };

  private clearRootTableInteraction(tableFrom?: number): void {
    // A selected blank has a zero-width native range, but is still a
    // semantic selection. Cell ownership always explicitly exits it.
    if (inSemanticBlockMode(this.root.state)) leaveSemanticBlockMode(this.root);
    const armed = this.root.state.field(tableDeletionSelectionField, false) ?? null;
    // Collapse any previous root text range when ownership transfers to a
    // cell. A parked boundary is never a typing target while the host owns focus.
    const table = tableFrom !== undefined && !this.root.state.selection.main.empty
      ? this.snapshot(tableFrom) : null;
    if (armed === null && !table) return;
    const anchor = table ? table.from > 0 ? table.from - 1 :
      Math.min(table.to + 1, this.root.state.doc.length) : undefined;
    this.root.dispatch({
      effects: armed === null ? [] : [tableDeletionSelectionChanged.of(null)],
      selection: anchor === undefined ? undefined : { anchor },
    });
  }

  private hostAt(tableFrom: number, cell: CellAddress): HTMLElement | null {
    const hosts = this.root.dom.querySelectorAll<HTMLElement>(
      `[data-table-engine-cells="true"][data-table-from="${tableFrom}"] [data-cell="${cell.row},${cell.col}"]`);
    // Addresses are local to one editor document, not globally unique.
    return Array.from(hosts).find(host => host.closest('.cm-editor') === this.root.dom) ?? null;
  }

  private snapshot(tableFrom: number) {
    return readTable(this.root.state.doc.toString(), tableFrom, parse);
  }

  private shape(tableFrom: number) {
    const { model } = this.snapshot(tableFrom);
    return { rows: model.rows.length + 1, cols: model.header.length };
  }

  // The projection owns DOM; the controller paints only derived interaction
  // attributes on the stable hosts. No root selection or document mutation.
  paintWidget(widget: HTMLElement): void {
    const hosts = widget.querySelectorAll<HTMLElement>('[data-cell]');
    const from = Number(widget.dataset.tableFrom);
    let bounds: ReturnType<typeof selectionBounds> = null;
    let full = false;
    if (this.interactionTable === from && this.interaction.kind !== 'editing') {
      try {
        const shape = this.shape(from);
        bounds = selectionBounds(this.interaction, shape);
        full = !!bounds && bounds.top === 0 && bounds.left === 0 &&
          bounds.bottom === shape.rows - 1 && bounds.right === shape.cols - 1;
      } catch (error) {
        if (!(error instanceof TableEngineError)) throw error;
      }
    }
    for (const host of hosts) {
      const [row, col] = host.dataset.cell!.split(',').map(Number);
      const selected = !!bounds && row! >= bounds.top && row! <= bounds.bottom &&
        col! >= bounds.left && col! <= bounds.right;
      const cell = host.parentElement!;
      const axis = this.interactionTable === from ? this.interaction.kind : 'none';
      cell.classList.toggle('cm-table-column-selected', selected && axis === 'column');
      cell.parentElement?.classList.toggle('cm-table-row-selected', axis === 'row' && selected);
      cell.classList.toggle('cm-table-engine-selected', selected);
      cell.classList.toggle('cm-table-engine-top', selected && row === bounds?.top);
      cell.classList.toggle('cm-table-engine-bottom', selected && row === bounds?.bottom);
      cell.classList.toggle('cm-table-engine-left', selected && col === bounds?.left);
      cell.classList.toggle('cm-table-engine-right', selected && col === bounds?.right);
    }
    // The root owns coarse selection/deletion arming; the engine owns the
    // more specific interaction. Suppress the coarse halo while editing or
    // selecting cells, and restore it when that interaction closes.
    widget.firstElementChild?.classList.toggle('cm-table-wrapper-selected',
      full || (widget.dataset.tableRootSelected === 'true' &&
      !(this.interactionTable === from && this.interaction.kind !== 'none')));
    // Editing has a caret, not a structural selection. Reuse the same
    // outline paint instruction without changing selection bounds or classes.
    const editingCell = this.interactionTable === from && this.interaction.kind === 'editing'
      ? this.interaction.cell : null;
    const outlineBounds = editingCell
      ? { top: editingCell.row, bottom: editingCell.row, left: editingCell.col, right: editingCell.col }
      : bounds;
    widget.firstElementChild?.dispatchEvent(new CustomEvent('table-engine-selection', { detail: outlineBounds }));
  }

  private paintSelection(): void {
    this.root.dom.querySelectorAll<HTMLElement>('[data-table-engine-cells="true"]').forEach(widget => this.paintWidget(widget));
  }

  private select(tableFrom: number, interaction: TableInteraction, preventScroll = false): boolean {
    const cell = focusCell(interaction);
    if (!cell || clampInteraction(interaction, this.shape(tableFrom)).kind === 'none') return false;
    const host = this.hostAt(tableFrom, cell);
    if (!host) return false;
    this.clearRootTableInteraction(tableFrom);
    // Keep the range owner stable while the pointer crosses cells. Only
    // tear down an editor/interaction when ownership actually changes.
    if (!(preventScroll && this.interactionTable === tableFrom &&
        (this.interaction.kind === 'range' && interaction.kind === 'range' ||
          (interaction.kind === 'row' || interaction.kind === 'column') && this.interaction.kind === interaction.kind))) this.close();
    this.interactionTable = tableFrom;
    this.interaction = interaction;
    this.paintSelection();
    host.focus({ preventScroll });
    this.historyFocus = bookmark(tableFrom, interaction);
    if (this.historyFocus) this.repairSelectionFocus(this.historyFocus);
    return true;
  }

  /** Neutral table focus retains root history ownership without bringing
   * a parked (potentially off-screen) Markdown caret back into view. */
  private focusTableWidget(tableFrom: number): boolean {
    const widget = this.hostAt(tableFrom, { row: 0, col: 0 })?.closest<HTMLElement>('.cm-table-widget');
    if (!widget) return false;
    if (this.root.root.activeElement !== widget) widget.focus({ preventScroll: true });
    return true;
  }

  /** Preserve a safe idle caret, or move focus to nearby text or the widget itself. */
  private dismissTableSpace(tableFrom: number, preferAfter = true): boolean {
    if (this.root.state.readOnly) return false;
    try {
      const table = this.snapshot(tableFrom);
      const before = adjacentNonStructuralLineEdge(this.root.state, table.from, -1);
      const after = adjacentNonStructuralLineEdge(this.root.state, table.to, 1);
      const candidates = preferAfter ? [after, before] : [before, after];
      const range = this.root.state.selection.main;
      const idleTextCaret = this.interactionTable === null && range.empty &&
        !isStructuralSeparatorAt(this.root.state, range.head) && !tableAtCaret(this.root.state, range.head);
      const anchor = idleTextCaret
        ? range.head
        : candidates.find(pos => pos !== null && !tableAtCaret(this.root.state, pos));
      this.cancelDrag();
      this.close();
      this.clearRootTableInteraction();
      if (anchor !== undefined && anchor !== null) {
        if (!range.empty || range.head !== anchor) this.root.dispatch({ selection: { anchor } });
        focusEditorIfNeeded(this.root);
      } else {
        // No actual text line exists. Do not invent one on a mouse click.
        const widget = this.hostAt(tableFrom, { row: 0, col: 0 })?.closest<HTMLElement>('.cm-table-widget');
        if (!widget) return false;
        if (!range.empty || range.head !== table.to) {
          this.root.dispatch({ selection: { anchor: table.to } });
        }
        this.focusTableWidget(tableFrom);
      }
      return true;
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  /** Select All in a live cell first selects its native editable text.
   * An already-complete or empty cell advances directly to the root
   * table block. Isolated grid-only consumers keep their original
   * grid scope; the production editable root owns document blocks. */
  private selectCellScope(view: EditorView, tableFrom: number, cell: CellAddress): boolean {
    if (view !== this.nested || view.composing || this.root.state.readOnly) return false;
    if (completionStatus(view.state) !== null) return true;
    if (this.root.state.field(semanticBlockMode, false) === undefined) {
      return this.select(tableFrom, { kind: 'table', cell });
    }
    const { doc, selection } = view.state;
    const complete = selection.ranges.length === 1 && selection.main.from === 0 && selection.main.to === doc.length;
    if (doc.length && !complete) return selectAll(view);
    return this.selectBlock(tableFrom);
  }

  /** Explicit block selection, not an incidental root-focus gesture. */
  selectBlock(tableFrom: number, gesture?: MouseEvent): boolean {
    if (this.root.state.readOnly) return false;
    try {
      const table = this.snapshot(tableFrom);
      this.cancelDrag();
      this.close();
      if (selectAtomicBlock(this.root, table.from, table.to, gesture)) return true;
      return this.select(tableFrom, { kind: 'table', cell: { row: 0, col: 0 } });
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  private navigateTab(backwards: boolean): boolean {
    if (this.interactionTable === null || this.nested?.composing) return false;
    const from = this.interactionTable;
    const next = focusCell(tabInteraction(this.interaction, this.shape(from), backwards));
    if (next) {
      this.cancelDrag();
      return this.enterCell(from, next, 'end');
    }
    // Tab is a cell-only navigation gesture. At either outer boundary,
    // consume it without changing the active editor, selection or source.
    // Arrow navigation retains its independent leaveTable policy.
    return true;
  }

  /** Enter resumes a range at its head; otherwise navigate vertically without wrapping. */
  private navigateEnter(backwards: boolean): boolean {
    if (this.interactionTable === null || this.nested?.composing) return false;
    const from = this.interactionTable;
    const cell = focusCell(this.interaction);
    if (!cell) return false;
    if (!backwards && this.interaction.kind === 'range') {
      this.cancelDrag();
      return this.enterCell(from, cell, 'end');
    }
    const shape = this.shape(from);
    if (!backwards && this.interaction.kind === 'table') {
      this.cancelDrag();
      return this.enterCell(from, { row: 0, col: 0 }, 'start');
    }
    const next = { row: cell.row + (backwards ? -1 : 1), col: cell.col };
    if (isValidCell(next, shape)) {
      this.cancelDrag();
      return this.enterCell(from, next, 'end');
    }
    // Consume the boundary key too: preserve the current selection/editor.
    return true;
  }

  /** Restore legacy active-cell arrow semantics without changing
   * intentional caret-free selection. */
  private navigateEditingArrow(direction: Direction): boolean {
    if (!this.active || !this.nested || this.nested.composing) return false;
    const { tableFrom, cell } = this.active;
    const sel = this.nested.state.selection.main;
    const horizontal = direction === 'left' || direction === 'right';
    const backwards = direction === 'left' || direction === 'up';
    if (horizontal && (!sel.empty || sel.head !== (backwards ? 0 : this.nested.state.doc.length))) return false;
    if (!sel.empty) return false;
    // Native physical lines now own movement inside the cell. Cross-cell
    // arrows keep the established boundary behaviour.
    const nestedDoc = this.nested.state.doc;
    const line = nestedDoc.lineAt(sel.head);
    if (!horizontal && ((backwards ? line.number > 1 : line.number < nestedDoc.lines) ||
        !atVisualLineEdge(this.nested, direction, line))) return false;
    const handoff = captureCaretHandoff(this.nested, direction);
    const shape = this.shape(tableFrom);
    const next = horizontal
      ? focusCell(tabInteraction(this.interaction, shape, backwards))
      : { row: cell.row + (backwards ? -1 : 1), col: cell.col };
    if (next && isValidCell(next, shape)) {
      this.cancelDrag();
      return this.enterCell(tableFrom, next, direction === 'left' ? 'end' : 'start', undefined, handoff);
    }
    return this.leaveTable(tableFrom, direction, handoff);
  }

  /** An explicit keyboard exit may create a real text line at EOF, but
   * never focus the root on the table's hidden last source line. */
  private leaveTable(tableFrom: number, direction: Direction, handoff: CaretHandoff): boolean {
    const snapshot = this.snapshot(tableFrom);
    const backwards = direction === 'left' || direction === 'up';
    // At the first document position there is no preceding text line.
    if (backwards && snapshot.from === 0) return true;
    const mark = bookmark(tableFrom, this.interaction);
    const end = snapshot.to;
    if (!backwards && end === this.root.state.doc.length) {
      // Same legacy EOF exit: create an ordinary line below the table.
      // Preflight it through the root filter and history pipeline.
      try {
        const tr = validatedRootEdit(this.root.state, { from: end, insert: '\n' },
          this.root.state.doc.toString() + '\n', 'input.table.exit', true,
          tableSelectionTransition.of({ before: mark, after: null }),
          { selection: { anchor: end + 1 }, scrollIntoView: true });
        if (!this.dispatchMutation(tr)) return true;
        this.cancelDrag();
        this.close();
      } catch (error) {
        if (!(error instanceof TableEngineError)) throw error;
        return true;
      }
    } else {
      // Resolve the destination before closing the cell. The parked
      // root selection may be anywhere, including inside another fence.
      // Reuse the same skip/enter policy as root caret navigation.
      return navigateCaretFromBlock(this.root, snapshot, direction, selection => {
        this.cancelDrag();
        this.close();
        this.root.dispatch({ selection: EditorSelection.create([selection]), scrollIntoView: true, userEvent: 'select.keyboard' });
        focusEditorIfNeeded(this.root);
      }, handoff);
    }
    focusEditorIfNeeded(this.root);
    return true;
  }

  private exitEdit(): boolean {
    if (!this.active) return false;
    return this.select(this.active.tableFrom, { kind: 'cell', cell: this.active.cell }, true);
  }

  click(tableFrom: number, cell: CellAddress, host: HTMLElement, event: MouseEvent): void {
    if (event.button !== 0) return;
    if (this.owns(host)) return;
    try {
      if (event.shiftKey && this.interactionTable === tableFrom && this.interaction.kind !== 'none') {
        event.preventDefault();
        event.stopPropagation();
        this.select(tableFrom, extendInteraction(this.interaction, this.shape(tableFrom), cell), true);
      } else if (!handleProjectedTokenPress(host, event, caret => {
        this.cancelDrag();
        this.activate(tableFrom, cell, host);
        if (!this.nested || !this.active) return false;
        const projection = projectCellEditingSource(this.root.state.sliceDoc(this.active.from, this.active.to));
        const position = projection.editingOffsets[caret];
        if (position === undefined) return false;
        this.nested.dispatch({ selection: { anchor: position }, userEvent: 'select.pointer', scrollIntoView: false });
        return true;
      }, () => { this.cancelDrag(); this.close(); })) {
        event.preventDefault();
        event.stopPropagation();
        this.activate(tableFrom, cell, host, event);
      }
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
    }
  }

  /** One admission boundary for controller-owned document mutations. A
   * refused dispatch does not advance selection or close the active editor.
   * A superseding document revision invalidates the old logical addresses. */
  private dispatchMutation(tr: Transaction): boolean {
    this.forwarding = true;
    let accepted: boolean;
    try { accepted = dispatchEditorTransaction(this.root, tr); }
    finally { this.forwarding = false; }
    if (!accepted && !this.root.state.doc.eq(tr.startState.doc)) this.close();
    return accepted;
  }

  /** Structural actions use the same model validation and root history as
   * cell/clipboard edits. The projection supplies an explicit table/index,
   * never a stale root text caret or a legacy selection field. */
  structural(tableFrom: number, command: Extract<TableCommand, { kind: 'insertRow' | 'deleteRow' | 'duplicateRow' | 'insertColumn' | 'deleteColumn' | 'duplicateColumn' }>, quick = false): boolean {
    if (this.root.state.readOnly) return false;
    try {
      const shape = this.shape(tableFrom);
      const row = command.kind === 'insertRow' || command.kind === 'deleteRow' || command.kind === 'duplicateRow';
      const count = row ? shape.rows : shape.cols;
      const index = command.index;
      const insert = command.kind === 'insertRow' || command.kind === 'insertColumn';
      const remove = command.kind === 'deleteRow' || command.kind === 'deleteColumn';
      if (!Number.isInteger(index) || index < 0 || index > (insert ? count : count - 1)) return false;
      const n = command.count ?? 1;
      if (!Number.isSafeInteger(n) || n < 1 || n > count || (!insert && index + n > count)) return false;
      const whole = remove && n === count;
      // Quick-add bars append only. Menu insertion and deletion keep their
      // own existing selection rules.
      if (quick && (!insert || index !== count)) return false;
      if (quick) {
        const wrapper = this.hostAt(tableFrom, { row: 0, col: 0 })?.closest<HTMLElement>('.cm-table-wrapper');
        if (wrapper && tableQuickAddSuppressed(wrapper)) return false;
      }
      const retain = quick && this.interactionTable === tableFrom && this.interaction.kind !== 'none';
      const nextIndex = insert ? index : remove ? Math.min(index, count - n - 1) : index + n;
      const nextShape = row
        ? { ...shape, rows: shape.rows + (remove ? -n : n) }
        : { ...shape, cols: shape.cols + (remove ? -n : n) };
      const next = retain ? this.interaction : quick || whole ? noInteraction : axisInteraction(row ? 'row' : 'column',
        nextIndex, remove ? nextIndex : nextIndex + n - 1, nextShape);
      const before = this.interactionTable === tableFrom ? bookmark(tableFrom, this.interaction) : null;
      const effect = tableSelectionTransition.of({ before, after: bookmark(tableFrom, next) });
      const active = retain && this.interaction.kind === 'editing' ? this.active : null;
      let tr: Transaction | null;
      let rebase: typeof this.quickAppendRebase = null;
      if (active) {
        if (!this.nested || this.nested.composing || (command.kind !== 'insertRow' && command.kind !== 'insertColumn')) return false;
        const text = this.root.state.sliceDoc(active.from, active.to);
        if (projectCellEditingSource(text).text !== this.nested.state.doc.toString()) return false;
        const plan = createActiveCellAppendTransaction(this.root.state, tableFrom, command, active.cell,
          { from: active.from, to: active.to, text }, parse, effect);
        if (!plan) return false;
        tr = plan.transaction;
        rebase = { transaction: tr, active, from: plan.range.from, to: plan.range.to };
      } else {
        tr = createTableTransaction(this.root.state, tableFrom, whole ? { kind: 'deleteTable' } : command, parse, effect);
      }
      if (!tr) return false;
      // Quick-add is a pointer-owned table operation, not a request to
      // navigate to the old root caret. Transfer focus before the source
      // transaction so native selection reconciliation does not act on
      // that caret as the active editing destination. Reacquire only if
      // the projection was rebuilt. The mapped root caret remains intact.
      const priorFocus = this.root.root.activeElement;
      const preserveBlock = inSemanticBlockMode(tr.state);
      const quickFocus = !preserveBlock && quick && !whole && (!retain || priorFocus === this.root.contentDOM);
      if (quickFocus) this.focusTableWidget(tableFrom);
      const widgetFocus = this.root.root.activeElement;
      this.quickAppendRebase = rebase;
      let accepted: boolean;
      try { accepted = this.dispatchMutation(tr); }
      finally { this.quickAppendRebase = null; }
      if (!accepted) {
        if (quickFocus && this.root.state.doc.eq(tr.startState.doc) &&
            this.root.root.activeElement === widgetFocus && priorFocus instanceof HTMLElement && priorFocus.isConnected) {
          priorFocus.focus({ preventScroll: true });
        }
        return false;
      }
      this.cancelDrag();
      // Root block ownership has already been restored in the transaction.
      // Do not transfer focus or activate an internal cell selection.
      if (preserveBlock) return true;
      if (retain && this.interactionTable === tableFrom) {
        // Stable cell hosts survive projection reconciliation. Preserve
        // the live child (including its selection), rather than recreating
        // it or dispatching a caret-reveal transaction.
        if (active && (this.active !== active || !this.nested?.dom.isConnected)) {
          this.close();
          this.select(tableFrom, { kind: 'cell', cell: active.cell }, true);
          return true;
        }
        this.paintSelection();
        const cell = focusCell(this.interaction);
        if (this.interaction.kind !== 'editing') this.historyFocus = bookmark(tableFrom, this.interaction);
        const target = this.nested?.contentDOM ?? (cell && this.hostAt(tableFrom, cell));
        if (target && this.root.root.activeElement !== target) target.focus({ preventScroll: true });
        return true;
      }
      this.close();
      this.clearRootTableInteraction();
      if (next.kind !== 'none' && next.kind !== 'editing') this.select(tableFrom, next, true);
      else if (whole) focusEditorIfNeeded(this.root);
      else this.focusTableWidget(tableFrom);
      return true;
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  selectAxis(tableFrom: number, cell: CellAddress, axis: 'row' | 'column'): boolean {
    try {
      this.cancelDrag();
      return this.select(tableFrom, { kind: axis, cell }, true);
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  /** Extension is view intent only. The fixed endpoint must still belong
   * to the same current axis; a stale or detached gesture cannot select it. */
  resizeAxis(tableFrom: number, axis: 'row' | 'column', anchor: number, head: number): boolean {
    if (this.root.state.readOnly || this.interactionTable !== tableFrom || this.interaction.kind !== axis || this.handleMenu) return false;
    try {
      const shape = this.shape(tableFrom);
      const span = axisBounds(this.interaction, shape);
      if (!span || anchor < span.start || anchor > span.end) return false;
      const next = axisInteraction(axis, anchor, head, shape);
      return this.select(tableFrom, next, true);
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  /** Return only ordinary rectangular selection bounds, not the outline
   * used for editing, full-axis or root block selection. */
  currentCellRange(tableFrom: number): ReturnType<typeof selectionBounds> {
    if (this.interactionTable !== tableFrom || this.interaction.kind !== 'range') return null;
    try {
      return selectionBounds(this.interaction, this.shape(tableFrom));
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return null;
    }
  }

  resizeCellRange(tableFrom: number, anchor: CellAddress, head: CellAddress): boolean {
    if (this.root.state.readOnly || this.interactionTable !== tableFrom || this.handleMenu) return false;
    try {
      const next = resizeRangeInteraction(this.interaction, this.shape(tableFrom), anchor, head);
      return next.kind !== 'none' && this.select(tableFrom, next, true);
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  /** End a live rectangular gesture without moving focus or publishing
   * a source/history change. A one-cell range is only transient intent. */
  finishCellRange(tableFrom: number): void {
    if (this.root.state.readOnly || this.interactionTable !== tableFrom || this.interaction.kind !== 'range') return;
    const { anchor, head } = this.interaction;
    if (anchor.row !== head.row || anchor.col !== head.col || !this.hostAt(tableFrom, head)) return;
    this.interaction = { kind: 'cell', cell: head };
    this.historyFocus = bookmark(tableFrom, this.interaction);
    this.paintSelection();
  }

  /** Single-cell interaction owns both handles; ranges and axes retain their own semantics. */
  currentActiveCell(tableFrom: number): CellAddress | null {
    if (this.interactionTable !== tableFrom) return null;
    const interaction = this.interaction;
    return interaction.kind === 'editing' || interaction.kind === 'cell' ? interaction.cell : null;
  }

  currentAxisSelection(): TableHandleMenuSelection | null {
    if (this.interactionTable === null) return null;
    const i = this.interaction;
    if (i.kind !== 'row' && i.kind !== 'column') return null;
    try {
      const span = axisBounds(i, this.shape(this.interactionTable));
      if (!span) return null;
      const range = span.start === span.end ? {} : { rangeEnd: span.end };
      return i.kind === 'row'
        ? { kind: 'row', tableFrom: this.interactionTable, rowIndex: span.start, ...range }
        : { kind: 'column', tableFrom: this.interactionTable, columnIndex: span.start, ...range };
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return null;
    }
  }

  matchesAxis(selection: TableHandleMenuSelection): boolean {
    const current = this.currentAxisSelection();
    if (!current || current.tableFrom !== selection.tableFrom || current.kind !== selection.kind) return false;
    const actual = axisSelectionSpan(current);
    const requested = axisSelectionSpan(selection);
    return actual.start === requested.start && actual.end === requested.end;
  }

  /** Menu availability derives from the same model that validates commands. */
  axisMenuState(selection: TableHandleMenuSelection) {
    if (!this.matchesAxis(selection)) return null;
    try {
      const { model } = this.snapshot(selection.tableFrom);
      const span = axisSelectionSpan(selection);
      const alignment = selection.kind === 'column' ? model.alignments[span.start] : undefined;
      return {
        rowMoveAvailability: selection.kind === 'row' ? {
          canMoveUp: span.start > 0,
          canMoveDown: span.end < model.rows.length,
        } : null,
        columnMoveAvailability: selection.kind === 'column' ? {
          canMoveLeft: span.start > 0,
          canMoveRight: span.end < model.header.length - 1,
        } : null,
        columnAlignment: alignment && alignment !== 'none' &&
          model.alignments.slice(span.start, span.end + 1).every(a => a === alignment) ? alignment : null,
        deletesTable: span.count === (selection.kind === 'row' ? model.rows.length + 1 : model.header.length),
      };
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return null;
    }
  }

  openHandleMenu(selection: TableHandleMenuSelection, notify: OnTableHandleMenuChange): void {
    if (!this.matchesAxis(selection)) return;
    this.handleMenu = { selection, notify };
    notify({ selection });
  }

  dismissHandleMenu(): void {
    const menu = this.handleMenu;
    this.handleMenu = null;
    // Explicit dismissal (Escape or backdrop) leaves the axis selected.
    // Give keyboard ownership back to the selected cell host, not the
    // decorative menu anchor, unless an action already closed the menu.
    if (menu && this.matchesAxis(menu.selection)) {
      const cell = focusCell(this.interaction);
      if (cell) this.hostAt(menu.selection.tableFrom, cell)?.focus({ preventScroll: true });
    }
  }

  /** The original menu/drag surface supplies logical commands only.
   * No legacy selection field or mutation is used for an engine table. */
  axisCommand(selection: TableHandleMenuSelection, action: TableCommand | 'clear'): boolean {
    if (!this.matchesAxis(selection) || this.root.state.readOnly) return false;
    const from = selection.tableFrom;
    try {
      if (action === 'clear') {
        const result = this.clearSelected();
        const cell = focusCell(this.interaction);
        if (result && cell) this.hostAt(from, cell)?.focus({ preventScroll: true });
        return result;
      }
      const span = axisSelectionSpan(selection);
      // Every structural action must describe this exact selected span.
      // Keep the existing command API for single-axis callers; reject stale
      // or partial multi-axis commands rather than silently editing a subset.
      if (action.kind === 'insertRow' || action.kind === 'insertColumn' ||
          action.kind === 'deleteRow' || action.kind === 'deleteColumn' || action.kind === 'duplicateRow' ||
          action.kind === 'duplicateColumn' || action.kind === 'moveRow' || action.kind === 'moveColumn' ||
          action.kind === 'setAlignment') {
        if ((action.count ?? 1) !== span.count) return false;
      }
      if (action.kind === 'insertRow' || action.kind === 'deleteRow' || action.kind === 'duplicateRow' ||
          action.kind === 'insertColumn' || action.kind === 'deleteColumn' || action.kind === 'duplicateColumn') {
        const axis = action.kind.endsWith('Row') ? 'row' : 'column';
        if (axis !== selection.kind) return false;
        const insert = action.kind === 'insertRow' || action.kind === 'insertColumn';
        if (action.index !== span.start && (!insert || action.index !== span.end + 1)) return false;
        return this.structural(from, action);
      }
      if (action.kind === 'setAlignment' && (selection.kind !== 'column' || action.col !== span.start)) return false;
      if ((action.kind === 'moveRow' || action.kind === 'moveColumn') &&
          (selection.kind !== (action.kind === 'moveRow' ? 'row' : 'column') || action.from !== span.start)) return false;
      const next: TableInteraction = action.kind === 'moveRow' || action.kind === 'moveColumn'
        ? axisInteraction(selection.kind, action.to, action.to + span.count - 1, this.shape(from))
        : this.interaction;
      const tr = createTableTransaction(this.root.state, from, action, parse, tableSelectionTransition.of({
        before: bookmark(from, this.interaction), after: bookmark(from, next),
      }));
      if (!tr) {
        const cell = focusCell(this.interaction);
        if (cell) this.hostAt(from, cell)?.focus({ preventScroll: true });
        return false;
      }
      if (!this.dispatchMutation(tr)) return false;
      this.cancelDrag();
      this.close();
      this.select(from, next, true);
      return true;
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  private clearSelected(): boolean {
    if (this.interactionTable === null) return false;
    const from = this.interactionTable;
    const command = clearSelectedCommand(this.snapshot(from).model, this.interaction);
    if (!command) return false;
    const mark = bookmark(from, this.interaction);
    const tr = createTableTransaction(this.root.state, from, command, parse,
      tableSelectionTransition.of({ before: mark, after: mark }));
    if (!tr) return false;
    return this.dispatchMutation(tr);
  }

  /** Called in capture phase on the projection. Native text copy/cut in the
   * nested editor remains CodeMirror's responsibility. Selected grid events
   * must not bubble to the root's unrelated text selection. */
  clipboard(widget: HTMLElement, event: ClipboardEvent): void {
    if (event.defaultPrevented || !event.clipboardData ||
      this.interactionTable !== Number(widget.dataset.tableFrom) || this.interaction.kind === 'none') return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest('[data-table-engine-cells="true"]') !== widget) return;
    const editing = this.interaction.kind === 'editing';
    if (editing && (!this.nested?.dom.contains(target) || event.type !== 'paste')) return;
    const consume = () => { event.preventDefault(); event.stopPropagation(); };
    const from = this.interactionTable;
    const data = event.clipboardData;
    try {
      if (event.type === 'copy' || event.type === 'cut') {
        if (event.type === 'cut' && this.root.state.readOnly) { consume(); return; }
        const grid = selectedGrid(this.snapshot(from).model, this.interaction);
        if (!grid) return;
        consume();
        const written = writeGrid(data, grid, text => renderInlineMarkdown(text));
        traceClipboard('table.output', () => ({ operation: event.type, written, rows: grid.length, columns: grid[0]?.length ?? 0 }));
        if (!written) {
          // Never clear the selected source after a rejected primary
          // clipboard write. A platform can still silently omit a flavor.
          this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.()?.onSelectionBlocked?.();
          return;
        }
        if (event.type === 'cut' && !this.clearSelected()) {
          traceClipboard('table.reject', () => ({ reason: 'cut-admission' }));
          this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.()?.onSelectionBlocked?.();
        }
        return;
      }
      if (event.type !== 'paste') return;
      // A selected host or live cell owns the paste, even if the payload
      // is empty or unsupported; never fall back to root source insertion.
      consume();
      if (this.root.state.readOnly || (editing && this.nested?.state.readOnly)) {
        traceClipboard('table.reject', () => ({ reason: 'read-only' }));
        return;
      }
      this.cancelDrag();
      const clipboard = captureClipboard(data);
      const decision = chooseCellRepresentation(representationsFromSnapshot(clipboard), {
        editing, readOnly: this.root.state.readOnly,
      });
      const overBudget = decision.kind === 'empty' && decision.reason === 'resource-limit';
      // Admission owns the budget check. Never describe a rejected
      // oversized payload or emit a second file notice for that event.
      if (!overBudget) {
        traceClipboard('table.capture', () => ({ ...describeClipboard(clipboard), editing }));
        const files = clipboard.files;
        if (files.length) this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.()?.onSkipped?.(
          files.map(file => file.name || 'file'), 'target');
      }
      traceClipboard('table.decode', () => ({
        editing, decision: decision.kind, reason: decision.kind === 'empty' ? decision.reason : undefined,
        grid: decision.kind === 'grid' ? { rows: decision.grid.length, columns: decision.grid[0]?.length ?? 0 } : null,
      }));
      if (decision.kind === 'empty') {
        if (decision.reason === 'resource-limit' || decision.reason === 'unsupported-format' || decision.reason === 'invalid-grid') {
          reportClipboardRejection(this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.(), decision.reason);
        }
        return;
      }
      if (decision.kind === 'text') {
        if (editing && this.nested && this.active) this.nested.dispatch({
          // Decode raw cell source exactly once before the logical input
          // filter re-encodes it and the root transaction validates it.
          ...this.nested.state.replaceSelection(logicalCellText(projectCellEditingSource(decision.markdown).text)),
          userEvent: 'input.paste',
        });
        return;
      }
      const grid = decision.grid;
      const previous = this.interaction;
      const command = pasteSelectedCommand(this.snapshot(from).model, previous, grid);
      if (!command) {
        this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.()?.onSelectionBlocked?.();
        return;
      }
      const next = pastedGridInteraction(previous, command, decision.wholeTable);
      const effect = tableSelectionTransition.of({ before: bookmark(from, previous), after: bookmark(from, next) });
      const tr = createTableTransaction(this.root.state, from, command, parse, effect);
      // Host admission can refuse a valid plan. Keep the live editor
      // and selection until the root has actually accepted the change.
      if (!tr) {
        traceClipboard('table.reject', () => ({ reason: 'plan-admission' }));
        this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.()?.onSelectionBlocked?.();
        return;
      }
      if (!this.dispatchMutation(tr)) {
        traceClipboard('table.reject', () => ({ reason: 'host-admission' }));
        this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.()?.onSelectionBlocked?.();
        return;
      }
      this.close();
      this.select(from, next);
    } catch (error) {
      if (!(error instanceof TableEngineError) && !(error instanceof ClipboardResourceError)) throw error;
      consume();
      reportClipboardRejection(this.root.state.facet(tableEngineIntegration)[0]?.getPasteAssets?.(),
        error instanceof ClipboardResourceError ? 'resource-limit' : 'invalid-grid');
      // A rejected clipboard edit must not reach the root's normal paste.
    }
  }

  /** Root paste routing calls this only for its existing table-create
   * classification. Other root paste strategies remain unchanged. */
  pasteNewTable(grid: Grid, markdown?: string): boolean {
    try {
      const tr = createPastedTable(this.root.state, grid, parse, markdown);
      if (!tr) return false;
      if (!dispatchEditorTransaction(this.root, tr)) return false;
      this.cancelDrag();
      const mark = tr.effects.find(effect => effect.is(tableSelectionTransition));
      const after = mark?.is(tableSelectionTransition) ? mark.value.after : null;
      if (after && !inSemanticBlockMode(this.root.state)) this.select(after.tableFrom, after.interaction);
      return true;
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      // The router consumes the rejected paste; false reports refusal,
      // not permission to reinterpret it using a different writer.
      return false;
    }
  }

  private stepHistory(backwards: boolean): boolean {
    if ((backwards ? undoDepth : redoDepth)(this.root.state) === 0) return true;
    this.cancelDrag();
    // Do not focus the root before dispatch: history restoration chooses
    // the focus destination, including an ordinary root text position.
    this.close();
    (backwards ? undo : redo)(this.root);
    if (this.interaction.kind === 'none' && this.mayRestoreHistoryFocus()) focusEditorIfNeeded(this.root);
    return true;
  }

  /** A newer external focus acquisition must win over a replay bookmark.
   * Body/root are valid transient targets during widget reconciliation.
   * An old cell host can also remain focused after sync closes its logical
   * interaction. Check ownership by the live projection, not the discarded
   * selection bookmark. This does not widen native history key routing. */
  private mayRestoreHistoryFocus(): boolean {
    const active = this.root.root.activeElement;
    const widget = active instanceof Element
      ? active.closest('.cm-table-widget[data-table-engine-cells="true"]') : null;
    return active === this.root.contentDOM || active === this.root.dom.ownerDocument.body ||
      widget?.closest('.cm-editor') === this.root.dom;
  }

  /** Run after CM6 reconciles its block widgets, not during plugin update.
   * Creation and history store only intent; the current root source validates it. */
  restoreHistory(): void {
    const mark = this.pendingHistory;
    if (mark === undefined) return;
    this.pendingHistory = undefined;
    if (inSemanticBlockMode(this.root.state) || this.root.state.readOnly || this.root.composing ||
        this.pendingHistoryFocusRevision !== this.focusRevision || !this.mayRestoreHistoryFocus()) return;
    this.close();
    if (!mark) { focusEditorIfNeeded(this.root); return; }
    try {
      const snapshot = this.snapshot(mark.tableFrom);
      const shape = { rows: snapshot.model.rows.length + 1, cols: snapshot.model.header.length };
      if (!intersectsSemanticFold(this.root.state, snapshot.from, snapshot.to) &&
          mark.interaction.kind !== 'editing' &&
          clampInteraction(mark.interaction, shape).kind !== 'none' &&
          this.select(mark.tableFrom, mark.interaction, true)) {
        // select() establishes the same focus repair used by explicit cell selection.
        return;
      }
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
    }
    focusEditorIfNeeded(this.root);
  }

  selectedKey(tableFrom: number, cell: CellAddress, host: HTMLElement, event: KeyboardEvent): void {
    if (event.target !== host || event.isComposing || event.defaultPrevented ||
      this.interactionTable !== tableFrom || this.interaction.kind === 'none' || this.interaction.kind === 'editing') return;
    const consume = () => { this.cancelDrag(); event.preventDefault(); event.stopPropagation(); };
    try {
      if (event.key === 'Tab') { consume(); this.navigateTab(event.shiftKey); return; }
      if (event.key === 'Escape') { consume(); this.close(); host.blur(); return; }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        consume(); this.stepHistory(!event.shiftKey); return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        consume();
        if (this.root.state.field(semanticBlockMode, false) === undefined) {
          this.select(tableFrom, { kind: 'table', cell });
        } else {
          this.selectBlock(tableFrom);
        }
        return;
      }
      if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        consume(); this.navigateEnter(event.shiftKey); return;
      }
      if (event.key === 'F2') {
        consume(); this.activate(tableFrom, cell, host); return;
      }
      const directions: Record<string, Direction> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      const direction = directions[event.key];
      if (direction) {
        consume();
        const next = arrowInteraction(this.interaction, this.shape(tableFrom), direction, event.shiftKey);
        if (this.interaction.kind === 'cell' || this.interaction.kind === 'range') {
          if (this.select(tableFrom, next, true)) {
            const mark = this.historyFocus;
            const endpoint = focusCell(next);
            const target = endpoint && this.hostAt(tableFrom, endpoint);
            const revision = this.focusRevision;
            const source = this.root.state.doc;
            if (target && mark) revealSelectedCell(this.root, target, () => this.historyFocus === mark &&
              this.focusRevision === revision && this.root.state.doc === source && !this.root.state.readOnly,
              this.keyboardSelectionRevealKey);
          }
        } else this.select(tableFrom, next);
        return;
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        consume();
        this.clearSelected();
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && [...event.key].length === 1) {
        consume();
        // Match the validated prototype candidate: replace a single selected
        // cell, but do not silently replace a multi-cell range.
        if (this.interaction.kind !== 'cell') return;
        this.activate(tableFrom, cell, host);
        if (!this.nested || !this.active) return;
        const state = this.nested.state;
        const length = state.doc.length;
        // A selected cell is replaced, not wrapped. For the first WikiLink
        // bracket, run CM6's own pairing command against the proposed empty
        // cell and compose it into the same validated root edit. Never
        // publish a separate clear transaction or hand-roll a closer.
        if (event.key === '[') {
          const clear = state.update({ changes: { from: 0, to: length }, selection: { anchor: 0 } });
          const pair = insertBracket(clear.state, event.key);
          if (pair) {
            this.nested.dispatch({ changes: clear.changes.compose(pair.changes),
              selection: pair.newSelection, effects: pair.effects, userEvent: 'input.type' });
            return;
          }
        }
        this.nested.dispatch({ changes: { from: 0, to: length, insert: event.key },
          selection: { anchor: event.key.length }, userEvent: 'input.type' });
      }
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
    }
  }

  owns(host: Element): boolean { return !!this.nested && host.contains(this.nested.dom); }

  /** Root boundary navigation shares the same activation path as a click. */
  enterCell(tableFrom: number, cell: CellAddress, cursorAt: 'start' | 'end', entryDirection?: RevealDirection, handoff?: CaretHandoff): boolean {
    if (this.root.state.readOnly) return false;
    try {
      const host = this.hostAt(tableFrom, cell);
      if (!host) return false;
      this.activate(tableFrom, cell, host);
      if (!this.active || !this.nested) return false;
      // Boundary entry supplies explicit directional block intent. Other
      // cell transitions reveal only the child caret. Neither moves the
      // root's parked selection or requests a competing root scroll.
      const doc = this.nested.state.doc;
      const fallback = cursorAt === 'start' ? 0 : doc.length;
      // A vertical handoff lands on the first/last physical line, then
      // CM6 resolves the corresponding visual line and horizontal goal.
      // Non-arrow entry (Tab, Enter, explicit selection) is unchanged.
      const selection = handoff
        ? EditorSelection.create([landCaretHandoff(this.nested,
            doc.line(handoff.direction === 'up' || handoff.direction === 'left' ? doc.lines : 1),
            handoff, fallback)])
        : { anchor: fallback };
      this.nested.dispatch({ selection,
        effects: entryDirection ? blockEntryReveal.of(entryDirection) : undefined,
        scrollIntoView: true, userEvent: 'select.keyboard' });
      return true;
    } catch (error) {
      if (!(error instanceof TableEngineError)) throw error;
      return false;
    }
  }

  activate(tableFrom: number, cell: CellAddress, host: HTMLElement, event?: MouseEvent): void {
    if (this.root.state.readOnly) return;
    // Only the focused cell may own a completion popup. Prose completion
    // deliberately does not close on blur, so close it when ownership moves.
    if (completionStatus(this.root.state) !== null) closeCompletion(this.root);
    let snapshot = readTable(this.root.state.doc.toString(), tableFrom, parse);
    if (!snapshot.cells[cell.row]?.[cell.col]) {
      const tr = createTableTransaction(this.root.state, tableFrom, { kind: 'materialize' }, parse);
      if (!tr || !this.dispatchMutation(tr)) throw new TableEngineError('Table materialization was not accepted');
      snapshot = readTable(this.root.state.doc.toString(), tableFrom, parse);
      host = this.root.dom.querySelector<HTMLElement>(
        `.cm-table-widget[data-table-from="${tableFrom}"] [data-cell="${cell.row},${cell.col}"]`) ?? host;
    }
    this.clearRootTableInteraction(tableFrom);
    host = this.hostAt(tableFrom, cell) ?? host;
    this.close();
    const source = this.root.state.doc.toString();
    const range = editableCell(source, snapshot, cell);
    // Match the prototype: history never groups typing across two cell
    // activations, and no detached nested view can retain native state.
    this.root.dispatch({ annotations: isolateHistory.of('full') });
    this.active = { tableFrom, cell, from: range.from, to: range.to };
    this.interactionTable = tableFrom;
    this.interaction = { kind: 'editing', cell };
    this.paintSelection();
    const tokenMouseOptions = {
      shouldHandle: () => !this.forwardingCellPointer,
      onHandled: () => this.cancelDrag(),
    };
    const integration = this.root.state.facet(tableEngineIntegration)[0];
    const editing = projectCellEditingSource(range.text);
    const state = EditorState.create({
      doc: editing.text,
      selection: { anchor: editing.text.length },
      extensions: [
        // Every EditorView injects its own theme modules, including the
        // portaled completion popup. Use the same packaged CSP nonce and
        // cached selection theme as the root, without installing block UI.
        cspNonceExtension(),
        editorTheme(),
        nestedCaretReveal(this.root, () => this.hostAt(tableFrom, cell)?.closest('table') ?? null),
        // Each nested view owns its drawn layers. Like the root, a range
        // displays a highlight rather than a separate range-end caret.
        drawSelection({ drawRangeCursor: false }),
        EditorView.lineWrapping,
        // Internal caret owner, reached explicitly by the table controller.
        // Never a second application-level sequential stop.
        EditorView.contentAttributes.of({ tabindex: '-1' }),
        tableCellTransport(),
        // Same CM6 inline pair insertion and type-over as the main editor.
        // Block quote conversion is deliberately not a cell feature.
        closeBrackets(),
        // Same inline participants and WikiLink widget as the main editor.
        // No block styling or Markdown block keymap in a single cell.
        tableCellMarkdownLanguageExtension(),
        urlPasteChoiceField,
        urlPasteAnchorDecoration(() => integration?.getOnOpenUrlPasteMenu?.()),
        inlinePreviewExtensions(integration?.resolvers, false, 'table'),
        inlineTokenMouseExtensions(integration?.resolvers, 'table', tokenMouseOptions),
        formatShortcutsKeymap(),
        semanticCompletionExtensions({ ...integration, resolveTag: integration?.resolvers?.resolveTag }, 'table', [
          // The shared WikiLink pipe-accept command gets first refusal;
          // ordinary pipe typing still follows the mapped input route.
          // Own the physical pipe key before native contenteditable input.
          // Route it through the same nested transaction filter and root
          // preflight as ordinary text; never allow a default insertion after
          // a refused edit. IME input stays on CM6's composition path.
          Prec.highest(keymap.of([{
            key: '|',
            run: view => {
              if (view.composing) return false;
              view.dispatch({ ...view.state.replaceSelection('|'), userEvent: 'input.type' });
              return true;
            },
          }])),
          // Escape belongs to a visible completion popup, not to an
          // invisible pending query after ordinary cell typing. Cancel
          // that query and exit the cell in the same gesture. Register
          // before semanticCompletion: CM6's default completion keymap
          // also has Prec.highest; equal precedence follows extension order.
          Prec.highest(keymap.of([{
            key: 'Escape',
            run: view => {
              if (completionStatus(view.state) !== 'pending') return false;
              closeCompletion(view);
              return this.exitEdit();
            },
          }])),
        ]),
        // CM6 owns the external tooltip container, theme, positioning and
        // disposal. Preserve table overflow and the shared tooltipSpace.
        tooltips({ parent: this.root.dom.ownerDocument.body }),
        Prec.low(keymap.of([
          { key: 'Mod-z', run: () => this.stepHistory(true) },
          { key: 'Mod-Shift-z', run: () => this.stepHistory(false) },
          { key: 'Mod-y', run: () => this.stepHistory(false) },
          { key: 'Tab', run: () => this.navigateTab(false) },
          { key: 'Shift-Tab', run: () => this.navigateTab(true) },
          // CM6's completion keymap runs first. Its Enter command may
          // decline during the popup's interaction delay; don't navigate
          // away from the cell in that case.
          { key: 'Enter', run: view => completionStatus(view.state) === 'active' || this.navigateEnter(false) },
          { key: 'Shift-Enter', run: insertCellLineBreak },
          { key: 'Mod-a', run: view => this.selectCellScope(view, tableFrom, cell) },
          { key: 'Ctrl-a', run: view => this.selectCellScope(view, tableFrom, cell) },
          { key: 'Escape', run: () => this.exitEdit() },
          { key: 'ArrowLeft', run: () => this.navigateEditingArrow('left') },
          { key: 'ArrowRight', run: () => this.navigateEditingArrow('right') },
          { key: 'ArrowUp', run: () => this.navigateEditingArrow('up') },
          { key: 'ArrowDown', run: () => this.navigateEditingArrow('down') },
          ...closeBracketsKeymap,
          ...editorDefaultKeymap,
        ])),
      ],
    });
    host.replaceChildren();
    this.nested = new EditorView({ state, parent: host, dispatchTransactions: (transactions, view) => {
      if (view === this.nested) this.dispatch(transactions);
    } });
    focusEditorIfNeeded(this.nested);
    if (event) {
      // The original projection hit was already adjudicated. Forward
      // only caret placement, not a second link activation after reflow.
      this.forwardingCellPointer = true;
      try {
        this.nested.contentDOM.dispatchEvent(new MouseEvent('mousedown', {
          clientX: event.clientX, clientY: event.clientY, button: 0, detail: event.detail, bubbles: false,
          metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey,
        }));
      } finally { this.forwardingCellPointer = false; }
    }
  }

  private dispatch(transactions: readonly Transaction[]): void {
    if (!this.nested || !this.active) return;
    for (const tr of transactions) {
      if (!tr.docChanged) { this.nested.update([tr]); continue; }
      const active: ActiveCell | null = this.active;
      if (!active) return;
      const mark = bookmark(active.tableFrom, { kind: 'editing', cell: active.cell });
      try {
        // Keep the exact editable span chosen at activation as spaces are typed.
        const raw = this.root.state.sliceDoc(active.from, active.to);
        const mapped = mapCellEditingChanges(raw, tr.startState.doc.toString(), tr.changes);
        if (!mapped) continue;
        const rootTr = createCellTransaction(this.root.state, active.tableFrom, active.cell,
          raw, mapped.changes, parse, tr.annotation(Transaction.userEvent) ?? 'input.type',
          tableSelectionTransition.of({ before: mark, after: mark }),
          { from: active.from, to: active.to, text: raw });
        if (!rootTr) continue;
        this.forwarding = true;
        try { this.root.dispatch(rootTr); } finally { this.forwarding = false; }
        // The host's live canEdit gate may drop the root transaction at
        // dispatch (after state filters ran). The child must not get ahead
        // of the authoritative document, or run a completion side effect
        // on an insertion that never reached the root.
        if (this.root.state === rootTr.startState) return;
        if (this.active !== active || !this.nested) return;
        if (this.root.state.sliceDoc(active.from, active.to) !== mapped.nextRaw) {
          // A synchronous reconciliation superseded the proposed cell text.
          this.close();
          return;
        }
        this.nested.update([tr]);
      } catch (error) {
        if (!(error instanceof TableEngineError)) throw error;
        // Both views retain the last accepted revision.
      }
    }
  }

  sync(transactions: readonly Transaction[]): void {
    for (const tr of transactions) {
      const created = tr.docChanged && tr.isUserEvent('input') && !tr.isUserEvent('input.paste.table')
        ? tr.effects.find(effect => effect.is(tableSelectionTransition) &&
            effect.value.before === null && effect.value.after?.interaction.kind === 'table')
        : undefined;
      const replay = restoredSelectionTransition(tr);
      const mark = created?.is(tableSelectionTransition) ? created.value.after : replay?.after;
      const semanticReplay = isSemanticHistoryReplay(tr);
      if (semanticReplay || replay?.creation === 'semantic' || inSemanticBlockMode(tr.state)) {
        // Root history restores whole blocks, including when CM has
        // replayed only the native caret. The grid relinquishes ownership
        // before root restoration, and never attempts a fallback.
        this.pendingHistory = undefined;
        if (this.interactionTable !== null) this.close();
      } else if (mark !== undefined) {
        this.pendingHistory = mark;
        this.pendingHistoryFocusRevision = this.focusRevision;
      } else if (!isPassiveSelectionTransaction(tr)) this.pendingHistory = undefined;
      if (!tr.docChanged) continue;
      if (!this.forwarding) {
        const dragging = this.drag.inProgress;
        this.cancelDrag();
        if (dragging && this.interaction.kind === 'range') this.close();
      }
      if (!this.active) {
        if (this.interactionTable !== null && !this.forwarding) {
          // A revision outside this exact table does not invalidate its
          // cell addresses. A changed or removed table still closes.
          const oldFrom = this.interactionTable;
          const newFrom = tr.changes.mapPos(oldFrom, 1);
          try {
            const before = readTable(tr.startState.doc.toString(), oldFrom, parse);
            const after = readTable(tr.newDoc.toString(), newFrom, parse);
            if (before.source !== after.source) this.close();
            else {
              this.interactionTable = newFrom;
              this.historyFocus = bookmark(newFrom, this.interaction);
              if (this.historyFocus) this.repairSelectionFocus(this.historyFocus);
            }
          } catch (error) {
            if (!(error instanceof TableEngineError)) throw error;
            this.close();
          }
        }
        continue;
      }
      if (!this.forwarding) {
        let touched = false;
        tr.changes.iterChangedRanges((from, to) => {
          if (from <= this.active!.to && to >= this.active!.from) touched = true;
        });
        if (touched) { this.close(); continue; }
      }
      const append = this.quickAppendRebase;
      if (append && this.active === append.active && tr.startState === append.transaction.startState &&
          tr.newDoc.eq(append.transaction.newDoc)) {
        // The full table replacement cannot map an interior cell span
        // by ChangeDesc. Use the parser-validated address of the same
        // logical cell before projection reconciliation.
        this.active.from = append.from;
        this.active.to = append.to;
        continue;
      }
      this.active.from = tr.changes.mapPos(this.active.from, -1);
      this.active.to = tr.changes.mapPos(this.active.to, 1);
      this.active.tableFrom = tr.changes.mapPos(this.active.tableFrom, 1);
      this.interactionTable = this.active.tableFrom;
      if (!this.forwarding) {
        // A change outside the active text may still remove the table,
        // insert a preceding row/column or turn it into unsupported input.
        // Validate the mapped span against the same logical cell before
        // accepting further nested keystrokes.
        try {
          const snap = readTable(tr.newDoc.toString(), this.active.tableFrom, parse);
          const cell = snap.cells[this.active.cell.row]?.[this.active.cell.col];
          if (!cell || this.active.from < cell.rawFrom || this.active.to > cell.rawTo ||
              projectCellEditingSource(tr.newDoc.sliceString(this.active.from, this.active.to)).text !== this.nested?.state.doc.toString()) this.close();
        } catch (error) {
          if (!(error instanceof TableEngineError)) throw error;
          this.close();
        }
      }
    }
  }

  close(): void {
    const menu = this.handleMenu;
    this.handleMenu = null;
    menu?.notify(null);
    this.historyFocus = null;
    const nested = this.nested;
    const host = nested?.dom.parentElement;
    this.nested = null;
    this.active = null;
    nested?.destroy();
    this.interaction = noInteraction;
    this.interactionTable = null;
    this.paintSelection();
    if (host) {
      // The next projection paints current Markdown. Force an update when only focus changed.
      const root = host.closest<HTMLElement>('.cm-table-widget');
      const [row, col] = (host.dataset.cell ?? '').split(',').map(Number);
      try {
        const snapshot = readTable(this.root.state.doc.toString(), Number(root?.dataset.tableFrom), parse);
        paintInlineMarkdown(host, [snapshot.model.header, ...snapshot.model.rows][row!]![col!]!, this.root,
          this.root.state.facet(tableEngineIntegration)[0]?.resolvers);
      } catch { host.textContent = ''; }
    }
  }

  destroy(): void {
    this.handleMenu = null;
    this.cancelDrag();
    this.root.dom.ownerDocument.removeEventListener('mousedown', this.outsideClick, true);
    this.root.dom.ownerDocument.removeEventListener('keydown', this.historyKey, true);
    this.root.dom.ownerDocument.removeEventListener('beforeinput', this.nativeHistory, true);
    this.root.contentDOM.removeEventListener('focus', this.repairRootFocus);
    this.root.dom.ownerDocument.removeEventListener('focusin', this.noteFocusAcquisition, true);
    this.focusRevision++;
    this.historyFocus = null;
    this.nested?.destroy(); this.nested = null; this.active = null;
    this.interaction = noInteraction; this.interactionTable = null; this.pendingHistory = undefined;
  }
}

export const tableCellEditor = ViewPlugin.fromClass(class extends TableCellEditor {
  update(update: import('@codemirror/view').ViewUpdate) {
    this.sync(update.transactions);
    if (update.transactions.some(tr => tr.effects.some(effect => effect.is(refreshInlinePresentation)))) {
      this.nested?.dispatch({ effects: refreshInlinePresentation.of(null) });
    }
  }
});
