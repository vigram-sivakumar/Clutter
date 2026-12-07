import type { FrozenSnapshotMedia, SnapshotRenderJob } from './SnapshotRenderJob';
import { mimeTypeForPath } from '@core/vault/ingest/SupportedResourceKind';

// Production resolved local media shares one native stage. Retain the
// bounded inline path only as an injected portable fixture seam.
export const SNAPSHOT_MEDIA_LIMIT = 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']);
type MediaKind = 'image' | 'pdf' | 'svg';
export interface MediaRequest { readonly url: string; readonly kind: MediaKind }
interface MediaBytes { readonly bytes: Uint8Array; readonly mime: string }
export type ReadSnapshotMedia = (url: string, limit: number, signal: AbortSignal) => Promise<MediaBytes>;

export interface StagedSnapshotMedia {
  readonly id: string;
  readonly entries: readonly { url: string; sha256: string; size: number; transportSize: number; mime: string; transportUrl: string }[];
}
export type StageSnapshotMedia = (requests: readonly MediaRequest[], signal: AbortSignal) => Promise<StagedSnapshotMedia & {
  verify(signal: AbortSignal): Promise<void>;
  release(): Promise<void>;
}>;

function localAssetUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return !parsed.username && !parsed.password &&
      ((parsed.protocol === 'asset:' && parsed.host === 'localhost') ||
       (parsed.protocol === 'http:' && parsed.host === 'asset.localhost'));
  } catch { return false; }
}

/** Existing asset protocol and scope, only for URLs emitted by existing
 * successful resource resolvers. No raw Markdown URL or external request. */
export async function readLocalSnapshotMedia(url: string, limit: number, signal: AbortSignal): Promise<MediaBytes> {
  if (!localAssetUrl(url)) throw new Error('Unverified snapshot media URL');
  if (signal.aborted) throw new Error('Snapshot media cancelled');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(abort, 5_000);
  try {
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: controller.signal });
    if (response.status !== 200 || !response.body) throw new Error('Snapshot media unavailable');
    const mime = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    const reader = response.body.getReader();
    try {
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) throw new Error('Snapshot media budget exceeded');
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return { mime, bytes };
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener('abort', abort);
  }
}

function requests(job: SnapshotRenderJob): MediaRequest[] {
  const found = new Map<string, MediaKind>();
  function add(url: string, kind: MediaKind) {
    if (!localAssetUrl(url)) throw new Error('Unverified snapshot media URL');
    const previous = found.get(url);
    if (previous && previous !== kind) throw new Error('Conflicting snapshot media types');
    found.set(url, kind);
  }
  for (const [, value] of job.images) {
    // An observed unresolved source is not a missing observation. It is
    // rendered as an inert reference, never fetched by the hidden renderer.
    if (value.status === 'resolved') add(value.url, 'image');
    else if (value.status !== 'unresolved') throw new Error('Invalid image observation');
  }
  for (const [, value] of job.embedImages) if (value.status === 'image') add(value.url, 'image');
  for (const [, value] of job.embedPdfs) if (value.status === 'pdf') add(value.url, 'pdf');
  for (const [, value] of job.wikiLinks) {
    if (value.status !== 'resolved') continue;
    if (value.previewUrl) add(value.previewUrl, 'image');
    if (value.iconUrl) add(value.iconUrl, 'image');
  }
  for (const [, value] of job.pageEmbeds) if (value.status === 'resolved' && value.iconUrl) add(value.iconUrl, 'image');
  return [...found].map(([url, kind]) => ({ url, kind })).sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
}

function validateMedia(input: MediaBytes, kind: MediaKind, limit: number): void {
  if (!input.bytes.byteLength || input.bytes.byteLength > limit) throw new Error('Snapshot media budget exceeded');
  if (kind === 'pdf' ? input.mime !== 'application/pdf' : !IMAGE_TYPES.has(input.mime)) {
    throw new Error('Unsupported snapshot media type');
  }
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function base64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(parts.join(''));
}

interface MediaEvidence extends MediaRequest {
  readonly mime: string;
  readonly sha256: string;
  readonly size: number;
}

