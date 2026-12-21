import { LRUCache } from 'lru-cache';

const loading = Object.freeze({ status: 'loading', src: undefined });
export const imageReadiness = new LRUCache({ max: 512 });

/** Window-local presentation, never persistence or an authorisation authority.
 * lru-cache supplies request deduplication and bounded idle retention. Mounted
 * consumers pin URLs; Core authorises every previously unseen scoped reference.
 */
export function createMediaResources({ maxBytes = 64 * 1024 * 1024, max = 256,
  createUrl = blob => URL.createObjectURL(blob), revokeUrl = src => URL.revokeObjectURL(src),
} = {}) {
  const active = new Map(), pinned = new Map(), scopes = new WeakMap(), requests = new Map();
  let nextScope = 0;
  const dispose = resource => {
    if (resource.pins || !resource.src) return;
    revokeUrl(resource.src);
    imageReadiness.delete(resource.src);
    resource.src = undefined;
    resource.snapshot = loading;
  };
  const contents = new LRUCache({ max, maxSize: maxBytes,
    sizeCalculation: resource => Math.max(1, resource.blob.size), disposeAfter: dispose });
  const findContent = (key, touch = false) => pinned.get(key) ?? (touch ? contents.get(key) : contents.peek(key));
  function unpin(record) {
    const resource = record.resource;
    if (!resource) return;
    record.resource = undefined;
    if (!--resource.pins) {
      pinned.delete(resource.key);
      if (contents.peek(resource.key) !== resource) dispose(resource);
    }
  }
  function publish(record, resource) {
    if (record.retired || record.resource === resource) return;
    unpin(record);
    if (!resource.src) {
      resource.src = createUrl(resource.blob);
      resource.snapshot = Object.freeze({ status: 'loaded', src: resource.src });
    }
    resource.pins++;
    pinned.set(resource.key, resource);
    record.resource = resource;
    record.snapshot = resource.snapshot;
  }
  const authorisations = new LRUCache({ max, ignoreFetchAbort: true,
    fetchMethod: async (key, _old, { context, signal }) => {
      requests.set(key, context);
      try {
        const blob = await context.load();
        if (!blob) throw Error('MEDIA_UNAVAILABLE');
        if (context.retired || (signal.aborted && !active.has(key))) throw Error('MEDIA_RETIRED');
        let resource = findContent(context.contentKey, true);
        if (!resource) resource = { key: context.contentKey, blob, pins: 0, snapshot: loading };
        const record = active.get(key);
        if (record && !record.retired) publish(record, resource);
        contents.set(resource.key, resource);
        return resource.key;
      } finally {
        if (requests.get(key) === context) requests.delete(key);
      }
    },
  });
  const notify = record => { for (const listener of [...record.listeners]) listener(); };
  return {
    reference(scope, parts, load, contentId) {
      if (!scopes.has(scope)) scopes.set(scope, ++nextScope);
      const scopeId = scopes.get(scope), key = JSON.stringify([scopeId, ...parts]);
      // Content sharing never skips the scoped authorising read above. Keys
      // are supplied only for immutable hashes verified by the Core reader.
      const contentKey = contentId ? JSON.stringify([scopeId, contentId]) : key;
      const start = (record, forceRefresh = false) => {
        const context = { load, contentKey, retired: false };
        authorisations.fetch(key, { context, forceRefresh }).then(authorisedKey => {
          if (active.get(key) !== record || record.retired) return;
          const loaded = record.resource ?? findContent(authorisedKey);
          if (loaded) publish(record, loaded);
          else throw Error('MEDIA_UNAVAILABLE');
          notify(record);
        }).catch(error => {
          if (active.get(key) !== record || record.retired) return;
          unpin(record);
          record.snapshot = Object.freeze({ status: 'failed', src: undefined, error });
          notify(record);
        });
      };
      return {
        retry() {
          const record = active.get(key);
          if (!record || record.retired || record.snapshot.status !== 'failed') return;
          record.snapshot = loading;
          notify(record);
          start(record, true);
        },
        getSnapshot() {
          const record = active.get(key);
          if (record) return record.snapshot;
          const authorised = authorisations.peek(key);
          return authorised ? findContent(authorised)?.snapshot ?? loading : loading;
        },
        subscribe(listener) {
          let record = active.get(key);
          if (!record) {
            record = { key, listeners: new Set(), snapshot: loading };
            active.set(key, record);
            const authorised = authorisations.get(key), resource = authorised && findContent(authorised, true);
            if (resource) {
              try { publish(record, resource); }
              catch (error) { record.snapshot = Object.freeze({ status: 'failed', src: undefined, error }); }
            }
            else {
              if (authorised) authorisations.delete(key);
              start(record);
            }
          }
          record.listeners.add(listener);
          let released = false;
          return () => {
            if (released) return;
            released = true;
            record.listeners.delete(listener);
            if (!record.listeners.size && active.get(key) === record) {
              active.delete(key);
              unpin(record);
            }
          };
        },
      };
    },
    invalidate(scope, ownerId) {
      const scopeId = scopes.get(scope);
      const keys = new Set([...authorisations.keys(), ...requests.keys(), ...active.keys()]);
      for (const key of keys) {
        const [id, owner] = JSON.parse(key);
        if (id !== scopeId || (ownerId !== undefined && owner !== ownerId)) continue;
        const request = requests.get(key);
        if (request) request.retired = true;
        authorisations.delete(key);
        const record = active.get(key);
        if (record) {
          record.retired = true;
          record.snapshot = Object.freeze({ status: 'failed', src: undefined, error: Error('MEDIA_RETIRED') });
          unpin(record);
          notify(record);
        }
      }
    },
    clear() {
      for (const request of requests.values()) request.retired = true;
      authorisations.clear();
      for (const record of active.values()) {
        record.retired = true;
        record.snapshot = loading;
        unpin(record);
        notify(record);
      }
      contents.clear();
      imageReadiness.clear();
    },
  };
}

export const mediaResources = createMediaResources();
