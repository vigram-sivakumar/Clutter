import { mediaResourceRequestUrl } from '@shared/helpers/mediaResourceRequestUrl';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { openPdfDocument, type PdfLoadingHandle } from '@features/pdf/pdfWorker';

export interface PdfDocumentLease {
  readonly promise: Promise<PDFDocumentProxy>;
  release(): void;
}

export interface PdfDocumentCache {
  acquire(url: string, resourceKey?: string): PdfDocumentLease;
  destroyAll(): void;
}

interface Entry {
  readonly url: string;
  readonly resourceKey?: string;
  readonly handle: PdfLoadingHandle;
  users: number;
  retired: boolean;
  destroyed: boolean;
}

/** Retain a small warm working set per editor; this is a count budget,
 * not a byte budget. Active leases do not count against it. */
export const DEFAULT_IDLE_PDF_DOCUMENT_LIMIT = 4;

/** One owner per embed projection/editor. Retain the current generation
 * per URL across reveal/hide and viewport reconstruction. A new resource
 * observation retires the previous generation, but its active widgets
 * keep their leases until their own render teardown. Never destroy a
 * shared loading task simply because one widget was replaced. */
export function createPdfDocumentCache(idleLimit = DEFAULT_IDLE_PDF_DOCUMENT_LIMIT): PdfDocumentCache {
  if (!Number.isSafeInteger(idleLimit) || idleLimit < 0) {
    throw new RangeError('PDF idle document limit must be a non-negative integer');
  }
  const current = new Map<string, Entry>();
  const entries = new Set<Entry>();
  // Insertion order is least-recently-released first. Reacquiring an entry
  // removes it from this set, so an actively used document is never evicted.
  const idle = new Set<Entry>();
  let destroyed = false;

  function dispose(entry: Entry): void {
    if (entry.destroyed) return;
    entry.destroyed = true;
    entries.delete(entry);
    idle.delete(entry);
    if (current.get(entry.url) === entry) current.delete(entry.url);
    void entry.handle.destroy().catch(() => {});
  }

  function retire(entry: Entry): void {
    entry.retired = true;
    idle.delete(entry);
    if (current.get(entry.url) === entry) current.delete(entry.url);
    if (entry.users === 0) dispose(entry);
  }

  function retainIdle(entry: Entry): void {
    if (entry.destroyed || entry.users !== 0) return;
    if (destroyed || entry.retired) {
      dispose(entry);
      return;
    }
    idle.add(entry);
    while (idle.size > idleLimit) {
      const oldest = idle.values().next().value;
      if (!oldest) break;
      dispose(oldest);
    }
  }

  return {
    acquire(url, resourceKey) {
      if (destroyed) return {
        promise: Promise.reject(new Error('PDF document cache has been destroyed')),
        release() {},
      };
      let entry = current.get(url);
      if (entry && entry.resourceKey !== resourceKey) {
        retire(entry);
        entry = undefined;
      }
      if (!entry) {
        const handle = openPdfDocument(mediaResourceRequestUrl(url, resourceKey));
        const created: Entry = { url, resourceKey, handle, users: 0, retired: false, destroyed: false };
        current.set(url, created);
        entries.add(created);
        // Rejected documents are not reusable, even if a widget is still
        // awaiting its rejection callback. No successful proxy exists.
        void handle.promise.catch(() => dispose(created));
        entry = created;
      }
      const leased = entry;
      idle.delete(leased);
      leased.users++;
      let released = false;
      return {
        promise: leased.handle.promise,
        release() {
          if (released) return;
          released = true;
          leased.users--;
          if (leased.users === 0) retainIdle(leased);
        },
      };
    },

    destroyAll() {
      if (destroyed) return;
      destroyed = true;
      for (const entry of entries) dispose(entry);
      current.clear();
      idle.clear();
    },
  };
}
