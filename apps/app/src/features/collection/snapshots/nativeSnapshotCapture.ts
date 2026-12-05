import { invoke, isTauri } from '@tauri-apps/api/core';
import type { SnapshotRenderJob } from './SnapshotRenderJob';
import type { SnapshotImage } from './SnapshotScheduler';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** Validates the native response's transport header; durable cache reads
 * will additionally validate their manifest and complete encoded data. */
export function decodeSnapshotPng(bytes: Uint8Array): SnapshotImage {
  if (bytes.length < 33 || bytes.length > 8 * 1024 * 1024 ||
      !PNG_SIGNATURE.every((value, index) => bytes[index] === value) ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') {
    throw new Error('Invalid snapshot PNG');
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (header.getUint32(8) !== 13 || width !== 720 || height < 1 || height > 901) {
    throw new Error('Unexpected snapshot dimensions');
  }
  return { png: bytes, width, height };
}

/** The producer retains its serial slot until the native command settles,
 * even if the source changes during capture. Native reset invalidates the
 * job and discards the renderer; a late completion cannot be published.
 */
export async function captureNativeSnapshot(job: SnapshotRenderJob, signal: AbortSignal): Promise<SnapshotImage> {
  if (!isTauri()) throw new Error('Native snapshot capture unavailable');
  if (signal.aborted) throw new Error('Snapshot cancelled');
  let resetting: Promise<unknown> | undefined;
  const abort = () => { resetting ??= invoke('snapshot_reset').catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const bytes = await invoke<ArrayBuffer>('snapshot_capture', { job });
    if (signal.aborted) throw new Error('Snapshot cancelled');
    return decodeSnapshotPng(new Uint8Array(bytes));
  } finally {
    signal.removeEventListener('abort', abort);
    await resetting;
  }
}

export async function resetNativeSnapshotRenderer(): Promise<void> {
  if (isTauri()) await invoke('snapshot_reset');
}
