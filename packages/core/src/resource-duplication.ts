import { Fault, parseFolder, usesFolderDefault } from './contracts.ts';
import type { DuplicateCommand, PageCreateCommand, Json, PageMetadata, AssetLinks, Folder } from './contracts.ts';
import type { DuplicationPlan, PageEngine, ProfileSpaceStore, SpaceStore, Stored } from './ports.ts';

/** Shared eligibility for copy planning, source settlement and commit guards. */
export function activeFolderCopySources(folders: readonly Folder[], metadata: readonly PageMetadata[], folderId: string) {
  const root = folders.find(folder => folder.folderId === folderId && folder.status !== 'trashed');
  const included = root ? [root] : [];
  for (let index = 0; index < included.length; index++)
    included.push(...folders.filter(folder => folder.parentFolderId === included[index].folderId && folder.status !== 'trashed'));
  const ids = new Set(included.map(folder => folder.folderId));
  return { folders: included, notes: metadata.filter(page =>
    page.status !== 'trashed' && page.parentFolderId && ids.has(page.parentFolderId)) };
}

/** Resolve a default against accepted storage, never against a stale folder projection. */
export function defaultTemplateForCreation(source: SpaceStore, command: PageCreateCommand) {
  if (!usesFolderDefault(command)) return undefined;
  const { folder, template } = source.noteCreationContext(command.parentFolderId!);
  return template?.role === 'template' && template.status !== 'trashed' ? { folder, template } : undefined;
}

/** Copy the same note/owned-task roots and identities for duplication and ordinary default-template creation. */
export function planPageCopies(source: SpaceStore, engine: PageEngine, notes: readonly PageMetadata[],
  newId: () => string, folderIds: ReadonlyMap<string, string>, selected?: {
    pageId: string; copyId?: string; destination?: { parentFolderId: string | null; role?: 'note' | 'template' };
  }) {
  const pages: DuplicationPlan['pages'] = [];
  const noteIds = new Set(notes.map(page => page.pageId));
  const roots: Stored[] = [];
  let after = '';
  for (;;) {
    const batch = source.list(after, 100);
    for (const root of batch) {
      after = root.pageId;
      if (noteIds.has(root.pageId) || (root.kind === 'task' && noteIds.has(engine.project(root).task?.noteId ?? '')))
        roots.push(root);
    }
    if (batch.length < 100) break;
  }
  const pageIds = new Map(roots.map(root => [root.pageId, root.pageId === selected?.pageId && selected.copyId ? selected.copyId : newId()]));
  // Block IDs span table descendants as well as document blocks. All structural
  // parent and task placement pointers use this same identity map.
  const blockIds = new Map<string, Map<string, string>>();
  const collectBlocks = (value: Json, ids: Map<string, string>) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const attrs = value.attrs as Record<string, Json> | undefined;
    if (typeof attrs?.blockId === 'string') ids.set(attrs.blockId, newId());
    if (Array.isArray(value.content)) value.content.forEach(child => collectBlocks(child, ids));
  };
  for (const root of roots) {
    const ids = new Map<string, string>();
    collectBlocks(engine.project(root).content.value, ids);
    blockIds.set(root.pageId, ids);
  }
  for (const previous of roots) {
    const projected = engine.project(previous);
    const attachments = new Map<string, string>();
    const oldLinks = engine.assetLinks?.(previous) ?? {};
    for (const id of Object.keys(oldLinks)) attachments.set(id, newId());
    const content = structuredClone(projected.content);
    const remap = (value: Json) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return;
      const attrs = value.attrs as Record<string, Json> | undefined;
      if (attrs) {
        const ids = blockIds.get(previous.pageId)!;
        if (typeof attrs.blockId === 'string') attrs.blockId = ids.get(attrs.blockId)!;
        if (typeof attrs.parentId === 'string') attrs.parentId = ids.get(attrs.parentId)!;
        if (value.type === 'task_block' && typeof attrs.taskId === 'string') attrs.taskId = pageIds.get(attrs.taskId)!;
        if (value.type === 'image_block' && typeof attrs.attachmentId === 'string') attrs.attachmentId = attachments.get(attrs.attachmentId)!;
      }
      if (Array.isArray(value.content)) value.content.forEach(remap);
    };
    remap(content.value);
    if (selected && selected.destination === undefined && previous.pageId === selected.pageId) {
      const title = (content.value as { content: { content?: Json[] }[] }).content[0];
      // An untitled note stays untitled: the UI shows its own placeholder, and
      // a bare "Copy of " would store that word without a name after it.
      const untitled = !title.content?.some(node =>
        (node as { type?: unknown }).type !== 'text' || String((node as { text?: unknown }).text ?? '').trim() !== '');
      if (!untitled) title.content = [{ type: 'text', text: 'Copy of ' }, ...(title.content ?? [])];
    }
    let root = engine.create(pageIds.get(previous.pageId)!, previous.kind, { content, properties: projected.properties });
    if (projected.cover && projected.cover.provider !== 'asset')
      root = engine.update(root, { content, properties: projected.properties, cover: projected.cover });
    if (projected.task) {
      if (!engine.withTaskState) throw new Fault('TASKS_UNAVAILABLE');
      const task = projected.task;
      if (task.noteId === null) throw new Fault('TASK_PLACEMENT_CONFLICT');
      const ids = blockIds.get(task.noteId);
      if (!ids) throw new Fault('TASK_PLACEMENT_CONFLICT');
      if (!ids.has(task.blockId)) ids.set(task.blockId, newId());
      root = engine.withTaskState(root, { ...task, noteId: pageIds.get(task.noteId)!,
        blockId: ids.get(task.blockId)! });
    }
    const links: AssetLinks = Object.fromEntries(Object.entries(oldLinks).map(([id, link]) => [attachments.get(id)!, link]));
    if (Object.keys(links).length) {
      if (!engine.withAssetLinks) throw new Fault('MEDIA_UNAVAILABLE');
      root = engine.withAssetLinks(root, links);
    }
    const current = notes.find(page => page.pageId === previous.pageId);
    if (previous.kind === 'note' && !current) throw new Fault('PAGE_NOT_FOUND');
    const destination = selected?.pageId === previous.pageId ? selected.destination : undefined;
    const made = destination !== undefined;
    pages.push({ source: previous, ...(current ? { metadata: current as PageMetadata } : {}), root, links,
      parentFolderId: made ? destination.parentFolderId : folderIds.get(current?.parentFolderId ?? '') ?? current?.parentFolderId ?? null, favorite: false,
      role: made ? destination.role ?? 'note' : current?.role === 'template' ? 'template' : 'note' });
  }
  return { pages, pageIds };
}

