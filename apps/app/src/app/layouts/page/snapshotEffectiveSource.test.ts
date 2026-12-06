import { describe, expect, it, vi } from 'vitest';
import type { BodySnapshot, EffectivePageState } from '@core/application/page/EffectivePageState';
import type { Vault } from '@core/vault/models/Vault';
import type { PreparedSnapshot } from '@features/collection/snapshots/SnapshotSource';
import { createEffectiveSnapshotSource } from './snapshotEffectiveSource';

describe('effective snapshot source — prepared media ownership', () => {
  it('forwards both verification and disposal instead of retaining the native stage', async () => {
    const root = { pageId: 'a', source: {}, markdown: 'body' } as BodySnapshot;
    const verifyMedia = vi.fn(async (_signal: AbortSignal) => {});
    const releaseMedia = vi.fn(async () => {});
    const validate = vi.fn(() => ({ current: true, durable: false }));
    const prepared: PreparedSnapshot = {
      job: { pageId: 'a', markdown: 'body' } as PreparedSnapshot['job'],
      fingerprint: 'a'.repeat(64), verifyMedia, releaseMedia, validate,
    };
    const effective = {
      getBodySnapshot: () => root,
      isBodySnapshotCurrent: () => true,
      subscribe: () => () => {},
    } as unknown as EffectivePageState;
    const vault = { getPage: () => ({ source: { markdown: 'body' } }) } as unknown as Vault;
    const source = createEffectiveSnapshotSource(effective, vault, async () => prepared);
    const signal = new AbortController().signal;
    const result = await source.prepare(root, signal);
    expect(result.validate()).toEqual({ current: true, durable: false });
    await result.verifyMedia?.(signal);
    await result.releaseMedia?.();
    expect(verifyMedia).toHaveBeenCalledWith(signal);
    expect(releaseMedia).toHaveBeenCalledOnce();
  });
});
