import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { CoreClient, SpaceService } from '@clutter/core';
import { qualifiedEngine } from '@clutter/editor/backend';
import { browserCodec, pageContent } from '@clutter/editor/browser';
import { SqliteStore } from '../src/sqlite-store.ts';
import { createUnsplashService } from '../src/integrations/unsplash.mjs';
import {
  unsplashCoverUrl, unsplashInitialDisplayUrl, unsplashDisplayUpgradeUrl,
} from '../../ui/src/components/image-picker/unsplashImageUrls.ts';

const photo = {
  id: 'test-photo1',
  urls: {
    small: 'https://images.unsplash.com/photo-test?w=200&ixid=abc',
    regular: 'https://images.unsplash.com/photo-test?w=1080&ixid=abc',
  },
  user: { name: 'Photographer', links: { html: 'https://unsplash.com/@photographer' } },
  links: { download_location: 'https://api.unsplash.com/photos/test-photo1/download?ixid=abc' },
};
const cover = {
  provider: 'unsplash', photoId: photo.id, src: photo.urls.regular,
  photographer: photo.user.name, profile: photo.user.links.html,
  downloadLocation: photo.links.download_location,
};

test('Unsplash adapter uses the existing Worker routes and validates photo references', async () => {
  const requests = [];
  const adapter = createUnsplashService(async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, 'error');
    return Response.json(url.pathname === '/photos/test-photo1' ? photo : { results: [photo] });
  });

  assert.deepEqual(await adapter.browse({ action: 'editorial' }), [{ ...cover, thumbnail: photo.urls.small }]);
  assert.deepEqual(await adapter.browse({ action: 'photo', id: photo.id }), { ...cover, thumbnail: photo.urls.small });
  await adapter.browse({ action: 'search', query: ' forest & lake ', page: 2, orientation: 'landscape' });
  await adapter.reportSelection(cover);
  assert.deepEqual(requests.map((url) => url.pathname), ['/photos', '/photos/test-photo1', '/search/photos', '/photos/test-photo1/download']);
  assert.equal(requests[2].searchParams.get('query'), 'forest & lake');
  assert.equal(requests[3].search, '?ixid=abc');
  assert.ok(requests.every((url) => url.origin === 'https://unsplash-proxy.clutterapp.workers.dev'));
  await assert.rejects(adapter.browse({ action: 'photo', id: '../health' }), { code: 'INVALID_REQUEST' });
  await assert.rejects(adapter.reportSelection({ ...cover, downloadLocation: 'https://example.test/a' }), { code: 'INVALID_REQUEST' });
  assert.equal(requests.length, 4);
});

test('Unsplash cover is accepted through Core, read by the editor and reported once on exact retry', async () => {
  let store = SqliteStore.createDisposable();
  const directory = store.directory;
  const selected = [];
  const options = {
    newGrant: () => 'grant-test',
    onCoverSelected: async (record) => { selected.push(record); },
  };
  let service = new SpaceService(store, qualifiedEngine, options);
  const principal = { spaceId: store.spaceId, peerId: 'ui', scopes: ['read', 'write'] };
  const base = { apiVersion: 1, spaceId: store.spaceId, pageId: 'note' };
  const client = new CoreClient((command) => service.execute(command, principal));
  const accept = async (command) => {
    const result = await client.execute({ ...base, ...command });
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.value;
  };
  try {
    const initial = await accept({
      method: 'page.create', operationId: 'create', kind: 'note',
      content: pageContent('Title', 'Original text', { title: 'title', body: 'body' }), properties: {},
    });
    const change = {
      method: 'page.update', operationId: 'cover', expectedHead: initial.head, patch: { cover },
    };
    const saved = await accept(change);
    assert.deepEqual(await accept(change), saved);
    assert.deepEqual(JSON.parse(JSON.stringify(selected)), [cover]);
    assert.equal((await client.execute({ ...base, ...change, operationId: 'stale' })).error.code, 'CONFLICT');
    await assert.rejects(client.execute({
      ...base, ...change, operationId: 'invalid-cover',
      patch: { cover: { ...cover, src: 'https://example.test/image' } },
    }), { code: 'INVALID_REQUEST' });

    store.close();
    store = SqliteStore.reopenDisposable(directory);
    service = new SpaceService(store, qualifiedEngine, options);
    assert.deepEqual(JSON.parse(JSON.stringify((await accept({ method: 'page.read' })).cover)), cover);
    const checkout = await accept({ method: 'editor.open', contextId: 'ctx' });
    const doc = browserCodec.read(checkout);
    try {
      assert.deepEqual(JSON.parse(JSON.stringify(browserCodec.projection(doc, 'notes').cover)), cover);
    } finally {
      doc.destroy();
    }
    await accept({ method: 'page.update', operationId: 'remove', expectedHead: saved.head, patch: { cover: null } });
    assert.equal((await accept({ method: 'page.read' })).cover, undefined);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Unsplash cover display requests only the useful image tier and preserves attribution parameters', () => {
  const canonical = unsplashCoverUrl(cover.src);
  const initial = unsplashInitialDisplayUrl(canonical);
  const widthOf = (url) => new URL(url).searchParams.get('w');
  assert.equal(widthOf(canonical), '4800');
  assert.equal(widthOf(initial), '1080');
  assert.equal(widthOf(unsplashInitialDisplayUrl(canonical, 'thumb')), '200');
  const geometry = { naturalWidth: 1080, naturalHeight: 540, width: 600, height: 600, pixelRatio: 2 };
  const sharper = unsplashDisplayUpgradeUrl(canonical, initial, geometry);
  assert.equal(widthOf(sharper), '2400');
  assert.equal(new URL(sharper).searchParams.get('ixid'), 'abc');
  assert.equal(unsplashDisplayUpgradeUrl(canonical, initial, { ...geometry, naturalWidth: 800 }), null);
  assert.equal(unsplashDisplayUpgradeUrl(canonical, sharper, {
    ...geometry, naturalWidth: 2400, naturalHeight: 1200, width: 200, height: 200,
  }), null);
});
