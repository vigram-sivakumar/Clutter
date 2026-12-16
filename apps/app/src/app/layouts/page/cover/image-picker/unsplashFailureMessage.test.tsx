// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  UnsplashRequestError,
  type UnsplashFailureKind,
} from '@core/integrations/unsplash/UnsplashRequestError';
import { ImagePickerLink } from './ImagePicker.Link';
import { ImagePickerUnsplash } from './ImagePicker.Unsplash';
import { settleUnsplashThumbnails } from './testing/settleUnsplashThumbnails';
import { unsplashFailureMessage } from './unsplashFailureMessage';

const { searchMock, getPhotoMock } = vi.hoisted(() => ({
  searchMock: vi.fn(),
  getPhotoMock: vi.fn(),
}));
vi.mock('@core/integrations/unsplash/UnsplashApi', () => ({
  UNSPLASH_SHUFFLE_MAX_PAGE: 11,
  // The picker opens on the Editorial feed and searches once text is typed; both fail the same way here.
  listEditorialPhotos: searchMock,
  searchPhotos: searchMock,
  getPhoto: getPhotoMock,
  trackPhotoDownload: vi.fn().mockResolvedValue(true),
}));
vi.mock('@shared/native-interaction/openExternalUrl', () => ({
  openExternalUrl: vi.fn(),
}));

const failure = (kind: UnsplashFailureKind, status?: number) =>
  new UnsplashRequestError(kind, `internal detail for ${kind}`, status);

