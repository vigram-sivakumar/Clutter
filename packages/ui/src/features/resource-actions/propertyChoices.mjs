import { propertyLabel } from '@clutter/core';
import { propertyIcon } from './propertyIcons.mjs';

const item = (id, { visible, locked }, pinned) => ({
  id, label: propertyLabel(id), icon: propertyIcon(id),
  checked: visible.includes(id), locked: locked.includes(id), pinned,
});

/** The rows of the Properties panel, for the shared `ReorderList`, as two groups. The catalog owns the action and where it
 * appears; the property registry owns which properties exist, their labels and default order. `properties` is the resolved
 * view (`resolveProperties`). `ordered` is every available property the user can place, in the layout's order, with the
 * visible ones switched on and the locked ones (Name) unable to be switched off. `detached` is the pinned ones (a table's
 * Description, drawn under the title and with no place of its own): shown or hidden only, listed below a divider. */
export function propertyItems(properties) {
  const { available, pinned } = properties;
  return {
    ordered: available.filter(id => !pinned.includes(id)).map(id => item(id, properties, false)),
    detached: available.filter(id => pinned.includes(id)).map(id => item(id, properties, true)),
  };
}
