// Synthetic document inputs, not rendered copies of editor blocks or accepted Space data.
import { pageContent } from '@clutter/editor/browser';
import { initialInboxTaskState } from '@clutter/core';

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
  [1, 2, 3, 4, 5, 6].map(level => {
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
      long: Array.from({ length: 12 }, (_, index) => item(index ? `preview-list-${index}` : 'preview-list', `Prepare basket ${index + 1}.`)),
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

// One mixed document for comparing the two refined block components together.
const comparisonTask = taskSample({
  text: 'Pick the apples, sort the pears and leave the ripe plums in a basket beside the orchard gate.',
  progress: { value: 1, max: 2 },
});
export const blockComparisonSample = Object.freeze({
  ...comparisonTask,
  selectedBlockIds: ['preview-paragraph', 'preview-task'],
  content: {
    ...comparisonTask.content,
    content: [
      comparisonTask.content.content[0],
      paragraphSamples.wrapped.content.content[1],
      comparisonTask.content.content[1],
    ],
  },
});

// One mixed composition, not a matrix of states: existing Paragraph/Task plus
// the refined Heading and both list styles. Selection spans only two blocks.
export const mixedBlocksSample = Object.freeze({
  ...comparisonTask,
  editorLabel: 'Mixed block editor',
  selectedBlockIds: ['preview-paragraph', 'preview-task'],
  content: {
    ...comparisonTask.content,
    content: [
      comparisonTask.content.content[0],
      textBlock('heading', 'preview-heading', 'Plan the orchard', { level: 2 }),
      paragraphSamples.wrapped.content.content[1],
      textBlock('list_item', 'preview-bullet', 'Choose the fruit trees.', { listStyle: 'unordered' }),
      textBlock('list_item', 'preview-bullet-child', 'Leave enough room for apples, pears and plums to grow.', { listStyle: 'unordered', indent: 1, parentId: 'preview-bullet' }),
      textBlock('list_item', 'preview-number', 'Prepare the baskets.', { listStyle: 'ordered' }),
      textBlock('list_item', 'preview-number-next', 'Bring them to the orchard gate.', { listStyle: 'ordered' }),
      comparisonTask.content.content[1],
    ],
  },
});
