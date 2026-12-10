import type { SnapshotRenderJob } from './SnapshotRenderJob';
import { SNAPSHOT_GEOMETRY } from './snapshotGeometry';

/** An opaque root identity borrowed from the effective body read model. */
export interface SnapshotRoot {
  readonly pageId: string;
  readonly source: object;
  readonly markdown: string;
}

export interface SnapshotValidity {
  readonly current: boolean;
  /** False for any unproven or unsaved rendering input. */
  readonly durable: boolean;
}

export interface PreparedSnapshot {
  readonly job: SnapshotRenderJob;
  /** Stable SHA-256 of all actual visual inputs, including renderer build,
   * dependency bytes, preference and date/environment identity. */
  readonly fingerprint: string;
  /** Revalidate source AND semantic observations, including unresolved targets.
   * The producer is responsible for complete evidence; absence is not proof. */
  validate(): SnapshotValidity;
  /** Re-read exact local media bytes before returning a captured image.
   * Never use an unverified mutable URL as evidence of current pixels. */
  verifyMedia?(signal: AbortSignal): Promise<void>;
  /** Dispose job-scoped native byte staging, even on stale or failed work. */
  releaseMedia?(): Promise<void>;
}

export interface SnapshotSource {
  getRoot(pageId: string): SnapshotRoot | undefined;
  isRootCurrent(root: SnapshotRoot): boolean;
  /** Installed durable body matches the effective source; external reconciliation is ready now. */
  isRootDurable(root: SnapshotRoot): boolean;
  prepare(root: SnapshotRoot, signal: AbortSignal): Promise<PreparedSnapshot>;
  subscribe(listener: () => void): () => void;
}

/** Deterministic object ordering for a JSON-transported render job. Arrays
 * retain their semantic order. No ephemeral DocumentRevision IDs or times
 * enter the persistent identity. Undefined object keys follow JSON transport.
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export async function fingerprintSnapshot(
  job: SnapshotRenderJob,
  rendererIdentity: string,
  dependencyIdentity: readonly string[],
): Promise<string> {
  if (!rendererIdentity) throw new Error('Missing snapshot renderer identity');
  // Live resource observation keys guard admission, not visual identity.
  // Frozen bytes already contribute their verified digest separately.
  // Preserve semantic observations/currentness in the actual job.
  const visualJob = {
    ...job,
    images: job.images.map(([args, value]) => [args, value.status === 'resolved' ? { ...value, resourceKey: undefined } : value]),
    embedImages: job.embedImages.map(([args, value]) => [args, value.status === 'image' ? { ...value, resourceKey: undefined } : value]),
    embedPdfs: job.embedPdfs.map(([args, value]) => [args, value.status === 'pdf' ? { ...value, resourceKey: undefined } : value]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(canonical({
    job: visualJob, rendererIdentity, geometry: SNAPSHOT_GEOMETRY, dependencies: dependencyIdentity,
  })));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
