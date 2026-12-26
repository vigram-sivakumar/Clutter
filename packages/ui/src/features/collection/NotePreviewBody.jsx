import React, { useEffect, useRef, useState } from 'react';
import { formatDateMention } from '../../components/calendar/dates/dateDisplay.mjs';
import { watchCalendarDay } from '../../components/calendar/dates/dateClock.mjs';
import { createReadOnlyBody } from '@clutter/editor/browser';
import { useMediaUrlResolver } from '../../components/image-picker/mediaUrl';

/** The bars of the loading skeleton: two groups of text lines (four, then two), as in main. */
const SKELETON_GROUPS = [4, 2];
/** How long the skeleton takes to fade out as the body fades in (the body's reveal, `note-preview-reveal`, takes the same). */
const CROSSFADE_MS = 200;
/** The width, in the note's own pixels, it is laid out at before it is scaled to the card. Main's snapshot layout is 420 (`SNAPSHOT_GEOMETRY.layoutWidth`); 480 here makes the text about 12% smaller on the card. */
const CANVAS_WIDTH = 480;

/** Whether the card is on screen or close to it. Only a near card reads its note and mounts a view; one that scrolls far away
 * lets its view go (its document stays cached). Without IntersectionObserver (a test) every card counts as near. */
function useNear(ref, enabled) {
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (!enabled) return undefined;
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '300px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled]);
  return near;
}

/** Sets `--note-preview-width` (the layout width) and `--note-preview-scale` (the box's width over it) on `ref`. */
function useScale(ref) {
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    element.style.setProperty('--note-preview-width', `${CANVAS_WIDTH}px`);
    const apply = () => element.style.setProperty('--note-preview-scale', String(element.clientWidth / CANVAS_WIDTH));
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
}

/**
 * The area of a note card under the cover that shows a preview of the note's body: the note itself, drawn by the editor's
 * read-only view at 480px and scaled to the card, clipped, with a fade at the bottom. Its state decides what is
 * drawn:
 *
 * - `loading`: a skeleton of text lines with a soft moving highlight, while the note is being read.
 * - `static`: the same skeleton held still, for a card that is off screen.
 * - `unavailable`: the requested preview could not be read or rendered; do not present a loading skeleton.
 * - `empty`: nothing. A note with no body has no preview, and that is not a loading state.
 * - `ready`: the note's body. When a loading card becomes ready the skeleton stays for `CROSSFADE_MS` and fades out as the body
 *   fades in (a crossfade), so the card is never briefly empty. A card that is ready from the start has no skeleton to fade.
 *
 * Give it `source` (see `notePreviewSource`), the note's `pageId` and its `head` and it works the state out itself: it reads
 * only while it is on screen or near it, and shows the body once it has it. Give it `state` and it just draws that state (the
 * stories use this). A card and its callers only place this component, so what fills it can change without touching them.
 *
 * @param {{ state?: 'loading' | 'static' | 'unavailable' | 'empty' | 'ready', pageId?: string, head?: string, source?: { peek: Function, load: Function } }} props
 */
export function NotePreviewBody({ state: forced, pageId, head, source }) {
  const resolveMedia = useMediaUrlResolver();
  const hostRef = useRef(null), canvasRef = useRef(null);
  const live = !forced && Boolean(source) && pageId !== undefined;
  const near = useNear(hostRef, live);
  const id = `${pageId}:${head ?? ''}`;
  const [result, setResult] = useState(() => (live ? { id, value: source.peek(pageId, head) } : undefined));
  const [failure, setFailure] = useState(null);
  useScale(hostRef);

  // Read the note when the card is near; a changed head is a different note state, so the old document is not shown for it.
  useEffect(() => {
    if (!live || !near) return undefined;
    const cached = source.peek(pageId, head);
    if (cached) { setResult({ id, value: cached }); setFailure(null); return undefined; }
    let current = true;
    setFailure(null);
    source.load(pageId, head).then(
      value => { if (current) setResult({ id, value }); },
      () => { if (current) setFailure(id); },
    );
    return () => { current = false; };
  }, [live, near, source, pageId, head, id]);

  const value = result?.id === id ? result.value : undefined;
  const showsBody = live && near && value && !value.empty && failure !== id;

  // Mount the read-only view while the card is near; destroy it when the card leaves. A document the view refuses is a failure.
  useEffect(() => {
    if (!showsBody || !canvasRef.current) return undefined;
    try {
      const body = createReadOnlyBody(canvasRef.current, value.json, {
        formatDateMention, watchCalendarDay,
        imageSource: (attachmentId, hash) => resolveMedia({ kind: 'page-attachment', pageId, attachmentId, hash }),
      });
      return () => body.destroy();
    } catch {
      setFailure(id);
      return undefined;
    }
  }, [showsBody, value, pageId, id, resolveMedia]);

  const state = forced ?? (!live ? 'loading'
    : failure === id ? 'unavailable'
    : value?.empty ? 'empty'
    : showsBody ? 'ready'
    : near ? 'loading' : 'static');

  // A skeleton that was showing when the body arrived stays, fading out, while the body fades in.
  const previous = useRef(state);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const was = previous.current;
    previous.current = state;
    if (state === 'ready' && (was === 'loading' || was === 'static')) {
      setLeaving(true);
      const timer = setTimeout(() => setLeaving(false), CROSSFADE_MS);
      return () => clearTimeout(timer);
    }
    setLeaving(false);
    return undefined;
  }, [state]);
  const skeleton = state === 'loading' || state === 'static' || (state === 'ready' && leaving);

  return (
    <div ref={hostRef} className="note-preview" aria-hidden="true" data-preview-state={state}>
      {state === 'ready' && <div ref={canvasRef} className="note-preview__canvas editor-content" />}
      {skeleton && (
        <div className={['note-preview__skeleton', state === 'ready' && 'note-preview__skeleton--leaving'].filter(Boolean).join(' ')}>
          {SKELETON_GROUPS.map((bars, group) => (
            <div key={group} className="note-preview__skeleton-group">
              {Array.from({ length: bars }, (_, bar) => <span key={bar} />)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
