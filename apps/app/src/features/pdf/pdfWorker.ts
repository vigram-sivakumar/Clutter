import type { PDFDocumentProxy } from 'pdfjs-dist';
import { readSnapshotPdfRange, snapshotPdfLength } from './snapshotPdfRange';

type PdfRuntime = typeof import('./pdfRuntime');
type PdfTask = ReturnType<PdfRuntime['getDocument']>;
let loaded: PdfRuntime | undefined;
let pending: Promise<PdfRuntime> | undefined;

/** One module load shared by every PDF consumer, not a document cache. */
export function loadPdfRuntime(): Promise<PdfRuntime> {
  if (loaded) return Promise.resolve(loaded);
  if (!pending) {
    pending = import('./pdfRuntime').then((runtime) => {
      loaded = runtime;
      return runtime;
    }).finally(() => { pending = undefined; });
  }
  return pending;
}

export function loadedPdfRuntime(): PdfRuntime | undefined {
  return loaded;
}

export interface PdfLoadingHandle {
  readonly promise: Promise<PDFDocumentProxy>;
  destroy(): Promise<void>;
}

/** An immediate cancellation handle, including while the module is loading.
 * Once loaded, start the native task synchronously, with no extra render delay. */
export function openPdfDocument(url: string): PdfLoadingHandle {
  let cancelled = false;
  let task: PdfTask | undefined;
  const controller = new AbortController();
  let teardown: Promise<void> | undefined;
  // Range failure, cache eviction and viewer teardown converge here.
  // All callers observe the same completion, including native rejection.
  function destroy(): Promise<void> {
    if (teardown) return teardown;
    cancelled = true;
    // Publish the single-flight promise before invoking native teardown.
    teardown = Promise.resolve().then(async () => {
      controller.abort();
      const retiring = task;
      task = undefined;
      await retiring?.destroy();
    });
    return teardown;
  }
  const start = (runtime: PdfRuntime) => {
    if (cancelled) throw new Error('PDF load cancelled');
    // The isolated raster renderer uses bounded immutable local PDF bytes.
    // Pass them to the same PDF.js document loader instead of re-fetching
    // the original path (or widening connect-src for data URLs).
    const frozenPrefix = 'data:application/pdf;base64,';
    const stagedLength = snapshotPdfLength(url);
    if (stagedLength !== undefined) {
      const range = new (class extends runtime.PDFDataRangeTransport {
        override requestDataRange(begin: number, end: number) {
          void readSnapshotPdfRange(url, begin, end, controller.signal).then(bytes => {
            if (!controller.signal.aborted) this.onDataRange(begin, bytes);
          }).catch(() => {
            void destroy().catch(() => {});
          });
        }
        override abort() { controller.abort(); }
      })(stagedLength, new Uint8Array(0));
      task = runtime.getDocument({ range, rangeChunkSize: 256 * 1024, disableAutoFetch: true, disableStream: true });
    } else if (url.startsWith(frozenPrefix)) {
      const encoded = url.slice(frozenPrefix.length);
      if (encoded.length > 1_398_104) throw new Error('Frozen PDF exceeds snapshot budget');
      const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
      task = runtime.getDocument({ data: bytes });
    } else {
      task = runtime.getDocument(url);
    }
    return task.promise;
  };
  let promise: Promise<PDFDocumentProxy>;
  try {
    promise = loaded ? start(loaded) : loadPdfRuntime().then(start);
  } catch (error) {
    promise = Promise.reject(error);
  }
  return {
    promise,
    destroy,
  };
}
