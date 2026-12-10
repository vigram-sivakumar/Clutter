import { describe, expect, it } from 'vitest';
import { mediaResourceRequestUrl } from './mediaResourceRequestUrl';

describe('media resource request URL', () => {
  it('preserves exact encoded path and distinguishes only observation identity', () => {
    const path = 'asset://localhost/%2Fvault%2F%20%E6%96%87%23%3F%25.png';
    const first = mediaResourceRequestUrl(path, '["r",0]');
    expect(first).toBe(path + '?clutter_media_revision=%5B%22r%22%2C0%5D');
    expect(mediaResourceRequestUrl(path, '["r",0]')).toBe(first);
    expect(mediaResourceRequestUrl(path, '["r",1]')).not.toBe(first);
    expect(mediaResourceRequestUrl(path)).toBe(path);
  });

  it('supports the exact native HTTP asset origin without modifying the encoded path', () => {
    for (const origin of ['http://asset.localhost', 'https://asset.localhost']) {
      const url = origin + '/%2Fvault%2Freport.pdf';
      expect(mediaResourceRequestUrl(url, 'r:1')).toBe(url + '?clutter_media_revision=r%3A1');
    }
  });

  it('never decorates remote, immutable snapshot, data, blob or noncanonical URLs', () => {
    for (const url of [
      'https://example.com/image.png', 'https://asset.localhost.evil.test/file',
      'https://asset.localhost@evil.test/file', 'asset://other/file',
      'asset://localhost/file?other=1', 'asset://localhost/file#fragment',
      'clutter-snapshot-media://localhost/file', 'data:image/png;base64,AAA',
      'blob:app://localhost/id', '/vault/image.png',
    ]) expect(mediaResourceRequestUrl(url, 'r:1')).toBe(url);
  });
});