/** Copy semantic identities through the existing schema/codec. References to
 * other notes and typed properties keep their targets; owned tasks are new. */
export function planResourceDuplication(store: ProfileSpaceStore, engine: PageEngine,
  command: DuplicateCommand, timestamp: string, newId: () => string): DuplicationPlan {
  const spaceId = command.spaceId;
  const folders = command.method === 'folder.duplicate'
    ? (['notes', 'assets', 'templates'] as const).flatMap(area => store.listFolders(spaceId, area, undefined, 'all')) : [];
  const selected = command.method === 'folder.duplicate' && folders.find(f => f.folderId === command.folderId);
  if (command.method === 'folder.duplicate') {
    if (!selected) throw new Fault('FOLDER_NOT_FOUND');
    if (selected.revision !== command.expectedRevision) throw new Fault('CONFLICT');
    if (selected.status === 'trashed') throw new Fault('FOLDER_INACTIVE');
  }
  const metadata = store.listPageMetadata(spaceId);
  const eligible = selected ? activeFolderCopySources(folders, metadata, selected.folderId) : undefined;
  const included = eligible?.folders ?? [];
  const folderIds = new Map(included.map(folder => [folder.folderId, newId()]));
  const notes = command.method === 'page.duplicate'
    ? metadata.filter(page => page.pageId === command.pageId) : eligible!.notes;
  if (command.method === 'page.duplicate') {
    const page = notes[0];
    if (!page) throw new Fault('PAGE_NOT_FOUND');
    if (page.revision !== command.expectedRevision) throw new Fault('CONFLICT');
    if (page.status === 'trashed') throw new Fault('PAGE_TRASHED');
    if (page.role === 'daily-note') throw new Fault('DAILY_NOTE_NOT_DUPLICABLE');
    if (command.fromTemplate && page.role !== 'template') throw new Fault('NOT_A_TEMPLATE');
  }
  const source = store.space(spaceId);
  if (command.method === 'page.duplicate' && source.load(command.pageId)?.head !== command.expectedHead)
    throw new Fault('CONFLICT');
  const { pages, pageIds } = planPageCopies(source, engine, notes, newId, folderIds,
    command.method === 'page.duplicate' ? { pageId: command.pageId, destination: command.fromTemplate } : undefined);
  const plan: DuplicationPlan = { folders: [], pages, views: [] };
  for (const folder of included) {
    const name = selected && folder.folderId === selected.folderId ? 'Copy of ' + folder.name : folder.name;
    // Preserve the normal name length/character contract; never truncate a name.
    // A copy never keeps the original's default template (the store does not save one either).
    const { defaultTemplateId: _kept, ...original } = folder;
    const copy = parseFolder({ ...original, folderId: folderIds.get(folder.folderId)!, name,
      parentFolderId: folderIds.get(folder.parentFolderId ?? '') ?? folder.parentFolderId,
      createdAt: timestamp, updatedAt: timestamp, revision: 1, favorite: false });
    plan.folders.push({ source: folder, copy });
  }

  const first = pages[0]?.root;
  if (first) {
    const { content, properties } = engine.project(first);
    plan.creation = { apiVersion: 1, method: 'page.create', operationId: command.operationId,
      spaceId, pageId: first.pageId, kind: first.kind, content, properties };
  }
  for (const area of ['notes', 'assets', 'templates'] as const) {
    for (const view of store.listCollectionViews(spaceId, area)) {
      if (!view.parentFolderId || !folderIds.has(view.parentFolderId)) continue;
      plan.views.push({ source: view, copy: { ...view, parentFolderId: folderIds.get(view.parentFolderId)!, revision: 1,
        manualOrder: view.manualOrder.filter(item => (item.resourceType === 'folder' ? folderIds : pageIds).has(item.resourceId)).map(item => ({ ...item, resourceId:
          (item.resourceType === 'folder' ? folderIds : pageIds).get(item.resourceId)! })) } });
    }
  }
  return plan;
}
