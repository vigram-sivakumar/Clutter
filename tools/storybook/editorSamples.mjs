// Synthetic document inputs, not rendered copies of editor blocks or accepted Space data.
import { pageContent } from '@clutter/editor/browser';
import { initialInboxTaskState } from '@clutter/core';
import { sampleWide, brokenImage } from './sampleMedia.mjs';

const paragraph = (text, attrs = {}, content) => ({
  type: 'paragraph',
  attrs: { blockId: 'preview-paragraph', indent: 0, parentId: null, ...attrs },
  ...(content ? { content } : text ? { content: [{ type: 'text', text }] } : {}),
});
const sample = (blocks, blockId = 'preview-paragraph') => ({
  blockId,
  content: { ...pageContent().value, content: [pageContent().value.content[0], ...blocks] },
});

export const paragraphSamples = Object.freeze({
  filled: sample([paragraph('Plan the orchard.')]),
  empty: sample([paragraph('')]),
  wrapped: sample([paragraph('Plan the orchard with enough room for apples, pears and plums. Leave a clear path between the trees so the same paragraph wraps naturally as the available width changes.')]),
  multiline: sample([paragraph('', {}, [
    { type: 'text', text: 'Plan the orchard.' },
    { type: 'hard_break' },
    { type: 'text', text: 'Leave a clear path between the trees.' },
  ])]),
  formatted: sample([paragraph('', {}, [
    { type: 'text', text: 'Apples', marks: [{ type: 'bold' }] },
    { type: 'text', text: ', ' },
    { type: 'text', text: 'pears', marks: [{ type: 'italic' }] },
    { type: 'text', text: ' and ' },
    { type: 'text', text: 'plums', marks: [{ type: 'link', attrs: { href: 'https://example.com/fruit' } }] },
    { type: 'text', text: '.' },
  ])]),
  indented: sample([
    paragraph('Orchard plan', { blockId: 'preview-parent' }),
    paragraph('Plan the orchard.', { indent: 1, parentId: 'preview-parent' }),
  ]),
  siblings: sample([
    paragraph('Plan the orchard.'),
    paragraph('Choose the fruit trees.', { blockId: 'preview-next' }),
  ]),
});

