import { propertyLabel } from '@clutter/core';
import { propertyIcon } from './propertyIcons.mjs';

/** The rows of the Properties panel, for the shared `ReorderList`. The catalog owns the action and where it appears; the
 * property registry owns which properties exist, their labels and default order. `properties` is the resolved view
 * (`resolveProperties`): every available property in the user's order, the visible ones switched on and the locked ones
 * (Name) unable to be switched off. The same rows serve every layout. */
export function propertyItems({ available, visible, locked }) {
  return available.map(id => ({
    id, label: propertyLabel(id), icon: propertyIcon(id),
    checked: visible.includes(id), locked: locked.includes(id),
  }));
}
