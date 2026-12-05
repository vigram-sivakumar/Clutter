import type { SnapshotImage } from './SnapshotScheduler';

export interface SnapshotCacheKey {
  readonly pageId: string;
  readonly theme: 'light' | 'dark';
  readonly fingerprint: string;
}

/** Derived storage only. The service proves currentness and durable
 * eligibility for root and all dependencies before using this seam. */
export interface SnapshotCache {
  read(key: SnapshotCacheKey): Promise<SnapshotImage | undefined>;
  write(key: SnapshotCacheKey, image: SnapshotImage): Promise<void>;
  remove(pageId?: string): Promise<void>;
}
