import { findScrollContainer } from '../../../interaction/dragAutoScroll';

// Main's tree boundary resolver, limited to the current single-folder surface.
export const EDGE_BAND_RATIO = 0.25;
export function resolveDropRegion(rect, y, canContain) {
  const ratio = rect.height > 0 ? (y - rect.top) / rect.height : 0.5;
  if (!canContain) return ratio < 0.5 ? 'before' : 'after';
  return ratio < EDGE_BAND_RATIO ? 'before' : ratio > 1 - EDGE_BAND_RATIO ? 'after' : 'inside';
}
export function collectFolderDragRows(root) {
  return [...root.querySelectorAll('[data-drag-id]')].map(element => ({ element,
    id: element.dataset.dragId, parentId: element.dataset.dragParent || null,
    level: Number(element.style.getPropertyValue('--tree-level')) || 0,
    tailHidden: element.dataset.dragTailHidden === 'true' }));
}
function subtreeEnd(row) {
  let last = row.element, next = last.nextElementSibling;
  while (next?.classList.contains('entry') && Number(next.style.getPropertyValue('--tree-level')) > row.level) {
    last = next; next = next.nextElementSibling;
  }
  return last;
}
function neighbourAcross(row, edge) {
  let candidate = edge === 'after' ? subtreeEnd(row).nextElementSibling : row.element.previousElementSibling;
  if (edge === 'before') while (candidate?.classList.contains('entry') && Number(candidate.style.getPropertyValue('--tree-level')) > row.level)
    candidate = candidate.previousElementSibling;
  return !candidate?.classList.contains('entry') || Number(candidate.style.getPropertyValue('--tree-level')) < row.level ? null : candidate;
}
export function resolveFolderDropTarget({ pointer, source, rows, canMove }) {
  const contains = element => { const r = element.getBoundingClientRect();
    return pointer.x >= r.left && pointer.x <= r.right && pointer.y >= r.top && pointer.y < r.bottom; };
  const insert = (row, edge) => {
    if (row.id === source.id || (row.parentId !== source.parentId && !canMove(row.parentId)) || (edge === 'after' && row.tailHidden)) return null;
    if (neighbourAcross(row, edge)?.dataset.dragId === source.id) return null;
    const rect = row.element.getBoundingClientRect(), boundary = (edge === 'after' ? subtreeEnd(row) : row.element).getBoundingClientRect();
    const indent = parseFloat(getComputedStyle(row.element).paddingLeft) || 0;
    return { kind: 'insert', parentId: row.parentId, rowId: row.id, edge,
      line: { y: edge === 'before' ? rect.top : boundary.bottom, left: rect.left + indent, width: Math.max(0, rect.right - rect.left - indent) } };
  };
  const chooseAfter = candidates => {
    const valid = candidates.map(row => insert(row, 'after')).filter(Boolean);
    return valid.find(target => target.line.left <= pointer.x) ?? valid.at(-1) ?? null;
  };
  const endingFolders = (from, end) => {
    const result = []; let current = from;
    for (;;) {
      const parent = rows.find(row => row.id === current.parentId);
      if (!parent || subtreeEnd(parent) !== end) return result;
      result.push(parent); current = parent;
    }
  };
  const row = rows.find(row => contains(row.element));
  if (!row) {
    const last = rows.at(-1), container = last && findScrollContainer(last.element);
    if (last && container) {
      let end = last.element;
      while (end.nextElementSibling?.classList.contains('entry')) end = end.nextElementSibling;
      const area = container.getBoundingClientRect();
      if (pointer.y >= end.getBoundingClientRect().bottom && pointer.y <= area.bottom && pointer.x >= area.left && pointer.x <= area.right) {
        const ancestors = endingFolders(last, end);
        return insert(ancestors.at(-1) ?? last, 'after');
      }
    }
    const enders = rows.filter(folder => { const end = subtreeEnd(folder);
      return end !== folder.element && contains(end) && resolveDropRegion(end.getBoundingClientRect(), pointer.y, false) === 'after'; });
    if (!enders.length) return null;
    const end = subtreeEnd(enders[0]);
    return chooseAfter(enders.filter(folder => subtreeEnd(folder) === end).reverse());
  }
  if (row.id === source.id) {
    const end = subtreeEnd(row);
    return end !== row.element || resolveDropRegion(row.element.getBoundingClientRect(), pointer.y, false) !== 'after'
      ? null : chooseAfter(endingFolders(row, end));
  }
  const rect = row.element.getBoundingClientRect();
  const region = resolveDropRegion(rect, pointer.y, row.id !== source.parentId && canMove(row.id));
  if (region === 'inside') return { kind: 'inside', folderId: row.id, rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height } };
  if (region === 'before') return insert(row, 'before');
  return subtreeEnd(row) !== row.element ? null : chooseAfter([row, ...endingFolders(row, subtreeEnd(row))]);
}
