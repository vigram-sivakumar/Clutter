import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { OverlaySide } from '../Overlay.types';

// When a menu hands its trigger to a picker (or takes it back), the two stay separate overlays with their own focus and
// Escape rules, but read as one surface: an opaque backing starts at the outgoing surface's box and resizes to the
// incoming one, while the old and new content crossfade on top of it.

const RESIZE_MS = 220;
const EASING = 'cubic-bezier(0.25, 1, 0.5, 1)';
// Old and new content crossfade together, faster than the box resize so the two views don't linger over each other.
const MIN_FADE_MS = 80;
const MAX_FADE_MS = 130;
const MS_PER_PX = 0.8;
// A slight blur at the seam blends the two views, so they read as one changing rather than two overlapping.
const SEAM_BLUR = 'blur(2px)';

interface Snapshot {
  rect: DOMRect;
  radius: string;
  shadow: string;
  side?: OverlaySide;
  content: HTMLElement;
  /** How visible each view already is, so reversing halfway continues the crossfade instead of restarting it. */
  opacity: string;
  filter: string;
  returning?: { opacity: string; filter: string };
}

interface Morph {
  backing: HTMLElement;
  outgoing: HTMLElement;
  update(): void;
  cancel(): void;
}

const openContents = new Map<Element, HTMLElement>();
const openSides = new Map<Element, OverlaySide>();
const runningMorphs = new WeakMap<HTMLElement, Morph>();
const handoffs = new WeakMap<Element, Snapshot>();

export function hasOverlayHandoff(anchor: Element | null | undefined): boolean {
  return anchor ? handoffs.has(anchor) : false;
}

/** The side the outgoing surface was actually placed on, so its replacement stays on that side if it fits. */
export function getOverlayHandoffSide(anchor: Element | null | undefined): OverlaySide | undefined {
  return anchor ? handoffs.get(anchor)?.side : undefined;
}

/** The element inside an overlay's content that paints its background. */
function paintedSurface(content: HTMLElement): HTMLElement | null {
  let element = content.firstElementChild;
  while (element instanceof HTMLElement) {
    if (getComputedStyle(element).backgroundColor !== 'rgba(0, 0, 0, 0)') return element;
    element = element.firstElementChild;
  }
  return content.firstElementChild as HTMLElement | null;
}

/** Call while the outgoing surface is still mounted, in the same update that opens its replacement on `anchor`. */
export function captureOverlayHandoff(anchor: Element) {
  const content = openContents.get(anchor);
  const surface = content && paintedSurface(content);
  if (!content || !surface) return;
  // Interrupted halfway: continue from the box on screen, not from where the last resize would have ended.
  const running = runningMorphs.get(content);
  const box = running?.backing ?? surface;
  const style = getComputedStyle(box);
  const copy = content.cloneNode(true) as HTMLElement;
  // A copy is only a picture: it must not duplicate ids or join a live radio group.
  for (const element of [copy, ...copy.querySelectorAll('*')]) {
    element.removeAttribute('id');
    element.removeAttribute('name');
  }
  const { width, height } = surface.getBoundingClientRect();
  Object.assign(copy.style, {
    position: 'absolute', transition: 'none', width: `${width}px`, height: `${height}px`,
  });
  const copiedSurface = paintedSurfaceCopy(content, surface, copy);
  if (copiedSurface) Object.assign(copiedSurface.style, { background: 'none', boxShadow: 'none' });
  const visible = getComputedStyle(surface);
  const returning = running && getComputedStyle(running.outgoing);
  const snapshot: Snapshot = {
    rect: box.getBoundingClientRect(), radius: style.borderRadius, shadow: style.boxShadow,
    side: openSides.get(anchor), content: copy,
    opacity: visible.opacity, filter: visible.filter,
    returning: returning && { opacity: returning.opacity, filter: returning.filter },
  };
  handoffs.set(anchor, snapshot);
  // Only the surface opening in this update replaces it; a later opening is an ordinary entrance.
  requestAnimationFrame(() => {
    if (handoffs.get(anchor) === snapshot) handoffs.delete(anchor);
  });
}

/** The copy's element matching `surface`: `paintedSurface` only ever walks first children. */
function paintedSurfaceCopy(content: HTMLElement, surface: HTMLElement, copy: HTMLElement) {
  let original: Element | null = content;
  let copied: Element | null = copy;
  while (original && original !== surface) {
    original = original.firstElementChild;
    copied = copied?.firstElementChild ?? null;
  }
  return copied instanceof HTMLElement ? copied : null;
}

