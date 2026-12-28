import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { RoundIconButton } from '../../components/button/RoundIconButton';
import { CoverAttribution } from '../../components/cover-attribution/CoverAttribution.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { isUnsplashImageUrl, unsplashCoverUrl } from '../../components/image-picker/unsplashImageUrls';
import { useDisplayImage } from '../../components/image-picker/useDisplayImage';
import { MenuPointAnchor } from '../../components/menu/MenuAnchor';
import { OverflowMenu, OverflowMenuBody } from '../../components/menu/OverflowMenu';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { Overlay } from '../../components/overlay/Overlay';
import { OverlayPresence } from '../../components/overlay/OverlayPresence';
import { buildPageCoverMenu } from '../resource-actions/buildResourceMenu.ts';

// Match the reference cover drag: move the photo along its cropped axis,
// using the image's overflow and a reduced sensitivity for fine positioning.
const DRAG_SENSITIVITY = 0.45;

function imagePng(image) {
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error('IMAGE_ENCODING_FAILED')), 'image/png');
  });
}

export function PageCover({
  image, resource, placement, hidden, position, onSavePosition, onLoadFailureChange,
  triggerRef, handlers, openExternal, titlebarOverlay, notify, onFocusCapture, onPointerDown,
}) {
  const [open, setOpen] = useState(false);
  const handoff = useMenuHandoff({ onOpenChange: setOpen }, triggerRef, 'end');
  const [repositioning, setRepositioning] = useState(false);
  const [dragPreview, setDragPreview] = useState(null);
  const [contextPoint, setContextPoint] = useState(null);
  const drag = useRef(null);
  const coverRef = useRef(null);
  const contextAnchor = useRef(null);
  const suppressContextReturnFocus = useRef(false);
  const cancelRef = useRef(null);
  const restoreFocus = useRef(false);
  const above = placement === 'above';
  const unsplash = isUnsplashImageUrl(image.src);
  const source = unsplash ? unsplashCoverUrl(image.src) : image.src;
  // A same-content replacement (another page's URL for the same bytes) keeps
  // the loaded image until it settles; its failure never shows the old bytes.
  const { presentation, visibleRef } = useDisplayImage(source, {
    scope: image.identity ?? source,
    reference: source,
    retainOnFailure: false,
    enabled: !hidden,
  });
  const retained = presentation.retainedImage;
  const failed = presentation.status === 'failed' && !retained;
  const ready = presentation.status === 'loaded' || Boolean(retained);
  const effectivePosition = dragPreview ?? position;
  const images = retained?.key === presentation.imageKey
    ? [{ src: presentation.src, key: presentation.imageKey }]
    : [...(retained ? [retained] : []), { src: presentation.src, key: presentation.imageKey }];

  useEffect(() => {
    if (failed || ready) onLoadFailureChange(failed);
  }, [failed, ready, onLoadFailureChange]);

  useEffect(() => {
    setOpen(false);
    setContextPoint(null);
    drag.current = null;
    setDragPreview(null);
    setRepositioning(false);
  }, [hidden, resource.id]);

  useLayoutEffect(() => {
    const cover = coverRef.current;
    if (above || !cover) return;

    const updateWidth = () => {
      if (cover.getAnimations?.().some((animation) => animation.transitionProperty === 'flex-basis')) return;
      if (cover.clientWidth > 0) cover.style.setProperty('--page-cover-natural-width', `${cover.clientWidth}px`);
    };
    updateWidth();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateWidth);
    observer?.observe(cover);
    cover.addEventListener('transitionend', updateWidth);
    cover.addEventListener('transitioncancel', updateWidth);
    return () => {
      observer?.disconnect();
      cover.removeEventListener('transitionend', updateWidth);
      cover.removeEventListener('transitioncancel', updateWidth);
    };
  }, [above]);

  function finishRepositioning() {
    restoreFocus.current = true;
    drag.current = null;
    setDragPreview(null);
    setRepositioning(false);
  }

  useLayoutEffect(() => {
    if (repositioning) cancelRef.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, [repositioning, triggerRef]);

  useEffect(() => {
    if (!repositioning) return;
    function cancelOnEscape(event) {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      finishRepositioning();
    }
    const document = coverRef.current.ownerDocument;
    document.addEventListener('keydown', cancelOnEscape, true);
    return () => document.removeEventListener('keydown', cancelOnEscape, true);
  }, [repositioning]);

  function startDrag(event) {
    if (event.button !== 0 || drag.current) return;
    const photo = event.currentTarget;
    const { width, height } = photo.getBoundingClientRect();
    const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
    const travel = above ? photo.naturalHeight * scale - height : photo.naturalWidth * scale - width;
    if (!Number.isFinite(travel) || travel <= 0) return;

    event.preventDefault();
    photo.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      coordinate: above ? event.clientY : event.clientX,
      position: effectivePosition,
      travel,
    };
  }

  function moveDrag(event) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const coordinate = above ? event.clientY : event.clientX;
    const change = ((coordinate - start.coordinate) / start.travel) * 100 * DRAG_SENSITIVITY;
    setDragPreview(Math.min(100, Math.max(0, start.position - change)));
  }

  function endDrag(event) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }

  function imageAction(callback, errorMessage) {
    return async () => {
      try {
        await callback();
      } catch {
        notify(errorMessage);
      }
    };
  }

  const loadedImage = () => coverRef.current.querySelector('img:not([data-pending])');
  const browser = coverRef.current?.ownerDocument.defaultView ?? window;
  const clipboard = browser.navigator.clipboard;
  const canExportImage = ready && (unsplash || image.isLocal);
  const imageHandlers = {
    'copy-cover-image': canExportImage && clipboard?.write && browser.ClipboardItem
      ? imageAction(() => clipboard.write([
          new browser.ClipboardItem({ 'image/png': imagePng(loadedImage()) }),
        ]), 'Couldn’t copy the cover image.')
      : undefined,
    'copy-cover-url': !image.isLocal && clipboard?.writeText
      ? imageAction(() => clipboard.writeText(image.src), 'Couldn’t copy the cover URL.')
      : undefined,
    download: canExportImage
      ? imageAction(async () => {
          const photo = loadedImage();
          const blob = await imagePng(photo);
          const url = browser.URL.createObjectURL(blob);
          const link = photo.ownerDocument.createElement('a');
          link.href = url;
          link.download = 'cover.png';
          photo.ownerDocument.body.append(link);
          link.click();
          link.remove();
          browser.setTimeout(() => browser.URL.revokeObjectURL(url), 30_000);
        }, 'Couldn’t download the cover image.')
      : undefined,
  };
  const contextMenu = buildPageCoverMenu(resource, placement, imageHandlers, true);

  function openImageMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    if (image.isLocal || repositioning || contextMenu.items.length === 0) return;
    setOpen(false);
    setContextPoint({ x: event.clientX, y: event.clientY });
  }

  return (
    <aside
      ref={coverRef}
      onFocusCapture={onFocusCapture}
      onPointerDown={onPointerDown}
      className="page-cover"
      data-hidden={hidden || undefined}
      data-load-failed={failed || undefined}
      data-repositioning={repositioning || undefined}
      inert={hidden || failed ? '' : undefined}
    >
      {!above && titlebarOverlay && <div className="page-cover__drag-region" data-tauri-drag-region="" aria-hidden="true" />}
      {!failed && images.map(({ src, key }) => {
        const current = key === presentation.imageKey;
        const pending = Boolean(retained && current && key !== retained.key);
        return (
          <img
            key={key}
            ref={pending ? undefined : visibleRef}
            className="page-cover__image"
            data-pending={pending || undefined}
            src={src}
            alt=""
            draggable={false}
            crossOrigin={unsplash ? 'anonymous' : undefined}
            referrerPolicy="no-referrer"
            style={{ objectPosition: above ? `50% ${effectivePosition}%` : `${effectivePosition}% 50%` }}
            onLoad={current ? (event) => presentation.onLoad(event.currentTarget) : undefined}
            onError={current ? presentation.onError : undefined}
            onPointerDown={repositioning && !pending ? startDrag : undefined}
            onPointerMove={repositioning && !pending ? moveDrag : undefined}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onContextMenu={pending ? undefined : openImageMenu}
          />
        );
      })}
      {!failed && <CoverAttribution source={image.src} credit={image.unsplash} openExternal={openExternal} />}
      <div className="page-cover__controls">
        {repositioning ? (
          <>
            <Button size="small" onClick={() => {
              onSavePosition(effectivePosition);
              finishRepositioning();
            }}>Save position</Button>
            <Button ref={cancelRef} size="small" isIconOnly aria-label="Cancel repositioning" onClick={finishRepositioning}>
              <AppIcon icon="dismiss" />
            </Button>
          </>
        ) : (
          <OverflowMenu
            {...buildPageCoverMenu(resource, placement, {
              ...handlers,
              ...imageHandlers,
              'change-cover-image': handlers['change-cover-image'] && (() => handoff.openChild(handlers['change-cover-image'])),
              'reposition-cover-image': ready ? () => {
                setOpen(false);
                setRepositioning(true);
              } : undefined,
            })}
            triggerRef={triggerRef}
            open={open}
            onOpenChange={setOpen}
            alignment="end"
            renderTrigger={props => <RoundIconButton {...props} icon="moreVertical" appearance="white" aria-label="Cover actions" />}
            buttonSize="small"
            menuLabel="Cover actions"
            handoffOpen={handoff.active}
            buttonProps={{ 'aria-label': 'Cover actions', isActive: open || handoff.active }}
          />
        )}
      </div>
      <OverlayPresence>{contextPoint && <>
        <MenuPointAnchor point={contextPoint} anchorRef={contextAnchor} />
        <Overlay
          open
          anchorRef={contextAnchor}
          returnFocusRef={triggerRef}
          side="bottom"
          alignment="start"
          offset={0}
          onClose={() => setContextPoint(null)}
          suppressReturnFocusRef={suppressContextReturnFocus}
        >
          <OverflowMenuBody
            {...contextMenu}
            menuLabel="Cover image actions"
            onOpenChange={() => setContextPoint(null)}
            suppressReturnFocusRef={suppressContextReturnFocus}
          />
        </Overlay>
      </>}</OverlayPresence>
    </aside>
  );
}
