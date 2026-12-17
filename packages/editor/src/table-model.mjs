// Shared table structure and constructors. Native rendering and Core use the
// same nested PM/Y document; cell identities are independent of visual position.
export const tableNodeAttrs = {
  table: ['blockId', 'indent', 'parentId'],
  table_row: ['blockId'],
  table_cell: ['blockId', 'colspan', 'rowspan', 'colwidth'],
  table_text: ['blockId'],
};
export function tableContent(schema, nextId, rows, columns) {
  return Array.from({ length: rows }, () => schema.nodes.table_row.create(
    { blockId: nextId() },
    Array.from({ length: columns }, () => schema.nodes.table_cell.create(
      { blockId: nextId() },
      schema.nodes.table_text.create({ blockId: nextId() })
    ))
  ));
}
export function validateTable(node, seen, validateInline) {
  let columns;
  function visit(n, type) {
    if (!n || n.type !== type || !Array.isArray(n.content ?? []))
      throw Error('INVALID_TABLE');
    const fields = n.content === undefined ? ['type', 'attrs'] : ['type', 'attrs', 'content'];
    if (Object.keys(n).sort().join() !== fields.sort().join() ||
      !n.attrs || Object.keys(n.attrs).sort().join() !== tableNodeAttrs[type].slice().sort().join())
      throw Error('INVALID_TABLE_FIELDS');
    // Upstream geometry fields are required, but merged/resized cells remain
    // outside the current product contract on every admitted client path.
    if (type === 'table_cell' &&
      (n.attrs.colspan !== 1 || n.attrs.rowspan !== 1 || n.attrs.colwidth !== null))
      throw Error('UNSUPPORTED_TABLE_GEOMETRY');
    if (type !== 'table') {
      const id = n.attrs.blockId;
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || seen.has(id))
        throw Error('DUPLICATE_OR_INVALID_BLOCK_ID');
      seen.set(id, Infinity);
    }
    if (type === 'table_text') { validateInline(n.content ?? [], false); return; }
    if (!n.content?.length) throw Error('INVALID_TABLE');
    if (type === 'table_row') {
      columns ??= n.content.length;
      if (n.content.length !== columns) throw Error('NON_RECTANGULAR_TABLE');
    }
    const childType = { table: 'table_row', table_row: 'table_cell', table_cell: 'table_text' }[type];
    for (const child of n.content) visit(child, childType);
  }
  visit(node, 'table');
}