function startMorph(portal: HTMLElement, content: HTMLElement, from: Snapshot): Morph | null {
  const surface = paintedSurface(content);
  // A host without Web Animations (jsdom) swaps the surfaces directly.
  if (!surface || typeof surface.animate !== 'function') return null;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const target = getComputedStyle(surface);
  const end = { radius: target.borderRadius, shadow: target.boxShadow };
  const backing = document.createElement('div');
  backing.className = 'overlay__morph';
  backing.setAttribute('aria-hidden', 'true');
  backing.inert = true;
  backing.style.background = target.backgroundColor;
  backing.append(from.content);
  portal.prepend(backing);

  const started = performance.now();
  const size = surface.getBoundingClientRect();
  const travel = Math.max(Math.abs(size.width - from.rect.width), Math.abs(size.height - from.rect.height));
  const fade: KeyframeAnimationOptions = {
    duration: Math.min(Math.max(travel * MS_PER_PX, MIN_FADE_MS), MAX_FADE_MS), easing: 'ease-out', fill: 'both',
  };
  const seam = reduced ? 'none' : SEAM_BLUR;
  const fades = [
    from.content.animate({ opacity: [from.opacity, '0'], filter: [from.filter, seam] }, fade),
    surface.animate({
      opacity: [from.returning?.opacity ?? '0', '1'], filter: [from.returning?.filter ?? seam, 'none'],
    }, fade),
  ];
  let resizes: Animation[] = [];
  let to: DOMRect | null = null;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    observer.disconnect();
    for (const animation of [...fades, ...resizes]) animation.cancel();
    backing.remove();
    runningMorphs.delete(content);
  };

  const update = () => {
    if (finished) return;
    const next = surface.getBoundingClientRect();
    if (to && to.left === next.left && to.top === next.top && to.width === next.width && to.height === next.height) return;
    const current = reduced ? next : resizes.length ? backing.getBoundingClientRect() : from.rect;
    to = next;
    const origin = portal.getBoundingClientRect();
    const box = (rect: DOMRect, radius: string, boxShadow: string) => ({
      left: `${rect.left - origin.left}px`, top: `${rect.top - origin.top}px`,
      width: `${rect.width}px`, height: `${rect.height}px`, borderRadius: radius, boxShadow,
    });
    // The part of the incoming surface that lies inside the backing.
    // The backing already paints the background, rings and shadow; keeping the incoming surface's own
    // background transparent prevents it from covering the backing's inset inner ring.
    const clip = (rect: DOMRect, radius: string) => ({
      clipPath: `inset(${rect.top - next.top}px ${next.right - rect.right}px ${next.bottom - rect.bottom}px ${rect.left - next.left}px round ${radius})`,
      backgroundColor: 'transparent',
      boxShadow: 'none',
    });
    // Hold the old content against the edges that move least, so it does not slide while it fades.
    const pinRight = Math.abs(current.right - next.right) < Math.abs(current.left - next.left);
    const pinBottom = Math.abs(current.bottom - next.bottom) < Math.abs(current.top - next.top);
    Object.assign(from.content.style, {
      left: pinRight ? 'auto' : '0', right: pinRight ? '0' : 'auto',
      top: pinBottom ? 'auto' : '0', bottom: pinBottom ? '0' : 'auto',
    });
    const radius = resizes.length ? getComputedStyle(backing).borderRadius : from.radius;
    const shadow = resizes.length ? getComputedStyle(backing).boxShadow : from.shadow;
    for (const animation of resizes) animation.cancel();
    const timing: KeyframeAnimationOptions = {
      duration: Math.max(RESIZE_MS - (performance.now() - started), 80), easing: EASING, fill: 'forwards',
    };
    resizes = [
      backing.animate([box(current, radius, shadow), box(next, end.radius, end.shadow)], timing),
      surface.animate([clip(current, radius), clip(next, end.radius)], timing),
    ];
    resizes[0]!.onfinish = finish;
  };

  // The incoming content can change size as it loads; the resize then heads for the new size.
  const observer = new ResizeObserver(update);
  observer.observe(surface);
  const morph = { backing, outgoing: from.content, update, cancel: finish };
  runningMorphs.set(content, morph);
  return morph;
}

export function useOverlayMorph({ open, anchorRef, portalRef, contentRef, side }: {
  open: boolean;
  anchorRef?: RefObject<HTMLElement>;
  portalRef: RefObject<HTMLDivElement>;
  contentRef: RefObject<HTMLDivElement>;
  side?: OverlaySide;
}) {
  const morph = useRef<Morph | null>(null);
  useLayoutEffect(() => {
    const anchor = anchorRef?.current;
    const content = contentRef.current;
    const portal = portalRef.current;
    if (!open || !anchor || !content || !portal) return;
    openContents.set(anchor, content);
    const from = handoffs.get(anchor);
    morph.current = from ? startMorph(portal, content, from) : null;
    return () => {
      if (openContents.get(anchor) === content) {
        openContents.delete(anchor);
        openSides.delete(anchor);
      }
      morph.current?.cancel();
      morph.current = null;
    };
  }, [open, anchorRef, portalRef, contentRef]);

  // Positioning commits after the first measurement, so the destination and resolved side are read after every commit.
  useLayoutEffect(() => {
    const anchor = anchorRef?.current;
    if (open && anchor && side) openSides.set(anchor, side);
    morph.current?.update();
  });
}
