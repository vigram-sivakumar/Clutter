import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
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
  const waiting = hasBody && state.status !== 'ready';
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
      {state.status === 'ready' && <SnapshotRaster image={state.image} onFailure={reportFailure} />}
      {waiting && <SnapshotSkeleton />}
    </div>
  );
}

function SnapshotSkeleton() {
  return <div className="snapshot-note-body__skeleton"><span /><span /><span /><span /></div>;
}

/** Keep the skeleton until WebKit loads the exact current image.
 * Never paint the previous URL while its replacement is being decoded. */
function SnapshotRaster({ image, onFailure }: {
  image: SnapshotImage; onFailure: (image: SnapshotImage) => void;
}) {
  const [loaded, setLoaded] = useState<{ image: SnapshotImage; url: string; decoded: boolean }>();
  useLayoutEffect(() => {
    try {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(image.png)], { type: 'image/png' }));
      setLoaded({ image, url, decoded: false });
      return () => URL.revokeObjectURL(url);
    } catch {
      onFailure(image);
    }
  }, [image, onFailure]);

  const current = loaded?.image === image ? loaded : undefined;
  return <>
    {!current?.decoded && <SnapshotSkeleton />}
    {current && <img key={current.url}
      className={['snapshot-note-body__image', !current.decoded && 'snapshot-note-body__image--loading'].filter(Boolean).join(' ')}
      src={current.url} alt="" draggable={false} width={image.width} height={image.height}
      onLoad={() => setLoaded(previous => previous === current ? { ...current, decoded: true } : previous)}
      onError={() => onFailure(image)} />}
  </>;
}
