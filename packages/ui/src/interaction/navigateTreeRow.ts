/** Shared sidebar/picker hierarchy-key policy. Presentation and focus owners
 * supply their current projection and callbacks. */
export function navigateTreeRow({ key, parentId, childIds, expanded, toggle, focus }: {
  key: string;
  parentId: string | null;
  childIds: readonly string[];
  expanded: boolean;
  toggle: () => void;
  focus: (id: string) => void;
}) {
  if (key === 'ArrowRight') {
    if (!childIds.length) return;
    if (!expanded) toggle();
    else focus(childIds[0]!);
  } else if (key === 'ArrowLeft') {
    if (childIds.length && expanded) toggle();
    else if (parentId !== null) focus(parentId);
  }
}
