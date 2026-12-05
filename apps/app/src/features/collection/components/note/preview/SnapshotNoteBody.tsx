import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SnapshotConsumerContext, type SnapshotConsumer } from '../../../snapshots/SnapshotConsumerContext';
import type { SnapshotImage } from '../../../snapshots/SnapshotScheduler';
import { NotePageCanvas } from './NotePageCanvas';
import type { NotePreviewResolvers } from '../notePreviewResolvers';
import './SnapshotNoteBody.css';

interface Props {
  pageId: string;
  markdown?: string;
  resolvers?: NotePreviewResolvers;
}

/** The disabled migration path is explicit; a failed/stale snapshot never
 * falls back to the old painter within the enabled preview mode. */
export function SnapshotNoteBody({ pageId, markdown, resolvers }: Props) {
  const service = useContext(SnapshotConsumerContext);
  return service === undefined
    ? <NotePageCanvas markdown={markdown} resolvers={resolvers} inset="0px" />
    : <SnapshotBody key={pageId} pageId={pageId} hasBody={!!markdown?.trim()} service={service} />;
}

const unsubscribeNoop = () => {};
const noVersion = () => 0;

function SnapshotBody({ pageId, hasBody, service }: {
  pageId: string; hasBody: boolean; service: SnapshotConsumer | null;
}) {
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
  // No request during render, no offscreen queue flood. Retry backpressure
  // on the same service's existing version notification, not polling.
  useEffect(() => {
    if (visible && service && hasBody && state.status === 'pending') {
      service.request(pageId, 'visible');
    }
  }, [visible, service, hasBody, pageId, state.status, version]);

  return (
    <div ref={viewport} className="note-page-canvas snapshot-note-body"
      style={{ paddingInline: 0 }} aria-hidden="true" data-snapshot-state={state.status}>
      {state.status === 'ready' && <SnapshotRaster image={state.image} />}
      {state.status === 'pending' && visible && (
        <div className="snapshot-note-body__skeleton">
          <span /><span /><span /><span />
        </div>
      )}
    </div>
  );
}

/** Render only the URL owned by the currently supplied image. A replacement
 * or invalidation cannot paint the previous raster while effects catch up. */
function SnapshotRaster({ image }: { image: SnapshotImage }) {
  const [loaded, setLoaded] = useState<{ image: SnapshotImage; url: string }>();
  useLayoutEffect(() => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(image.png)], { type: 'image/png' }));
    setLoaded({ image, url });
    return () => URL.revokeObjectURL(url);
  }, [image]);
  if (loaded?.image !== image) return null;
  return <img className="snapshot-note-body__image" src={loaded.url} alt=""
    draggable={false} width={image.width} height={image.height} />;
}
