/** Exact parser container identity; a container is not a selectable ListItem. */
export const LIST_CONTAINER_NODE_NAMES = ['BulletList', 'OrderedList', 'EmojiList'] as const;
export type ListContainerNodeName = typeof LIST_CONTAINER_NODE_NAMES[number];
const containers: ReadonlySet<string> = new Set(LIST_CONTAINER_NODE_NAMES);
export function isListContainerNode(name: string): name is ListContainerNodeName {
  return containers.has(name);
}