function verifier(evidence: readonly MediaEvidence[], read: ReadSnapshotMedia) {
  return async (signal: AbortSignal): Promise<void> => {
    for (const item of evidence) {
      if (signal.aborted) throw new Error('Snapshot media cancelled');
      const input = await read(item.url, item.size, signal);
      validateMedia(input, item.kind, item.size);
      if (input.mime !== item.mime || input.bytes.length !== item.size ||
          await sha256(input.bytes) !== item.sha256) {
        throw new Error('Snapshot media changed during capture');
      }
      if (signal.aborted) throw new Error('Snapshot media cancelled');
    }
  };
}

/** Capture the exact immutable bytes once, and re-read those same authorized
 * resources before publishing. The verifier retains only digest/size/MIME
 * evidence, not the base64 payload. Known unresolved standard images are
 * inert references. Unverified resolved URLs and over-budget media fail
 * closed; no proactive remote network traffic is added. */
export async function freezeSnapshotMedia(job: SnapshotRenderJob, read: ReadSnapshotMedia, signal: AbortSignal, stageMedia?: StageSnapshotMedia) {
  const evidence: MediaEvidence[] = [];
  const entries: FrozenSnapshotMedia[] = [];
  let remaining = SNAPSHOT_MEDIA_LIMIT;
  const all = requests(job);
  const stagedRequests: MediaRequest[] = stageMedia ? all.map(request =>
    request.kind === 'image' && mimeTypeForPath(decodeURIComponent(new URL(request.url).pathname)) === 'image/svg+xml'
      ? { ...request, kind: 'svg' } : request) : [];
  const stagedUrls = new Set(stagedRequests.map(item => item.url));
  for (const request of all) {
    if (stagedUrls.has(request.url)) continue;
    if (signal.aborted) throw new Error('Snapshot media cancelled');
    const input = await read(request.url, remaining, signal);
    validateMedia(input, request.kind, remaining);
    remaining -= input.bytes.length;
    const digest = await sha256(input.bytes);
    if (signal.aborted) throw new Error('Snapshot media cancelled');
    evidence.push({ ...request, mime: input.mime, size: input.bytes.length, sha256: digest });
    entries.push({ url: request.url, mime: input.mime, sha256: digest, base64: base64(input.bytes) });
  }
  const staged = stagedRequests.length ? await stageMedia!(stagedRequests, signal) : undefined;
  try {
    const stageIdentity: string[] = [];
    if (staged) {
      if (signal.aborted || !/^\d+$/.test(staged.id) || staged.entries.length !== stagedRequests.length) {
        throw new Error('Invalid staged media manifest');
      }
      for (const [index, item] of staged.entries.entries()) {
        const expected = stagedRequests[index];
        const pdf = expected?.kind === 'pdf';
        const svg = expected?.kind === 'svg';
        const mime = pdf ? 'application/pdf' : svg ? 'image/svg+xml' : 'image/png';
        const prefix = svg ? 'clutter-snapshot-vector://localhost/' :
          'clutter-snapshot-media://localhost/' + (pdf ? '' : 'image/');
        if (!expected || item.url !== expected.url || !/^[0-9a-f]{64}$/.test(item.sha256) ||
            !Number.isSafeInteger(item.size) || item.size <= 0 ||
            !Number.isSafeInteger(item.transportSize) || item.transportSize <= 0 ||
            item.mime !== mime || ((pdf || svg) ? item.transportSize !== item.size : item.transportSize > 16 * 1024 * 1024) ||
            item.transportUrl !== prefix + staged.id + '/' + index + '/' + item.transportSize) {
          throw new Error('Invalid staged media entry');
        }
        entries.push({ url: item.url, mime, sha256: item.sha256, transportUrl: item.transportUrl });
        stageIdentity.push(JSON.stringify({ url: item.url, kind: expected.kind, mime, sha256: item.sha256, size: item.size }));
      }
    }
    return {
      entries,
      identity: [...evidence.map(item => JSON.stringify(item)), ...stageIdentity],
      async verify(current: AbortSignal) {
        await verifier(evidence, read)(current);
        await staged?.verify(current);
      },
      release: staged ? () => staged.release() : undefined,
    };
  } catch (error) {
    await staged?.release();
    throw error;
  }
}
