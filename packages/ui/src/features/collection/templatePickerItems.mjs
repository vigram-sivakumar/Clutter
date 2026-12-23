/** What the From template picker lists, as the shared picker's items: the Templates tree (folders that hold at least one template,
 * and the templates themselves), in this Space. Pure data (no drawing), so it is the same for any host and testable without a DOM.
 * Only an active template is listed; a folder is listed only when it holds one (at any depth), so there is no empty branch to open.
 * A template is a leaf of its folder (or of the top level), titled as it is, with its own emoji. */
/** A template that is not in Trash: the one rule for the picker, the default template, the Templates count and Favorites. */
export const isActiveTemplate = metadata => metadata?.role === 'template' && metadata.status !== 'trashed';

/** The active template notes of a Space as `{ page, metadata }`, in page order. */
export function activeTemplates(pageMetadata = [], pages = []) {
  const saved = new Map(pageMetadata.map(item => [item.pageId, item]));
  return pages.filter(page => page.kind === 'note' && isActiveTemplate(saved.get(page.pageId)))
    .map(page => ({ page, metadata: saved.get(page.pageId) }));
}

export function templatePickerItems({ folders = [], pageMetadata = [], pages = [], defaultId = null }) {
  const titles = new Map(pages.filter(page => page.kind === 'note').map(page => [page.pageId, page.title]));
  const templates = pageMetadata.filter(item => isActiveTemplate(item) && titles.has(item.pageId));
  const byId = new Map(folders.filter(folder => folder.status !== 'trashed').map(folder => [folder.folderId, folder]));
  const kept = new Set();
  for (const template of templates)
    for (let id = template.parentFolderId, guard = 0; id && byId.has(id) && !kept.has(id) && guard < 100; id = byId.get(id).parentFolderId, guard++) kept.add(id);
  // The path of a match in the search results: each ancestor with its own emoji.
  const ancestorsOf = parentId => {
    const chain = [];
    for (let id = parentId, guard = 0; id && byId.has(id) && guard < 100; id = byId.get(id).parentFolderId, guard++)
      chain.unshift({ id, title: byId.get(id).name, emoji: byId.get(id).icon?.emoji ?? null });
    return chain;
  };
  const items = [];
  for (const folder of byId.values()) {
    if (!kept.has(folder.folderId)) continue;
    items.push({ id: folder.folderId, title: folder.name, parentId: folder.parentFolderId ?? null, level: 0,
      emoji: folder.icon?.emoji ?? null, ancestors: ancestorsOf(folder.parentFolderId) });
  }
  for (const template of templates)
    items.push({ id: template.pageId, title: titles.get(template.pageId) || 'New note', parentId: template.parentFolderId ?? null, level: 0,
      icon: 'note', emoji: template.icon?.emoji ?? null, ancestors: ancestorsOf(template.parentFolderId),
      ...(template.pageId === defaultId && { pill: 'Default' }) });
  return items;
}

/** Whether an item of `templatePickerItems` is a template (a leaf to choose) rather than a folder to open. */
export const isTemplateItem = (items, id) => items.some(item => item.id === id && item.icon === 'note');

/** A folder's default template when it still resolves: an active template of this Space, with its title. Otherwise null; a deleted
 * or trashed template reads as none, no other is substituted, and the stored choice is left as it is. */
export function resolveDefaultTemplate({ defaultTemplateId, pageMetadata = [], pages = [] }) {
  if (!defaultTemplateId) return null;
  const template = pageMetadata.find(item => item.pageId === defaultTemplateId && isActiveTemplate(item));
  const page = template && pages.find(item => item.kind === 'note' && item.pageId === defaultTemplateId);
  return page ? { id: defaultTemplateId, name: page.title || 'New note', icon: template.icon ?? null } : null;
}
