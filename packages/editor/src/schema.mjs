import { formatColors, colorValue } from './formatting-spec.mjs';
import { Schema } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';
// One document, one fragment, one history. Body hierarchy is explicit and independent
// of list nesting; free indented roots are valid. Inline semantics share one schema.
const identity = { blockId: { default: null } };
const libraryTables = tableNodes({
  tableGroup: 'block', cellContent: 'table_text+',
  cellAttributes: {
    blockId: {
      default: null,
      getFromDOM: (dom) => dom.getAttribute('data-block-id'),
      setDOMAttr: (value, attrs) => { attrs['data-block-id'] = value; },
    },
  },
});
const blockAttrs = {
  ...identity,
  indent: { default: 0 },
  parentId: { default: null },
};
const textAttrs = { ...blockAttrs, background: { default: null } };
const parsedBackground = (dom) =>
  formatColors.some((c) => c.id === dom.getAttribute('data-background'))
    ? dom.getAttribute('data-background')
    : null;
const bodyDOM = (node) => ({
  'data-block-id': node.attrs.blockId,
  'data-indent': node.attrs.indent,
  style:
    '--block-indent:' +
    node.attrs.indent +
    (node.attrs.background
      ? ';background-color:' + colorValue(node.attrs.background, 'background')
      : ''),
  ...(node.attrs.background
    ? { 'data-background': node.attrs.background }
    : {}),
});
// Presentation only: one native PM content hole shared by editable text blocks.
// The leading slot never becomes inline content or a second editable surface.
const textBlockDOM = (tag, node, attrs = {}, leading) => [
  tag,
  { ...bodyDOM(node), class: 'editor-block', ...attrs },
  ...(leading ? [leading] : []),
  ['span', { class: 'editor-block__content' },
    ['span', { class: 'editor-block__text' }, 0]],
];
const nodes = {
  doc: { content: 'title block+' },
  title: {
    content: 'inline*',
    marks: 'link',
    attrs: identity,
    toDOM: (node) => [
      'h1',
      { 'data-title': '', 'data-block-id': node.attrs.blockId },
      0,
    ],
    parseDOM: [
      {
        tag: 'h1[data-title]',
        getAttrs: (dom) => ({ blockId: dom.getAttribute('data-block-id') }),
      },
    ],
  },
  paragraph: {
    group: 'block',
    content: 'inline*',
    attrs: textAttrs,
    // Presentation-only content column/band: PM still owns inline children. No
    // wrapper node/attribute is added to the stored schema or history.
    toDOM: (node) => textBlockDOM('p', node),
    parseDOM: [
      {
        tag: 'p',
        getAttrs: (dom) => ({
          blockId: dom.getAttribute('data-block-id'),
          background: parsedBackground(dom),
        }),
      },
    ],
  },
  heading: {
    group: 'block',
    content: 'inline*',
    defining: true,
    attrs: { ...textAttrs, level: { default: 1 } },
    toDOM: (node) => textBlockDOM('h' + node.attrs.level, node),
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: 'h' + level + ':not([data-title])',
      getAttrs: (dom) => ({
        blockId: dom.getAttribute('data-block-id'),
        level,
        background: parsedBackground(dom),
      }),
    })),
  },
  quote: {
    group: 'block',
    content: 'inline*',
    defining: true,
    attrs: textAttrs,
    toDOM: (node) => textBlockDOM('blockquote', node, {
      class: 'editor-block quote-block',
    }, ['span', {
      class: 'editor-block__leading editor-block__quote-marker',
      contenteditable: 'false',
      'aria-hidden': 'true',
    }]),
    parseDOM: [{
      tag: 'blockquote',
      getAttrs: (dom) => ({
        blockId: dom.getAttribute('data-block-id'),
        background: parsedBackground(dom),
        indent: Number(dom.getAttribute('data-indent')) || 0,
      }),
    }],
  },
  separator: {
    group: 'block',
    atom: true,
    selectable: true,
    attrs: blockAttrs,
    toDOM: (node) => ['hr', { ...bodyDOM(node), class: 'editor-block divider-block' }],
    parseDOM: [
      {
        tag: 'hr',
        getAttrs: (dom) => ({
          blockId: dom.getAttribute('data-block-id'),
          indent: Number(dom.getAttribute('data-indent')) || 0,
        }),
      },
    ],
  },
  list_item: {
    group: 'block',
    content: 'inline*',
    defining: true,
    attrs: { ...textAttrs, listStyle: { default: 'unordered' } },
    toDOM: (node) => textBlockDOM('div', node, {
      'data-list-style': node.attrs.listStyle,
      'data-marker': node.attrs.listStyle === 'ordered' ? '1.' : '•',
      class: 'editor-block list-block',
    }, ['span', {
      class: 'editor-block__leading editor-block__marker',
      contenteditable: 'false',
      'aria-hidden': 'true',
    }]),
    parseDOM: [
      {
        tag: 'div[data-list-style]',
        getAttrs: (dom) => ({
          blockId: dom.getAttribute('data-block-id'),
          listStyle: dom.getAttribute('data-list-style'),
          background: parsedBackground(dom),
          indent: Number(dom.getAttribute('data-indent')) || 0,
        }),
      },
    ],
  },
  task_block: {
    group: 'block',
    atom: true,
    attrs: { ...blockAttrs, taskId: {} },
    toDOM: (node) => [
      'div',
      { ...bodyDOM(node), 'data-task-id': node.attrs.taskId },
      'Task',
    ],
  },
  image_block: {
    group: 'block',
    atom: true,
    selectable: true,
    attrs: { ...blockAttrs, attachmentId: {}, hash: {}, name: {} },
    toDOM: (node) => ['figure', { ...bodyDOM(node), class: 'editor-block image-block', 'data-image-id': node.attrs.attachmentId }, node.attrs.name],
  },
  table: {
    ...libraryTables.table,
    group: 'block', content: 'table_row+', isolating: true, attrs: blockAttrs,
    toDOM: (node) => ['table', bodyDOM(node), ['tbody', 0]],
    parseDOM: [{ tag: 'table', getAttrs: (dom) => ({
      blockId: dom.getAttribute('data-block-id'),
      indent: Number(dom.getAttribute('data-indent')) || 0, parentId: null,
    }) }],
  },
  table_row: {
    ...libraryTables.table_row,
    content: 'table_cell+', attrs: identity,
    toDOM: (node) => ['tr', { 'data-block-id': node.attrs.blockId }, 0],
    parseDOM: [{ tag: 'tr', getAttrs: (dom) => ({ blockId: dom.getAttribute('data-block-id') }) }],
  },
  table_cell: {
    ...libraryTables.table_cell,
  },
  table_text: {
    content: 'inline*', attrs: identity,
    toDOM: (node) => ['p', { 'data-cell-text': '', 'data-block-id': node.attrs.blockId }, 0],
    parseDOM: [{ tag: 'td p', getAttrs: (dom) => ({ blockId: dom.getAttribute('data-block-id') }) }],
  },
  hard_break: {
    inline: true,
    group: 'inline',
    selectable: false,
    marks: '',
    toDOM: () => ['br'],
    parseDOM: [{ tag: 'br' }],
    leafText: () => '\n',
  },
  text: { group: 'inline' },
  note_reference: {
    inline: true,
    group: 'inline',
    atom: true,
    marks: '',
    attrs: { pageId: {}, label: {} },
    toDOM: (node) => [
      'span',
      {
        'data-note-reference': node.attrs.pageId,
        'data-label': node.attrs.label,
        contenteditable: 'false',
      },
      '@' + node.attrs.label,
    ],
    parseDOM: [
      {
        tag: 'span[data-note-reference]',
        getAttrs: (dom) => ({
          pageId: dom.getAttribute('data-note-reference'),
          label: dom.getAttribute('data-label') ?? '',
        }),
      },
    ],
    leafText: (node) => '@' + node.attrs.label,
  },
  date: {
    inline: true,
    group: 'inline',
    atom: true,
    marks: '',
    attrs: { value: {} },
    toDOM: (node) => [
      'span',
      { 'data-date': node.attrs.value, contenteditable: 'false' },
      node.attrs.value,
    ],
    leafText: (node) => node.attrs.value,
    parseDOM: [
      {
        tag: 'span[data-date]',
        getAttrs: (dom) => ({ value: dom.getAttribute('data-date') }),
      },
    ],
  },
};
const marks = {
  bold: {
    toDOM: () => ['strong', 0],
    parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
  },
  italic: { toDOM: () => ['em', 0], parseDOM: [{ tag: 'em' }, { tag: 'i' }] },
  underline: { toDOM: () => ['u', 0], parseDOM: [{ tag: 'u' }] },
  strike: { toDOM: () => ['s', 0], parseDOM: [{ tag: 's' }, { tag: 'del' }] },
  ...Object.fromEntries(
    ['text_color', 'highlight'].map((type) => [
      type,
      {
        attrs: { preset: {} },
        toDOM: (mark) => [
          'span',
          {
            'data-format': type,
            'data-preset': mark.attrs.preset,
            style:
              (type === 'text_color' ? 'color:' : 'background-color:') +
              colorValue(
                mark.attrs.preset,
                type === 'text_color' ? 'text' : 'background'
              ),
          },
          0,
        ],
        parseDOM: formatColors.map((color) => ({
          tag:
            'span[data-format="' + type + '"][data-preset="' + color.id + '"]',
          getAttrs: () => ({ preset: color.id }),
        })),
      },
    ])
  ),
  link: {
    attrs: { href: {} },
    inclusive: false,
    toDOM: (mark) => [
      'a',
      { href: mark.attrs.href, rel: 'noopener noreferrer' },
      0,
    ],
    parseDOM: [
      {
        tag: 'a[href]',
        getAttrs: (dom) => ({ href: dom.getAttribute('href') }),
      },
    ],
  },
};
export const noteSchema = new Schema({ nodes, marks });
const { task_block: _taskBlock, ...taskNodes } = nodes;
export const taskSchema = new Schema({ nodes: taskNodes, marks });
export const paragraph = (blockId, text) => ({
  type: 'paragraph',
  attrs: { blockId, indent: 0, parentId: null },
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});
export const title = (blockId, text = '') => ({
  type: 'title',
  attrs: { blockId },
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});
export const document = (...content) => ({ type: 'doc', content });
export const pageContent = (titleText = '', bodyText = '', ids = {}) => ({
  format: 'clutter.page-json',
  schemaVersion: 2,
  value: document(
    title(ids.title ?? 'title', titleText),
    paragraph(ids.body ?? 'paragraph', bodyText)
  ),
});
export function parse(schema, json) {
  const doc = schema.nodeFromJSON(json);
  doc.check();
  return doc;
}
