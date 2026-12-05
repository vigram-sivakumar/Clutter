import { useContext, useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayPosition } from '@components/overlay/hooks/useOverlayPosition';
import { SnapshotConsumerContext } from '@features/collection/snapshots/SnapshotConsumerContext';
import { NotePreviewCard, type NotePreviewCardProps } from '@features/collection/components/note/preview/NotePreviewCard';
import { getWikiLinkHoverTarget, type WikiLinkHoverTarget } from '@features/markdown/editor/codemirror/wikilink/WikiLinkWidget';
import './WikiLinkHoverPreview.css';

export const WIKILINK_HOVER_DELAY_MS = 350;
export type ResolveWikiLinkPreview = (target: WikiLinkHoverTarget) => NotePreviewCardProps | undefined;

interface Hovered {
  anchor: HTMLElement;
  target: WikiLinkHoverTarget;
}

function linkAt(target: EventTarget | null, root: HTMLElement): HTMLElement | undefined {
  if (!(target instanceof Element)) return undefined;
  const link = target.closest<HTMLElement>('.tok-wikilink');
  if (!link || !root.contains(link) || !getWikiLinkHoverTarget(link)) return undefined;
  return link;
}

/** Passive page-editor hover only. No CM6 extension, focus restoration,
 * backdrop, mouse-event cancellation, navigation or per-link React root.
 * The existing widget owns identity and the host supplies current note data. */
export function WikiLinkHoverPreview({ bodyRef, resolvePreview }: {
  bodyRef: RefObject<HTMLDivElement>;
  resolvePreview: ResolveWikiLinkPreview;
}) {
  const enabled = useContext(SnapshotConsumerContext) !== undefined;
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const resolveRef = useRef(resolvePreview);
  resolveRef.current = resolvePreview;
  const surfaceRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  anchorRef.current = hovered?.anchor ?? null;

  useEffect(() => {
    const root = bodyRef.current;
    if (!enabled || !root) {
      setHovered(null);
      return;
    }

    let anchor: HTMLElement | undefined;
    let target: WikiLinkHoverTarget | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const close = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      anchor = undefined;
      target = undefined;
      setHovered(null);
    };
    const enter = (event: MouseEvent) => {
      if (event.buttons !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        close();
        return;
      }
      const next = linkAt(event.target, root);
      if (next === anchor) return;
      close();
      if (!next || document.querySelector('.overlay__backdrop')) return;
      const identity = getWikiLinkHoverTarget(next);
      if (!identity) return;
      anchor = next;
      target = identity;
      timer = setTimeout(() => {
        timer = undefined;
        if (anchor !== next || !root.contains(next) || getWikiLinkHoverTarget(next) !== identity ||
            !resolveRef.current(identity) || document.querySelector('.overlay__backdrop')) {
          close();
          return;
        }
        setHovered({ anchor: next, target: identity });
      }, WIKILINK_HOVER_DELAY_MS);
    };
    const leave = (event: MouseEvent) => {
      if (anchor && linkAt(event.relatedTarget, root) !== anchor) close();
    };
    const observer = new MutationObserver(() => {
      if (anchor && (!root.contains(anchor) || getWikiLinkHoverTarget(anchor) !== target)) close();
    });
    observer.observe(root, { childList: true, subtree: true });

    root.addEventListener('mouseover', enter);
    root.addEventListener('mouseout', leave);
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', close, true);
    document.addEventListener('contextmenu', close, true);
    document.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      observer.disconnect();
      root.removeEventListener('mouseover', enter);
      root.removeEventListener('mouseout', leave);
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', close, true);
      document.removeEventListener('contextmenu', close, true);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [enabled, bodyRef]);

  // Resolve again on each existing PageHost update; a renamed/removed or
  // retargeted link cannot continue to show an old target's pixels.
  const preview = enabled && hovered && bodyRef.current?.contains(hovered.anchor)
    ? resolvePreview(hovered.target) : undefined;
  const open = !!preview;
  const position = useOverlayPosition({ open, anchorRef, surfaceRef,
    side: 'bottom', alignment: 'start', offset: 8 });

  if (!preview) return null;
  return createPortal(
    <div ref={surfaceRef} className="wikilink-hover-preview" aria-hidden="true"
      style={{ top: position.top, bottom: position.bottom, left: position.left }}>
      <NotePreviewCard {...preview} showHeader />
    </div>, document.body);
}
