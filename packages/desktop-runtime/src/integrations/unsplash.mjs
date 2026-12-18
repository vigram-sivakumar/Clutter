import { Fault, parseUnsplashCover } from '@clutter/core';
import { UnsplashRequestError, unsplashFailureKindForStatus } from './UnsplashRequestError.ts';

const proxy = 'https://unsplash-proxy.clutterapp.workers.dev';

function parsePhoto(value) {
  const cover = parseUnsplashCover({
    provider: 'unsplash',
    photoId: value?.id,
    src: value?.urls?.regular,
    photographer: value?.user?.name,
    profile: value?.user?.links?.html,
    downloadLocation: value?.links?.download_location,
  });
  // The thumbnail has the same CDN boundary as the main photo.
  const thumbnail = parseUnsplashCover({ ...cover, src: value.urls.small }).src;
  return { ...cover, thumbnail };
}

export function createUnsplashService(fetcher = fetch) {
  async function request(url, signal) {
    let response;
    try {
      const timeout = AbortSignal.timeout(9000);
      response = await fetcher(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        redirect: 'error',
      });
    } catch {
      throw new UnsplashRequestError('unreachable', 'Unsplash could not be reached.');
    }
    if (!response.ok)
      throw new UnsplashRequestError(unsplashFailureKindForStatus(response.status),
        'Unsplash request failed.', response.status);
    return response;
  }

  return {
    async browse(input, signal) {
      const action = input?.action;
      if (!['editorial', 'search', 'photo'].includes(action)) throw new Fault('INVALID_REQUEST');
      if (action === 'photo') {
        if (typeof input.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.id))
          throw new Fault('INVALID_REQUEST');
        const response = await request(new URL('/photos/' + input.id, proxy), signal);
        return parsePhoto(await response.json());
      }
      const { page = 1 } = input;
      if (!Number.isInteger(page) || page < 1 || page > 50) throw new Fault('INVALID_REQUEST');
      const url = new URL(action === 'editorial' ? '/photos' : '/search/photos', proxy);
      url.searchParams.set('page', String(page));
      if (action === 'search') {
        const query = typeof input.query === 'string' ? input.query.trim() : '';
        if (!query || query.length > 100 || /[\u0000-\u001f\u007f]/.test(query) ||
            !['portrait', 'landscape', 'squarish'].includes(input.orientation))
          throw new Fault('INVALID_REQUEST');
        url.searchParams.set('query', query);
        url.searchParams.set('orientation', input.orientation);
      }
      const response = await request(url, signal);
      const { results } = await response.json();
      if (!Array.isArray(results) || results.length > 30)
        throw new UnsplashRequestError('failed', 'Unexpected Unsplash photo list.');
      return results.map(parsePhoto);
    },
    async reportSelection(cover) {
      const photo = parseUnsplashCover(cover);
      const location = new URL(photo.downloadLocation);
      const url = new URL(location.pathname, proxy);
      url.search = location.search;
      await request(url);
    },
  };
}
