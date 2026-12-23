import { bodyIsEmpty, truncateBody } from '@clutter/editor/browser';

/** How many blocks of a note a card preview builds. A card clips the body at a few lines anyway. */
export const PREVIEW_MAX_BLOCKS = 40;
/** How many notes' preview documents are kept, least recently used first out. */
const CACHE_LIMIT = 80;
/** How many notes are read at once, so a long folder does not flood the owner with reads. */
const CONCURRENCY = 3;

/**
 * Where a note card's preview document comes from. `read(pageId)` is the window's `noteSnapshot` (`page.read`: the note's
 * `head`, a content hash, and its document JSON). A preview is cached by `pageId` and the `head` the page list reported, so
 * a note that changed (a new head) is read again and is never shown stale; nothing is stored beyond this session's memory.
 * Reads for the same note are shared, and at most a few run at once.
 *
 * `peek(pageId, head)` is the cached result or undefined; `load(pageId, head)` resolves to `{ empty, json }`, where `json` is
 * the document cut to the blocks a card draws, and rejects when the note cannot be read.
 */
export function createNotePreviewSource(read) {
  const cache = new Map(), inflight = new Map(), waiting = [];
  let running = 0;
  const key = (pageId, head) => `${pageId}:${head ?? ''}`;
  const remember = (id, value) => {
    cache.delete(id); cache.set(id, value);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  };
  const pump = () => {
    while (running < CONCURRENCY && waiting.length) { running++; waiting.shift()(); }
  };
  const run = task => new Promise((resolve, reject) => {
    waiting.push(() => task().then(resolve, reject).finally(() => { running--; pump(); }));
    pump();
  });
  return {
    peek(pageId, head) {
      const id = key(pageId, head), value = cache.get(id);
      if (value) remember(id, value);
      return value;
    },
    load(pageId, head) {
      const id = key(pageId, head);
      const hit = this.peek(pageId, head);
      if (hit) return Promise.resolve(hit);
      if (inflight.has(id)) return inflight.get(id);
      const promise = run(async () => {
        const page = await read(pageId);
        const json = page.content.value;
        const value = bodyIsEmpty(json) ? { empty: true } : { empty: false, json: truncateBody(json, PREVIEW_MAX_BLOCKS) };
        remember(id, value);
        return value;
      }).finally(() => inflight.delete(id));
      inflight.set(id, promise);
      return promise;
    },
  };
}

const sources = new WeakMap();
/** The one preview source of a window's model, shared by every folder pane and tab so a note is read once. */
export function notePreviewSource(model) {
  if (!sources.has(model)) sources.set(model, createNotePreviewSource(pageId => model.noteSnapshot(pageId)));
  return sources.get(model);
}
