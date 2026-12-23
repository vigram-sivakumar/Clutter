const ID = /^[a-zA-Z0-9_-]{1,128}$/;
// A pane's history holds locations. A note is its plain page ID, exactly as before. A folder or a
// system view (Inbox, Trash ...) is a prefixed entry. Only notes have editor contexts, so only notes
// are "visited"; collection entries never create, retain or protect an editor view.
const COLLECTION = /^(folder|view):[a-zA-Z0-9_-]{1,128}$/;
export const folderEntry = (folderId) => `folder:${folderId}`;
export const viewEntry = (viewId) => `view:${viewId}`;
export const isCollectionEntry = (entry) => typeof entry === 'string' && COLLECTION.test(entry);
/** The typed location a history entry stands for. */
export function entryTarget(entry) {
  if (typeof entry !== 'string') return null;
  if (isCollectionEntry(entry)) {
    const split = entry.indexOf(':');
    return { kind: entry.slice(0, split), id: entry.slice(split + 1) };
  }
  return ID.test(entry) ? { kind: 'page', id: entry } : null;
}
/** Back/Forward entries per pane. Opening past it drops the oldest entries. */
export const MAX_PANE_HISTORY = 128;
const object = (value, keys) =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join() === keys.split(',').sort().join();
export function parseNavigation(value) {
  if (
    !object(value, 'version,tabs,activeTabId') ||
    ![1, 2].includes(value.version) ||
    !Array.isArray(value.tabs) ||
    value.tabs.length > 64
  )
    throw Error('INVALID_WINDOW_LAYOUT');
  const tabs = new Set(),
    panes = new Set();
  for (const tab of value.tabs) {
    if (
      !object(tab, 'id,panes,activePaneId') ||
      typeof tab.id !== 'string' ||
      !ID.test(tab.id) ||
      tabs.has(tab.id) ||
      !Array.isArray(tab.panes) ||
      !tab.panes.length ||
      tab.panes.length > 8
    )
      throw Error('INVALID_WINDOW_LAYOUT');
    tabs.add(tab.id);
    for (const pane of tab.panes) {
      if (
        !object(pane, 'id,history,index,visited') ||
        typeof pane.id !== 'string' ||
        !ID.test(pane.id) ||
        panes.has(pane.id) ||
        !Array.isArray(pane.visited) ||
        pane.visited.length > 1024 ||
        pane.visited.some((id) => typeof id !== 'string' || !ID.test(id)) ||
        new Set(pane.visited).size !== pane.visited.length ||
        !Array.isArray(pane.history) ||
        pane.history.length > MAX_PANE_HISTORY ||
        pane.history.some(
          (id) =>
            typeof id !== 'string' ||
            !(isCollectionEntry(id) || (ID.test(id) && pane.visited.includes(id)))
        ) ||
        !Number.isInteger(pane.index) ||
        pane.index < -1 ||
        pane.index >= pane.history.length ||
        (pane.history.length === 0 ? pane.index !== -1 : pane.index < 0)
      )
        throw Error('INVALID_WINDOW_LAYOUT');
      panes.add(pane.id);
    }
    if (!tab.panes.some((p) => p.id === tab.activePaneId))
      throw Error('INVALID_WINDOW_LAYOUT');
  }
  if (
    value.tabs.length
      ? !tabs.has(value.activeTabId)
      : value.activeTabId !== null
  )
    throw Error('INVALID_WINDOW_LAYOUT');
  const result = structuredClone(value);
  // Version 1 holds only note IDs, so it is already valid version 2. Saves write version 2.
  result.version = 2;
  if (JSON.stringify(result).length > 524288)
    throw Error('WINDOW_LAYOUT_TOO_LARGE');
  return result;
}
/** UI navigation only. Histories contain page references, never document bodies. */
export class WindowNavigation {
  constructor(
    nextId,
    value = { version: 2, tabs: [], activeTabId: null },
    { allowDuplicateNoteInTab = false } = {}
  ) {
    if (typeof allowDuplicateNoteInTab !== 'boolean')
      throw Error('INVALID_NAVIGATION_OPTION');
    this.allowDuplicateNoteInTab = allowDuplicateNoteInTab;
    this.nextId = nextId;
    this.value = parseNavigation(value);
  }
  get tabs() {
    return this.value.tabs;
  }
  get activeTab() {
    return this.tabs.find((t) => t.id === this.value.activeTabId);
  }
  get activePane() {
    return this.activeTab?.panes.find(
      (p) => p.id === this.activeTab.activePaneId
    );
  }
  /** The raw current history entry: a note ID, or a prefixed folder/view entry. */
  entry(pane = this.activePane) {
    return pane?.history[pane.index] ?? null;
  }
  /** The current note ID, or null for an empty pane or a folder/view location. */
  page(pane = this.activePane) {
    const entry = this.entry(pane);
    return entry !== null && !isCollectionEntry(entry) ? entry : null;
  }
  /** The current location as `{ kind: 'page' | 'folder' | 'view', id }`, or null for an empty pane. */
  target(pane = this.activePane) {
    return entryTarget(this.entry(pane));
  }
  location() {
    return this.activeTab
      ? { tabId: this.activeTab.id, paneId: this.activePane.id }
      : null;
  }
  viewKey(tab, pane) {
    return JSON.stringify([tab.id, pane.id]);
  }
  snapshot() {
    return parseNavigation(this.value);
  }
  mutate(change) {
    const draft = this.snapshot();
    if (!change(draft)) return false;
    this.value = parseNavigation(draft);
    return true;
  }
  pane(draft, location) {
    const tab = draft.tabs.find(
      (t) => t.id === (location?.tabId ?? draft.activeTabId)
    );
    return {
      tab,
      pane: tab?.panes.find(
        (p) => p.id === (location?.paneId ?? tab.activePaneId)
      ),
    };
  }
  newTab(entry) {
    return this.mutate((draft) => {
      const pane = {
        id: this.nextId(),
        history: [entry],
        visited: isCollectionEntry(entry) ? [] : [entry],
        index: 0,
      };
      const tab = { id: this.nextId(), panes: [pane], activePaneId: pane.id };
      draft.tabs.push(tab);
      draft.activeTabId = tab.id;
      return true;
    });
  }
  openFolder(folderId, location) {
    if (!ID.test(folderId)) throw Error('INVALID_FOLDER');
    return this.open(folderEntry(folderId), location);
  }
  openView(viewId, location) {
    if (!ID.test(viewId)) throw Error('INVALID_VIEW');
    return this.open(viewEntry(viewId), location);
  }
  /** Open a note (its ID) or a prefixed folder/view entry in a pane. */
  open(pageId, location) {
    if (!this.activeTab) return this.newTab(pageId);
    return this.mutate((draft) => {
      const { tab, pane } = this.pane(draft, location);
      if (!pane) throw Error('VIEW_NOT_AVAILABLE');
      if (this.entry(pane) === pageId) return false;
      // Like a browser, a full history drops its oldest Back entries so that
      // opening a note never fails. Visited references are kept.
      pane.history = [...pane.history.slice(0, pane.index + 1), pageId].slice(-MAX_PANE_HISTORY);
      pane.index = pane.history.length - 1;
      if (!isCollectionEntry(pageId) && !pane.visited.includes(pageId)) pane.visited.push(pageId);
      draft.activeTabId = tab.id;
      tab.activePaneId = pane.id;
      return true;
    });
  }
  canSplit(pageId, location) {
    const { tab } = this.pane(this.value, location);
    return (
      !tab ||
      this.allowDuplicateNoteInTab ||
      !tab.panes.some((p) => this.entry(p) === pageId)
    );
  }
  split(pageId, location) {
    if (!this.canSplit(pageId, location)) return false;
    if (!this.activeTab) return this.newTab(pageId);
    return this.mutate((draft) => {
      const { tab } = this.pane(draft, location);
      if (!tab) throw Error('VIEW_NOT_AVAILABLE');
      const pane = {
        id: this.nextId(),
        history: [pageId],
        visited: isCollectionEntry(pageId) ? [] : [pageId],
        index: 0,
      };
      tab.panes.push(pane);
      tab.activePaneId = pane.id;
      return true;
    });
  }
  travel(offset, location) {
    return this.mutate((draft) => {
      const { pane } = this.pane(draft, location);
      if (
        !pane ||
        ![-1, 1].includes(offset) ||
        pane.index + offset < 0 ||
        pane.index + offset >= pane.history.length
      )
        return false;
      pane.index += offset;
      return true;
    });
  }
  // Only accepted lifecycle operations supply these IDs. An empty pane keeps
  // its tab/view identity; it does not create a placeholder note or context.
  removeUnavailablePages(pageIds) {
    const unavailable = new Set(pageIds);
    if (!unavailable.size) return false;
    return this.mutate((draft) => {
      let changed = false;
      for (const tab of draft.tabs) {
        for (const pane of tab.panes) {
          const history = pane.history.filter(id => !unavailable.has(id));
          const visited = pane.visited.filter(id => !unavailable.has(id));
          if (history.length === pane.history.length && visited.length === pane.visited.length) continue;
          // Prefer the current or latest earlier entry. If the pane had
          // navigated Back and only forward entries remain, use the next one.
          const previous = pane.history.slice(0, pane.index + 1)
            .filter(id => !unavailable.has(id)).length;
          pane.history = history;
          pane.visited = visited;
          pane.index = history.length ? Math.max(0, previous - 1) : -1;
          changed = true;
        }
      }
      return changed;
    });
  }
  /** A folder is gone (trashed or deleted): drop its entries the same way as an unavailable note. */
  removeUnavailableFolders(folderIds) {
    return this.removeUnavailablePages(folderIds.map(folderEntry));
  }
  selectTab(id) {
    return this.mutate((draft) => {
      if (!draft.tabs.some((t) => t.id === id) || draft.activeTabId === id)
        return false;
      draft.activeTabId = id;
      return true;
    });
  }
  selectPane(tabId, paneId) {
    return this.mutate((draft) => {
      if (draft.activeTabId !== tabId) return false;
      const { tab } = this.pane(draft);
      if (
        !tab.panes.some((p) => p.id === paneId) ||
        tab.activePaneId === paneId
      )
        return false;
      tab.activePaneId = paneId;
      return true;
    });
  }
}
