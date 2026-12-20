import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { Page } from '../../components/page/Page.jsx';
import { PageBanner } from '../../components/page/PageBanner.jsx';
import { PageTitleSection } from '../../components/page/PageTitleSection.jsx';
import { loadImageElement } from '../../components/image-picker/loadImageElement';
import { unsplashCoverUrl, unsplashInitialDisplayUrl } from '../../components/image-picker/unsplashImageUrls';
import { getLastInputModality } from '../../interaction/inputModality.ts';
import { PageCover } from './PageCover.jsx';
import { PageCoverPicker } from './PageCoverPicker.jsx';
import { PageHeaderPreview } from './PageHeaderPreview.jsx';
import { PageHeaderControls } from './PageHeaderControls.jsx';
import { avatarInput } from '../../components/space-avatar/spaceAvatarInput';

const defaultLayout = { placement: 'side', hidden: false, positions: { side: 50, above: 50 } };

export function PageWithCover({ page, topBar, banner, onIconChange, model, coverSuppressed, titlebarOverlay, children }) {
  const savedNote = Boolean(children);
  const [preview, setPreview] = useState(null);
  const [layouts, setLayouts] = useState(() => new Map());
  const [failedCover, setFailedCover] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [picker, setPicker] = useState(null);
  const layout = layouts.get(page.id) ?? defaultLayout;
  const { placement, hidden } = layout;
  const savedCover = useMemo(() => page.cover ? { src: page.cover.src, unsplash: page.cover } : null, [page.cover]);
  const cover = savedNote ? savedCover : preview;
  const headerActions = useRef(null);
  const coverActions = useRef(null);
  const focusAfterPlacement = useRef(false);
  const coverFailed = cover !== null && failedCover === cover;
  const coverHidden = hidden || (placement === 'side' && coverSuppressed);
  const visibleCover = cover && !coverHidden && !coverFailed;
  const bannerView = banner && (
    <PageBanner {...banner} layout={placement === 'above' && visibleCover ? 'inset' : 'full-width'} />
  );
  const titleSectionClass = banner && !(placement === 'above' && visibleCover)
    ? 'page-title-section--banner-no-above-cover' : undefined;
  const fromCover = picker?.origin === 'cover';
  const pickerOpen = picker?.pageId === page.id && picker.open;
  const reportCoverFailure = useCallback((failed) => {
    setFailedCover((current) => failed ? cover : current === cover ? null : current);
  }, [cover]);

  useEffect(() => {
    if (preview?.isLocal) return () => URL.revokeObjectURL(preview.src);
  }, [preview]);

  useLayoutEffect(() => {
    if (!focusAfterPlacement.current) return;
    focusAfterPlacement.current = false;
    coverActions.current?.focus({ preventScroll: true });
  }, [placement]);

  function updateLayout(change) {
    setLayouts((current) => new Map(current).set(page.id, {
      ...(current.get(page.id) ?? defaultLayout),
      ...change,
    }));
  }

  function changePlacement(next) {
    if (placement === next) return;
    focusAfterPlacement.current = getLastInputModality() === 'keyboard';
    updateLayout({ placement: next });
  }

  function closePicker() {
    setPicker((current) => current === picker && current ? { ...current, open: false } : current);
  }

  async function selectCover(image, { signal } = {}) {
    if (image.unsplash) {
      const probe = new Image();
      probe.crossOrigin = 'anonymous';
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
    updateLayout({ hidden: false, positions: defaultLayout.positions });
    if (!fromCover || !image.unsplash) closePicker();
  }

  function hideCover() {
    if (getLastInputModality() === 'keyboard') {
      headerActions.current?.focus({ preventScroll: true });
    }
    updateLayout({ hidden: true });
  }

  async function removeCover() {
    try {
      const returnToTitle = !pickerOpen && getLastInputModality() === 'keyboard';
      if (savedNote) await model.setCover(page.id, null);
      else setPreview(null);
      if (returnToTitle) headerActions.current?.focus({ preventScroll: true });
      setFailedCover(null);
      updateLayout(defaultLayout);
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
    'add-description': savedNote && page.descriptionAvailable && !page.hasDescription
      ? (id) => model.openDescription(id) : undefined,
    'show-cover-image': hidden && cover && !coverFailed
      ? () => updateLayout({ hidden: false }) : undefined,
  };

  const coverView = cover && (
    <PageCover
      key={JSON.stringify([page.id, cover.src, attempt])}
      image={cover}
      resource={page}
      placement={placement}
      hidden={coverHidden}
      position={layout.positions[placement]}
      onSavePosition={(position) => updateLayout({ positions: { ...layout.positions, [placement]: position } })}
      onLoadFailureChange={reportCoverFailure}
      hasEmoji={Boolean(page.emoji || page.configuredIcon || page.image)}
      titlebarOverlay={titlebarOverlay}
      triggerRef={coverActions}
      openExternal={model.openUnsplashLink}
      notify={(message) => model.notify(message)}
      handlers={{
        'change-cover-image': () => openPicker('cover'),
        'cover-right': () => changePlacement('side'),
        'cover-top': () => changePlacement('above'),
        'hide-cover-image': hideCover,
        'remove-cover-image': removeCover,
      }}
    />
  );

  const recovery = coverFailed && (
    <div className="page-cover-recovery" role="status">
      Couldn’t load the cover image.
      <Button size="small" variant="primary" isLink onClick={() => {
        setFailedCover(null);
        setAttempt((current) => current + 1);
      }}>Retry</Button>
      <Button size="small" variant="primary" isLink onClick={() => openPicker('header')}>Change</Button>
      <Button size="small" variant="primary" isLink onClick={removeCover}>Remove</Button>
    </div>
  );

  return (
    <Page
      topBar={topBar}
      banner={savedNote ? null : bannerView}
      cover={savedNote && placement === 'above' ? null : coverView}
      coverPlacement={placement}
      scrollable={!savedNote}
    >
      {savedNote ? (
        children(
          <>
            {bannerView}
            {placement === 'above' && coverView}
            <PageTitleSection className={titleSectionClass} controls={
              <PageHeaderControls key={page.id} page={page} actionsButton={headerActions}
                coverActions={titleActions} hasCover={Boolean(cover) && !coverFailed} saved
                prepareIcon={() => model.preparePageIcon(page.id, page.metadataRevision)}
                onIconChange={page.descriptionAvailable
                  ? (choice, captured) => model.setPageIcon(page.id, captured, () => avatarInput(choice))
                  : undefined} />
            } />
            {recovery}
          </>
        )
      ) : (
        <>
          <PageHeaderPreview
            page={page}
            onIconChange={onIconChange}
            actionsButton={headerActions}
            hasCover={Boolean(cover) && !coverFailed}
            coverActions={titleActions}
            className={titleSectionClass}
          />
          {recovery}
        </>
      )}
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
