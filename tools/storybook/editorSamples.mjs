// Synthetic document inputs, not rendered copies of editor blocks or accepted Space data.
import { pageContent } from '@clutter/editor/browser';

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
