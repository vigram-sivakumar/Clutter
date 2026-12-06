import type { Application } from '@core/application/Application';
import type { BodySnapshot } from '@core/application/page/EffectivePageState';
import { SnapshotService } from '@features/collection/snapshots/SnapshotService';
import { createSnapshotDisplay } from '@features/collection/snapshots/SnapshotDisplay';
import type { SnapshotConsumer } from '@features/collection/snapshots/SnapshotConsumerContext';
import { startSnapshotWarmup } from '@features/collection/snapshots/snapshotWarmup';
import { TauriSnapshotCache } from '@features/collection/snapshots/TauriSnapshotCache';
import { captureNativeSnapshot, resetNativeSnapshotRenderer } from '@features/collection/snapshots/nativeSnapshotCapture';
import { createSpaceSnapshotSource } from '../layouts/page/createSpaceSnapshotSource';
import { normalizeSpacePath } from './spaceRegistry';
import { attachSnapshotInspection } from './snapshotInspection';

interface Session { close(): Promise<void>; recover?(): Promise<void>; service?: SnapshotConsumer }

/** AppShell owns Space transitions. Serialize only disposable snapshot
 * activation, teardown and cache removal; never own note lifecycle. */
export class SpaceSnapshotLifecycle<A extends object> {
  private readonly closing = new WeakSet<A>();
  private readonly attached = new WeakSet<A>();
  private active: { application: A; path: string; session: Session } | undefined;
  private tail = Promise.resolve();
  private disabled = false;
  private recovery: (() => Promise<void>) | undefined;
  private retry: { application: A; timer: ReturnType<typeof setTimeout> } | undefined;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getService(application: A): SnapshotConsumer | undefined {
    return this.active?.application === application ? this.active.session.service : undefined;
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }

  private serialize(task: () => Promise<void>): Promise<void> {
    const work = this.tail.then(task);
    this.tail = work.catch(() => {});
    return work;
  }

  private async stopActive(): Promise<void> {
    const active = this.active;
    this.active = undefined;
    if (!active) return;
    this.notify();
    try { await active.session.close(); }
    catch (error) {
      // A disposable renderer failure must not prevent user-note close.
      if (active.session.recover) this.recovery = () => active.session.recover!();
      else this.disabled = true;
      console.warn('Snapshot renderer teardown failed:', error);
    }
  }

  start(application: A, path: string, isCurrent: () => boolean, create: () => Session): Promise<void> {
    return this.serialize(async () => {
      if (this.disabled || this.closing.has(application) || !isCurrent() || this.active?.application === application) return;
      if (this.retry) clearTimeout(this.retry.timer);
      this.retry = undefined;
      await this.stopActive();
      if (this.disabled || this.closing.has(application) || !isCurrent()) return;
      if (this.recovery) {
        try {
          await this.recovery();
          this.recovery = undefined;
        } catch {
          // A settled old service has detached, but its native reset has
          // not yet proved cleanup. One bounded-cadence retry, only for
          // the still-current Application, through this same serial owner.
          if (!this.closing.has(application) && isCurrent()) {
            const timer = setTimeout(() => {
              if (this.retry?.timer !== timer) return;
              this.retry = undefined;
              if (!this.closing.has(application) && isCurrent()) {
                void this.start(application, path, isCurrent, create).catch(error =>
                  console.warn('Snapshot recovery failed:', error));
              }
            }, 5_000);
            this.retry = { application, timer };
          }
          return;
        }
      }
      if (this.closing.has(application) || !isCurrent()) return;
      this.active = { application, path: normalizeSpacePath(path), session: create() };
      this.attached.add(application);
      this.notify();
    });
  }

  stop(application: A): Promise<void> | undefined {
    this.closing.add(application);
    if (this.retry?.application === application) {
      clearTimeout(this.retry.timer);
      this.retry = undefined;
    }
    // An application that never owned a snapshot session has no teardown
    // to await. A queued start is already sealed by the closing guard.
    // Previously attached sessions still serialize, including ones whose
    // active pointer was cleared while their close is in flight.
    if (!this.attached.has(application)) return undefined;
    return this.serialize(async () => {
      if (this.active?.application === application) await this.stopActive();
    });
  }

