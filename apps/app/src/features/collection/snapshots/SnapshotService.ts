import { SnapshotScheduler, type SnapshotImage, type SnapshotPriority, type SnapshotRequest } from './SnapshotScheduler';
import type { SnapshotCache, SnapshotCacheKey } from './SnapshotCache';
import type { SnapshotRenderJob } from './SnapshotRenderJob';
import type { PreparedSnapshot, SnapshotRoot, SnapshotSource } from './SnapshotSource';
import type { SnapshotDisplay, SnapshotDisplayResource } from './SnapshotDisplay';

export type SnapshotState =
  | { readonly status: 'empty' }
  | { readonly status: 'pending'; readonly revalidating?: true }
  | { readonly status: 'ready'; readonly image: SnapshotImage; readonly display?: SnapshotDisplay }
  | { readonly status: 'failed' };

const EMPTY: SnapshotState = { status: 'empty' };
const PENDING: SnapshotState = { status: 'pending' };
const REVALIDATING: SnapshotState = { status: 'pending', revalidating: true };
const FAILED: SnapshotState = { status: 'failed' };
const MEMORY_LIMIT = 32 * 1024 * 1024;
const TRACK_LIMIT = 256;
const DECODED_LIMIT = 32 * 1024 * 1024;
const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 30_000;

interface Record {
  root: SnapshotRoot;
  request: SnapshotRequest;
  priority: SnapshotPriority;
  prepared?: Pick<PreparedSnapshot, 'validate'>;
  state: SnapshotState;
  queued: boolean;
  used: number;
  failureCount: number;
  retryAt?: number;
  skipCacheRead?: boolean;
  hasLocalMedia?: boolean;
  fingerprint?: string;
  /** Previously verified pixels; routine rechecks may leave them visible.
   * Known invalidation hides them until the new serial proof succeeds. */
  reuse?: { image: SnapshotImage; fingerprint: string };
  display?: SnapshotDisplayResource;
  preload?: { bytes: number; token: object };
}

interface Options {
  readonly source: SnapshotSource;
  readonly cache: SnapshotCache | null;
  readonly capture: (job: SnapshotRenderJob, signal: AbortSignal) => Promise<SnapshotImage>;
  readonly resetRenderer: () => Promise<void>;
  /** Browser presentation adapter, absent in byte-only service tests. */
  readonly createDisplay?: (image: SnapshotImage) => SnapshotDisplayResource;
}

/** One Space-lifetime service. Consumers receive derived state only. No
 * note saves, source mutations, parser or native-window logic belong here.
 */
