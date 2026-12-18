import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Page } from '../../components/page/Page.jsx';
import { loadImageElement } from '../../components/image-picker/loadImageElement';
import { unsplashCoverUrl, unsplashInitialDisplayUrl } from '../../components/image-picker/unsplashImageUrls';
import { getLastInputModality } from '../../interaction/inputModality.ts';
import { PageCover } from './PageCover.jsx';
import { PageCoverPicker } from './PageCoverPicker.jsx';
import { PageHeaderPreview } from './PageHeaderPreview.jsx';
import { PageHeaderActions } from './PageHeaderActions.jsx';

export function PageWithCover({ page, topBar, onIconChange, model, children }) {
  const savedNote = Boolean(children);
  const [preview, setPreview] = useState(null);
  const [presentation, setPresentation] = useState({ pageId: page.id, placement: 'side', hidden: false });
  const [picker, setPicker] = useState(null);
  const layout = presentation.pageId === page.id ? presentation : { pageId: page.id, placement: 'side', hidden: false };
  const { placement, hidden } = layout;
  const savedCover = useMemo(() => page.cover ? { src: page.cover.src, unsplash: page.cover } : null, [page.cover]);
  const cover = savedNote ? savedCover : preview;
  const headerActions = useRef(null);
  const coverActions = useRef(null);
  const focusAfterPlacement = useRef(false);
  const visibleCover = cover && !hidden;
  const fromCover = picker?.origin === 'cover';
  const pickerOpen = picker?.pageId === page.id && picker.open;

  useEffect(() => {
    if (preview?.isLocal) return () => URL.revokeObjectURL(preview.src);
  }, [preview]);

  useLayoutEffect(() => {
    if (!focusAfterPlacement.current) return;
    focusAfterPlacement.current = false;
    coverActions.current?.focus({ preventScroll: true });
  }, [placement]);

  function changePlacement(next) {
    if (placement === next) return;
    focusAfterPlacement.current = getLastInputModality() === 'keyboard';
    setPresentation({ ...layout, placement: next });
  }

  function closePicker() {
    setPicker((current) => current === picker && current ? { ...current, open: false } : current);
  }

  async function selectCover(image, { signal } = {}) {
    if (image.unsplash) {
      const probe = new Image();
      probe.referrerPolicy = 'no-referrer';
      const ready = await new Promise((resolve) => {
        if (signal?.aborted) { resolve(false); return; }
        const abort = () => resolve(false);
        signal?.addEventListener('abort', abort, { once: true });
        const finish = (usable) => {
          signal?.removeEventListener('abort', abort);
          resolve(usable);
        };
        loadImageElement(probe, unsplashInitialDisplayUrl(unsplashCoverUrl(image.src)), {
          signal,
          timeoutMs: 10000,
          onReady: () => finish(true),
          onFailure: () => finish(false),
        });
      });
      if (!ready || signal?.aborted) throw Error('COVER_UNAVAILABLE');
    }
    if (savedNote) await model.setCover(page.id, image.unsplash);
    else setPreview(image);
    setPresentation({ ...layout, hidden: false });
    if (!fromCover || !image.unsplash) closePicker();
  }

  function hideCover() {
    if (getLastInputModality() === 'keyboard') {
      headerActions.current?.focus({ preventScroll: true });
    }
    setPresentation({ ...layout, hidden: true });
  }

  async function removeCover() {
    try {
      if (savedNote) await model.setCover(page.id, null);
      else setPreview(null);
      if (!pickerOpen) hideCover();
      closePicker();
    } catch {
      model.notify('Could not remove the cover. Try again.');
    }
  }

  function openPicker(origin) {
    setPicker({ pageId: page.id, origin, open: true });
  }

  const titleActions = {
    'add-cover-image': () => openPicker('header'),
    'show-cover-image': hidden && cover ? () => setPresentation({ ...layout, hidden: false }) : undefined,
  };

  const coverView = visibleCover && (
    <PageCover
      image={cover}
      resource={page}
      placement={placement}
      triggerRef={coverActions}
      openExternal={model.openUnsplashLink}
      handlers={{
        'change-cover-image': () => openPicker('cover'),
        'cover-right': () => changePlacement('side'),
        'cover-top': () => changePlacement('above'),
        'hide-cover-image': hideCover,
        'remove-cover-image': removeCover,
      }}
    />
  );

  return (
    <Page topBar={topBar} cover={coverView} coverPlacement={placement} scrollable={!savedNote}>
      {savedNote ? (
        <div className="page-cover-title-actions">
          <PageHeaderActions resource={page} triggerRef={headerActions} handlers={titleActions} hasCover={Boolean(cover)} />
        </div>
      ) : (
        <PageHeaderPreview
          page={page}
          onIconChange={onIconChange}
          actionsButton={headerActions}
          hasCover={Boolean(cover)}
          coverActions={titleActions}
        />
      )}
      {children}
      <PageCoverPicker
        key={page.id}
        open={pickerOpen}
        savedNote={savedNote}
        browse={model.browseUnsplash}
        openExternal={model.openUnsplashLink}
        orientation={placement === 'above' ? 'landscape' : 'portrait'}
        anchorRef={fromCover ? coverActions : headerActions}
        returnFocusRef={fromCover && visibleCover ? coverActions : headerActions}
        fromCover={fromCover}
        onClose={closePicker}
        onSelect={selectCover}
        onRemove={cover ? removeCover : undefined}
      />
    </Page>
  );
}
