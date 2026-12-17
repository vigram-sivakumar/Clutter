// Preflight only those table subtrees an inverse would remove. Edits in existing,
// retained cells do not block undo of an independent added row/column.
const types = new Set(['table', 'table_row', 'table_cell', 'table_text']);
function nodes(doc) {
  const map = new Map();
  doc.descendants((node) => {
    if (types.has(node.type.name)) map.set(node.attrs.blockId, node);
  });
  return map;
}
export function tableInverseGuards(before, after) {
  const old = nodes(before), guards = [];
  const beforeOrder = [], afterOrder = [];
  before.forEach((n) => beforeOrder.push(n.attrs.blockId));
  after.forEach((n) => afterOrder.push(n.attrs.blockId));
  const reordered = beforeOrder.filter((id) => afterOrder.includes(id)).join() !==
    afterOrder.filter((id) => beforeOrder.includes(id)).join();
  after.descendants((node) => {
    if (!types.has(node.type.name)) return;
    if (!old.has(node.attrs.blockId) || (reordered && node.type.name === 'table')) {
      guards.push({ id: node.attrs.blockId, value: node.toJSON() });
      return false;
    }
  });
  return guards;
}
export function tableInverseAllowed(doc, guards = []) {
  const current = nodes(doc);
  return guards.every(({ id, value }) => {
    const node = current.get(id);
    return !node || JSON.stringify(node.toJSON()) === JSON.stringify(value);
  });
}