export class SnapshotService {
  private readonly records = new Map<string, Record>();
  private readonly listeners = new Set<() => void>();
  private readonly scheduler: SnapshotScheduler;
  private readonly unsubscribe: () => void;
  private closed = false;
  private serial = 0;
  private version = 0;
  private clock = 0;
  private decodedBytes = 0;
  private active: Promise<SnapshotImage> | undefined;
  private closePromise: Promise<void> | undefined;
  private readonly visible = new Map<string, number>();
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: Options) {
    this.scheduler = new SnapshotScheduler({
      isCurrent: request => this.current(request),
      capture: (request, signal) => {
        const work = this.capture(request, signal);
        this.active = work;
        void work.then(
          () => { if (this.active === work) this.active = undefined; },
          () => { if (this.active === work) this.active = undefined; },
        );
        return work;
      },
      onReady: (request, image) => {
        const record = this.records.get(request.pageId);
        if (!record || record.request !== request) return;
        record.queued = false;
        try {
          if (record.reuse?.image !== image) record.display = this.options.createDisplay?.(image);
          record.reuse = undefined;
        } catch {
          record.skipCacheRead = true;
          this.markFailed(record);
          return;
        }
        record.state = { status: 'ready', image,
          ...(record.display ? { display: record.display.presentation } : {}),
        };
        record.retryAt = undefined;
        record.used = ++this.clock;
        this.trimMemory();
        if (this.records.get(request.pageId) === record) this.preloadDisplay(record);
        this.armRetry();
        this.notify();
      },
      onError: request => {
        const record = this.records.get(request.pageId);
        if (!record || record.request !== request) return;
        this.markFailed(record);
      },
      onCapacity: () => this.refill(),
      onSettled: request => {
        const record = this.records.get(request.pageId);
        if (record?.request === request && (record.state.status === 'pending' || record.reuse)) {
          record.queued = false;
          if (!this.current(request)) this.reconcile();
          else this.markFailed(record);
        }
        this.refill();
      },
    });
    this.unsubscribe = options.source.subscribe(() => this.reconcile());
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.closed) return () => {};
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  readonly getSnapshot = (): number => this.version;

  /** Pure read suitable for card/hover. A routine missed-event recheck
   * may retain the last verified raster; known invalidation never does. */
  getState(pageId: string): SnapshotState {
    if (this.closed) return EMPTY;
    const root = this.options.source.getRoot(pageId);
    if (!root?.markdown.trim()) return EMPTY;
    const record = this.records.get(pageId);
    return record && this.current(record.request) ? record.state : PENDING;
  }

  /** Demand is explicit; warm-up feeds background ids incrementally, and
   * a visible card or leaving the editor promotes an existing request.
   * False is backpressure: no unbounded producer-side job buffer. */
  request(pageId: string, priority: SnapshotPriority): boolean {
    if (this.closed) return false;
    const root = this.options.source.getRoot(pageId);
    if (!root?.markdown.trim()) {
      this.drop(pageId);
      return true;
    }
    const previous = this.records.get(pageId);
    if (previous && this.current(previous.request)) {
      previous.used = ++this.clock;
      if (priority === 'visible' || (priority === 'edited' && previous.priority === 'background')) {
        previous.priority = priority;
      }
      // Failed work is retried only by the shared visible-demand backoff or an explicit retry.
      if (previous.state.status !== 'pending' && !previous.reuse) return true;
      if (previous.queued) {
        return this.scheduler.enqueue(previous.request, previous.priority);
      }
      return this.admit(previous);
    }
    if (previous && previous.root.markdown === root.markdown && this.beginMediaValidation(previous, root, priority)) return previous.queued;
    if (previous) this.drop(pageId);
    if (!this.makeRoom(priority)) return false;
    const record: Record = {
      root, request: { pageId, fingerprint: String(++this.serial) },
      priority, state: PENDING, queued: false, used: ++this.clock, failureCount: 0,
    };
    this.records.set(pageId, record);
    const admitted = this.admit(record);
    this.notify();
    return admitted;
  }

  /** Reference-count visible consumers. Multiple cards share one retry
   * budget and one wake timer. The last release stops automatic retries. */
  retainVisible(pageId: string): () => void {
    if (this.closed) return () => {};
    const previousCount = this.visible.get(pageId) ?? 0;
    this.visible.set(pageId, previousCount + 1);
    // A new visible session cannot rely indefinitely on a previously
    // observed local attachment: the OS may have missed a watcher event.
    if (previousCount === 0) this.refreshReadyMedia(pageId);
    const ready = this.records.get(pageId);
    if (ready?.state.status === 'ready' && this.current(ready.request)) {
      ready.used = ++this.clock;
      this.preloadDisplay(ready);
    }
    this.armRetry();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = this.visible.get(pageId) ?? 0;
      if (count <= 1) this.visible.delete(pageId);
      else this.visible.set(pageId, count - 1);
      this.armRetry();
    };
  }

  /** App foreground re-entry is a bounded opportunity to re-read currently
   * displayed local attachments. Offscreen records wait for their next lease;
   * pending captures already re-read and verify bytes before publication. */
  refreshVisibleMedia(): void {
    if (this.closed) return;
    for (const id of [...this.visible.keys()]) this.refreshReadyMedia(id);
  }

  private refreshReadyMedia(pageId: string): void {
    const record = this.records.get(pageId);
    if (record?.state.status !== 'ready' || !record.hasLocalMedia || record.reuse) return;
    const root = this.options.source.getRoot(pageId);
    if (root?.markdown.trim() && root.markdown === record.root.markdown &&
        this.beginMediaValidation(record, root, 'visible', this.current(record.request))) return;
    this.drop(pageId);
    this.request(pageId, 'visible');
  }

  /** Reuse the bounded queue. Only a routine recheck with a still-current
   * prior proof keeps the existing display published. Source/resource
   * invalidation continues to hide prior pixels immediately. */
  private beginMediaValidation(record: Record, root: SnapshotRoot, priority: SnapshotPriority, keepVisible = false): boolean {
    if (record.state.status !== 'ready' || record.reuse || !record.hasLocalMedia || !record.fingerprint) return false;
    record.reuse = { image: record.state.image, fingerprint: record.fingerprint };
    record.root = root;
    record.request = { pageId: root.pageId, fingerprint: String(++this.serial) };
    if (!keepVisible) {
      record.prepared = undefined;
      record.state = REVALIDATING;
    }
    // Retain the old synchronous proof during routine rechecks so a known
    // source, environment or resource change can still invalidate it.
    record.priority = priority;
    record.queued = false;
    record.used = ++this.clock;
    this.admit(record);
    if (!keepVisible) this.notify();
    return true;
  }

  /** A valid PNG header does not prove the display decoder accepted the
   * image. Reject only the exact current image and bypass its cache on retry. */
  reportImageFailure(pageId: string, image: SnapshotImage): void {
    const record = this.records.get(pageId);
    if (!record || record.state.status !== 'ready' || record.state.image !== image ||
        !this.current(record.request)) return;
    record.skipCacheRead = true;
    this.markFailed(record);
    // A ready image can now have a queued/in-flight recheck. Cancel that
    // work so it cannot publish after the decoder rejected the image.
    this.scheduler.invalidate(pageId);
  }

  retry(pageId: string): boolean {
    const record = this.records.get(pageId);
    if (record?.state.status === 'failed' && this.current(record.request)) {
      const admitted = this.restartFailed(record);
      this.armRetry();
      return admitted;
    }
    return this.request(pageId, 'visible');
  }

  private markFailed(record: Record): void {
    this.disposeDisplay(record);
    record.reuse = undefined;
    record.queued = false;
    record.state = FAILED;
    record.failureCount = Math.min(record.failureCount + 1, 6);
    record.retryAt = Date.now() + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (record.failureCount - 1));
    this.armRetry();
    this.notify();
  }

  private restartFailed(record: Record): boolean {
    record.request = { pageId: record.root.pageId, fingerprint: String(++this.serial) };
    record.prepared = undefined;
    record.state = PENDING;
    record.queued = false;
    record.priority = 'visible';
    record.retryAt = undefined;
    record.used = ++this.clock;
    const admitted = this.admit(record);
    this.notify();
    return admitted;
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== undefined) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private armRetry(): void {
    this.clearRetryTimer();
    if (this.closed || !this.visible.size) return;
    let earliest = Infinity;
    for (const [id] of this.visible) {
      const record = this.records.get(id);
      if (record?.state.status === 'failed' && record.retryAt !== undefined &&
          this.current(record.request)) earliest = Math.min(earliest, record.retryAt);
    }
    if (!Number.isFinite(earliest)) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      const now = Date.now();
      for (const [id] of [...this.visible]) {
        const record = this.records.get(id);
        if (record?.state.status === 'failed' && record.retryAt !== undefined &&
            record.retryAt <= now && this.current(record.request) && this.visible.has(id)) {
          this.restartFailed(record);
        }
      }
      this.armRetry();
    }, Math.max(0, earliest - Date.now()));
  }

  /** Called by permanent deletion/accepted external deletion ownership.
   * A write already admitted for a now-deleted page settles before removal. */
  async remove(pageId: string): Promise<void> {
    this.drop(pageId);
    const active = this.active;
    if (active) await active.catch(() => {});
    if (!this.options.source.getRoot(pageId)) {
      await this.options.cache?.remove(pageId).catch(() => {});
    }
    this.notify();
  }

  /** Awaitable teardown for the Space owner; no next-Space capture before
   * the current native operation and reset settle. */
  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closed = true;
    this.clearRetryTimer();
    this.visible.clear();
    this.unsubscribe();
    this.scheduler.dispose();
    for (const record of this.records.values()) this.disposeDisplay(record);
    this.records.clear();
    this.listeners.clear();
    this.closePromise = (async () => {
      await this.active?.catch(() => {});
      await this.options.resetRenderer();
    })();
    return this.closePromise;
  }

  private current(request: SnapshotRequest): boolean {
    const record = this.records.get(request.pageId);
    if (this.closed || !record || record.request !== request) return false;
    try {
      return this.options.source.isRootCurrent(record.root) && (record.prepared?.validate().current ?? true);
    } catch {
      return false;
    }
  }

  private async capture(request: SnapshotRequest, signal: AbortSignal): Promise<SnapshotImage> {
    const record = this.records.get(request.pageId);
    if (!record) throw new Error('Snapshot request no longer tracked');
    const assertCurrent = () => {
      if (signal.aborted || !this.current(request)) throw new Error('Snapshot request superseded');
    };
    assertCurrent();
    const prepared = await this.options.source.prepare(record.root, signal);
    try {
    assertCurrent();
    if (prepared.job.pageId !== record.root.pageId || prepared.job.markdown !== record.root.markdown ||
        !/^[0-9a-f]{64}$/.test(prepared.fingerprint)) throw new Error('Invalid prepared snapshot identity');
    // Keep only the proof after this serial operation, not base64 transport
    // bytes or a second full copy of the body/dependency job per ready card.
    record.prepared = { validate: prepared.validate };
    record.hasLocalMedia = !!prepared.job.frozenMedia?.length;
    assertCurrent();
    record.fingerprint = prepared.fingerprint;
    if (record.reuse) {
      if (record.reuse.fingerprint === prepared.fingerprint && record.hasLocalMedia && prepared.verifyMedia) {
        await prepared.verifyMedia(signal);
        assertCurrent();
        return record.reuse.image;
      }
      record.reuse = undefined;
      this.disposeDisplay(record);
      record.state = PENDING;
      this.notify();
      assertCurrent();
    }
    const key: SnapshotCacheKey = {
      pageId: request.pageId, theme: prepared.job.theme, fingerprint: prepared.fingerprint,
    };
    // Even reads require durable evidence: an unsaved dependency must not
    // acquire a misleading disk-cache hit from a previous revision.
    if (!record.skipCacheRead && prepared.validate().durable && this.options.cache) {
      const hit = await this.options.cache.read(key).catch(() => undefined);
      assertCurrent();
      if (hit && prepared.validate().durable) {
        await prepared.verifyMedia?.(signal);
        assertCurrent();
        if (prepared.validate().durable) return hit;
      }
    }
    const image = await this.options.capture(prepared.job, signal);
    assertCurrent();
    await prepared.verifyMedia?.(signal);
    assertCurrent();
    if (prepared.validate().durable && this.options.cache) {
      await this.options.cache.write(key, image).catch(() => {});
      assertCurrent();
    }
    return image;
    } finally {
      await prepared.releaseMedia?.();
    }
  }

  private admit(record: Record): boolean {
    record.queued = this.scheduler.enqueue(record.request, record.priority);
    return record.queued;
  }

  private refill(): void {
    if (this.closed) return;
    const rank = { visible: 0, edited: 1, background: 2 };
    const pending = [...this.records.values()]
      .filter(r => !r.queued && (r.state.status === 'pending' || !!r.reuse) && this.current(r.request))
      .sort((a, b) => rank[a.priority] - rank[b.priority]);
    for (const record of pending) if (!this.admit(record)) break;
  }

  private reconcile(): void {
    if (this.closed) return;
    // Compare borrowed root provenance and actual dependency evidence,
    // not a second note store or a filesystem watcher.
    const stale = [...this.records.values()].filter(r => !this.current(r.request));
    for (const record of stale) {
      const pageId = record.root.pageId;
      const next = this.options.source.getRoot(pageId);
      if (next?.markdown.trim() && next.markdown === record.root.markdown &&
          this.beginMediaValidation(record, next, this.visible.has(pageId) ? 'visible' : 'background')) continue;
      this.drop(pageId);
      if (next?.markdown.trim()) {
        // Accepted external bytes already match installed durable source.
        // Only a changed, not-yet-durable root needs the typing debounce.
        const typing = next.markdown !== record.root.markdown && !this.options.source.isRootDurable(next);
        this.request(pageId, typing ? 'edited' : record.priority === 'visible' ? 'visible' : 'background');
      }
    }
    // A visible entry can predate its effective root during startup.
    // Wake demand on the existing source notification, without polling.
    for (const [id] of this.visible) {
      if (!this.records.has(id) && this.options.source.getRoot(id)?.markdown.trim()) {
        this.request(id, 'visible');
      }
    }
    this.armRetry();
    if (stale.length) this.notify();
  }

  private releasePreload(record: Record): void {
    if (!record.preload) return;
    this.decodedBytes -= record.preload.bytes;
    record.preload = undefined;
    record.display?.releaseDecoded();
  }

  private disposeDisplay(record: Record): void {
    this.releasePreload(record);
    record.display?.dispose();
    record.display = undefined;
  }

  /** Keep a bounded set of browser-decoded images alive alongside the
   * existing encoded cache. Reclaim offscreen decoded entries first for
   * visible demand, without revoking their stable URLs or PNG proofs. */
  private preloadDisplay(record: Record): void {
    if (!record.display || record.preload || record.state.status !== 'ready') return;
    const image = record.state.image;
    const bytes = image.width * image.height * 4;
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > DECODED_LIMIT) return;
    if (this.visible.has(record.root.pageId)) {
      const candidates = [...this.records.values()]
        .filter(other => other !== record && other.preload && !this.visible.has(other.root.pageId))
        .sort((a, b) => a.used - b.used);
      for (const other of candidates) {
        if (this.decodedBytes + bytes <= DECODED_LIMIT) break;
        this.releasePreload(other);
      }
    }
    if (this.decodedBytes + bytes > DECODED_LIMIT) return;
    const token = {};
    const display = record.display;
    record.preload = { bytes, token };
    this.decodedBytes += bytes;
    void Promise.resolve().then(() => {
      if (record.preload?.token !== token) return;
      return display.preload();
    }).catch(() => {
      if (record.preload?.token !== token) return;
      this.releasePreload(record);
      if (this.records.get(record.root.pageId) === record) this.reportImageFailure(record.root.pageId, image);
    });
  }

  private drop(pageId: string): void {
    const record = this.records.get(pageId);
    if (record) this.disposeDisplay(record);
    this.records.delete(pageId);
    this.scheduler.invalidate(pageId);
    this.armRetry();
  }

  private makeRoom(priority: SnapshotPriority): boolean {
    if (this.records.size < TRACK_LIMIT) return true;
    const candidates = [...this.records.values()]
      .filter(r => r.state.status !== 'pending' && (priority === 'visible' || r.priority !== 'visible'))
      .sort((a, b) => a.used - b.used);
    const victim = candidates[0];
    if (!victim) return false;
    this.drop(victim.root.pageId);
    return true;
  }

  private trimMemory(): void {
    const retainedImage = (r: Record) => r.state.status === 'ready' ? r.state.image : r.reuse?.image;
    const ready = [...this.records.values()].filter(r => retainedImage(r))
      .sort((a, b) => a.used - b.used);
    let bytes = ready.reduce((sum, r) => sum + (retainedImage(r)?.png.byteLength ?? 0), 0);
    for (const record of ready) {
      if (bytes <= MEMORY_LIMIT) break;
      bytes -= retainedImage(record)?.png.byteLength ?? 0;
      this.drop(record.root.pageId);
    }
  }

  private notify(): void {
    if (this.closed) return;
    this.version++;
    for (const listener of [...this.listeners]) listener();
  }
}
