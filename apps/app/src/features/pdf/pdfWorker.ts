import type { PDFDocumentProxy } from 'pdfjs-dist';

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
  const start = (runtime: PdfRuntime) => {
    if (cancelled) throw new Error('PDF load cancelled');
    task = runtime.getDocument(url);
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
    async destroy() {
      if (cancelled) return;
      cancelled = true;
      await task?.destroy();
    },
  };
}
