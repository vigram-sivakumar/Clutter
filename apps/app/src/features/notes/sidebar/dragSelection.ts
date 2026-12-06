import { draggedItems, type DragItem } from './dropTarget';

const keyOf = (item: DragItem) => `${item.kind}:${item.id}`;

/** A press on a selected item carries the selected identities, lead first. An unchecked item travels alone. */
export function dragGroupFor(single: DragItem, selected: readonly DragItem[]): DragItem {
  const key = keyOf(single);
  if (selected.length < 2 || !selected.some(item => keyOf(item) === key)) return single;
  return { ...single, items: [single, ...selected.filter(item => keyOf(item) !== key)] };
}

/** Select the actual rendered rows, scoped to the source surface (never a duplicate row in another view). */
export function dragElementsFor(payload: DragItem, root: ParentNode, selector: string): HTMLElement[] {
  const elements = new Map<string, HTMLElement>();
  for (const element of root.querySelectorAll<HTMLElement>(selector)) {
    elements.set(`${element.dataset.dragKind}:${element.dataset.dragId}`, element);
  }
  return draggedItems(payload).filter(item => keyOf(item) !== keyOf(payload))
    .map(item => elements.get(keyOf(item))).filter((element): element is HTMLElement => element !== undefined);
}

const TREE_ROWS = '[data-tree-selection-id][data-drag-id]';

/** Row identities and parents come from the same displayed tree the selection engine uses.
 * Drafts and editing rows have no selection marker. No hidden or duplicate Favorites rows can join.
 */
export function sidebarDragGroup(single: DragItem, source: HTMLElement, selectedIds: readonly string[]): DragItem {
  const scope = source.closest('[data-item-selection-scope]');
  if (!scope || !selectedIds.includes(keyOf(single))) return single;
  const selected = new Set(selectedIds);
  const items: DragItem[] = [];
  for (const row of scope.querySelectorAll<HTMLElement>(TREE_ROWS)) {
    const { treeSelectionId, dragKind, dragId, dragParent } = row.dataset;
    if (!treeSelectionId || !selected.has(treeSelectionId) || !dragId ||
        (dragKind !== 'folder' && dragKind !== 'note' && dragKind !== 'asset')) continue;
    items.push({ kind: dragKind, id: dragId, parentId: dragParent || null });
  }
  return dragGroupFor(single, items);
}

export function sidebarDragElements(payload: DragItem, source: HTMLElement): HTMLElement[] {
  const scope = source.closest('[data-item-selection-scope]');
  return scope ? dragElementsFor(payload, scope, TREE_ROWS) : [];
}
