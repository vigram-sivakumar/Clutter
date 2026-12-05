// Private snapshot PDF transport. The range URL identifies an already
// authorized immutable native stage, never a local filesystem path.
// Only one chunk request across all PDF widgets in the renderer is active.
const CHUNK = 256 * 1024;
const PREFIX = 'clutter-snapshot-media://localhost/';
let tail: Promise<unknown> = Promise.resolve();

export function snapshotPdfLength(url: string): number | undefined {
  if (!url.startsWith(PREFIX)) return undefined;
  const rest = url.slice(PREFIX.length);
  if (!/^\d+\/\d+\/[1-9]\d*$/.test(rest)) throw new Error('Invalid snapshot PDF range URL');
  const length = Number(rest.split('/')[2]);
  if (!Number.isSafeInteger(length)) throw new Error('Invalid snapshot PDF length');
  return length;
}

function chunk(url: string, offset: number, count: number, signal: AbortSignal): Promise<Uint8Array> {
  const work = tail.then(async () => {
    if (signal.aborted) throw new Error('Snapshot PDF cancelled');
    const response = await fetch(url + '/' + offset + '/' + count, { signal, cache: 'no-store', redirect: 'error' });
    if (response.status !== 200) throw new Error('Snapshot PDF range unavailable');
    // A native response is limited to CHUNK. Reject any bad length before
    // sending bytes to the decoder; never retry the original asset URL.
    const result = new Uint8Array(await response.arrayBuffer());
    if (signal.aborted || result.length !== count) throw new Error('Invalid snapshot PDF range');
    return result;
  });
  tail = work.catch(() => {});
  return work;
}

export async function readSnapshotPdfRange(url: string, begin: number, end: number, signal: AbortSignal): Promise<Uint8Array> {
  const length = snapshotPdfLength(url);
  if (length === undefined || !Number.isSafeInteger(begin) || !Number.isSafeInteger(end) ||
      begin < 0 || begin >= end || end > length) throw new Error('Invalid snapshot PDF range');
  // PDF.js owns the requested range and its decoder memory. Native/IPC
  // transfer is bounded independently of the requested range or file size.
  const bytes = new Uint8Array(end - begin);
  for (let offset = begin; offset < end; offset += CHUNK) {
    const count = Math.min(CHUNK, end - offset);
    bytes.set(await chunk(url, offset, count, signal), offset - begin);
  }
  return bytes;
}