const textBlock = (type, blockId, text, attrs = {}) => ({
  type,
  attrs: { blockId, indent: 0, parentId: null, ...attrs },
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

export const headingSamples = Object.freeze(Object.fromEntries(
  [1, 2, 3].map(level => {
    const variants = {
      filled: 'Plan the orchard',
      empty: '',
      wrapped: 'Plan an orchard with apples, pears and plums and leave room for the trees to grow',
    };
    const samples = Object.fromEntries(Object.entries(variants).map(([variant, text]) => [variant, {
      ...sample([textBlock('heading', 'preview-heading', text, { level })], 'preview-heading'),
      editorLabel: 'Heading editor',
    }]));
    return [level, Object.freeze(samples)];
  })
));

export const headingSpacingSample = Object.freeze({
  ...sample([
    textBlock('heading', 'preview-heading-1', 'Plan the orchard', { level: 1 }),
    textBlock('heading', 'preview-heading-2', 'Choose the trees', { level: 2 }),
    textBlock('heading', 'preview-heading-3', 'Harvest and storage', { level: 3 }),
    paragraph('Keep the apples in the cool pantry.'),
  ], 'preview-heading-1'),
  editorLabel: 'Heading spacing editor',
});

const quote = (text, attrs = {}) => textBlock('quote', 'preview-quote', text, attrs);
const quoteSample = (blocks) => ({ ...sample(blocks, 'preview-quote'), editorLabel: 'Quote editor' });
export const quoteSamples = Object.freeze({
  filled: quoteSample([quote('Leave room for the trees to grow.')]),
  empty: quoteSample([quote('')]),
  wrapped: quoteSample([quote('An orchard grows well when every tree has enough sunlight, water and space. Leave a clear path for gathering apples, pears and plums.')]),
  multiline: quoteSample([{
    ...quote(''),
    content: [
      { type: 'text', text: 'Leave room for the trees to grow.' },
      { type: 'hard_break' },
      { type: 'text', text: 'Keep a clear path between them.' },
    ],
  }]),
  siblings: quoteSample([
    quote('Choose the fruit trees.', { blockId: 'preview-quote-before' }),
    quote('Leave room for the trees to grow.'),
  ]),
  indented: quoteSample([
    paragraph('Orchard plan', { blockId: 'preview-parent' }),
    quote('Leave room for the trees to grow.', { indent: 1, parentId: 'preview-parent' }),
  ]),
});

const divider = (attrs = {}) => ({
  type: 'separator',
  attrs: { blockId: 'preview-divider', indent: 0, parentId: null, ...attrs },
});
const dividerSample = (blocks) => ({ ...sample(blocks, 'preview-divider'), editorLabel: 'Divider editor' });
export const dividerSamples = Object.freeze({
  standalone: dividerSample([divider()]),
  between: dividerSample([
    paragraph('Plan the orchard.', { blockId: 'preview-before' }),
    divider(),
    paragraph('Keep the baskets in the cool pantry.', { blockId: 'preview-after' }),
  ]),
  afterHeading: dividerSample([
    textBlock('heading', 'preview-heading', 'Plan the orchard', { level: 2 }),
    divider(),
    paragraph('Choose the fruit trees.', { blockId: 'preview-after' }),
  ]),
  indented: dividerSample([
    paragraph('Orchard plan', { blockId: 'preview-parent' }),
    divider({ indent: 1, parentId: 'preview-parent' }),
  ]),
});

const image = (attrs = {}) => ({
  type: 'image_block',
  attrs: { blockId: 'preview-image', indent: 0, parentId: null,
    attachmentId: 'preview-attachment', hash: '0'.repeat(64), name: 'Orchard colours.svg', ...attrs },
});
const imageSample = (blocks, src = sampleWide) => ({
  ...sample(blocks, 'preview-image'), editorLabel: 'Image block editor',
  images: { 'preview-attachment': src },
});
export const imageSamples = Object.freeze({
  filled: imageSample([image()]),
  between: imageSample([
    paragraph('Plan the orchard.', { blockId: 'preview-before' }), image(),
    paragraph('Keep the baskets in the cool pantry.', { blockId: 'preview-after' }),
  ]),
  indented: imageSample([
    paragraph('Orchard colours', { blockId: 'preview-parent' }),
    image({ indent: 1, parentId: 'preview-parent' }),
  ]),
  unavailable: imageSample([image()], brokenImage),
});

export const listSamples = Object.freeze(Object.fromEntries(
  ['unordered', 'ordered'].map(listStyle => {
    const item = (id, text, attrs) => textBlock('list_item', id, text, { listStyle, ...attrs });
    const first = item('preview-list', 'Pick the apples.');
    const next = item('preview-list-next', 'Sort the pears.');
    const variants = {
      filled: [first, next],
      empty: [item('preview-list', '')],
      wrapped: [item('preview-list', 'Pick the apples, sort the pears and leave the ripe plums in a basket beside the orchard gate.'), next],
      nested: [first, item('preview-list-child', 'Keep the ripe apples in a separate basket.', { indent: 1, parentId: 'preview-list' }), next],
      long: Array.from({ length: 22 }, (_, index) => item(index ? `preview-list-${index}` : 'preview-list', `Prepare basket ${index + 1}.`)),
      thousands: Array.from({ length: 1001 }, (_, index) => item(index ? `preview-list-${index}` : 'preview-list', `Orchard task ${index + 1}.`)),
    };
    const samples = Object.fromEntries(Object.entries(variants).map(([variant, blocks]) => [variant, {
      ...sample(blocks, 'preview-list'),
      editorLabel: 'List editor',
    }]));
    return [listStyle, Object.freeze(samples)];
  })
));

const taskSample = ({ text = 'Pick the apples.', body = '', state = {}, mode = 'ready', indented = false,
  progress, schedule = progress ? {} : undefined } = {}) => {
  const blockId = 'preview-task';
  const pageId = 'preview-task-page';
  const before = indented ? [paragraph('Orchard jobs', { blockId: 'preview-parent' })] : [];
  return {
    ...sample([...before, {
      type: 'task_block',
      attrs: { blockId, taskId: pageId, indent: indented ? 1 : 0, parentId: indented ? 'preview-parent' : null },
    }]),
    blockId,
    tasks: {
      [pageId]: {
        content: pageContent(text, body).value,
        state: { ...initialInboxTaskState(), noteId: 'preview-note', blockId, pageEnabled: false, ...state },
        mode,
        // Presentation examples only: not stored in the synthetic task root,
        // queried from Core or inferred from body content.
        presentation: { progress, schedule },
      },
    },
  };
};

export const taskSamples = Object.freeze({
  filled: taskSample({ progress: { value: 1, max: 2 } }),
  scheduledDate: taskSample({ progress: { value: 1, max: 2 }, schedule: { date: '2026-12-29' } }),
  scheduledTime: taskSample({ progress: { value: 1, max: 2 }, schedule: { date: '2026-12-29', time: '09:00' } }),
  repeating: taskSample({ progress: { value: 1, max: 2 }, schedule: {
    date: '2026-12-29', time: '09:00', repeat: { frequency: 'daily', interval: 1 },
  } }),
  withoutDetails: taskSample(),
  progressEmpty: taskSample({ progress: { value: 0, max: 2 } }),
  progressComplete: taskSample({ progress: { value: 2, max: 2 } }),
  empty: taskSample({ text: '' }),
  completed: taskSample({ state: { completed: true } }),
  page: taskSample({ state: { pageEnabled: true }, body: 'Keep the fruit in the cool pantry.' }),
  wrapped: taskSample({ text: 'Pick the apples, sort the pears and leave the ripe plums in a basket beside the orchard gate.' }),
  indented: taskSample({ indented: true }),
  busy: taskSample({ mode: 'busy' }),
  loading: taskSample({ mode: 'loading' }),
  retry: taskSample({ mode: 'retry' }),
  inactive: taskSample({ state: { active: false } }),
});

// One composition of the refined blocks, using production spacing throughout.
const comparisonTask = taskSample({
  text: 'Pick the apples, sort the pears and leave the ripe plums in a basket beside the orchard gate.',
  progress: { value: 1, max: 2 },
});
export const blockComparisonSample = Object.freeze({
  ...comparisonTask,
  editorLabel: 'Block comparison editor',
  images: imageSamples.filled.images,
  selectedBlockIds: ['preview-paragraph', 'preview-task'],
  content: {
    ...comparisonTask.content,
    content: [
      comparisonTask.content.content[0],
      paragraph('A plan for the orchard.', { blockId: 'preview-intro' }),
      textBlock('heading', 'preview-heading-1', 'Plan the orchard', { level: 1 }),
      paragraphSamples.wrapped.content.content[1],
      paragraph('Leave a clear path between the trees.', { blockId: 'preview-next' }),
      textBlock('heading', 'preview-heading-2', 'Choose the trees', { level: 2 }),
      textBlock('list_item', 'preview-bullet', 'Choose the fruit trees.', { listStyle: 'unordered' }),
      textBlock('list_item', 'preview-bullet-child', 'Leave enough room for apples, pears and plums to grow.', { listStyle: 'unordered', indent: 1, parentId: 'preview-bullet' }),
      textBlock('list_item', 'preview-number', 'Prepare the baskets.', { listStyle: 'ordered' }),
      textBlock('list_item', 'preview-number-next', 'Bring them to the orchard gate.', { listStyle: 'ordered' }),
      textBlock('heading', 'preview-heading-3', 'Harvest and storage', { level: 3 }),
      comparisonTask.content.content[1],
      quote('Leave room for the trees to grow.'),
      divider(),
      paragraph('Keep the baskets in the cool pantry.', { blockId: 'preview-outro' }),
      image(),
    ],
  },
});