const SEARCH_COPY: Record<UnsplashFailureKind, string> = {
  'rate-limited':
    'Unsplash request limit reached. Wait a few minutes, then try again',
  unreachable: 'Couldn’t load Unsplash images. Try again',
  unavailable: 'Couldn’t load Unsplash images. Try again in a few minutes',
  'not-configured': 'Unsplash isn’t available right now',
  'not-found': 'Couldn’t load Unsplash images. Try again',
  failed: 'Couldn’t load Unsplash images. Try again',
};

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('unsplashFailureMessage', () => {
  it.each(Object.entries(SEARCH_COPY) as Array<[UnsplashFailureKind, string]>)(
    'words "%s" for the search picker',
    (kind, copy) => {
      expect(unsplashFailureMessage(failure(kind), 'search')).toBe(copy);
    }
  );

  it('words the pasted-link picker for what the user was doing', () => {
    expect(unsplashFailureMessage(failure('not-found', 404), 'link')).toBe(
      'Couldn’t add this image. Try again later'
    );
    expect(unsplashFailureMessage(failure('not-configured'), 'link')).toBe(
      'Unsplash links can’t be added right now. Use an image address instead'
    );
    expect(unsplashFailureMessage(failure('failed', 418), 'link')).toBe('Couldn’t add this image. Try again later');
    // The pasted-link picker takes any address, so its generic failures never name Unsplash.
    expect(unsplashFailureMessage(failure('rate-limited'), 'link')).toBe(
      'Couldn’t add this image. Try again later'
    );
    expect(unsplashFailureMessage(failure('unreachable'), 'link')).toBe('Couldn’t add this image. Try again later');
    expect(unsplashFailureMessage(failure('unavailable'), 'link')).toBe(
      'Couldn’t add this image. Try again later'
    );
  });

  it('gives anything that is not an Unsplash error the neutral failure, and never its text', () => {
    for (const error of [
      new Error('TypeError: boom with secret-token'),
      'plain string secret-token',
      null,
      undefined,
      { message: 'secret-token' },
    ]) {
      const message = unsplashFailureMessage(error, 'search');

      expect(message).toBe(SEARCH_COPY.failed);
      expect(message).not.toContain('secret-token');
    }
  });

  it('follows the writing principles: sentence case, no ending period, typographic apostrophes', () => {
    for (const kind of Object.keys(SEARCH_COPY) as UnsplashFailureKind[]) {
      for (const context of ['search', 'link'] as const) {
        const message = unsplashFailureMessage(failure(kind), context);

        expect(message).not.toMatch(/[.!]$/);
        expect(message).not.toContain("'");
        expect(message).not.toMatch(/Oops|!/);
      }
    }
  });

  it('logs the kind and status for developers, and nothing from the message, the address or what was typed', () => {
    const warn = vi.mocked(console.warn);
    const error = new UnsplashRequestError(
      'rate-limited',
      'GET https://proxy.example.test/search/photos?query=private-words failed',
      429
    );

    unsplashFailureMessage(error, 'search');

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('Unsplash request failed.', {
      kind: 'rate-limited',
      status: 429,
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private-words');
  });
});

describe('the search picker when a request fails', () => {
  it.each([
    ['429', failure('rate-limited', 429), SEARCH_COPY['rate-limited']],
    ['no answer', failure('unreachable'), SEARCH_COPY.unreachable],
    ['503', failure('unavailable', 503), SEARCH_COPY.unavailable],
    ['502', failure('unavailable', 502), SEARCH_COPY.unavailable],
    ['504', failure('unavailable', 504), SEARCH_COPY.unavailable],
    ['an unexpected answer', failure('failed'), SEARCH_COPY.failed],
    [
      'an error that is not an Unsplash one',
      new Error('internal stack detail'),
      SEARCH_COPY.failed,
    ],
  ])(
    'shows the message for %s, not the internal error',
    async (_label, error, copy) => {
      searchMock.mockRejectedValue(error);
      const { container } = render(<ImagePickerUnsplash onSelect={vi.fn()} />);

      expect(await screen.findByText(copy)).toBeInTheDocument();
      expect(container.textContent).not.toContain('internal');
      expect(container.querySelector('img')).toBeNull();
    }
  );

  it('recovers from a failed request and settles the next search result', async () => {
    searchMock.mockRejectedValueOnce(failure('unreachable'));
    const photo = {
      id: 'p1',
      urls: {
        small: 'https://images.unsplash.com/p1?w=400',
        regular: 'https://images.unsplash.com/p1?w=1080',
      },
      user: { name: 'Alex Doe', links: { html: 'https://unsplash.com/@alex' } },
      links: {
        downloadLocation: 'https://api.unsplash.com/photos/p1/download?ixid=x',
      },
    };
    searchMock.mockResolvedValueOnce([photo]);
    const { container } = render(<ImagePickerUnsplash onSelect={vi.fn()} />);

    await screen.findByText(SEARCH_COPY.unreachable);
    fireEvent.change(container.querySelector('input')!, {
      target: { value: 'sea' },
    });

    await settleUnsplashThumbnails(container);
    expect(screen.queryByText(SEARCH_COPY.unreachable)).toBeNull();
  });
});

describe('the pasted-link picker when a lookup fails', () => {
  const PAGE = 'https://unsplash.com/photos/Dwu85P9SOIk';
  const submit = () => {
    fireEvent.change(screen.getByPlaceholderText('Paste image URL'), {
      target: { value: PAGE },
    });
    fireEvent.click(screen.getByText('Add'));
  };

  it.each([
    ['429', failure('rate-limited', 429), 'Couldn’t add this image. Try again later'],
    ['a 503', failure('unavailable', 503), 'Couldn’t add this image. Try again later'],
    [
      'an unknown photo',
      failure('not-found', 404),
      'Couldn’t add this image. Try again later',
    ],
    [
      'an unexpected answer',
      failure('failed'),
      'Couldn’t add this image. Try again later',
    ],
    [
      'an error that is not an Unsplash one',
      new Error('internal stack detail'),
      'Couldn’t add this image. Try again later',
    ],
  ])(
    'shows the message for %s as an alert, sets nothing, and lets the user try again',
    async (_label, error, copy) => {
      getPhotoMock.mockRejectedValue(error);
      const onSubmit = vi.fn();
      render(<ImagePickerLink onSubmit={onSubmit} />);

      submit();

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(copy);
      expect(alert.textContent).not.toContain('internal');
      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
    }
  );
});
