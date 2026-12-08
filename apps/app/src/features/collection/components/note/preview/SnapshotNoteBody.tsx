import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { SnapshotConsumerContext, type SnapshotConsumer } from '../../../snapshots/SnapshotConsumerContext';
import type { SnapshotImage } from '../../../snapshots/SnapshotScheduler';
import type { SnapshotDisplay } from '../../../snapshots/SnapshotDisplay';
import type { SnapshotState } from '../../../snapshots/SnapshotService';
import type { NotePreviewPresentation } from './notePreviewPresentation';
import './NotePreviewViewport.css';
import { CollectionImage } from '../../media/CollectionImage';
import './SnapshotNoteBody.css';

interface Props extends NotePreviewPresentation {
  pageId: string;
  markdown?: string;
}

/** Raster presentation only. Even without a service, never mount a
 * Markdown painter; the native loading contract is a skeleton. */
export function SnapshotNoteBody({ pageId, markdown, inset = '0px', ...presentation }: Props) {
  const service = useContext(SnapshotConsumerContext) ?? null;
  return <SnapshotBody key={pageId} pageId={pageId} hasBody={!!markdown?.trim()} service={service}
    inset={inset} {...presentation} />;
}

const unsubscribeNoop = () => {};
const noVersion = () => 0;

function SnapshotBody({ pageId, hasBody, service, coverUrl, coverPositionAbove, className, inset }: {
  pageId: string; hasBody: boolean; service: SnapshotConsumer | null;
} & NotePreviewPresentation) {
  const viewport = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<boolean>();
  const [leasedService, setLeasedService] = useState<SnapshotConsumer>();
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      setVisible(entries.some(entry => entry.isIntersecting));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const subscribe = useCallback((listener: () => void) =>
    visible !== false && service ? service.subscribe(listener) : unsubscribeNoop, [service, visible]);
  const version = useSyncExternalStore(subscribe, visible !== false && service ? service.getSnapshot : noVersion);
  // A current non-media raster is safe to read before the first
  // IntersectionObserver callback. Do not manufacture an initial miss.
  const observed = !hasBody ? { status: 'empty' as const }
    : visible !== false && service ? service.getState(pageId) : { status: 'pending' as const };
  // Local media must pass the existing returning-lease revalidation before
  // any old pixels can be presented. Acquire the lease before paint.
  const state: SnapshotState = observed.status === 'ready' && observed.requiresVisibleValidation &&
    (visible !== true || leasedService !== service) ? { status: 'pending', revalidating: true } : observed;
  const revalidating = state.status === 'pending' && state.revalidating === true;
  useLayoutEffect(() => {
    if (!visible || !service || !hasBody) {
      setLeasedService(undefined);
      return;
    }
    const release = service.retainVisible(pageId);
    setLeasedService(service);
    return release;
  }, [visible, service, hasBody, pageId]);
  const reportFailure = useCallback((image: SnapshotImage) => {
    service?.reportImageFailure(pageId, image);
  }, [service, pageId]);
  // No request during render, no offscreen queue flood. Retry backpressure
  // on the same service's existing version notification, not polling.
  useEffect(() => {
    if (visible && service && hasBody && (state.status === 'pending' || state.status === 'empty')) {
      service.request(pageId, 'visible');
    }
  }, [visible, service, hasBody, pageId, state.status, version]);

  return (
    <div ref={viewport} className={['note-page-canvas', 'snapshot-note-body', className].filter(Boolean).join(' ')}
      style={{ paddingInline: inset }} aria-hidden="true" data-snapshot-state={state.status}
      data-snapshot-visible={visible === true} data-snapshot-revalidating={revalidating}>
      {coverUrl && <div className="snapshot-note-body__cover">
        <CollectionImage src={coverUrl} positionY={coverPositionAbove ?? 50} />
      </div>}
      {hasBody && <SnapshotRaster image={state.status === 'ready' ? state.image : undefined}
        display={state.status === 'ready' ? state.display : undefined}
        visible={visible === true} revalidating={revalidating} onFailure={reportFailure} />}
    </div>
  );
}

const SKELETON_MIN_MS = 1000;
const CROSSFADE_MS = 200;
const crossfadeStyle = { '--snapshot-crossfade-duration': `${CROSSFADE_MS}ms` } as CSSProperties;

/** A card borrows a stable, Space-owned URL. Only a real visible
 * snapshot miss starts the minimum hold; a ready cached raster which
 * needs browser decoding waits for pixels, not an artificial timer. */
function SnapshotRaster({ image, display, visible, revalidating, onFailure }: {
  image: SnapshotImage | undefined; display: SnapshotDisplay | undefined; visible: boolean; revalidating: boolean;
  onFailure: (image: SnapshotImage) => void;
}) {
  const [decoded, setDecoded] = useState<SnapshotDisplay>();
  const [shown, setShown] = useState<{ raster: SnapshotDisplay; crossfade: boolean }>();
  const [finished, setFinished] = useState<SnapshotDisplay>();
  const waitingSince = useRef<number | undefined>(undefined);
  const imageElement = useRef<HTMLImageElement>(null);
  const current = image && display ? display : undefined;
  const revealed = !!current && decoded === current && shown?.raster === current;
  const fading = revealed && !!shown?.crossfade && finished !== current;

  useLayoutEffect(() => {
    // Offscreen or replaced images cannot keep their local reveal state.
    setDecoded(undefined);
    setShown(undefined);
    setFinished(undefined);
  }, [current]);

  useLayoutEffect(() => {
    if (!visible) waitingSince.current = undefined;
    if (!current) {
      if (revalidating) waitingSince.current = undefined;
      else if (visible) waitingSince.current ??= performance.now();
      return;
    }
    if (decoded !== current) {
      const element = imageElement.current;
      if (element?.complete && element.naturalWidth > 0) setDecoded(current);
      return;
    }
    if (shown?.raster === current) return;
    const raster = current;
    const started = waitingSince.current;
    const reveal = () => {
      const reduced = typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      waitingSince.current = undefined;
      setShown({ raster, crossfade: started !== undefined && !reduced });
    };
    const remaining = started === undefined ? 0 : Math.max(0, SKELETON_MIN_MS - (performance.now() - started));
    if (remaining === 0) {
      reveal();
      return;
    }
    const timer = setTimeout(reveal, remaining);
    return () => clearTimeout(timer);
  }, [current, decoded, shown, visible, revalidating]);

  useLayoutEffect(() => {
    if (!fading || !current) return;
    const timer = setTimeout(() => setFinished(current), CROSSFADE_MS);
    return () => clearTimeout(timer);
  }, [fading, current]);

  return <div className="snapshot-note-body__layers" style={crossfadeStyle}>
    {current && image && <img key={current.url} ref={imageElement}
      className={['snapshot-note-body__image', !revealed && 'snapshot-note-body__image--loading',
        fading && 'snapshot-note-body__image--fading'].filter(Boolean).join(' ')}
      src={current.url} alt="" draggable={false} width={image.width} height={image.height}
      onLoad={() => setDecoded(current)}
      onError={() => onFailure(image)} />}
    {(!revealed || fading) && <div className={['snapshot-note-body__skeleton-layer',
      fading && 'snapshot-note-body__skeleton-layer--fading'].filter(Boolean).join(' ')}>
      <div className="snapshot-note-body__skeleton">
        <div className="snapshot-note-body__skeleton-group"><span /><span /><span /><span /></div>
        <div className="snapshot-note-body__skeleton-group"><span /><span /></div>
      </div>
    </div>}
  </div>;
}
