import { Spinner } from '@components/spinner/Spinner';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useProgressiveImage } from '@shared/image/useProgressiveImage';
import { CoverAttribution } from '@components/cover-attribution/CoverAttribution';
import { coverAttributionFor, unsplashInitialDisplayUrl, unsplashDisplayMaxWidth, unsplashDisplayUpgradeUrl } from '@core/integrations/unsplash/unsplashAttribution';
import type { CoverCredit } from '@core/vault/models/PageMetadata';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { buildResourceActionMenu } from '@core/presentation/resourceActions/buildResourceActionMenu';
import { ResourceContextMenu, type ContextMenuPoint } from '../body/ResourceContextMenu';
import type { ResourceTopBarActionsProps } from '../topbar/ResourceTopBarActions';
import { Button } from '@components/button/Button';
import { TauriDragStrip } from '@components/tauri-drag-strip/TauriDragStrip';
import { Overlay } from '@components/overlay/Overlay';
import { useToast } from '@components/toast/ToastProvider';
import { Menu } from '@components/menu/Menu';
import { MenuItem } from '@components/menu/MenuItem';
import { MenuGroupTitle } from '@components/menu/MenuGroupTitle';
import { ImagePicker } from './image-picker/ImagePicker';
import './Page.Cover.css';
import { AppIcon } from '@shared/icon';
import type { CoverLayout } from '@core/vault/models/PageMetadata';

type PageCoverProps = {
  src?: string;
  pending?: boolean;
  /**
   * The real removal — clears `cover` in persisted state (PageHost.tsx's
   * existing onRemoveCoverImage, previously only reachable from the
   * topbar's own overflow menu). Deliberately not called the instant
   * "Remove" is clicked: see the collapse-then-remove sequencing below.
   */
  onRemove?: () => void;
  /**
   * Durable state, not local — reflects the persisted `coverHidden`
   * metadata (PageMetadata.coverHidden/FolderMetadata.coverHidden), read
   * the same way `src` reflects persisted `cover`. Whether a cover is
   * hidden is a fact about the resource, not a transient animation state
   * PageCover invents locally.
   *
   * The collapse/expand transition (Page.Cover.css's `[data-hidden]`
   * rule) is a pure function of this prop, and PageCover has no logic of
   * its own distinguishing "the user just toggled this on the open
   * resource" from "a different resource's already-hidden cover just
   * mounted" — that distinction is resolved one layer up, by keying this
   * component on the active resource's id (see PageHost's own
   * `coverKey`/`titleKey` usage). A fresh mount always paints its final
   * `hidden` state directly, since CSS transitions never animate an
   * element's first paint; only a `hidden` prop change on an
   * already-mounted instance (i.e. a real Hide/Show click on the note
   * that's already open) animates. This is what keeps navigation between
   * two notes with different `coverHidden` values instant, with no
   * flash-then-collapse.
   */
  hidden?: boolean;
  /**
   * Called with `true` while the cover's image has failed to load (the cover is then collapsed and hidden), and with
   * `false` once it loads, is replaced, or this cover unmounts. Lets the page offer the way to pick a different cover
   * from the title controls while this one is not on screen. Reporting only: the cover is never changed by it.
   */
  onLoadFailureChange?: (failed: boolean) => void;
  /**
   * Persists `coverHidden: true` (PageHost's onHideCoverImage /
   * onHideFolderCoverImage). Never touches `cover` itself — the collapse
   * plays automatically once the resulting `hidden` prop change re-renders
   * this same mounted instance (see `hidden`'s own doc comment above).
   */
  onHide?: () => void;
  /**
   * Replaces the existing cover — the exact same
   * PageHost.onSetCoverImage/onSetFolderCoverImage write path (and
   * ImagePicker component) the page header's own "Cover image" picker
   * (PageHeaderMoreActionsMenu) already uses to *set* a first cover, reused
   * here unmodified to *change* one instead. Presence gates the "Change
   * cover image" menu item the same way the rest of this codebase gates a
   * capability on handler presence (see PageHeaderMoreActionsMenu's own
   * convention).
   */
  onSetCoverImage?: (url: string, credit?: CoverCredit | null) => void;
  /**
   * Who to credit for `src` (ADR-054). Shown, with Unsplash, as a line on the cover —
   * required wherever an Unsplash photo is displayed. A cover with no credit that is
   * still an Unsplash URL (saved before credits were recorded) reads "by Unsplash".
   */
  coverCredit?: CoverCredit | null;
  onSetCoverImageFromUpload?: (sourcePath: string) => void;
  /**
   * Current persisted `coverLayout` ('side' default, or 'above') — drives
   * which of the two "Position" menu rows below shows as selected. Read the
   * same way `hidden` reads `coverHidden`: durable state, not local.
   */
  layout?: CoverLayout;
  /**
   * Persists a new `coverLayout` (PageHost's onSetCoverLayout /
   * onSetFolderCoverLayout) — only ever that field, mirroring onHide's own
   * "persist the one flag, nothing else" shape. Presence gates the
   * "Position" menu section the same way onSetCoverImage gates "Change
   * cover image", so the section only ever appears once a real handler is
   * wired — never a dead control (rule 12).
   */
  onSetLayout?: (layout: CoverLayout) => void;
  /**
   * The saved (not preview) focal position for the *current* `layout` —
   * PageHost passes both PageMetadata.coverPositionAbove and
   * coverPositionSide down through Page.tsx, but this component only ever
   * reads whichever one `layout` selects (see `savedPosition` below); it
   * never combines them or reads the other layout's value. Each defaults
   * to 50 (centered) — undefined is treated identically to 50, matching
   * "missing values render as centered" (no migration needed).
   */
  coverPositionAbove?: number;
  coverPositionSide?: number;
  /**
   * Persists the currently-previewed drag position for the active layout
   * only (PageHost's onSaveCoverPosition/onSaveFolderCoverPosition) — the
   * one point a local drag preview becomes durable metadata. Presence
   * gates the "Reposition" menu item and the "Save Position" button the
   * same way onSetLayout gates "Position", so reposition is never a dead
   * control before a real handler exists (rule 12).
   */
  onSavePosition?: (layout: CoverLayout, position: number) => void;
  /**
   * Whether the title has a user-picked emoji (PageTitleSection/Page's own
   * `emoji` prop) — never a system icon (Daily Notes' fixed calendar
   * glyph, Page's separate `icon` prop): a fact about the resource, read
   * the same way `hidden` reads `coverHidden`, not derived from the DOM
   * here. Only ever visually relevant in Above layout (Page.Cover.css's
   * `[data-emoji-overlap]` rule is scoped to a `.page__content` ancestor,
   * which only exists there — see Page.tsx's own `coverLayout` doc
   * comment), so this prop stays a plain fact and carries no layout
   * knowledge of its own.
   */
  hasEmoji?: boolean;
  /**
   * Copies a remote cover image into the vault ("Save to vault"). Supplied only for a cover that
   * is a URL — one that already lives in the vault has nothing to save, so no item is offered.
   */
  onSaveToVault?: () => void;
  /**
   * `false` shows the cover and nothing else: no menu button, so no way to change, hide, remove,
   * reposition or re-layout it (an archived page). Defaults to `true`. The cover itself and its stored
   * metadata are untouched.
   */
  editable?: boolean;
  /** Saves the cover image file anywhere the user picks ("Download"). */
  onDownload?: () => void;
  /** Puts the cover image itself on the clipboard ("Copy image"). */
  onCopyImage?: () => void;
  /** Copies the cover's URL ("Copy image address"). Listed only for an image from a URL, never for a file in the vault's Assets. */
  onCopyImageAddress?: () => void;
  /** The cover is a file in the vault's Assets: right-clicking its image opens nothing (and shows no native menu). */
  isLocalImage?: boolean;
};

