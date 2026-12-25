/** Shared sidebar/picker hierarchy-key policy. Presentation and focus owners
 * supply their current projection and callbacks. `canExpand` lets a row with no children open too (it shows an empty message). */
export function navigateTreeRow({ key, parentId, childIds, canExpand = childIds.length > 0, expanded, toggle, focus }: {
  key: string;
  parentId: string | null;
  childIds: readonly string[];
  canExpand?: boolean;
  expanded: boolean;
  toggle: () => void;
  focus: (id: string) => void;
}) {
  if (key === 'ArrowRight') {
    if (!canExpand) return;
    if (!expanded) toggle();
    else if (childIds.length) focus(childIds[0]!);
  } else if (key === 'ArrowLeft') {
    if (canExpand && expanded) toggle();
    else if (parentId !== null) focus(parentId);
  }
}
