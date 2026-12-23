import { propertyType } from '@clutter/core';

/** The icon of each kind of property. Core's registry holds a property's type only; which glyph a type wears is a UI
 * concern, so it lives here, once, for every place that shows a property (the Properties menu, a header, a list). */
const ICON_BY_TYPE = { text: 'textAa', date: 'clock', media: 'image', number: 'hash' };

/** A property that wears its own icon instead of its type's: Description is text, but the lines say "a description". */
const ICON_BY_PROPERTY = { description: 'description' };

/** The icon name (an `AppIcon` `icon`) for a property id: Name is Aa, Description its own lines, a date a clock, the cover
 * an image, and a number a hash. */
export const propertyIcon = id => ICON_BY_PROPERTY[id] ?? ICON_BY_TYPE[propertyType(id)];
