// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression coverage for a real, confirmed bug: cancelling an in-flight
 * PDF page render while its text-layer phase is still running produced a
 * genuine unhandled promise rejection — `AbortException: TextLayer task
 * cancelled` — because `renderPdfPage`'s own async IIFE `await`ed
 * `textLayerBuilder.render(viewport)` with no `try`/`catch`, inside a body
 * invoked via `void (async () => {...})()`. `TextLayerBuilder.cancel()`
 * (pdf.js's own behavior) rejects that exact in-flight `render()` promise,
 * and nothing was there to catch it.
 *
 * This is a pre-existing defect in the rendering primitive itself, not
 * something specific to any one caller — `PdfEmbedWidget.ts`'s own
 * `renderCurrentPage` calls `renderHandle?.cancel()` before starting a
 * fresh render on every page-nav *and* on every resize commit, so any of
 * those, landing while the text-layer phase is mid-flight, could trigger
 * it. Fixed by wrapping the awaited call in `try`/`catch`, mirroring the
 * exact same "a cancelled render rejects by design, nothing to surface"
 * contract `renderTask.promise.catch(() => {})` already established for
 * the canvas half.
 */

const pdfjsMock = vi.hoisted(() => {
  let rejectRender: ((reason: unknown) => void) | null = null;
  return { rejectRender: (reason: unknown) => rejectRender?.(reason), setRejecter: (fn: (reason: unknown) => void) => (rejectRender = fn) };
});

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.mjs' }));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => { throw new Error('unexpected document open'); },
  OutputScale: class {
    sx = 1;
    sy = 1;
    get scaled() {
      return false;
    }
  },
}));

vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => {
  class FakeTextLayerBuilder {
    div: HTMLDivElement;
    constructor() {
      this.div = document.createElement('div');
    }
    render(): Promise<void> {
      // Never resolves on its own — only ever settled by the test calling
      // `pdfjsMock.rejectRender(...)`, simulating exactly what pdf.js's
      // own `TextLayerBuilder.cancel()` does to an in-flight `render()`.
      return new Promise((_resolve, reject) => {
        pdfjsMock.setRejecter(reject);
      });
    }
    cancel(): void {
      const AbortException = class extends Error {
        constructor() {
          super('TextLayer task cancelled.');
          this.name = 'AbortException';
        }
      };
      pdfjsMock.rejectRender(new AbortException());
    }
  }
  return { TextLayerBuilder: FakeTextLayerBuilder };
});

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('renderPdfPage — cancelling mid-text-layer-render never produces an unhandled rejection', () => {
  afterEach(() => {
    vi.resetModules();
  });

  it('calling cancel() while the text-layer render is still in flight does not reject unhandled', async () => {
    const { loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    const { renderPdfPage } = await import('./pdfPageRenderer');

    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    const canvas = document.createElement('canvas');
    canvas.getContext = (() => ({})) as unknown as HTMLCanvasElement['getContext'];
    const textLayerContainer = document.createElement('div');
    const containerEl = document.createElement('div');
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, scale }),
      render: () => ({ promise: new Promise<void>(() => {}), cancel: vi.fn() }),
    };

    const handle = renderPdfPage({
      page: page as never,
      canvas,
      textLayerContainer,
      containerEl,
      scale: 1,
    });

    await flushMicrotasks(); // let the async IIFE reach the text-layer render() await

    // The exact trigger: a caller (PdfEmbedWidget.ts's renderCurrentPage,
    // on a resize commit or a page-nav) cancels a render whose text-layer
    // phase hasn't settled yet.
    handle.cancel();

    await flushMicrotasks();
    await new Promise((resolve) => setTimeout(resolve, 0));

    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});


describe('renderPdfPage failure admission', () => {
  it('reports setup and canvas failures without mistaking them for a painted page', async () => {
    const { loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    const { renderPdfPage } = await import('./pdfPageRenderer');
    const canvas = document.createElement('canvas');
    canvas.getContext = (() => ({})) as unknown as HTMLCanvasElement['getContext'];
    const textLayerContainer = document.createElement('div');
    const containerEl = document.createElement('div');
    const onFailure = vi.fn();
    const error = new Error('setup');
    const handle = renderPdfPage({
      page: { getViewport: () => { throw error; } } as never,
      canvas, textLayerContainer, containerEl, scale: 1, onFailure,
    });
    await flushMicrotasks();
    expect(onFailure).toHaveBeenCalledWith('canvas', error);
    expect(canvas.dataset.pdfPainted).toBeUndefined();
    handle.cancel();
    onFailure.mockClear();
    const renderError = new Error('paint');
    const task = renderPdfPage({
      page: {
        getViewport: () => ({ width: 600, height: 800, scale: 1 }),
        render: () => ({ promise: Promise.reject(renderError), cancel: vi.fn() }),
      } as never,
      canvas, textLayerContainer, containerEl, scale: 1, onFailure,
    });
    await flushMicrotasks();
    expect(onFailure).toHaveBeenCalledWith('canvas', renderError);
    expect(canvas.dataset.pdfPainted).toBeUndefined();
    task.cancel();
    task.cancel();
    await flushMicrotasks();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('keeps painted pixels when the text layer fails independently', async () => {
    const { loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    const { renderPdfPage } = await import('./pdfPageRenderer');
    const canvas = document.createElement('canvas');
    canvas.getContext = (() => ({})) as unknown as HTMLCanvasElement['getContext'];
    const textLayerContainer = document.createElement('div');
    const onFailure = vi.fn();
    const handle = renderPdfPage({
      page: {
        getViewport: () => ({ width: 600, height: 800, scale: 1 }),
        render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
      } as never,
      canvas, textLayerContainer, containerEl: document.createElement('div'), scale: 1, onFailure,
    });
    await flushMicrotasks();
    const error = new Error('text');
    pdfjsMock.rejectRender(error);
    await flushMicrotasks();
    expect(onFailure).toHaveBeenCalledWith('text', error);
    expect(canvas.dataset.pdfPainted).toBe('true');
    expect(textLayerContainer.children).toHaveLength(0);
    handle.cancel();
  });
});


describe('PDF surface retirement', () => {
  it('cancels owned text without clearing retained pixels, then releases a retired canvas', async () => {
    const { loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    const { renderPdfPage, releasePdfCanvas } = await import('./pdfPageRenderer');
    const canvas = document.createElement('canvas');
    canvas.getContext = (() => ({})) as unknown as HTMLCanvasElement['getContext'];
    const textLayerContainer = document.createElement('div');
    const cancel = vi.fn();
    const handle = renderPdfPage({
      page: {
        getViewport: () => ({ width: 600, height: 800, scale: 1 }),
        render: () => ({ promise: Promise.resolve(), cancel }),
      } as never,
      canvas, textLayerContainer, containerEl: document.createElement('div'), scale: 1,
    });
    await flushMicrotasks();
    expect(canvas.dataset.pdfPainted).toBe('true');
    expect(textLayerContainer.children).toHaveLength(1);
    handle.cancel();
    handle.cancel();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(textLayerContainer.children).toHaveLength(0);
    expect(canvas.width).toBe(600);
    expect(canvas.height).toBe(800);
    releasePdfCanvas(canvas);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(canvas.style.width).toBe('600px');
    expect(canvas.dataset.pdfPainted).toBeUndefined();
  });
});
