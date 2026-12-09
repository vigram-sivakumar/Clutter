import { focusEditorIfNeeded } from '../editorFocus';
import { inSemanticBlockMode, semanticExitPosition, selectAtomicBlock, setSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { syntaxTree } from '@codemirror/language';
import { isStandaloneEmbed } from './embedBlockBoundaries';
import { exactMediaDeletionRanges, exactMediaSelectionMembers, isExactMediaSourceRange } from '../mediaPresentation/embedRemovalRange';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { embedCompletionPresentation } from '../image/imageUiState';
import { findEmbedAt } from './embedEngagement';
import { EditorSelection, Prec, StateEffect, StateField, type Extension } from '@codemirror/state';

import { EditorView, keymap, ViewPlugin, type Command, type KeyBinding } from '@codemirror/view';

import { embedInsertionSelection, selectInsertedEmbeds, type EmbedInsertionSelection } from './embedSelectionIntent';
export { selectInsertedEmbeds, type EmbedObjectRange } from './embedSelectionIntent';

type EmbedObjectSelection = EmbedInsertionSelection;

/** Direct legacy object selection, distinct from insertion provenance. */
export const embedObjectSelectionChanged = StateEffect.define<EmbedObjectSelection | null>();

export const embedObjectSelectionField = StateField.define<EmbedObjectSelection | null>({
  create: () => null,
  update(selection, transaction) {
    if (transaction.state.readOnly ||
        transaction.effects.some(effect => effect.is(setSemanticBlockMode) && effect.value)) return null;
    let next = transaction.docChanged || transaction.selection !== undefined ? null : selection;
    for (const effect of transaction.effects) {
      if (effect.is(embedObjectSelectionChanged) || effect.is(embedInsertionSelection)) next = effect.value;
      if (effect.is(embedCompletionPresentation) &&
          (transaction.isUserEvent('undo') || transaction.isUserEvent('redo'))) {
        next = null;
        if (effect.value.mode === 'selected') {
          const { from, to } = effect.value;
          const node = findEmbedAt(transaction.state, from);
          if (node?.from === from && node.to === to && isStandaloneEmbed(transaction.state, node)) {
            next = { from, to };
          }
        }
      }
    }
    if (!next) return null;
    // Only admission or a fold change can invalidate an unchanged exact
    // object. Document/selection changes already clear it above.
    const members = exactMediaSelectionMembers(transaction.state, next);
    return members && !members.some(member => intersectsSemanticFold(transaction.state, member.from, member.to))
      ? next : null;
  },
});

/** Select a rendered ![[...]] object without placing a caret in its hidden source. */
export function selectEmbedObject(view: EditorView, from: number, to: number, gesture?: MouseEvent): void {
  if (!isExactMediaSourceRange(view.state, { from, to })) return;
  if (selectAtomicBlock(view, from, to, gesture)) return;
  if (view.state.readOnly || intersectsSemanticFold(view.state, from, to)) return;
  // A genuinely noncanonical occurrence can still use exact-object
  // selection. Never retain an overlapping semantic document range.
  const active = inSemanticBlockMode(view.state);
  view.dispatch({
    ...(active || !view.state.selection.main.empty || view.state.selection.ranges.length !== 1
      ? { selection: EditorSelection.cursor(semanticExitPosition(view.state) ?? view.state.selection.main.head) } : {}),
    effects: active
      ? [setSemanticBlockMode.of(false), embedObjectSelectionChanged.of({ from, to })]
      : [embedObjectSelectionChanged.of({ from, to })],
  });
  focusEditorIfNeeded(view);
}

function findRenderedEmbed(view: EditorView, from: number): EmbedObjectSelection | null {
  let result: EmbedObjectSelection | null = null;
  syntaxTree(view.state).iterate({
    from,
    to: Math.min(view.state.doc.length, from + 1),
    enter(node) {
      if (node.name === 'Embed' && node.from === from) result = { from: node.from, to: node.to };
    },
  });
  if (!result) return null;
  const marker = Array.from(view.dom.querySelectorAll<HTMLElement>('[data-embed-from]')).find(
    (element) =>
      element.closest('.cm-editor') === view.dom && Number(element.dataset.embedFrom) === from
  );
  return marker ? result : null;
}

function findRenderedEmbedOnLine(view: EditorView, lineNumber: number): EmbedObjectSelection | null {
  if (lineNumber < 1 || lineNumber > view.state.doc.lines) return null;
  const line = view.state.doc.line(lineNumber);
  let candidate: EmbedObjectSelection | null = null;
  syntaxTree(view.state).iterate({
    from: line.from,
    to: Math.min(view.state.doc.length, line.to + 1),
    enter(node) {
      if (node.name === 'Embed' && node.from >= line.from && node.from <= line.to) {
        candidate = findRenderedEmbed(view, node.from);
      }
    },
  });
  return candidate;
}

function selectEmbedAtDeletionBoundary(direction: 'backspace' | 'delete'): Command {
  return (view) => {
    if (view.state.readOnly || !view.state.selection.main.empty) return false;
    const position = view.state.selection.main.head;
    const line = view.state.doc.lineAt(position);
    let adjacent: EmbedObjectSelection | null = null;

    if (direction === 'backspace') {
      if (position !== line.from || line.number <= 1) return false;
      const previousLine = view.state.doc.line(line.number - 1);
      adjacent = findRenderedEmbedOnLine(view, previousLine.number);
      if (!adjacent || !isStandaloneEmbed(view.state, adjacent)) return false;
    } else {
      if (position !== line.to || line.number >= view.state.doc.lines) return false;
      const nextLine = view.state.doc.line(line.number + 1);
      adjacent = findRenderedEmbedOnLine(view, nextLine.number);
      if (!adjacent || !isStandaloneEmbed(view.state, adjacent)) return false;
    }

    // Removing a blank line is not merging two non-empty source lines.
    // Consume the separator and any horizontal whitespace in that line,
    // then select (never delete) the neighbouring embed in the same edit. Keep the
    // ordinary text/table commands as the owner of all other blank lines.
    if (/^[ \t]*$/.test(line.text)) {
      const from = direction === 'backspace' ? view.state.doc.line(line.number - 1).to : line.from;
      const to = direction === 'backspace' ? line.to : view.state.doc.line(line.number + 1).from;
      const changes = view.state.changes({ from, to });
      const selected = {
        from: changes.mapPos(adjacent.from, 1),
        to: changes.mapPos(adjacent.to, -1),
      };
      // The selection effect uses post-change coordinates, just like
      // autocomplete/import. A document change otherwise clears selection.
      view.dispatch({
        changes,
        selection: EditorSelection.cursor(from),
        effects: selectInsertedEmbeds([selected]),
        scrollIntoView: true,
        userEvent: direction === 'backspace' ? 'delete.backward' : 'delete.forward',
      });
      focusEditorIfNeeded(view);
      return true;
    }

    selectEmbedObject(view, adjacent.from, adjacent.to);
    return true;
  };
}

function adjacentEditablePosition(view: EditorView, selection: EmbedObjectSelection, direction: 'before' | 'after'): number {
  const { doc } = view.state;
  if (direction === 'before') {
    const start = doc.lineAt(selection.from).from;
    return start > 0 ? start - 1 : start;
  }
  const end = doc.lineAt(selection.to).to;
  return end < doc.length ? end + 1 : end;
}

export function embedObjectSelectionKeymap(): Extension {
  const moveOutOfSelection = (direction: 'before' | 'after'): Command => (view) => {
    const selected = view.state.field(embedObjectSelectionField, false) ?? null;
    if (!selected) return false;
    const start = view.state.doc.lineAt(selected.from).from;
    const end = view.state.doc.lineAt(selected.to).to;
    if (direction === 'before' && start === 0) return true;
    if (direction === 'after' && end === view.state.doc.length) {
      view.dispatch({
        changes: { from: end, insert: '\n' },
        selection: EditorSelection.cursor(end + 1),
        scrollIntoView: true,
      });
      focusEditorIfNeeded(view);
      return true;
    }
    const position = adjacentEditablePosition(view, selected, direction);
    view.dispatch({
      effects: embedObjectSelectionChanged.of(null),
      selection: EditorSelection.cursor(position),
      scrollIntoView: true,
    });
    return true;
  };

  const createLineBelowSelectedEmbed: Command = (view) => {
    const selected = view.state.field(embedObjectSelectionField, false) ?? null;
    if (!selected || view.state.readOnly) return false;

    // Enter always creates a fresh editable line directly below the embed.
    // If another line already follows, preserve it and insert a blank line
    // between the embed and that content.
    const end = view.state.doc.lineAt(selected.to).to;
    view.dispatch({
      changes: { from: end, insert: '\n' },
      effects: embedObjectSelectionChanged.of(null),
      selection: EditorSelection.cursor(end + 1),
      scrollIntoView: true,
      userEvent: 'input',
    });
    focusEditorIfNeeded(view);
    return true;
  };

  const removeSelectedEmbed: Command = (view) => {
    const selected = view.state.field(embedObjectSelectionField, false) ?? null;
    if (!selected || view.state.readOnly) return false;
    // Consume an invalid object command rather than falling through to
    // native deletion. The shared planner validates exact provenance.
    const ranges = exactMediaDeletionRanges(view.state, selected);
    if (!ranges) return true;
    view.dispatch({
      changes: ranges.map(({ from, to }) => ({ from, to, insert: '' })),
      selection: EditorSelection.cursor(selected.from),
      scrollIntoView: true,
    });
    focusEditorIfNeeded(view);
    return true;
  };

  const deleteOrSelectEmbed = (direction: 'backspace' | 'delete'): Command => (view) => {
    if (view.state.field(embedObjectSelectionField, false)) return removeSelectedEmbed(view);
    return selectEmbedAtDeletionBoundary(direction)(view);
  };

  const ignoreShiftEnterOnSelectedEmbed: Command = (view) => {
    return view.state.field(embedObjectSelectionField, false) !== null;
  };

  const selectAdjacentEmbed = (direction: 'left' | 'right'): Command => (view) => {
    if (view.state.readOnly) return false;
    const selected = view.state.field(embedObjectSelectionField, false) ?? null;
    if (selected) return moveOutOfSelection(direction === 'left' ? 'before' : 'after')(view);

    const position = view.state.selection.main.head;
    if (!view.state.selection.main.empty) return false;
    const { doc } = view.state;
    const crossesLineBoundary =
      direction === 'right'
        ? position < doc.length && doc.sliceString(position, position + 1) === '\n'
        : position > 0 && doc.sliceString(position - 1, position) === '\n';
    const candidates: EmbedObjectSelection[] = [];
    syntaxTree(view.state).iterate({
      from: Math.max(0, position - 1),
      to: Math.min(doc.length, position + 2),
      enter(node) {
        if (node.name !== 'Embed') return;
        const atBoundary =
          direction === 'right'
            ? node.from === position || (crossesLineBoundary && node.from === position + 1)
            : node.to === position || (crossesLineBoundary && node.to === position - 1);
        if (atBoundary && findRenderedEmbed(view, node.from)) {
          candidates.push({ from: node.from, to: node.to });
        }
      },
    });
    if (!candidates[0]) return false;
    selectEmbedObject(view, candidates[0].from, candidates[0].to);
    return true;
  };

  // Vertical navigation is based on document lines, not a guessed screen
  // coordinate. A rendered embed occupies its source line as one block.
  const selectVerticallyAdjacentEmbed = (direction: 'up' | 'down'): Command => (view) => {
    if (view.state.readOnly) return false;
    const selected = view.state.field(embedObjectSelectionField, false) ?? null;
    const currentLineNumber = selected
      ? view.state.doc.lineAt(direction === 'down' ? selected.to : selected.from).number
      : view.state.doc.lineAt(view.state.selection.main.head).number;
    if (!selected && !view.state.selection.main.empty) return false;

    const targetLineNumber = currentLineNumber + (direction === 'down' ? 1 : -1);
    const adjacentEmbed = findRenderedEmbedOnLine(view, targetLineNumber);
    if (adjacentEmbed) {
      selectEmbedObject(view, adjacentEmbed.from, adjacentEmbed.to);
      return true;
    }
    if (selected) return moveOutOfSelection(direction === 'up' ? 'before' : 'after')(view);
    return false;
  };

  const clearSelection: Command = (view) => {
    const selected = view.state.field(embedObjectSelectionField, false) ?? null;
    if (!selected) return false;
    view.dispatch({ effects: embedObjectSelectionChanged.of(null) });
    return true;
  };

  const bindings: readonly KeyBinding[] = [
    { key: 'Backspace', run: deleteOrSelectEmbed('backspace') },
    { key: 'Delete', run: deleteOrSelectEmbed('delete') },
    { key: 'ArrowLeft', run: selectAdjacentEmbed('left') },
    { key: 'ArrowRight', run: selectAdjacentEmbed('right') },
    { key: 'ArrowUp', run: selectVerticallyAdjacentEmbed('up') },
    { key: 'ArrowDown', run: selectVerticallyAdjacentEmbed('down') },
    { key: 'Shift-Enter', run: ignoreShiftEnterOnSelectedEmbed },
    { key: 'Enter', run: createLineBelowSelectedEmbed },
    { key: 'Escape', run: clearSelection },
  ];

  const lifecycle = ViewPlugin.fromClass(
    class {
      // Any new pointer interaction ends the previous object selection.
      // If the click lands on another embed, that widget's click handler
      // selects it again after this capture-phase clear.
      private readonly onPointerDown = (event: PointerEvent) => {
        // Layout separators are inert on click. A successful root sweep
        // clears legacy object intent through the semantic-mode effect.
        const target = event.target;
        if (target instanceof Element && target.closest('.cm-block-separator') &&
            target.closest('.cm-editor') === this.view.dom) return;
        this.clear();
      };

      private readonly onFocusOut = (event: FocusEvent) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !this.view.dom.contains(nextTarget)) this.clear();
      };

      private readonly onWindowBlur = () => this.clear();

      constructor(private readonly view: EditorView) {
        view.dom.ownerDocument.addEventListener('pointerdown', this.onPointerDown, true);
        view.dom.addEventListener('focusout', this.onFocusOut);
        view.dom.ownerDocument.defaultView?.addEventListener('blur', this.onWindowBlur);
      }

      private clear(): void {
        if (!this.view.state.field(embedObjectSelectionField, false)) return;
        this.view.dispatch({ effects: embedObjectSelectionChanged.of(null) });
      }

      destroy(): void {
        this.view.dom.ownerDocument.removeEventListener('pointerdown', this.onPointerDown, true);
        this.view.dom.removeEventListener('focusout', this.onFocusOut);
        this.view.dom.ownerDocument.defaultView?.removeEventListener('blur', this.onWindowBlur);
      }
    }
  );

  const selectionTheme = EditorView.theme({
    // Hide the entire cursor layer, not only the caret element. CM6 can
    // keep the cursor layer's line-box visible at the end of a block widget,
    // which looks like a caret wrapped underneath the embed even when the
    // inner cursor itself is hidden.
    '&.cm-embed-object-selection-active .cm-cursorLayer': {
      visibility: 'hidden !important',
    },
  });

  // One post-update paint owner for the fallback. CM6 has reconciled
  // widgets before update listeners run, so no separate measurement or
  // per-command DOM synchronisation is needed. Only scan when the old or
  // new state actually owns an exact-object selection.
  const paint = EditorView.updateListener.of(update => {
    const before = update.startState.field(embedObjectSelectionField, false);
    const after = update.state.field(embedObjectSelectionField, false);
    if (before || after) syncEmbedObjectSelection(update.view);
  });

  return Prec.highest([selectionTheme, keymap.of(bindings), lifecycle, paint]);
}

/** Apply the active state to the already-rendered widget DOM. */
export function syncEmbedObjectSelection(view: EditorView): void {
  const selected = view.state.field(embedObjectSelectionField, false) ?? null;
  // Keep CodeMirror focused for keyboard navigation, but never show its
  // text caret while focus is represented by a selected embed object.
  view.dom.classList.toggle('cm-embed-object-selection-active', selected !== null);
  for (const widget of view.dom.querySelectorAll<HTMLElement>('[data-embed-from]')) {
    if (widget.closest('.cm-editor') !== view.dom) continue;
    widget.classList.toggle(
      'cm-embed-object-selected',
      selected !== null && (selected.members ?? [selected]).some((member) => Number(widget.dataset.embedFrom) === member.from)
    );
  }
}
