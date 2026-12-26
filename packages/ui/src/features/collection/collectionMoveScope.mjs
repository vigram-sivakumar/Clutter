// A resource can appear in several retained collections and the sidebar.
// Resolve source elements from the originating pane, never by global ID.
const SCOPE = '[data-drag-collection]';
const ITEM = '[data-drag-kind][data-drag-id]';
const FOLDER = '[data-drag-kind="folder"][data-drag-id]';
const visible = element => element.isConnected && !element.closest('[hidden], [inert]');
const paneLocation = scope => scope.dataset.folder ?? scope.dataset.view ?? '';

export function collectionDragOrigin(source) {
  const scope = source.closest(SCOPE);
  return scope && visible(scope) ? { scope, area: scope.dataset.dragCollection,
    location: paneLocation(scope), parentId: scope.dataset.folder || null } : null;
}

export function validCollectionDragOrigin(origin, source) {
  return Boolean(origin && visible(origin.scope) && origin.scope.contains(source) &&
    source.closest(SCOPE) === origin.scope &&
    origin.scope.dataset.dragCollection === origin.area && paneLocation(origin.scope) === origin.location);
}

export function collectionDragElements(origin, items) {
  const rows = new Map();
  for (const row of origin.scope.querySelectorAll(ITEM)) {
    if (row.closest(SCOPE) === origin.scope && visible(row))
      rows.set(`${row.dataset.dragKind}:${row.dataset.dragId}`, row);
  }
  return items.map(item => rows.get(`${item.kind}:${item.id}`)).filter(Boolean);
}

export function collectionDragScopes(doc, area) {
  return [...doc.querySelectorAll(SCOPE)].filter(scope => visible(scope) && scope.dataset.dragCollection === area);
}

/** Actual hit testing rules out clipped cards, hidden tabs and overlapping surfaces. */
export function collectionFolderAtPointer(doc, area, pointer) {
  const card = doc.elementFromPoint(pointer.x, pointer.y)?.closest(FOLDER);
  const scope = card?.closest(SCOPE);
  return scope && scope.dataset.dragCollection === area && visible(card) ? card : null;
}
