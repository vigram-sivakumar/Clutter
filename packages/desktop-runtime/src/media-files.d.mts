import type { Buffer } from 'node:buffer';
import type { AssetMeta } from '../../core/src/contracts.ts';
export type AssetFileHost = {
  dir: string;
  phase: (name: string, command: unknown) => Promise<void>;
};
export function syncDirectory(path: string): void;
export function directories(
  host: Pick<AssetFileHost, 'dir'>,
  options?: { create?: boolean }
): { media: string; objects: string; staging: string };
export function readObject(
  host: Pick<AssetFileHost, 'dir'>,
  digest: string,
  meta: AssetMeta
): Buffer;
export function publish(
  host: AssetFileHost,
  command: { mime: string },
  bytes: Buffer
): Promise<{ digest: string; meta: AssetMeta }>;
export function purgeAssetFiles(directory: string, hashes: readonly string[], isShared: (hash: string) => boolean): void;
