import { invoke } from '@tauri-apps/api/core';
import type { SnapshotCache, SnapshotCacheKey } from './SnapshotCache';
import type { SnapshotImage } from './SnapshotScheduler';
import { decodeSnapshotPng } from './nativeSnapshotCapture';

/** Bound to one Space root. Native code owns filenames, limits, integrity,
 * atomic replacement and eviction; no fs plugin scope is added. */
export class TauriSnapshotCache implements SnapshotCache {
  constructor(private readonly rootPath: string) {}

  async read(key: SnapshotCacheKey): Promise<SnapshotImage | undefined> {
    try {
      const result = await invoke<ArrayBuffer>('snapshot_cache_read', { rootPath: this.rootPath, ...key });
      if (!result.byteLength) return undefined;
      return decodeSnapshotPng(new Uint8Array(result));
    } catch {
      return undefined; // cache errors never prevent rendering
    }
  }

  async write(key: SnapshotCacheKey, image: SnapshotImage): Promise<void> {
    await invoke('snapshot_cache_write', image.png, {
      headers: {
        root: encodeURIComponent(this.rootPath),
        page: encodeURIComponent(key.pageId),
        theme: key.theme,
        fingerprint: key.fingerprint,
      },
    });
  }

  async remove(pageId?: string): Promise<void> {
    await invoke('snapshot_cache_remove', { rootPath: this.rootPath, pageId: pageId ?? null });
  }
}
