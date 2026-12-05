import { SnapshotScheduler, type SnapshotImage, type SnapshotPriority, type SnapshotRequest } from './SnapshotScheduler';
import type { SnapshotCache, SnapshotCacheKey } from './SnapshotCache';
import type { SnapshotRenderJob } from './SnapshotRenderJob';
import type { PreparedSnapshot, SnapshotRoot, SnapshotSource } from './SnapshotSource';

export type SnapshotState =
  | { readonly status: 'empty' }
  | { readonly status: 'pending' }
  | { readonly status: 'ready'; readonly image: SnapshotImage }
  | { readonly status: 'failed' };

const EMPTY: SnapshotState = { status: 'empty' };
const PENDING: SnapshotState = { status: 'pending' };
const FAILED: SnapshotState = { status: 'failed' };
const MEMORY_LIMIT = 32 * 1024 * 1024;
const TRACK_LIMIT = 256;

interface Record {
  root: SnapshotRoot;
  request: SnapshotRequest;
  priority: SnapshotPriority;
  prepared?: Pick<PreparedSnapshot, 'validate'>;
  state: SnapshotState;
  queued: boolean;
  used: number;
}

interface Options {
  readonly source: SnapshotSource;
  readonly cache: SnapshotCache | null;
  readonly capture: (job: SnapshotRenderJob, signal: AbortSignal) => Promise<SnapshotImage>;
  readonly resetRenderer: () => Promise<void>;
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
  private active: Promise<SnapshotImage> | undefined;
  private closePromise: Promise<void> | undefined;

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
        record.state = { status: 'ready', image };
        record.used = ++this.clock;
        this.trimMemory();
        this.notify();
      },
      onError: request => {
        const record = this.records.get(request.pageId);
        if (!record || record.request !== request) return;
        record.queued = false;
        record.state = FAILED;
        this.notify();
      },
      onCapacity: () => this.refill(),
      onSettled: request => {
        const record = this.records.get(request.pageId);
        if (record?.request === request && record.state.status === 'pending') {
          record.queued = false;
          if (!this.current(request)) this.reconcile();
          else { record.state = FAILED; this.notify(); }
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

  /** Pure read suitable for a card/hover consumer. Never returns an image
   * whose proof no longer matches, even before the notification is handled. */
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
      // A failed result is stable until explicit retry or source change.
      if (previous.state.status !== 'pending') return true;
      if (previous.queued) {
        return this.scheduler.enqueue(previous.request, previous.priority);
      }
      return this.admit(previous);
    }
    if (previous) this.drop(pageId);
    if (!this.makeRoom(priority)) return false;
    const record: Record = {
      root, request: { pageId, fingerprint: String(++this.serial) },
      priority, state: PENDING, queued: false, used: ++this.clock,
    };
    this.records.set(pageId, record);
    const admitted = this.admit(record);
    this.notify();
    return admitted;
  }

  retry(pageId: string): boolean {
    const record = this.records.get(pageId);
    if (record?.state.status === 'failed') this.drop(pageId);
    return this.request(pageId, 'visible');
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
    this.unsubscribe();
    this.scheduler.dispose();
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
    if (prepared.job.pageId !== record.root.pageId || prepared.job.markdown !== record.root.markdown ||
        !/^[0-9a-f]{64}$/.test(prepared.fingerprint)) throw new Error('Invalid prepared snapshot identity');
    // Keep only the proof after this serial operation, not base64 transport
    // bytes or a second full copy of the body/dependency job per ready card.
    record.prepared = { validate: prepared.validate };
    assertCurrent();
    const key: SnapshotCacheKey = {
      pageId: request.pageId, theme: prepared.job.theme, fingerprint: prepared.fingerprint,
    };
    // Even reads require durable evidence: an unsaved dependency must not
    // acquire a misleading disk-cache hit from a previous revision.
    if (prepared.validate().durable && this.options.cache) {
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
  }

  private admit(record: Record): boolean {
    record.queued = this.scheduler.enqueue(record.request, record.priority);
    return record.queued;
  }

  private refill(): void {
    if (this.closed) return;
    const rank = { visible: 0, edited: 1, background: 2 };
    const pending = [...this.records.values()]
      .filter(r => !r.queued && r.state.status === 'pending' && this.current(r.request))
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
      this.drop(pageId);
      if (next?.markdown.trim()) {
        // Accepted external bytes already match installed durable source.
        // Only a changed, not-yet-durable root needs the typing debounce.
        const typing = next.markdown !== record.root.markdown && !this.options.source.isRootDurable(next);
        this.request(pageId, typing ? 'edited' : record.priority === 'visible' ? 'visible' : 'background');
      }
    }
    if (stale.length) this.notify();
  }

  private drop(pageId: string): void {
    this.records.delete(pageId);
    this.scheduler.invalidate(pageId);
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
    const ready = [...this.records.values()].filter(r => r.state.status === 'ready')
      .sort((a, b) => a.used - b.used);
    let bytes = ready.reduce((sum, r) => sum + (r.state.status === 'ready' ? r.state.image.png.byteLength : 0), 0);
    for (const record of ready) {
      if (bytes <= MEMORY_LIMIT) break;
      if (record.state.status !== 'ready') continue;
      bytes -= record.state.image.png.byteLength;
      this.drop(record.root.pageId);
    }
  }

  private notify(): void {
    if (this.closed) return;
    this.version++;
    for (const listener of [...this.listeners]) listener();
  }
}
