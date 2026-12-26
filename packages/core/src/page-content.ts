import type { Json } from './contracts.ts';
type Node = { type?: string; text?: string; content?: Node[] };
/** Blocks and inline objects that are content even without text. */
const objects = new Set(['separator', 'task_block', 'image_block', 'table', 'note_reference', 'date']);
function nodeHasSubstantiveContent(node: Node): boolean {
  if (node.type === 'text') return (node.text ?? '').trim() !== '';
  if (node.type && objects.has(node.type)) return true;
  return (node.content ?? []).some(nodeHasSubstantiveContent);
}
/** Substantive activity for a Daily Note: non-blank text or an object, not an empty text structure such as a blank heading. This is not a renderability test. */
export function hasSubstantiveBodyContent(doc: Json): boolean {
  return ((doc as { content?: Node[] }).content ?? []).slice(1).some(nodeHasSubstantiveContent);
}
