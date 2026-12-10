import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderPdfPageOptions } from './pdfPageRenderer';

const mock = vi.hoisted(() => ({
  getDocument: vi.fn(),
  renderPdfPage: vi.fn(),
  destroy: vi.fn(),
  cancel: vi.fn(),
  doc: { numPages: 1 },
}));

vi.mock('./pdfRuntime', () => ({
  getDocument: mock.getDocument,
  renderPdfPage: mock.renderPdfPage,
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mock.getDocument.mockReturnValue({ promise: Promise.resolve(mock.doc), destroy: mock.destroy });
  mock.renderPdfPage.mockReturnValue({ cancel: mock.cancel });
});

describe('on-demand PDF runtime', () => {
  it('does not start a document when closed before the cold runtime resolves', async () => {
    const { openPdfDocument, loadedPdfRuntime, loadPdfRuntime } = await import('./pdfWorker');
    expect(loadedPdfRuntime()).toBeUndefined();
    const handle = openPdfDocument('closed.pdf');
    const rejected = expect(handle.promise).rejects.toThrow('PDF load cancelled');
    await handle.destroy();
    await rejected;
    await loadPdfRuntime();
    expect(mock.getDocument).not.toHaveBeenCalled();
  });

  it('shares the cold module load while retaining independent document tasks', async () => {
    const { openPdfDocument, loadPdfRuntime, loadedPdfRuntime } = await import('./pdfWorker');
    const first = loadPdfRuntime();
    expect(loadPdfRuntime()).toBe(first);
    const a = openPdfDocument('a.pdf');
    const b = openPdfDocument('b.pdf');
    await expect(a.promise).resolves.toBe(mock.doc);
    await expect(b.promise).resolves.toBe(mock.doc);
    expect(loadedPdfRuntime()).toBe(await first);
    expect(mock.getDocument.mock.calls).toEqual([['a.pdf'], ['b.pdf']]);
    await a.destroy();
    await a.destroy();
    await b.destroy();
    expect(mock.destroy).toHaveBeenCalledTimes(2);
  });

  it('starts warm document loads synchronously and destroys an in-flight task once', async () => {
    const { openPdfDocument, loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    mock.getDocument.mockReturnValueOnce({ promise: new Promise(() => {}), destroy: mock.destroy });
    const handle = openPdfDocument('warm.pdf');
    expect(mock.getDocument).toHaveBeenCalledWith('warm.pdf');
    await handle.destroy();
    await handle.destroy();
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('never paints a cancelled cold render; warm renders retain the original cancellation handle', async () => {
    const { renderPdfPage } = await import('./pdfPageRenderer');
    const { loadPdfRuntime } = await import('./pdfWorker');
    const options = {} as RenderPdfPageOptions;
    const cold = renderPdfPage(options);
    cold.cancel();
    await loadPdfRuntime();
    expect(mock.renderPdfPage).not.toHaveBeenCalled();
    const warm = renderPdfPage(options);
    expect(mock.renderPdfPage).toHaveBeenCalledWith(options);
    warm.cancel();
    expect(mock.cancel).toHaveBeenCalledTimes(1);
  });
});


describe('PDF worker teardown ownership', () => {
  it('shares one pending destroy completion with every caller', async () => {
    const { openPdfDocument, loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    let complete!: () => void;
    mock.destroy.mockReturnValueOnce(new Promise<void>(resolve => { complete = resolve; }));
    const handle = openPdfDocument('shared.pdf');
    await handle.promise;
    const first = handle.destroy();
    const second = handle.destroy();
    expect(second).toBe(first);
    await Promise.resolve();
    expect(mock.destroy).toHaveBeenCalledTimes(1);
    complete();
    await first;
    await second;
    expect(handle.destroy()).toBe(first);
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });

  it('shares native destruction rejection without retrying the retired task', async () => {
    const { openPdfDocument, loadPdfRuntime } = await import('./pdfWorker');
    await loadPdfRuntime();
    mock.destroy.mockRejectedValueOnce(new Error('native destroy failure'));
    const handle = openPdfDocument('failed-destroy.pdf');
    await handle.promise;
    const first = handle.destroy();
    const second = handle.destroy();
    expect(second).toBe(first);
    await expect(first).rejects.toThrow('native destroy failure');
    await expect(second).rejects.toThrow('native destroy failure');
    expect(mock.destroy).toHaveBeenCalledTimes(1);
  });
});
