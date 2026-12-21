import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaResources } from '../../ui/src/components/image-picker/mediaResources.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(options = {}) {
  const made = [], revoked = [];
  const resources = createMediaResources({ ...options,
    createUrl: blob => { const url = 'blob:test-' + made.length; made.push({ url, blob }); return url; },
    revokeUrl: url => revoked.push(url),
  });
  return { resources, made, revoked };
}

test('media shares scoped reads and stable URLs across consumers and warm remounts', async () => {
  const { resources, made, revoked } = fixture();
  const scope = {}, blob = new Blob(['image']);
  let reads = 0, finish;
  const load = () => { reads++; return new Promise(resolve => { finish = resolve; }); };
  const first = resources.reference(scope, ['page', 'hash'], load, 'hash');
  const second = resources.reference(scope, ['page', 'hash'], load, 'hash');
  const releaseA = first.subscribe(() => {}), releaseB = second.subscribe(() => {});
  assert.equal(reads, 1);
  finish(blob); await tick();
  assert.equal(first.getSnapshot().status, 'loaded');
  assert.equal(first.getSnapshot().src, second.getSnapshot().src);
  releaseA(); releaseB();
  const returning = resources.reference(scope, ['page', 'hash'], load, 'hash');
  assert.equal(returning.getSnapshot().src, 'blob:test-0', 'warm source is synchronously available');
  const releaseC = returning.subscribe(() => {});
  assert.equal(reads, 1);
  assert.equal(made.length, 1);
  assert.deepEqual(revoked, []);
  releaseC(); resources.clear();
  assert.deepEqual(revoked, ['blob:test-0']);
});

test('shared immutable content still authorises new references and reader scopes', async () => {
  const { resources, made } = fixture();
  const scope = {}; let reads = 0;
  const load = async () => { reads++; return new Blob(['image']); };
  const a = resources.reference(scope, ['page-a', 'attachment-a'], load, 'hash');
  const releaseA = a.subscribe(() => {}); await tick();
  let grant;
  const b = resources.reference(scope, ['page-b', 'attachment-b'], () => {
    reads++; return new Promise(resolve => { grant = resolve; });
  }, 'hash');
  const releaseB = b.subscribe(() => {});
  assert.equal(b.getSnapshot().status, 'loading', 'same hash cannot bypass Core');
  grant(new Blob(['image'])); await tick();
  assert.equal(b.getSnapshot().src, a.getSnapshot().src);
  assert.equal(reads, 2); assert.equal(made.length, 1);
  const refused = resources.reference(scope, ['private', 'attachment'], async () => { throw Error('FORBIDDEN'); }, 'hash');
  const releaseRefused = refused.subscribe(() => {}); await tick();
  assert.equal(refused.getSnapshot().status, 'failed');
  assert.equal(refused.getSnapshot().src, undefined);
  const otherScope = resources.reference({}, ['page-a', 'attachment-a'], load, 'hash');
  const releaseOther = otherScope.subscribe(() => {}); await tick();
  assert.notEqual(otherScope.getSnapshot().src, a.getSnapshot().src);
  releaseA(); releaseB(); releaseOther(); releaseRefused(); resources.clear();
});

test('eviction cannot revoke mounted media, and the last lease releases evicted bytes', async () => {
  const { resources, revoked } = fixture({ max: 1, maxBytes: 3 });
  const scope = {};
  const a = resources.reference(scope, ['a'], async () => new Blob(['aaa']));
  const releaseA = a.subscribe(() => {}); await tick();
  const src = a.getSnapshot().src;
  const b = resources.reference(scope, ['b'], async () => new Blob(['bbb']));
  const releaseB = b.subscribe(() => {}); await tick();
  assert.deepEqual(revoked, []);
  assert.equal(a.getSnapshot().src, src);
  releaseA(); assert.deepEqual(revoked, [src]);
  releaseB(); resources.clear();
  assert.equal(revoked.length, 2);
});

test('invalidation and shutdown retire pending reads without publishing stale URLs', async () => {
  const { resources, made } = fixture();
  const scope = {}; let finish;
  const source = resources.reference(scope, ['page', 'hash'], () => new Promise(resolve => { finish = resolve; }));
  const release = source.subscribe(() => {});
  resources.invalidate(scope, 'page');
  finish(new Blob(['late'])); await tick();
  assert.equal(source.getSnapshot().status, 'failed');
  assert.equal(made.length, 0);
  release();
  let afterClose;
  const second = resources.reference(scope, ['other'], () => new Promise(resolve => { afterClose = resolve; }));
  const releaseSecond = second.subscribe(() => {});
  resources.clear(); afterClose(new Blob(['late'])); await tick();
  assert.equal(made.length, 0); releaseSecond();
});

