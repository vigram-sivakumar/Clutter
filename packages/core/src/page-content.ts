import type { Json } from './contracts.ts';
type Node = { type?: string; text?: string; content?: Node[] };
/** Blocks and inline objects that are content even without text. */
const objects = new Set(['separator', 'task_block', 'image_block', 'table', 'note_reference', 'date']);
function nodeHasContent(node: Node): boolean {
  if (node.type === 'text') return (node.text ?? '').trim() !== '';
  if (node.type && objects.has(node.type)) return true;
  return (node.content ?? []).some(nodeHasContent);
}
/** Whether the body after the title holds anything: text, or a task, image, table, separator, date or note reference. */
export function hasBodyContent(doc: Json): boolean {
  return ((doc as { content?: Node[] }).content ?? []).slice(1).some(nodeHasContent);
}
