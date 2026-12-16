// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_UNSPLASH_PROXY_URL } from '@core/integrations/unsplash/UnsplashApi';
import { ImagePickerUnsplash } from './ImagePicker.Unsplash';
import { settleUnsplashThumbnails } from './testing/settleUnsplashThumbnails';

vi.mock('@shared/native-interaction/openExternalUrl', () => ({ openExternalUrl: vi.fn() }));

// The real UnsplashApi over a stubbed network — the selection must not depend on tracking succeeding.
const raw = {
  id: 'p1',
  urls: { small: 'https://images.unsplash.com/p1?ixid=x&w=400', regular: 'https://images.unsplash.com/p1?ixid=x&w=1080' },
  user: { name: 'Alex Doe', links: { html: 'https://unsplash.com/@alex' } },
  links: { download_location: 'https://api.unsplash.com/photos/p1/download?ixid=x' },
};

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  process.on('unhandledRejection', onUnhandled);
});
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  process.off('unhandledRejection', onUnhandled);
  unhandled.length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubNetwork(trackingResponse: () => Promise<unknown>) {
  const fetchMock = vi.fn((input: URL, _init?: RequestInit) => {
    // The picker opens on the Editorial feed (`/photos?page=`) and searches (`/search/photos`) once text is typed.
    if (input.pathname === '/search/photos' || input.pathname === '/photos') {
      return Promise.resolve({ ok: true, json: async () => ({ results: [raw] }) });
    }
    return trackingResponse();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe.each([
  ['the network is down', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['the proxy answers 503', () => Promise.resolve({ ok: false, status: 503 })],
  ['the proxy answers 429', () => Promise.resolve({ ok: false, status: 429 })],
])('picking a photo when %s', (_label, trackingResponse) => {
  it('still sets the cover immediately, sends exactly one tracking request, and raises no unhandled rejection', async () => {
    const fetchMock = stubNetwork(trackingResponse);
    const onSelect = vi.fn();
    const { container } = render(<ImagePickerUnsplash onSelect={onSelect} />);
    await settleUnsplashThumbnails(container);

    fireEvent.click(container.querySelector('img')!.closest('button')!);

    expect(onSelect).toHaveBeenCalledWith('https://images.unsplash.com/p1?ixid=x&w=4800', {
      name: 'Alex Doe',
      url: 'https://unsplash.com/@alex',
      downloadLocation: 'https://api.unsplash.com/photos/p1/download?ixid=x',
    });
    // The selection is synchronous; tracking is asynchronous and cannot delay it.
    await waitFor(() => {
      const tracking = fetchMock.mock.calls.filter(([url]) => String(url.href).includes('/download'));
      expect(tracking).toHaveLength(1);
      // Reported through the proxy, which holds the key: a plain GET with no credentials from the app.
      expect(tracking[0]![0].href).toBe(`${DEFAULT_UNSPLASH_PROXY_URL}/photos/p1/download?ixid=x`);
      expect(tracking[0]![1]).toBeUndefined();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(unhandled).toEqual([]);
  });
});
