import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { SnapshotConsumerContext, type SnapshotConsumer } from '../../../snapshots/SnapshotConsumerContext';
import type { SnapshotImage } from '../../../snapshots/SnapshotScheduler';
import { NotePageCanvas, type NotePageCanvasProps } from './NotePageCanvas';
import { CollectionImage } from '../../media/CollectionImage';
import type { NotePreviewResolvers } from '../notePreviewResolvers';
import './SnapshotNoteBody.css';

type Presentation = Pick<NotePageCanvasProps, 'coverUrl' | 'coverPositionAbove' | 'className' | 'inset'>;

interface Props extends Presentation {
  pageId: string;
  markdown?: string;
  resolvers?: NotePreviewResolvers;
}

/** The disabled migration path is explicit; a failed/stale snapshot never
 * falls back to the old painter within the enabled preview mode. */
export function SnapshotNoteBody({ pageId, markdown, resolvers, inset = '0px', ...presentation }: Props) {
  const service = useContext(SnapshotConsumerContext);
  return service === undefined
    ? <NotePageCanvas markdown={markdown} resolvers={resolvers} inset={inset} {...presentation} />
    : <SnapshotBody key={pageId} pageId={pageId} hasBody={!!markdown?.trim()} service={service}
        inset={inset} {...presentation} />;
}

const unsubscribeNoop = () => {};
const noVersion = () => 0;

function SnapshotBody({ pageId, hasBody, service, coverUrl, coverPositionAbove, className, inset }: {
  pageId: string; hasBody: boolean; service: SnapshotConsumer | null;
} & Presentation) {
  const viewport = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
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
    visible && service ? service.subscribe(listener) : unsubscribeNoop, [service, visible]);
  const version = useSyncExternalStore(subscribe, visible && service ? service.getSnapshot : noVersion);
  const state = !hasBody ? { status: 'empty' as const }
    : visible && service ? service.getState(pageId) : { status: 'pending' as const };
  // A non-empty body stays loading through initial attachment, temporary
  // missing roots, capture failure and decoding. Only empty notes are blank.
  useEffect(() => {
    if (visible && service && hasBody) return service.retainVisible(pageId);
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
      data-snapshot-visible={visible}>
      {coverUrl && <div className="snapshot-note-body__cover">
        <CollectionImage src={coverUrl} positionY={coverPositionAbove ?? 50} />
      </div>}
      {hasBody && <SnapshotRaster image={state.status === 'ready' ? state.image : undefined}
        visible={visible} onFailure={reportFailure} />}
    </div>
  );
}

const SKELETON_MIN_MS = 1000;
const CROSSFADE_MS = 200;
const crossfadeStyle = { '--snapshot-crossfade-duration': `${CROSSFADE_MS}ms` } as CSSProperties;

type LoadedRaster = { image: SnapshotImage; url: string; decoded: boolean };

/** One presentation lifetime across pending, failed, ready and decode.
 * A visible wait starts once, not on each retry or service notification.
 * The service and its exact-current-image contract remain independent. */
function SnapshotRaster({ image, visible, onFailure }: {
  image: SnapshotImage | undefined; visible: boolean; onFailure: (image: SnapshotImage) => void;
}) {
  const [loaded, setLoaded] = useState<LoadedRaster>();
  const [shown, setShown] = useState<{ raster: LoadedRaster; crossfade: boolean }>();
  const [finished, setFinished] = useState<LoadedRaster>();
  const waitingSince = useRef<number | undefined>(undefined);
  const imageElement = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    setShown(undefined);
    setFinished(undefined);
    if (!image) {
      setLoaded(undefined);
      return;
    }
    try {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(image.png)], { type: 'image/png' }));
      setLoaded({ image, url, decoded: false });
      return () => URL.revokeObjectURL(url);
    } catch {
      setLoaded(undefined);
      onFailure(image);
    }
  }, [image, onFailure]);

  const current = loaded?.image === image ? loaded : undefined;
  const revealed = !!current?.decoded && shown?.raster === current;
  const fading = revealed && !!shown?.crossfade && finished !== current;

  useLayoutEffect(() => {
    if (!visible) {
      waitingSince.current = undefined;
      return;
    }
    if (!current?.decoded) {
      // A ready cache hit may already have decoded by this layout commit.
      // Do not manufacture a visible wait for that synchronous path.
      const element = imageElement.current;
      if (current && element?.complete && element.naturalWidth > 0) {
        setLoaded(previous => previous === current ? { ...current, decoded: true } : previous);
        return;
      }
      // When the blob is being installed, another layout commit happens
      // before paint. Start only once the actual image is waiting.
      if (!image || current) waitingSince.current ??= performance.now();
      return;
    }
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
  }, [current, image, visible]);

  useLayoutEffect(() => {
    if (!fading || !current) return;
    const timer = setTimeout(() => setFinished(current), CROSSFADE_MS);
    return () => clearTimeout(timer);
  }, [fading, current]);

  return <div className="snapshot-note-body__layers" style={crossfadeStyle}>
    {current && <img key={current.url} ref={imageElement}
      className={['snapshot-note-body__image', !revealed && 'snapshot-note-body__image--loading',
        fading && 'snapshot-note-body__image--fading'].filter(Boolean).join(' ')}
      src={current.url} alt="" draggable={false} width={current.image.width} height={current.image.height}
      onLoad={() => setLoaded(previous => previous === current && !current.decoded ? { ...current, decoded: true } : previous)}
      onError={() => onFailure(current.image)} />}
    {(!revealed || fading) && <div className={['snapshot-note-body__skeleton-layer',
      fading && 'snapshot-note-body__skeleton-layer--fading'].filter(Boolean).join(' ')}>
      <div className="snapshot-note-body__skeleton">
        <div className="snapshot-note-body__skeleton-group"><span /><span /><span /><span /></div>
        <div className="snapshot-note-body__skeleton-group"><span /><span /></div>
      </div>
    </div>}
  </div>;
}
