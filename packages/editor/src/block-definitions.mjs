import { tableContent } from './table-model.mjs';
// Shared insertion configuration. UI controls choose IDs; they do not own policy.
const textPolicy = Object.freeze({
  empty: 'convert',
  nonEmpty: 'convert',
  focus: 'inserted',
});
const objectPolicy = Object.freeze({
  empty: 'convert',
  nonEmpty: 'after',
  focus: 'selected',
});
const specs = [
  {
    id: 'paragraph',
    label: 'Paragraph',
    terms: ['paragraph', 'text', 'p'],
    nodeType: 'paragraph',
    attrs: {},
    insertion: textPolicy,
  },
  ...[1, 2, 3].map((level) => ({
    id: 'heading-' + level,
    label: 'Heading ' + level,
    terms: ['heading ' + level, 'heading' + level, 'h' + level],
    nodeType: 'heading',
    attrs: { level },
    insertion: textPolicy,
  })),
  {
    id: 'quote',
    label: 'Quote',
    terms: ['quote', 'blockquote'],
    nodeType: 'quote',
    attrs: {},
    insertion: textPolicy,
  },
  {
    id: 'ordered-list',
    label: 'Ordered list',
    terms: ['ordered list', 'numbered list', 'ol', 'list'],
    nodeType: 'list_item',
    attrs: { listStyle: 'ordered' },
    insertion: textPolicy,
  },
  {
    id: 'unordered-list',
    label: 'Unordered list',
    terms: ['unordered list', 'bullet list', 'ul', 'list'],
    nodeType: 'list_item',
    attrs: { listStyle: 'unordered' },
    insertion: textPolicy,
  },
  {
    id: 'task',
    label: 'Task',
    terms: ['task', 'todo', 'to do'],
    nodeType: 'task_block',
    makeAttrs: (nextId) => ({ taskId: nextId() }),
    attrs: {},
    insertion: objectPolicy,
  },
  {
    id: 'image',
    label: 'Image',
    terms: ['image', 'picture', 'photo'],
    nodeType: 'image_block',
    input: 'image',
    attrs: {},
    insertion: objectPolicy,
  },
  ...[2, 3, 4].map((size) => ({
    id: 'table-' + size, label: 'Table ' + size + '×' + size,
    terms: ['table', 'table ' + size, 'table' + size], nodeType: 'table',
    attrs: {}, makeContent: (schema, nextId) => tableContent(schema, nextId, size, size),
    insertion: { empty: 'convert', nonEmpty: 'after', focus: 'inside' },
  })),
  {
    id: 'separator',
    label: 'Separator',
    terms: ['separator', 'divider', 'line'],
    nodeType: 'separator',
    attrs: {},
    insertion: objectPolicy,
  },
];
/** Per-command workspace prop, e.g. {'heading-2': {focus:'retain'}}. */
export function createBlockDefinitions(insertionPolicies = {}) {
  if (
    !insertionPolicies ||
    typeof insertionPolicies !== 'object' ||
    Array.isArray(insertionPolicies)
  )
    throw Error('INVALID_INSERTION_POLICIES');
  const ids = new Set(specs.map((s) => s.id));
  if (Object.keys(insertionPolicies).some((id) => !ids.has(id)))
    throw Error('UNKNOWN_BLOCK_POLICY');
  return Object.freeze(
    specs.map((spec) => {
      const override = Object.hasOwn(insertionPolicies, spec.id)
        ? insertionPolicies[spec.id]
        : {};
      if (
        !override ||
        typeof override !== 'object' ||
        Array.isArray(override) ||
        Object.keys(override).some(
          (k) => !['empty', 'nonEmpty', 'focus'].includes(k)
        )
      )
        throw Error('INVALID_INSERTION_POLICY');
      const insertion = { ...spec.insertion, ...override };
      if (
        !['convert', 'before', 'after'].includes(insertion.empty) ||
        !['convert', 'before', 'after'].includes(insertion.nonEmpty) ||
        !['inserted', 'selected', 'inside', 'retain'].includes(insertion.focus)
      )
        throw Error('INVALID_INSERTION_POLICY');
      return Object.freeze({
        ...spec,
        terms: Object.freeze([...spec.terms]),
        attrs: Object.freeze({ ...spec.attrs }),
        insertion: Object.freeze(insertion),
      });
    })
  );
}
export const blockDefinitions = createBlockDefinitions();
