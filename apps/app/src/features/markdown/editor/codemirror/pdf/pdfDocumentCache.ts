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

/** One owner per embed projection/editor. Retain the current generation
 * per URL across reveal/hide and viewport reconstruction. A new resource
 * observation retires the previous generation, but its active widgets
 * keep their leases until their own render teardown. Never destroy a
 * shared loading task simply because one widget was replaced. */
export function createPdfDocumentCache(): PdfDocumentCache {
  const current = new Map<string, Entry>();
  const entries = new Set<Entry>();
  let destroyed = false;

  function dispose(entry: Entry): void {
    if (entry.destroyed) return;
    entry.destroyed = true;
    entries.delete(entry);
    if (current.get(entry.url) === entry) current.delete(entry.url);
    void entry.handle.destroy().catch(() => {});
  }

  function retire(entry: Entry): void {
    entry.retired = true;
    if (current.get(entry.url) === entry) current.delete(entry.url);
    if (entry.users === 0) dispose(entry);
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
        const handle = openPdfDocument(url);
        const created: Entry = { url, resourceKey, handle, users: 0, retired: false, destroyed: false };
        current.set(url, created);
        entries.add(created);
        // Rejected documents are not reusable, even if a widget is still
        // awaiting its rejection callback. No successful proxy exists.
        void handle.promise.catch(() => dispose(created));
        entry = created;
      }
      const leased = entry;
      leased.users++;
      let released = false;
      return {
        promise: leased.handle.promise,
        release() {
          if (released) return;
          released = true;
          leased.users--;
          if (leased.retired && leased.users === 0) dispose(leased);
        },
      };
    },

    destroyAll() {
      if (destroyed) return;
      destroyed = true;
      for (const entry of entries) dispose(entry);
      current.clear();
    },
  };
}
