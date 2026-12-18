// Live window coordination for every client of the same runtime owner.
export class WindowLifecycle {
  constructor({ exists, fallback }) {
    this.windows = new Map();
    this.exists = exists;
    this.fallback = fallback;
  }
  connect(windowId, spaceId, send, disconnect) {
    const previous = this.windows.get(windowId);
    const entry = { windowId, spaceId, send, disconnect, closing: false };
    this.windows.set(windowId, entry);
    previous?.disconnect();
    send({ type: 'connected' });
    if (spaceId && !this.exists(spaceId)) this.deleted(spaceId);
    return () => {
      if (this.windows.get(windowId) === entry) this.windows.delete(windowId);
    };
  }
  select(windowId, spaceId) {
    const window = this.windows.get(windowId);
    if (window) {
      window.spaceId = spaceId;
      window.closing = false;
    }
  }
  deleted(spaceId, initiatingWindowId) {
    const open = [...this.windows.values()].filter(window => !window.closing);
    const affected = open.filter(window => window.spaceId === spaceId);
    const keeper = affected.length === open.length
      ? affected.find(window => window.windowId === initiatingWindowId) ?? affected[0]
      : undefined;
    const fallback = keeper ? this.fallback(keeper.windowId) : null;
    for (const window of affected) {
      const nextSpaceId = window === keeper ? fallback : null;
      window.closing = window !== keeper;
      if (window === keeper) window.spaceId = nextSpaceId;
      window.send({
        type: 'space-deleted', spaceId,
        action: window === keeper ? 'switch' : 'close', nextSpaceId,
      });
    }
  }
  stop() {
    for (const window of this.windows.values()) window.disconnect();
    this.windows.clear();
  }
}
