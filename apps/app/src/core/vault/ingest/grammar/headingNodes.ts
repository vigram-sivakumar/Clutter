/** Exact parser node identity, independent of source ownership and presentation.
 * ATX and Setext share levels, but consumers choose their own eligibility. */
export const ATX_HEADING_NODE_NAMES = [
  'ATXHeading1', 'ATXHeading2', 'ATXHeading3', 'ATXHeading4', 'ATXHeading5', 'ATXHeading6',
] as const;
export const SETEXT_HEADING_NODE_NAMES = ['SetextHeading1', 'SetextHeading2'] as const;
export const HEADING_NODE_NAMES = [...ATX_HEADING_NODE_NAMES, ...SETEXT_HEADING_NODE_NAMES] as const;

export type HeadingNodeName = typeof HEADING_NODE_NAMES[number];
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

const atxNames: ReadonlySet<string> = new Set(ATX_HEADING_NODE_NAMES);
const setextNames: ReadonlySet<string> = new Set(SETEXT_HEADING_NODE_NAMES);

export function isAtxHeadingNode(name: string): name is typeof ATX_HEADING_NODE_NAMES[number] {
  return atxNames.has(name);
}
export function isSetextHeadingNode(name: string): name is typeof SETEXT_HEADING_NODE_NAMES[number] {
  return setextNames.has(name);
}
export function isHeadingNode(name: string): name is HeadingNodeName {
  return isAtxHeadingNode(name) || isSetextHeadingNode(name);
}
export function headingNodeLevel(name: string): HeadingLevel | undefined {
  return isHeadingNode(name) ? Number(name.slice(-1)) as HeadingLevel : undefined;
}