type MenuView = 'menu' | 'picker';

/**
 * Scales down raw (geometry-correct) drag movement for finer control —
 * picked from user-tested feedback that even an accurate 1:1 pointer-to-
 * position mapping still felt too sensitive for precise placement. See
 * handleImagePointerMove's own comment for where this is applied.
 */
const DRAG_SENSITIVITY = 0.45;

/**
 * Adding, changing, and removing a cover all go through the normal render
 * flow — no loading/mount/unmount choreography of any kind. Only Hide/Show
 * (the `hidden` prop) animates, via Page.Cover.css's `[data-hidden]`
 * collapse transition; see `hidden`'s own doc comment above for how
 * PageHost keying this component by the active resource keeps that
 * transition from firing on navigation.
 */
export function PageCover({
  src,
  pending = false,
  coverCredit,
  onRemove,
  hidden,
  onLoadFailureChange,
  onHide,
  onSetCoverImage,
  onSetCoverImageFromUpload,
  layout = 'side',
  onSetLayout,
  coverPositionAbove,
  coverPositionSide,
  onSavePosition,
  hasEmoji,
  onSaveToVault,
  editable = true,
  onDownload,
  onCopyImage,
  onCopyImageAddress,
  isLocalImage = false,
}: PageCoverProps) {
  // An address only means something for an image from a URL. A file in the vault's Assets has no address to copy, so the
  // "⋮" menu lists no "Copy image address" for it (as its right-click menu already opens nothing).
  const copyImageAddress = isLocalImage ? undefined : onCopyImageAddress;
  const [open, setOpen] = useState(false);
  const attribution = coverAttributionFor(src, coverCredit);
  // 'menu' (Change cover image/Hide/Remove) vs 'picker' (the existing
  // ImagePicker, swapped in unwrapped, in place — same one-Overlay,
  // swap-in-place structure PageHeaderMoreActionsMenu's own root/cover
  // views already use, and for the same reason: Overlay imposes no chrome
  // of its own, so either already-self-styled surface can be hosted
  // directly without a double border/width fight.
  const [view, setView] = useState<MenuView>('menu');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const suppressReturnFocusRef = useRef(false);
  // A cover whose image cannot be loaded (no network, a dead link, a deleted file) is never removed: that would edit
  // the note because of something that may pass. It is hidden and its space given back to the page (Page.Cover.css,
  // `data-load-failed`: no container, no broken-image icon), a persistent toast says so and offers the way out, and a
  // load that later succeeds puts it back. `count` grows with every failed attempt so a retry that fails again shows the
  // toast again; `attempt` is the retry itself (it remounts the `<img>`, which asks for the image again).
  const toast = useToast();
  const [loadFailure, setLoadFailure] = useState<{ readonly count: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loadFailed = loadFailure !== null;
  const onLoadFailureChangeRef = useRef(onLoadFailureChange);
  onLoadFailureChangeRef.current = onLoadFailureChange;
  useEffect(() => {
    if (!loadFailed) {
      return;
    }
    onLoadFailureChangeRef.current?.(true);

    return () => onLoadFailureChangeRef.current?.(false);
  }, [loadFailed]);
  const [judgedSrc, setJudgedSrc] = useState(src);
  // A different cover is judged on its own. Render-phase reset, like `view` and `previousLayout` below: an effect
  // would paint one frame of the old failure.
  if (src !== judgedSrc) {
    setJudgedSrc(src);
    setLoadFailure(null);
  }
  // The latest actions, read by the toast's buttons and the `online` listener (which outlive a render).
  const failureActionsRef = useRef<{ retry: () => void; change: () => void; remove: () => void }>({
    retry: () => {},
    change: () => {},
    remove: () => {},
  });

  // Every fresh open must start on the menu view — this component doesn't
  // unmount between opens (only its Overlay does), so `view` would
  // otherwise resume on the picker if that's where a previous open left
  // off. Render-phase reset, not a `useEffect` — same reasoning as
  // PageHeaderMoreActionsMenu's own identical reset (see its doc comment
  // for why an effect-based reset would flash the stale view for a frame).
  const [wasOpen, setWasOpen] = useState(open);
  // Set by the failed-cover toast's Change: this open starts on the picker, not the menu (cleared when it closes).
  const [openOnPicker, setOpenOnPicker] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const startView: MenuView = openOnPicker ? 'picker' : 'menu';
      if (view !== startView) {
        setView(startView);
      }
    } else if (openOnPicker) {
      setOpenOnPicker(false);
    }
  }

  // Repositioning is local, unsaved UI state — see this component's own
  // module doc comment and the `onSavePosition` prop's doc comment above.
  // `dragPreview` is null whenever there is no live, unsaved drag in
  // progress (initial mount, after Save Position, after Escape-cancel) —
  // `effectivePosition` below falls back to the durable saved value
  // whenever it's null, which is what makes "ends without Save Position"
  // a no-op on persisted metadata for free, with no separate revert step.
  const [repositioning, setRepositioning] = useState(false);
  // The image's right-click menu (Copy, Copy image address), open at the pointer.
  const [imageMenu, setImageMenu] = useState<{ menu: ResourceTopBarActionsProps; point: ContextMenuPoint; seq: number } | null>(null);
  const imageMenuSeqRef = useRef(0);
  const [dragPreview, setDragPreview] = useState<number | null>(null);
  // Snapshot taken on pointerdown, read on every subsequent pointermove
  // until pointerup — the pointer's own coordinate at drag-start, the
  // preview position at drag-start, and the travel range the drag is
  // measured against (frozen for the gesture's duration so a mid-drag
  // resize can't skew the delta math). null whenever no drag is in
  // progress; this doubles as the pointermove gate, replacing a separate
  // isDragging ref.
  const dragStartRef = useRef<{
    pointerCoordinate: number;
    startPosition: number;
    travelRange: number;
  } | null>(null);

  // Switching `coverLayout` (the Right/Top menu items) mid-reposition would
  // otherwise leave a stale single-axis `dragPreview` computed against the
  // *previous* layout's axis silently reinterpreted against the new one.
  // Render-phase reset on the one dependency that matters, same idiom as
  // the `view` reset above — not a `useEffect`, for the same
  // no-stale-frame reason.
  const [previousLayout, setPreviousLayout] = useState(layout);
  if (layout !== previousLayout) {
    setPreviousLayout(layout);
    setRepositioning(false);
    setDragPreview(null);
  }

  // The one shared way to end repositioning without saving — Escape and
  // the cancel (dismiss) button below both call this and nothing else, so
  // "ends without Save Position never persists the preview" has exactly
  // one implementation regardless of which affordance triggered it.
  function cancelRepositioning(): void {
    setRepositioning(false);
    setDragPreview(null);
  }

  // Escape is the keyboard way to end repositioning without saving (spec:
  // "If repositioning mode ends without Save Position, the unsaved preview
  // must not become the persisted cover position"). Scoped to document,
  // not the image, since focus may be anywhere once a drag ends.
  useEffect(() => {
    if (!repositioning) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        // Consumed: anything else that answers Escape (a collection's selection) leaves this one to repositioning.
        event.preventDefault();
        cancelRepositioning();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [repositioning]);

  // Side layout only. The cover is a clipping slot: its width animates, but
  // the image inside keeps the width the cover had while settled
  // (`--page-cover-natural-width`, consumed by Page.Cover.css), so the
  // document slides over an image that doesn't rescale. The settled width is
  // a flex result, so it is measured. Updates are skipped while hidden or
  // while a hide/show transition runs, so the value is always the settled,
  // visible width.
  const coverRef = useRef<HTMLElement>(null);
  const transitioningRef = useRef(false);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  // A failed cover is collapsed by CSS, so what it measures is not its settled width.
  const failedRef = useRef(false);
  failedRef.current = loadFailure !== null;
  const prevHiddenRef = useRef(hidden);

  function syncNaturalWidth(): void {
    const el = coverRef.current;
    if (!el || hiddenRef.current || failedRef.current || transitioningRef.current) {
      return;
    }
    el.style.setProperty('--page-cover-natural-width', `${el.getBoundingClientRect().width}px`);
  }

  useEffect(() => {
    const el = coverRef.current;
    if (layout !== 'side' || !el || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(syncNaturalWidth);
    observer.observe(el);
    // React has no `onTransitionCancel`; a cancelled transition (e.g. the
    // cover is toggled again mid-slide) must not leave the guard stuck on.
    const onCancel = () => {
      transitioningRef.current = false;
    };
    el.addEventListener('transitioncancel', onCancel);
    return () => {
      observer.disconnect();
      el.removeEventListener('transitioncancel', onCancel);
    };
  }, [layout]);

  useLayoutEffect(() => {
    // Compared against the previous value (not a "first run" flag) so a
    // StrictMode double-invoked mount effect can't be mistaken for a toggle.
    if (prevHiddenRef.current === hidden) {
      return;
    }
    prevHiddenRef.current = hidden;
    const el = coverRef.current;
    // Only a real animation ends in `transitionend`; with reduced motion or
    // the Above layout (`transition: none`) there is nothing to wait for.
    transitioningRef.current =
      layout === 'side' && !!el && parseFloat(getComputedStyle(el).transitionDuration) > 0;
  }, [hidden, layout]);

  function handleCoverTransitionEnd(event: { target: EventTarget; currentTarget: EventTarget; propertyName: string }): void {
    if (event.target !== event.currentTarget || event.propertyName !== 'flex-basis') {
      return;
    }
    transitioningRef.current = false;
    syncNaturalWidth();
  }

  // Everything from here to the early return below is hooks and the handlers they read: they run on every render, a
  // src-less one included.
  function retryLoad(): void {
    setAttempt((current) => current + 1);
  }

  function changeCoverAfterFailure(): void {
    setOpenOnPicker(true);
    setView('picker');
    setOpen(true);
  }

  failureActionsRef.current = { retry: retryLoad, change: changeCoverAfterFailure, remove: handleRemove };

  const canEditAfterFailure = editable;
  const canChangeAfterFailure = editable && Boolean(onSetCoverImage);

  // The toast for a failed cover. Persistent: only this effect's cleanup (a load that succeeds, a different cover, the
  // note closing) dismisses it, never a timeout and never one of its buttons. A remote cover can be retried; a local
  // one is a file that is missing, so Retry would change nothing: it offers Change instead. Remove is the user's own
  // choice and is the only thing here that deletes the cover. A cover that cannot be edited (an archived note) gets
  // only what is safe.
  useEffect(() => {
    if (loadFailure === null) {
      return;
    }
    const remote = !isLocalImage;
    const offline = remote && typeof navigator !== 'undefined' && navigator.onLine === false;
    const text = offline ? 'You are offline. Unable to load cover image' : 'Unable to load cover image';
    const retry = { label: 'Retry', onAction: () => failureActionsRef.current.retry() };
    const change = { label: 'Change', onAction: () => failureActionsRef.current.change() };
    const remove = { label: 'Remove', onAction: () => failureActionsRef.current.remove() };
    const primary = remote ? retry : canChangeAfterFailure ? change : canEditAfterFailure ? remove : undefined;
    const secondary = primary && primary !== remove && canEditAfterFailure ? remove : undefined;
    const id = toast.show({
      title: text,
      isDismissable: false,
      ...(primary ? {
        actions: (
          <>
            {secondary && <Button size="small" variant="ghost" onClick={secondary.onAction}>{secondary.label}</Button>}
            <Button size="small" variant="outline" onClick={primary.onAction}>{primary.label}</Button>
          </>
        ),
      } : {}),
    });

    return () => {
      if (id !== null) {
        toast.dismiss(id);
      }
    };
  }, [loadFailure, isLocalImage, canChangeAfterFailure, canEditAfterFailure, toast]);

  // The network coming back loads a failed remote cover again by itself. Listening only while one has failed; nothing
  // else watches the connection.
  const hasFailedRemoteCover = loadFailure !== null && !isLocalImage;
  useEffect(() => {
    if (!hasFailedRemoteCover) {
      return;
    }
    const onOnline = () => failureActionsRef.current.retry();
    window.addEventListener('online', onOnline);

    return () => window.removeEventListener('online', onOnline);
  }, [hasFailedRemoteCover]);

  // The persisted source/credit stay canonical. The initial regular image
  // and any higher quality variants belong only to this presentation.
  const selectUpgrade = useCallback((image: HTMLImageElement, current: string) => {
    if (!src) return null;
    const rect = image.getBoundingClientRect();
    return unsplashDisplayUpgradeUrl(src, current, {
      naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      width: rect.width, height: rect.height, pixelRatio: window.devicePixelRatio || 1,
    });
  }, [src]);
  const initialDisplaySrc = src ? unsplashInitialDisplayUrl(src) : '';
  const { presentation: imagePresentation, visibleRef } = useProgressiveImage({
    scope: JSON.stringify([src, attempt]),
    initialSrc: initialDisplaySrc,
    qualitySource: src && initialDisplaySrc !== src ? src : undefined,
    variantWidth: unsplashDisplayMaxWidth,
    enabled: initialDisplaySrc !== src && !!src && !hidden && !repositioning && !loadFailed,
    selectUpgrade,
  });
  // Failure of a quality upgrade is not failure of the cover. The original
  // image and credit stay visible; only a failed first image uses Retry.
  const firstImageFailed = !!src && imagePresentation.status === 'failed' && !imagePresentation.retainedImage;
  failedRef.current = firstImageFailed || loadFailed;
  useEffect(() => {
    if (!src) return;
    if (firstImageFailed) setLoadFailure(current => ({ count: (current?.count ?? 0) + 1 }));
    else if (imagePresentation.status === 'loaded') setLoadFailure(null);
  }, [src, imagePresentation.imageKey, imagePresentation.status, firstImageFailed]);

  if (!src) {
    return null;
  }

  const renderedImages = [
    ...(imagePresentation.retainedImage ? [imagePresentation.retainedImage] : []),
    ...(!imagePresentation.retainedImage || imagePresentation.status !== 'failed'
      ? [{ src: imagePresentation.src, key: imagePresentation.imageKey! }] : []),
  ];

  // The saved (durable) position for whichever axis `layout` currently
  // selects — Above and Side never combine into one 2D position (spec
  // §10), so only one of the two props is ever read here. Undefined
  // (frontmatter omitted the field) and the explicit default both mean
  // centered — same "missing means 50" contract resolvePageMetadata/
  // FolderBuilder already apply when persisting.
  const savedPosition =
    layout === 'above' ? (coverPositionAbove ?? 50) : (coverPositionSide ?? 50);
  // The value actually rendered: the live drag preview while one exists,
  // otherwise the durable saved position. This is the single source both
  // the `<img>`'s object-position and the eventual Save Position call
  // read from, so "what you see while dragging" and "what gets persisted"
  // can never drift apart.
  const effectivePosition = dragPreview ?? savedPosition;

  // How far the rendered image can actually travel behind the box on the
  // given axis under object-fit: cover — i.e. renderedSize - boxSize, not
  // the box's own dimension. cover scales the image up by
  // max(boxWidth/naturalWidth, boxHeight/naturalHeight), so whichever axis
  // isn't the binding one typically overflows the box by a lot (a wide,
  // short cover box cropping a squarer photo overflows vertically by far
  // more than the box's own height) — dividing pixel movement by the box
  // dimension instead of this actual overflow is what made the drag feel
  // wildly oversensitive. Falls back to the box dimension only if the
  // image hasn't decoded yet (naturalWidth/Height still 0), which
  // shouldn't happen once it's visibly rendered in Reposition mode.
  function computeTravelRange(image: HTMLImageElement, rect: DOMRect): number {
    const { naturalWidth, naturalHeight } = image;
    if (naturalWidth === 0 || naturalHeight === 0) {
      return layout === 'above' ? rect.height : rect.width;
    }
    const scale = Math.max(
      rect.width / naturalWidth,
      rect.height / naturalHeight
    );
    const renderedWidth = naturalWidth * scale;
    const renderedHeight = naturalHeight * scale;
    return layout === 'above'
      ? Math.max(0, renderedHeight - rect.height)
      : Math.max(0, renderedWidth - rect.width);
  }

  function handleImagePointerDown(
    event: ReactPointerEvent<HTMLImageElement>
  ): void {
    // setPointerCapture routes every subsequent event for this pointerId to
    // this element regardless of where the pointer physically moves to,
    // which is what lets a drag continue correctly even if the cursor
    // leaves the image's bounds mid-gesture.
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    // Only ever records a drag-start snapshot — never derives or sets a
    // position from where the pointer landed. Pressing down (with no
    // subsequent move) must leave the image exactly where it was; the
    // click location itself is irrelevant, only the *delta* from here
    // forward matters (see handleImagePointerMove).
    dragStartRef.current = {
      pointerCoordinate: layout === 'above' ? event.clientY : event.clientX,
      startPosition: effectivePosition,
      travelRange: computeTravelRange(event.currentTarget, rect),
    };
  }

  function handleImagePointerMove(
    event: ReactPointerEvent<HTMLImageElement>
  ): void {
    const dragStart = dragStartRef.current;
    if (!dragStart || dragStart.travelRange === 0) {
      return;
    }
    const pointerCoordinate =
      layout === 'above' ? event.clientY : event.clientX;
    const pixelDelta = pointerCoordinate - dragStart.pointerCoordinate;
    // Percent of the image's own actual travel range the pointer has moved
    // — see computeTravelRange's doc comment for why that's the image's
    // rendered overflow, not the box dimension.
    const rawDeltaPercent = (pixelDelta / dragStart.travelRange) * 100;
    // A deliberate <1 multiplier on top of the geometry-correct value above,
    // for finer control — even the geometrically accurate 1:1 mapping still
    // felt too twitchy for precise positioning (direct feedback), so drag
    // distance is intentionally stretched relative to position change. Not
    // a fix for wrong geometry (that's computeTravelRange's job) — this is
    // a UX tuning constant on top of already-correct geometry.
    const deltaPercent = rawDeltaPercent * DRAG_SENSITIVITY;
    // object-position's percentage is the inverse of how the image visually
    // moves: increasing object-position-y reveals more of the image's
    // *bottom*, which reads as the image sliding *up* (the same relationship
    // as scroll-position vs. visual content movement). Subtracting the
    // pointer's own delta — rather than adding it — is what makes the image
    // track the pointer's direction instead of the opposite one.
    // Values outside 0-100 must not be persisted (spec §9) — clamped here,
    // at the one place a position value originates.
    const nextPosition = Math.min(
      100,
      Math.max(0, dragStart.startPosition - deltaPercent)
    );
    setDragPreview(nextPosition);
  }

  function handleImagePointerUp(): void {
    dragStartRef.current = null;
  }

  /**
   * Right-click on the cover image: Clutter's own menu (the shared `ResourceContextMenu`, built from the canonical
   * `cover-image` actions) instead of the WebView's. Always one or the other — never the native menu — and only on
   * the image itself; while repositioning, the image is a drag handle and opens no menu, and a cover that is a vault
   * file (`isLocalImage`) opens none either. With neither copy operation supplied there is nothing to list, so nothing
   * opens.
   */
  function handleImageContextMenu(event: ReactMouseEvent<HTMLImageElement>): void {
    event.preventDefault();
    event.stopPropagation();
    if (isLocalImage || repositioning || (!onCopyImage && !onCopyImageAddress)) {
      return;
    }
    const executable = [...(onCopyImage ? ['copy-image'] : []), ...(onCopyImageAddress ? ['copy-image-address'] : [])];
    imageMenuSeqRef.current += 1;
    setImageMenu({
      menu: {
        menu: buildResourceActionMenu('cover-image', { executable }, 'context'),
        handlers: { 'copy-image': onCopyImage, 'copy-image-address': onCopyImageAddress },
      },
      point: { x: event.clientX, y: event.clientY },
      seq: imageMenuSeqRef.current,
    });
  }

  function handleEnterRepositioning(event: { stopPropagation(): void }): void {
    event.stopPropagation();
    setOpen(false);
    // Re-entering always starts from the currently saved position (spec
    // §14) — dragPreview stays null until the first actual drag, so
    // `effectivePosition` above already resolves to `savedPosition` the
    // instant repositioning mode turns on, with nothing further to set here.
    setDragPreview(null);
    setRepositioning(true);
  }

  function handleSavePosition(event: { stopPropagation(): void }): void {
    event.stopPropagation();
    onSavePosition?.(layout, effectivePosition);
    setRepositioning(false);
    setDragPreview(null);
  }

  function handleHide(): void {
    setOpen(false);
    // No local state to flip first: `hidden` is driven entirely by the
    // durable `coverHidden` prop, so persisting it is the whole action —
    // the collapse plays automatically once PageHost re-renders with
    // hidden: true (see [data-hidden] in Page.Cover.css).
    onHide?.();
  }

  // Shared by the root menu's own "Remove" item and ImagePicker's "hide"
  // tab (its own onRemove prop, wired below) — removal is immediate and
  // unanimated either way, through the normal `{coverImage && <PageCover
  // .../>}` unmount in Page.tsx.
  function handleRemove(): void {
    setOpen(false);
    onRemove?.();
  }

  return (
    <aside
      ref={coverRef}
      className="page__cover"
      onTransitionEnd={handleCoverTransitionEnd}
      data-hidden={hidden || undefined}
      data-load-failed={firstImageFailed || loadFailure !== null || undefined}
      data-emoji-overlap={hasEmoji || undefined}
      data-repositioning={repositioning || undefined}
      data-cover-pending={pending || undefined}
    >
      {/* Side layout only: the Above layout sits under the topbar, which is already a drag region. An overlay
          (absolute) and a sibling of the image, never the cover or image itself; first, so the actions below
          stack over it. */}
      {layout === 'side' && <TauriDragStrip />}
      {editable && (
        <div className="page__cover__actions">
          {repositioning ? (
            <>
              <Button
                className="page__cover__reposition"
                size="small"
                onClick={handleSavePosition}
              >
                Save position
              </Button>
              {/* Replaces the "More actions" kebab for the duration of
                repositioning — the kebab's own menu (Change cover image,
                Position, Hide, Remove) has no meaning mid-drag, and this
                is the one explicit way to cancel without saving by mouse
                (Escape is the keyboard equivalent — both call the same
                cancelRepositioning). */}
              <Button
                className="page__cover__cancel-reposition"
                size="small"
                isIconOnly
                aria-label="Cancel repositioning"
                onClick={(event) => {
                  event.stopPropagation();
                  cancelRepositioning();
                }}
              >
                <AppIcon icon="dismiss" />
              </Button>
            </>
          ) : (
            <Button
              className="page__cover__menu"
              size="small"
              ref={triggerRef}
              isIconOnly
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label="More actions"
              onClick={(event) => {
                event.stopPropagation();
                setOpen(!open);
              }}
            >
              <AppIcon icon="moreVertical" />
            </Button>
          )}
        </div>
      )}
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        side="bottom"
        alignment="end"
        modal={view === 'picker'}
        aria-label="Cover image"
        suppressReturnFocusRef={suppressReturnFocusRef}
      >
        {view === 'menu' && (
          <Menu size="medium">
            {/* Shared actions sit where ADR-048's group order puts them (organize -> location), so
                Save to vault and Download read the same here as in the Asset menu; Position is the
                cover's own layout control and keeps its place between them, and Hide / Remove (which
                clear the cover, never delete the file) stay last. Hand-written, not built from the
                resource-action definitions: the cover-only actions have no canonical group yet. */}
            {onSetCoverImage && (
              <MenuItem
                leading={<AppIcon icon="image" />}
                onClick={(event) => {
                  event.stopPropagation();
                  setView('picker');
                }}
              >
                Change cover image
              </MenuItem>
            )}
            {onSaveToVault && (
              <MenuItem
                leading={<AppIcon icon="arrowDownRight" />}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                  onSaveToVault();
                }}
              >
                Save to vault
              </MenuItem>
            )}
            {onSetLayout && (
              <>
                <div className="menu__divider" role="separator" />
                <MenuGroupTitle>Position</MenuGroupTitle>
                <MenuItem
                  leading={<AppIcon icon="positionRight" />}
                  selected={layout === 'side'}
                  onClick={(event) => {
                    event.stopPropagation();
                    setOpen(false);
                    onSetLayout('side');
                  }}
                >
                  Right
                </MenuItem>
                <MenuItem
                  leading={<AppIcon icon="positionTop" />}
                  selected={layout === 'above'}
                  onClick={(event) => {
                    event.stopPropagation();
                    setOpen(false);
                    onSetLayout('above');
                  }}
                >
                  Top
                </MenuItem>
                {onSavePosition && (
                  <MenuItem
                    leading={<AppIcon icon="move" />}
                    onClick={handleEnterRepositioning}
                  >
                    Reposition
                  </MenuItem>
                )}
              </>
            )}
            {(onCopyImage || copyImageAddress || onDownload) && (
              <>
                <div className="menu__divider" role="separator" />
                {onCopyImage && (
                  <MenuItem
                    leading={<AppIcon icon="copy" />}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpen(false);
                      onCopyImage();
                    }}
                  >
                    Copy image
                  </MenuItem>
                )}
                {copyImageAddress && (
                  <MenuItem
                    leading={<AppIcon icon="link" />}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpen(false);
                      copyImageAddress();
                    }}
                  >
                    Copy image address
                  </MenuItem>
                )}
                {onDownload && (
                  <MenuItem
                    leading={<AppIcon icon="download" />}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpen(false);
                      onDownload();
                    }}
                  >
                    Download
                  </MenuItem>
                )}
              </>
            )}
            {(onSaveToVault || onSetLayout || onCopyImage || copyImageAddress || onDownload) && (
              <div className="menu__divider" role="separator" />
            )}
            <MenuItem
              leading={<AppIcon icon="hide" />}
              onClick={(event) => {
                event.stopPropagation();
                handleHide();
              }}
            >
              Hide
            </MenuItem>
            <MenuItem
              variant="danger"
              leading={<AppIcon icon="trash" />}
              onClick={(event) => {
                event.stopPropagation();
                handleRemove();
              }}
            >
              Remove
            </MenuItem>
          </Menu>
        )}

        {view === 'picker' && onSetCoverImage && (
          <div className="page__cover__picker">
            <ImagePicker
              // A cover above the title is wide, one beside it is tall: Unsplash searches for that shape.
              unsplashOrientation={layout === 'above' ? 'landscape' : 'portrait'}
              onRemove={() => {
                setView('menu');
                handleRemove();
              }}
              onLinkSubmit={(url, credit) => {
                setOpen(false);
                // Only an Unsplash photo link carries a credit; any other link is set exactly as before.
                if (credit) {
                  onSetCoverImage(url, credit);
                } else {
                  onSetCoverImage(url);
                }
              }}
              onUploadSubmit={(sourcePath) => {
                setOpen(false);
                onSetCoverImageFromUpload?.(sourcePath);
              }}
              onAssetSelect={(cover) => {
                setOpen(false);
                onSetCoverImage(cover);
              }}
              onUnsplashSelect={(url, credit) => {
                // Deliberately does not close the menu — same Unsplash
                // browse-and-preview reasoning as PageHeaderMoreActionsMenu's
                // own onUnsplashSelect (ImagePicker.tsx's own doc comment).
                onSetCoverImage(url, credit);
              }}
            />
          </div>
        )}
      </Overlay>
      {renderedImages.map(image => {
        const pending = !!imagePresentation.retainedImage && image.key === imagePresentation.imageKey;
        const current = image.key === imagePresentation.imageKey;
        return <img
            key={image.key}
            ref={pending ? undefined : visibleRef}
            src={image.src}
            className="page-cover__image"
            data-quality-pending={pending || undefined}
            alt=""
            draggable={false}
            style={{
              // Hidden, not removed: it keeps loading, and its box keeps the cover's place, so a load that succeeds shows it.
              visibility: pending || firstImageFailed || loadFailure !== null ? 'hidden' : undefined,
              objectPosition:
                layout === 'above'
                  ? `50% ${effectivePosition}%`
                  : `${effectivePosition}% 50%`,
              // Communicates the one axis this layout can actually move on —
              // standard resize-cursor keywords, no custom cursor asset needed.
              // Only set while repositioning is active; outside that mode the
              // image has no pointer handlers at all and keeps the browser's
              // ordinary default cursor.
              cursor: repositioning
                ? layout === 'above'
                  ? 'ns-resize'
                  : 'ew-resize'
                : undefined,
            }}
            onError={current ? imagePresentation.onError : undefined}
            onLoad={current ? event => imagePresentation.onLoad(event.currentTarget) : undefined}
            onPointerDown={!pending && repositioning ? handleImagePointerDown : undefined}
            onPointerMove={!pending && repositioning ? handleImagePointerMove : undefined}
            onPointerUp={!pending && repositioning ? handleImagePointerUp : undefined}
            onContextMenu={pending ? undefined : handleImageContextMenu}
          />;
      })}
      {pending && <span className="page__cover__pending"><Spinner label="Loading cover image" /></span>}
      {imageMenu && (
        <ResourceContextMenu
          // A right-click on the image again (or elsewhere) starts a fresh menu.
          key={imageMenu.seq}
          menu={imageMenu.menu}
          point={imageMenu.point}
          onDone={() => setImageMenu(null)}
        />
      )}
      {attribution && (
        <CoverAttribution attribution={attribution} className="page-cover__attribution" />
      )}
    </aside>
  );
}
