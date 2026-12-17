import { BodyBlockSelection, BodySelectionShield } from './body-selection.mjs';
import { CellSelection } from 'prosemirror-tables';
import {
  AllSelection,
  NodeSelection,
  Selection,
  TextSelection,
} from 'prosemirror-state';

// Choose a body destination after removing an object, never the title. Shared by
// local deletion and a selected object disappearing through another context.
export function bodySelectionNear(doc, at) {
  const titleEnd = doc.firstChild.nodeSize;
  at = Math.max(titleEnd, Math.min(at, doc.content.size));
  const $at = doc.resolve(at),
    previous = at > titleEnd ? $at.nodeBefore : null,
    next = $at.nodeAfter;
  if (previous?.isTextblock) return TextSelection.create(doc, at - 1);
  if (next?.isTextblock) return TextSelection.create(doc, at + 1);
  if (previous && NodeSelection.isSelectable(previous))
    return NodeSelection.create(doc, at - previous.nodeSize);
  if (next && NodeSelection.isSelectable(next))
    return NodeSelection.create(doc, at);
  return Selection.near($at);
}

// y-prosemirror's relative NodeSelection restore does not guard a deleted target
// at doc-end. Use public Y transaction events and PM selection APIs, with no fork
// or mutation of binding internals. Protection is scoped to document-changing
// replica operations: selection/focus-only updates never get an AllSelection roundtrip.
// The temporary AllSelection is selection-only,
// synchronous, not history and never persisted. Restore by canonical block ID.
export function createViewSelectionGuard(doc, views) {
  let changing = 0,
    internalSelection = false;
  const pending = new Map();
  const before = () => {
    if (!changing || internalSelection) return;
    internalSelection = true;
    try {
      for (const view of views) {
        const selection = view.state.selection;
        if (selection instanceof BodyBlockSelection) {
          pending.set(view, { ids: selection.ids });
          view.dispatch(
            view.state.tr.setSelection(
              new BodySelectionShield(view.state.doc, selection.ids)
            )
          );
          continue;
        }
        if (selection instanceof CellSelection) {
          // y-prosemirror restores unknown selection types as text. Preserve
          // the upstream range by existing cell identities around its restore.
          pending.set(view, {
            cells: [selection.$anchorCell.nodeAfter.attrs.blockId,
              selection.$headCell.nodeAfter.attrs.blockId],
            pos: selection.from,
          });
          view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
          continue;
        }
        if (!(selection instanceof NodeSelection)) continue;
        pending.set(view, {
          id: selection.node.attrs.blockId,
          pos: selection.from,
        });
        view.dispatch(
          view.state.tr.setSelection(new AllSelection(view.state.doc))
        );
      }
    } finally {
      internalSelection = false;
    }
  };
  const after = () => {
    if (internalSelection) return;
    const savedSelections = [...pending];
    pending.clear();
    internalSelection = true;
    try {
      for (const [view, saved] of savedSelections) {
        if (!views.has(view)) continue;
        if (saved.ids) {
          view.dispatch(
            view.state.tr.setSelection(
              new BodyBlockSelection(view.state.doc, saved.ids)
            )
          );
          continue;
        }
        if (saved.cells) {
          const positions = new Map();
          view.state.doc.descendants((node, pos) => {
            if (node.type.spec.tableRole === 'cell' && saved.cells.includes(node.attrs.blockId))
              positions.set(node.attrs.blockId, pos);
          });
          const [anchor, head] = saved.cells.map((id) => positions.get(id));
          const sameTable = anchor !== undefined && head !== undefined &&
            view.state.doc.resolve(anchor).node(-1) === view.state.doc.resolve(head).node(-1);
          view.dispatch(view.state.tr.setSelection(sameTable
            ? CellSelection.create(view.state.doc, anchor, head)
            : bodySelectionNear(view.state.doc, saved.pos)));
          continue;
        }
        let pos;
        view.state.doc.descendants((node, start) => {
          if (
            node.attrs.blockId === saved.id &&
            NodeSelection.isSelectable(node)
          )
            pos = start;
        });
        const selection =
          pos === undefined
            ? bodySelectionNear(view.state.doc, saved.pos)
            : NodeSelection.create(view.state.doc, pos);
        view.dispatch(view.state.tr.setSelection(selection));
      }
    } finally {
      internalSelection = false;
    }
  };
  doc.on('beforeAllTransactions', before);
  doc.on('afterAllTransactions', after);
  return {
    preservePresentation(view, tr) {
      const saved = pending.get(view);
      if (
        saved?.ids &&
        !(tr.selection instanceof BodyBlockSelection) &&
        !(tr.selection instanceof BodySelectionShield)
      )
        tr.setSelection(new BodySelectionShield(tr.doc, saved.ids));
    },
    run(action) {
      changing++;
      try {
        return action();
      } finally {
        changing--;
      }
    },
    destroy() {
      doc.off('beforeAllTransactions', before);
      doc.off('afterAllTransactions', after);
      pending.clear();
    },
  };
}
