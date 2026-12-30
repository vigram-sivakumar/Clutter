import { tableNodeAttrs } from './table-model.mjs';
import { parseTaskState, initialInboxTaskState } from '../../core/src/contracts.ts';
import { validateFormat } from './formatting-spec.mjs';
import { PAGE_CODEC, pageRootPrefix } from '../../core/src/root-envelope.ts';
import { pageFields, pageCoverField } from '../../core/src/page-fields.ts';
import * as Y from 'yjs';
import {
  prosemirrorToYXmlFragment,
  yXmlFragmentToProseMirrorRootNode,
} from 'y-prosemirror';
import { noteSchema, taskSchema, parse } from './schema.mjs';
import {
  validatePage,
  validateProperties,
  setContent,
  setProperties,
} from './page-model.mjs';
import { createHash } from 'node:crypto';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const codec = PAGE_CODEC;
const prefix = (pageId, kind) => Buffer.from(pageRootPrefix(pageId, kind));
function validateXml(fragment, schema) {
  fragment.toArray().forEach((block, index) => {
    if (
      !(block instanceof Y.XmlElement) ||
      !(
        index === 0
          ? ['title']
          : ['paragraph', 'heading', 'quote', 'separator', 'list_item', 'task_block', 'image_block', 'table'].filter(
              (type) => schema.nodes[type]
            )
      ).includes(block.nodeName)
    )
      throw Error('UNSUPPORTED_CONTENT');
    const allowed =
      index === 0
        ? ['blockId']
        : block.nodeName === 'heading'
          ? ['blockId', 'indent', 'parentId', 'level']
          : block.nodeName === 'list_item'
            ? ['blockId', 'indent', 'parentId', 'listStyle']
            : block.nodeName === 'task_block'
              ? ['blockId', 'indent', 'parentId', 'taskId']
              : block.nodeName === 'image_block'
                ? ['blockId', 'indent', 'parentId', 'attachmentId', 'hash', 'name']
                : ['blockId', 'indent', 'parentId'];
    if (['paragraph', 'heading', 'quote', 'list_item'].includes(block.nodeName))
      allowed.push('background');
    if (['separator', 'task_block', 'image_block'].includes(block.nodeName) && block.length)
      throw Error('INVALID_ATOMIC_BLOCK');
    if (Object.keys(block.getAttributes()).some((k) => !allowed.includes(k)))
      throw Error('UNSUPPORTED_CONTENT');
    if (block.nodeName === 'table') {
      const check = (node, type) => {
        if (!(node instanceof Y.XmlElement) || node.nodeName !== type ||
          Object.keys(node.getAttributes()).some((k) => !tableNodeAttrs[type].includes(k)))
          throw Error('INVALID_TABLE_FIELDS');
        if (type === 'table_text') { checkInline(node, false); return; }
        const childType = { table: 'table_row', table_row: 'table_cell', table_cell: 'table_text' }[type];
        for (const child of node.toArray()) check(child, childType);
      };
      check(block, 'table');
    } else checkInline(block, index === 0);
  });
}
function checkInline(block, isTitle) {
    for (const child of block.toArray()) {
      if (child instanceof Y.XmlText) {
        for (const op of child.toDelta()) {
          if (typeof op.insert !== 'string') throw Error('UNSUPPORTED_CONTENT');
          for (const [type, attrs] of Object.entries(op.attributes ?? {}))
            validateFormat(type, attrs, isTitle);
        }
      } else {
        const attrs =
          child instanceof Y.XmlElement ? child.getAttributes() : {};
        const fields = {
          note_reference: ['label', 'pageId'],
          date: ['value'],
          hard_break: [],
        }[child.nodeName];
        if (
          !fields ||
          child.length ||
          Object.keys(attrs).sort().join() !== fields.join()
        )
          throw Error('UNSUPPORTED_CONTENT');
      }
    }
}
export function projection(d, kind) {
  if (!['notes', 'tasks'].includes(kind)) throw Error('UNSUPPORTED_PAGE_KIND');
  d.getMap('links');
  const record = d.getMap('page');
  const task = kind === 'tasks'
    ? record.has('task') ? parseTaskState(record.get('task')) : initialInboxTaskState()
    : undefined;
  if ([...d.share.keys()].sort().join() !== 'links,page')
    throw Error('UNSUPPORTED_PAGE_ROOT');
  const keys = ['content', 'properties'];
  if (record.has('cover')) {
    if (record.get('cover') === undefined) throw Error('INVALID_PAGE_RECORD');
    keys.push('cover');
  }
  if (kind === 'tasks' && record.has('task')) keys.push('task');
  if (
    [...record.keys()].sort().join() !== keys.sort().join() ||
    !(record.get('content') instanceof Y.XmlFragment) ||
    !(record.get('properties') instanceof Y.Map)
  )
    throw Error('INVALID_PAGE_RECORD');
  const schema = kind === 'notes' ? noteSchema : taskSchema;
  validateXml(record.get('content'), schema);
  const p = pageFields(d, (fragment) =>
    yXmlFragmentToProseMirrorRootNode(fragment, schema).toJSON()
  );
  validateProperties(p.properties);
  validatePage(kind, entityProjection(p, kind));
  const cover = pageCoverField(record.get('cover'), p.links);
  return { ...p, ...(task ? { task } : {}), ...(cover ? { cover } : {}) };
}
export const entityProjection = (p, _kind) => ({
  content: p.content,
  properties: p.properties,
});
export function fresh(kind, p) {
  validatePage(kind, p);
  const d = new Y.Doc(),
    record = d.getMap('page'),
    body = new Y.XmlFragment();
  record.set('content', body);
  record.set('properties', new Y.Map());
  d.getMap('links');
  prosemirrorToYXmlFragment(
    parse(kind === 'notes' ? noteSchema : taskSchema, p.content),
    body
  );
  setProperties(record, p.properties ?? {});
  return d;
}
export function encode(d, pageId, kind, metrics) {
  projection(d, kind);
  const bytes = Buffer.concat([
    prefix(pageId, kind),
    Buffer.from(Y.encodeStateAsUpdate(d)),
  ]);
  metrics?.encoded.push({ pageId, bytes: bytes.length });
  return { pageId, kind, hash: hash(bytes), bytes };
}
export function decode(row, metrics) {
  const bytes = Buffer.from(row.payload ?? row.bytes),
    p = prefix(row.page_id ?? row.pageId, row.kind);
  if (hash(bytes) !== (row.root_hash ?? row.hash))
    throw Error('BROKEN_PAGE_HASH');
  if (bytes.length > 1500000 || !bytes.subarray(0, p.length).equals(p))
    throw Error('UNSUPPORTED_PAGE_CODEC');
  metrics?.decoded.push({
    pageId: row.page_id ?? row.pageId,
    bytes: bytes.length,
  });
  const d = new Y.Doc();
  try {
    Y.applyUpdate(d, bytes.subarray(p.length));
    projection(d, row.kind);
    return d;
  } catch (e) {
    d.destroy();
    throw e;
  }
}
export function apply(d, kind, p) {
  const record = d.getMap('page');
  setContent(record, kind === 'notes' ? noteSchema : taskSchema, p.content, d);
  if (p.properties !== undefined) setProperties(record, p.properties);
}
