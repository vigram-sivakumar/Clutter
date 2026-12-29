// Synthetic document inputs, not rendered copies of editor blocks or accepted Space data.
import { pageContent } from '@clutter/editor/browser';
import { initialInboxTaskState } from '@clutter/core';

const paragraph = (text, attrs = {}, content) => ({
  type: 'paragraph',
  attrs: { blockId: 'preview-paragraph', indent: 0, parentId: null, ...attrs },
  ...(content ? { content } : text ? { content: [{ type: 'text', text }] } : {}),
});
const sample = (blocks) => ({
  blockId: 'preview-paragraph',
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
