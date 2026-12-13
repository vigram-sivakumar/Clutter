// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadImageElement } from './loadImageElement';

afterEach(() => vi.useRealTimers());

function pendingDecode(image: HTMLImageElement) {
  let finish!: () => void;
  Object.defineProperty(image, 'decode', {
    value: vi.fn(() => new Promise<void>(resolve => { finish = resolve; })),
  });
  return () => finish();
}

describe('loadImageElement', () => {
  it('publishes the original element once after decode and retires listeners', async () => {
    const image = new Image();
    const finish = pendingDecode(image);
    const onReady = vi.fn(), onFailure = vi.fn();
    loadImageElement(image, 'https://example.com/image.jpg', { onReady, onFailure });
    image.dispatchEvent(new Event('load'));
    image.dispatchEvent(new Event('load'));
    expect(image.decode).toHaveBeenCalledTimes(1);
    expect(onReady).not.toHaveBeenCalled();
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith(image);
    expect(image.onload).toBeNull();
    expect(image.onerror).toBeNull();
    image.dispatchEvent(new Event('error'));
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('aborts an in-flight decode without publishing or calling failure', async () => {
    const image = new Image(), controller = new AbortController();
    const finish = pendingDecode(image);
    const onReady = vi.fn(), onFailure = vi.fn();
    loadImageElement(image, 'https://example.com/image.jpg', { signal: controller.signal, onReady, onFailure });
    image.dispatchEvent(new Event('load'));
    controller.abort();
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(onReady).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
    expect(image.onload).toBeNull();
    expect(image.onerror).toBeNull();
  });

  it('lets an error or timeout retire a pending decode exactly once', async () => {
    vi.useFakeTimers();
    for (const failure of ['error', 'timeout']) {
      const image = new Image();
      const finish = pendingDecode(image);
      const onReady = vi.fn(), onFailure = vi.fn();
      loadImageElement(image, 'https://example.com/image.jpg', { timeoutMs: 100, onReady, onFailure });
      image.dispatchEvent(new Event('load'));
      if (failure === 'error') image.dispatchEvent(new Event('error'));
      else vi.advanceTimersByTime(100);
      finish();
      await Promise.resolve();
      await Promise.resolve();
      vi.advanceTimersByTime(100);
      expect(onReady).not.toHaveBeenCalled();
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(image.onload).toBeNull();
      expect(image.onerror).toBeNull();
    }
  });

  it('can validate synchronously, and never requests an already aborted image', () => {
    const image = new Image(), controller = new AbortController();
    const onReady = vi.fn(), onFailure = vi.fn();
    controller.abort();
    loadImageElement(image, 'https://example.com/image.jpg', { signal: controller.signal, onReady, onFailure });
    expect(image.getAttribute('src')).toBeNull();
    loadImageElement(image, 'https://example.com/image.jpg', { decode: false, onReady, onFailure });
    image.dispatchEvent(new Event('load'));
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith(image);
    expect(onFailure).not.toHaveBeenCalled();
  });
});