test('unmounting during a read and returning deduplicates inflight work', async () => {
  const { resources, made } = fixture();
  const scope = {}; let finish, reads = 0;
  const load = () => { reads++; return new Promise(resolve => { finish = resolve; }); };
  const source = resources.reference(scope, ['page'], load);
  source.subscribe(() => {})();
  const release = source.subscribe(() => {});
  finish(new Blob(['ready'])); await tick();
  assert.equal(reads, 1); assert.equal(made.length, 1);
  assert.equal(source.getSnapshot().status, 'loaded');
  release(); resources.clear();
});

test('cache pressure does not cancel mounted inflight media', async () => {
  const { resources, revoked } = fixture({ max: 1, maxBytes: 3 });
  const scope = {}; let finishA, finishB;
  const a = resources.reference(scope, ['a'], () => new Promise(resolve => { finishA = resolve; }));
  const b = resources.reference(scope, ['b'], () => new Promise(resolve => { finishB = resolve; }));
  const releaseA = a.subscribe(() => {}), releaseB = b.subscribe(() => {});
  finishA(new Blob(['aaa'])); finishB(new Blob(['bbb'])); await tick();
  assert.equal(a.getSnapshot().status, 'loaded');
  assert.equal(b.getSnapshot().status, 'loaded');
  assert.deepEqual(revoked, []);
  releaseA(); releaseB(); resources.clear();
  assert.equal(revoked.length, 2);
});

test('a failed source retries once for its shared consumers after association becomes available', async () => {
  const { resources } = fixture();
  const scope = {}; let ready = false, reads = 0;
  const load = async () => { reads++; if (!ready) throw Error('NOT_ASSOCIATED'); return new Blob(['image']); };
  const a = resources.reference(scope, ['page', 'image'], load);
  const b = resources.reference(scope, ['page', 'image'], load);
  const releaseA = a.subscribe(() => {}), releaseB = b.subscribe(() => {});
  await tick(); assert.equal(a.getSnapshot().status, 'failed');
  ready = true; a.retry(); b.retry(); await tick();
  assert.equal(reads, 2);
  assert.equal(a.getSnapshot().status, 'loaded');
  assert.equal(a.getSnapshot().src, b.getSnapshot().src);
  resources.invalidate(scope, 'page'); a.retry(); await tick();
  assert.equal(reads, 2, 'an invalidated reference cannot revive itself');
  releaseA(); releaseB(); resources.clear();
});

test('display URL allocation failure does not strand a pin and remains retryable', async () => {
  let fail = true, revoked = 0;
  const resources = createMediaResources({ createUrl: () => { if (fail) throw Error('ALLOCATION_FAILED'); return 'blob:retry'; },
    revokeUrl: () => { revoked++; } });
  const source = resources.reference({}, ['page'], async () => new Blob(['image']));
  const release = source.subscribe(() => {}); await tick();
  assert.equal(source.getSnapshot().status, 'failed');
  fail = false; source.retry(); await tick();
  assert.equal(source.getSnapshot().src, 'blob:retry');
  release(); resources.clear(); assert.equal(revoked, 1);
});

test('a warm byte-only result reports URL allocation failure through source state', async () => {
  const resources = createMediaResources({ createUrl: () => { throw Error('ALLOCATION_FAILED'); } });
  const source = resources.reference({}, ['page'], async () => new Blob(['image']));
  source.subscribe(() => {})(); await tick();
  let release;
  assert.doesNotThrow(() => { release = source.subscribe(() => {}); });
  assert.equal(source.getSnapshot().status, 'failed');
  release(); resources.clear();
});

test('warm acquisitions update library recency so less recently used idle media is evicted', async () => {
  const { resources, revoked } = fixture({ max: 2 });
  const scope = {};
  const source = id => resources.reference(scope, [id], async () => new Blob([id]));
  const a = source('a'), b = source('b');
  const releaseA = a.subscribe(() => {}); await tick(); releaseA();
  const releaseB = b.subscribe(() => {}); await tick(); releaseB();
  a.subscribe(() => {})();
  const c = source('c'), releaseC = c.subscribe(() => {}); await tick(); releaseC();
  assert.deepEqual(revoked, ['blob:test-1']);
  resources.clear();
});
