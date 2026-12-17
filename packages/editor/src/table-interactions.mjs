import { Plugin, NodeSelection, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { tableContent } from './table-model.mjs';
import { isBlockToggleModifier } from './body-selection.mjs';
import { CellSelection, deleteCellSelection } from 'prosemirror-tables';
export const tableAction = 'clutter-table-action';
export function tableCells(doc, tablePos) {
  const table = doc.nodeAt(tablePos), result = [];
  if (table?.type.name !== 'table') return result;
  table.forEach((row, rowOffset, r) => row.forEach((node, offset, c) =>
    result.push({ node, pos: tablePos + rowOffset + offset + 2, row: r, column: c })
  ));
  return result;
}
export function activeTableCell(state) {
  const { selection } = state;
  let cellPos;
  if (selection instanceof CellSelection) cellPos = selection.$headCell.pos;
  else if (selection instanceof NodeSelection && selection.node.type.name === 'table_cell')
    cellPos = selection.from;
  else for (let d = selection.$from.depth; d > 0; d--)
    if (selection.$from.node(d).type.name === 'table_cell') {
      cellPos = selection.$from.before(d); break;
    }
  if (cellPos === undefined) return null;
  const $cell = state.doc.resolve(cellPos), tablePos = $cell.before($cell.depth - 1);
  const cells = tableCells(state.doc, tablePos);
  return { ...cells.find((cell) => cell.pos === cellPos), cells, tablePos,
    selected: selection instanceof CellSelection ||
      (selection instanceof NodeSelection && selection.node.type.name === 'table_cell') };
}
const endOfCell = (cell) => cell.pos + cell.node.nodeSize - 2;
export function appendTableAxis(state, tablePos, axis, nextId) {
  const table = state.doc.nodeAt(tablePos);
  if (table?.type.name !== 'table' || !['row', 'column'].includes(axis)) return null;
  const tr = state.tr;
  if (axis === 'row') {
    const [row] = tableContent(state.schema, nextId, 1, table.firstChild.childCount);
    tr.insert(tablePos + table.nodeSize - 1, row);
  } else {
    const rows = [];
    table.forEach((row, offset) => rows.push({ row, pos: tablePos + 1 + offset }));
    for (const { row, pos } of rows.reverse()) {
      const [addition] = tableContent(state.schema, nextId, 1, 1);
      tr.insert(pos + row.nodeSize - 1, addition.firstChild);
    }
  }
  return tr.setMeta(tableAction, true);
}
export function tableBlockView(node, view, getPos, { nextId, canEdit }) {
  const document = view.dom.ownerDocument, dom = document.createElement('div'),
    table = document.createElement('table'), contentDOM = document.createElement('tbody');
  dom.className = 'table-block';
  table.append(contentDOM);
  dom.append(table);
  const buttons = [];
  for (const [axis, label] of [['row', 'Add row'], ['column', 'Add column']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '+';
    button.className = 'table-add-' + axis;
    button.setAttribute('aria-label', label);
    button.contentEditable = 'false';
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => {
      event.preventDefault();
      if (canEdit?.() === false) return;
      const pos = getPos();
      if (typeof pos !== 'number') return;
      const tr = appendTableAxis(view.state, pos, axis, nextId);
      if (tr) { view.dispatch(tr); view.focus(); }
    });
    dom.append(button);
    buttons.push(button);
  }
  const update = (next) => {
    if (next.type !== node.type) return false;
    node = next;
    dom.dataset.blockId = node.attrs.blockId;
    dom.dataset.indent = String(node.attrs.indent);
    dom.style.setProperty('--block-indent', String(node.attrs.indent));
    for (const button of buttons) button.disabled = canEdit?.() === false;
    return true;
  };
  update(node);
  return {
    dom, contentDOM, update,
    stopEvent: (event) => buttons.some((button) => button.contains(event.target)),
    ignoreMutation: (mutation) => mutation.type !== 'selection' &&
      !contentDOM.contains(mutation.target),
  };
}
export function tableInteractions({ canEdit }) {
  const selectionMode = (state) => !!activeTableCell(state)?.selected;
  return new Plugin({
    props: {
      handleClickOn(view, pos, node, nodePos, event) {
        if (canEdit?.() === false || node.type.name !== 'table_cell' ||
          event.button !== 0 || event.shiftKey || event.altKey ||
          !isBlockToggleModifier(event, view.dom.ownerDocument.defaultView.navigator.platform))
          return false;
        // The framework's modifier-click fallback selects an ancestor node.
        // Cell content is text-editing territory; keep that fallback from
        // selecting table_text (or climbing to a row/table on repeated clicks).
        const at = Math.max(nodePos + 2, Math.min(pos, nodePos + node.nodeSize - 2));
        view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at)))
          .setMeta('pointer', true).setMeta('addToHistory', false));
        view.focus();
        return true;
      },
      decorations(state) {
        const cell = activeTableCell(state);
        return cell ? DecorationSet.create(state.doc, [Decoration.node(
          cell.pos, cell.pos + cell.node.nodeSize,
          { class: cell.selected ? 'table-cell-active table-cell-selected' : 'table-cell-active' }
        )]) : null;
      },
      handleTripleClickOn(view, _pos, node, pos) {
        if (canEdit?.() === false || node.type.name !== 'table_cell') return false;
        view.dispatch(view.state.tr.setSelection(TextSelection.create(
          view.state.doc, pos + 2, pos + node.nodeSize - 2
        )).setMeta('addToHistory', false));
        view.focus();
        return true;
      },
      handleKeyDown(view, event) {
        if (canEdit?.() === false || event.isComposing || view.composing) return false;
        const cell = activeTableCell(view.state);
        if (!cell) return false;
        const choose = (next, selected = cell.selected) => {
          view.dispatch(view.state.tr.setSelection(selected
            ? CellSelection.create(view.state.doc, next.pos)
            : TextSelection.create(view.state.doc, endOfCell(next))
          ).setMeta('addToHistory', false).scrollIntoView());
          view.focus();
        };
        if (cell.selected && ['Delete', 'Backspace'].includes(event.key) && !event.altKey) {
          return deleteCellSelection(view.state, (tr) =>
            view.dispatch(tr.setMeta(tableAction, true)));
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
          view.dispatch(view.state.tr.setSelection(TextSelection.create(
            view.state.doc, cell.pos + 2, endOfCell(cell)
          )).setMeta('addToHistory', false));
          return true;
        }
        if (event.metaKey || event.ctrlKey || event.altKey) return false;
        if (event.key === 'Escape') {
          choose(cell, true); return true;
        }
        if (event.key === 'Tab') {
          const index = cell.cells.findIndex((entry) => entry.pos === cell.pos);
          const destination = cell.cells[index + (event.shiftKey ? -1 : 1)];
          if (destination) choose(destination);
          return true;
        }
        if (event.key === 'Enter') {
          if (cell.selected) { choose(cell, false); return true; }
          if (event.shiftKey) {
            view.dispatch(view.state.tr.replaceSelectionWith(
              view.state.schema.nodes.hard_break.create()
            ).scrollIntoView());
          } else {
            const next = cell.cells.find((entry) =>
              entry.row === cell.row + 1 && entry.column === cell.column);
            if (next) choose(next, false);
          }
          return true;
        }
        // Selection-mode text entry cannot replace the table/cell structure.
        return cell.selected;
      },
      handleTextInput: (view) => selectionMode(view.state),
      handlePaste: (view) => selectionMode(view.state),
      handleDrop: (view) => selectionMode(view.state),
      handleDOMEvents: {
        beforeinput(view, event) {
          if (!selectionMode(view.state)) return false;
          event.preventDefault(); return true;
        },
        cut(view, event) {
          if (!selectionMode(view.state)) return false;
          event.preventDefault(); return true;
        },
      },
    },
  });
}