  forget(path: string, remove: () => Promise<void>): Promise<void> {
    return this.serialize(async () => {
      if (this.active?.path === normalizeSpacePath(path)) {
        this.closing.add(this.active.application);
        await this.stopActive();
      }
      // Re-add cannot start generation ahead of this removal.
      await remove();
    });
  }
}

function openSession(application: Application): Session {
  const { vault, workspace, effectivePageState: effective } = application;
  const service = new SnapshotService({
    source: createSpaceSnapshotSource(application),
    cache: new TauriSnapshotCache(vault.root),
    capture: captureNativeSnapshot,
    resetRenderer: resetNativeSnapshotRenderer,
    createDisplay: createSnapshotDisplay,
  });
  const removals = new Set<Promise<void>>();
  function remove(pageId: string): void {
    const work = service.remove(pageId);
    removals.add(work);
    void work.then(() => removals.delete(work), () => removals.delete(work));
  }

  let activeId = workspace.activePageId;
  let previous: BodySnapshot | undefined = activeId ? effective.getBodySnapshot(activeId) : undefined;
  const stopEffective = effective.subscribe(() => {
    const nextId = workspace.activePageId;
    const next = nextId ? effective.getBodySnapshot(nextId) : undefined;
    if (activeId && nextId !== activeId && previous?.markdown.trim()) {
      service.request(activeId, 'visible');
    }
    if (next && next.markdown !== previous?.markdown && nextId === activeId) {
      const durable = vault.getPage(next.pageId)?.source.markdown === next.markdown;
      service.request(next.pageId, durable ? 'background' : 'edited');
    }
    activeId = nextId;
    previous = next;
  });
  const stopVault = vault.subscribe(event => {
    if (event.type === 'page-removed') {
      remove(event.pageId);
    } else if (event.type === 'page-added' || event.type === 'page-changed' || event.type === 'page-moved') {
      const page = vault.getPage(event.pageId);
      if (page && !vault.isPageEffectivelyArchived(page)) {
        const body = effective.getBodySnapshot(page.id);
        if (body && body.markdown === page.source.markdown) service.request(page.id, 'background');
      }
    }
  });
  function* eligiblePages() {
    for (const page of vault.pages()) {
      if (!vault.isPageEffectivelyArchived(page)) yield page.id;
    }
  }
  const stopWarmup = startSnapshotWarmup(service, eligiblePages());
  const refreshVisibleMedia = () => {
    if (document.visibilityState === 'visible') service.refreshVisibleMedia();
  };
  window.addEventListener('focus', refreshVisibleMedia);
  document.addEventListener('visibilitychange', refreshVisibleMedia);
  const stopInspection = import.meta.env.DEV && import.meta.env.VITE_CLUTTER_SNAPSHOT_INSPECT === '1'
    ? attachSnapshotInspection(service, () => workspace.activePageId, effective.subscribe)
    : undefined;
  return {
    service,
    // Only native reset can fail after this session's source, listeners,
    // scheduler and active work have been closed. Retry that proof alone.
    recover: resetNativeSnapshotRenderer,
    async close() {
      stopInspection?.();
      window.removeEventListener('focus', refreshVisibleMedia);
      document.removeEventListener('visibilitychange', refreshVisibleMedia);
      stopWarmup();
      stopVault();
      stopEffective();
      try { await service.close(); }
      finally { await Promise.allSettled([...removals]); }
    },
  };
}

const lifecycle = new SpaceSnapshotLifecycle<Application>();

export const subscribeSpaceSnapshots = lifecycle.subscribe;
export function getSpaceSnapshotService(application: Application): SnapshotConsumer | undefined {
  return lifecycle.getService(application);
}

export function startSpaceSnapshots(application: Application, isCurrent: () => boolean): Promise<void> {
  return lifecycle.start(application, application.vault.root, isCurrent, () => openSession(application))
    .catch(error => console.warn('Snapshot warm-up unavailable:', error));
}

export async function closeSnapshotApplication(application: Application): Promise<void> {
  const stopping = lifecycle.stop(application);
  if (stopping) await stopping;
  await application.close();
}

export function forgetSpaceSnapshots(path: string): Promise<void> {
  return lifecycle.forget(path, () => new TauriSnapshotCache(path).remove());
}
