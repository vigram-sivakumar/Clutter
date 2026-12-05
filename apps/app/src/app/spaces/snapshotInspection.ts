import type { SnapshotService, SnapshotState } from '@features/collection/snapshots/SnapshotService';

type InspectionReader = Pick<SnapshotService, 'getState' | 'subscribe'>;

/** Development-only, local visual evidence from the existing service. The
 * normal editor stays mounted and the hidden renderer is never exposed.
 * Do not request work, log note identifiers/content or export image files. */
export function attachSnapshotInspection(
  service: InspectionReader,
  activePage: () => string | null | undefined,
  subscribeSource: (listener: () => void) => () => void,
): () => void {
  const panel = document.createElement('aside');
  panel.dataset.snapshotInspection = '';
  Object.assign(panel.style, {
    position: 'fixed', top: '76px', right: '12px', width: 'min(42vw, 720px)',
    maxHeight: 'calc(100vh - 100px)', overflow: 'hidden',
    zIndex: '2147483647', pointerEvents: 'none', padding: '8px',
    border: '1px solid #888', borderRadius: '8px',
    background: 'var(--collection-card-surface, #fbfbfb)', color: 'inherit',
    font: '12px system-ui',
  });
  const status = document.createElement('div');
  const previousStatus = document.createElement('div');
  const image = document.createElement('img');
  image.alt = 'Current note snapshot — diagnostic';
  image.draggable = false;
  Object.assign(image.style, {
    width: '100%', maxHeight: 'calc(100vh - 160px)',
    objectFit: 'contain', objectPosition: 'top left',
  });
  panel.append(status, previousStatus, image);
  document.body.append(panel);

  let active: string | undefined;
  let previous: string | undefined;
  let shown: SnapshotState | undefined;
  let lastPrevious: SnapshotState | undefined;
  let url: string | undefined;
  let closed = false;

  function clearImage(): void {
    image.removeAttribute('src');
    image.hidden = true;
    image.style.display = 'none';
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }

  function describe(state: SnapshotState | undefined): string {
    if (!state) return 'no note';
    return state.status === 'ready'
      ? `ready · ${state.image.width} × ${state.image.height}`
      : state.status;
  }

  function changed(a: SnapshotState | undefined, b: SnapshotState | undefined): boolean {
    return a?.status !== b?.status ||
      (a?.status === 'ready' && b?.status === 'ready' && a.image !== b.image);
  }

  function refresh(): void {
    if (closed) return;
    try {
      const next = activePage() ?? undefined;
      const switched = next !== active;
      if (switched) {
        if (active) previous = active;
        active = next;
        if (previous === active) previous = undefined;
      }
      const state = active ? service.getState(active) : undefined;
      if (switched || changed(shown, state)) {
        // Invalidation removes the old image synchronously; even a ready
        // replacement must not leave its predecessor painted while loading.
        clearImage();
        shown = state;
        if (state?.status === 'ready') {
          url = URL.createObjectURL(new Blob([Uint8Array.from(state.image.png)], { type: 'image/png' }));
          image.src = url;
          image.hidden = false;
          image.style.display = 'block';
        }
        status.textContent = 'Snapshot diagnostic · active: ' + describe(state);
        console.info('SNAPSHOT_INSPECT active status=' + describe(state));
      }
      const previousState = previous ? service.getState(previous) : undefined;
      if (switched || changed(lastPrevious, previousState)) {
        lastPrevious = previousState;
        previousStatus.textContent = 'Previous note: ' + describe(previousState);
        console.info('SNAPSHOT_INSPECT previous status=' + describe(previousState));
      }
    } catch {
      // A diagnostic failure must never propagate into service/source notifications.
      clearImage();
      shown = undefined;
      status.textContent = 'Snapshot diagnostic unavailable';
    }
  }

  function dispose(): void {
    if (closed) return;
    closed = true;
    stopService();
    stopSource();
    clearImage();
    panel.remove();
    shown = undefined;
    lastPrevious = undefined;
  }

  clearImage();
  status.textContent = 'Snapshot diagnostic · active: no note';
  previousStatus.textContent = 'Previous note: no note';
  const stopService = service.subscribe(refresh);
  const stopSource = subscribeSource(refresh);
  refresh();
  return dispose;
}
