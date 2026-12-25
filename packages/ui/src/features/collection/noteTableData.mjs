import { PROPERTY_IDS, defaultCollectionSort, propertyLabel, propertySortKey, propertyType, sortResources } from '@clutter/core';

/** A folder page's table of notes, as data: which notes, in what order, which columns. No drawing here (see
 * `noteTable.jsx`), so it is the same for any layout and testable without a DOM. */

/** A folder's notes, in the folder's saved order. Same rule as the sidebar: active notes only, Daily Notes belong to
 * their own view. `source` is what the model already holds: the page list (with each cover), saved note metadata and
 * resource dates; `view` is the folder's saved collection view (sort and manual order). `template` is true for the Templates area. */
export function folderNotes({ folderId, pages = [], pageMetadata = [], resourceMetadata = [], view, template = false }) {
  const saved = new Map(pageMetadata.map(item => [item.pageId, item]));
  const dates = new Map(resourceMetadata.filter(item => item.resourceType === 'page').map(item => [item.resourceId, item]));
  const notes = pages.flatMap(page => {
    const metadata = saved.get(page.pageId);
    // A template page belongs to Templates, every other note to Notes; the top level of each is a folder of null.
    if (page.kind !== 'note' || !metadata || (metadata.parentFolderId ?? null) !== (folderId ?? null)
      || metadata.status === 'trashed' || metadata.role === 'daily-note' || (metadata.role === 'template') !== template) return [];
    const date = dates.get(page.pageId);
    return [{
      resourceType: 'page', resourceId: page.pageId, pageId: page.pageId, head: page.head, role: metadata.role,
      title: page.title || 'New note',
      description: metadata.description || undefined,
      icon: metadata.icon || undefined,
      cover: page.cover,
      createdAt: date?.createdAt ?? null, lastEditedAt: date?.lastEditedAt ?? null, lastOpenedAt: date?.lastOpenedAt ?? null,
    }];
  });
  return sortResources(notes, view?.sort ?? defaultCollectionSort, view?.manualOrder ?? []);
}

/** A property with no column of its own: the description is drawn under the title inside the Name cell. */
const NO_COLUMN = ['description'];

/** The grid track a column gets, by what the property is: the name takes the room, a date has a fixed width, a cover is a
 * fixed thumbnail slot. This is how the table draws it, not what the property is, so it lives here and not in the registry. */
const columnWidth = id => id === 'name' ? 'minmax(280px, 1fr)' : propertyType(id) === 'date' ? '112px' : propertyType(id) === 'media' ? '110px' : '140px';

/** The columns for the visible properties. A column's id, label and order come from the property registry (so the Properties
 * menu, Sort by and the table cannot disagree); a sortable property's header sorts by its Core sort key. `onSort(key)` is
 * the one sort writer, so a header click and the Sort by menu change the same saved order. `visible` is in the order the columns
 * appear (the resolved properties' order) and defaults to every property; the page passes what the folder's Properties choice resolves to. `sort` is the order to show on a header: pass
 * it only when the user chose one (as in main), so the default order draws no arrow until a header or Sort by is used. */
export function noteTableColumns(sort, onSort, visible = PROPERTY_IDS) {
  return visible.filter(id => !NO_COLUMN.includes(id)).map(id => {
    const key = propertySortKey(id);
    return {
      id, label: propertyLabel(id), width: columnWidth(id),
      ...(key ? {
        sort: sort?.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined,
        ...(onSort ? { onSort: () => onSort(key) } : {}),
      } : {}),
    };
  });
}

/** A short date ("Dec 2"), with the year only when it is not the current one. No date, no text. */
export function formatTableDate(value, now = new Date(), locale) {
  const date = value ? new Date(value) : undefined;
  if (!date || Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat(locale, {
    month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(date);
}
