import { Fault } from '@clutter/core';

// Live window coordination for every client of the same runtime owner.
export class WindowLifecycle {
  constructor({ exists, fallback, report = () => {} }) {
    this.report = (...args) => { try { report(...args); } catch {} };
    this.windows = new Map();
    this.exists = exists;
    this.fallback = fallback;
    this.settlements = new Map();
  }
  busy(spaceId,windowId) {
    const window=this.windows.get(windowId);
    return [...this.settlements.values()].some(item=>item.spaceId===spaceId || item.targets.includes(window));
  }
  connect(windowId, spaceId, send, disconnect) {
    if([...this.settlements.values()].some(item=>item.spaceId===spaceId))throw Error('RESOURCES_CHANGING');
    const previous = this.windows.get(windowId);
    const entry = { windowId, spaceId, send, disconnect, closing: false };
    this.windows.set(windowId, entry);
    previous?.disconnect();
    send({ type: 'connected' });
    if (spaceId && !this.exists(spaceId)) this.deleted(spaceId);
    return () => {
      if (this.windows.get(windowId) === entry) {
        this.windows.delete(windowId);
        for(const item of this.settlements.values())item.waiters.get(windowId)?.reject(new Fault('WINDOW_DISCONNECTED'));
      }
    };
  }
  async prepareResources(spaceId,pageIds,token,timeout=30000,creationOperationId) {
    const targets=[...this.windows.values()].filter(window=>window.spaceId===spaceId&&!window.closing);
    const item={spaceId,pageIds,waiters:new Map(),targets};
    this.settlements.set(token,item);
    this.report('settlement.prepare', { spaceId, settlementId: token });
    try {
      const pending=targets.map(window=>new Promise((resolve,reject)=>item.waiters.set(window.windowId,{resolve,reject})));
      for(const window of targets)window.send({type:'resources-prepare',spaceId,pageIds,token,...(creationOperationId ? { creationOperationId } : {})});
      let timer;
      try {await Promise.race([Promise.all(pending),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Fault('SAVE_SETTLEMENT_TIMEOUT')),timeout);})]);}
      finally {clearTimeout(timer);}
    } catch(error) {this.report('settlement.failure', { spaceId, settlementId: token }, error);this.finishResources(token,[],false);throw error;}
  }
  async prepareResourceGroup(spaceId, readPageIds, newToken, timeout, creationOperationId) {
    const tokens = [];
    let pageIds = readPageIds();
    const finish = (unavailablePageIds = [], accepted = false) => {
      for (const token of tokens) this.finishResources(token, unavailablePageIds, accepted);
    };
    try {
      for (;;) {
        const token = newToken();
        tokens.push(token);
        await this.prepareResources(spaceId, pageIds, token, timeout, creationOperationId);
        // Saving can materialise newly inserted records in the projected group.
        // Keep earlier holds until the expanded group has settled too.
        const added = readPageIds().filter(id => !pageIds.includes(id));
        if (!added.length) return { pageIds, finish };
        pageIds = [...pageIds, ...added];
      }
    } catch (error) { finish(); throw error; }
  }
  acknowledgeResources(windowId,token,safe) {
    const item=this.settlements.get(token),waiter=item?.waiters.get(windowId);
    if(!waiter || typeof safe!=='boolean')throw Error('INVALID_SETTLEMENT');
    this.report('settlement.ack', { spaceId: item.spaceId, windowId, settlementId: token, safe });
    if(safe)waiter.resolve();else waiter.reject(new Fault('SAVE_REQUIRED'));
  }
  finishResources(token,unavailablePageIds=[],accepted=false) {
    const item=this.settlements.get(token);if(!item)return;
    this.settlements.delete(token);
    for(const window of item.targets)try{window.send({type:'resources-finished',spaceId:item.spaceId,token,pageIds:item.pageIds,unavailablePageIds,accepted});}catch{}
  }
  select(windowId, spaceId) {
    const window = this.windows.get(windowId);
    if([...this.settlements.values()].some(item=>item.spaceId===spaceId || item.targets.includes(window)))throw Error('RESOURCES_CHANGING');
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
