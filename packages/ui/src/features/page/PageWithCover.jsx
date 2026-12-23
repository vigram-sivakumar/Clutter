import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/button/Button.jsx';
import { Page } from '../../components/page/Page.jsx';
import { loadImageElement } from '../../components/image-picker/loadImageElement';
import { unsplashCoverUrl, unsplashInitialDisplayUrl } from '../../components/image-picker/unsplashImageUrls';
import { getLastInputModality } from '../../interaction/inputModality.ts';
import { PageCover } from './PageCover.jsx';
import { PageCoverPicker } from './PageCoverPicker.jsx';
import { PageTitleSection } from '../../components/page/PageTitleSection.jsx';
import { PageBanner } from '../../components/page/PageBanner.jsx';
import { PageHeaderControls } from './PageHeaderControls.jsx';
import { useMediaUrl } from '../../components/image-picker/mediaUrl';
import { avatarInput } from '../../components/space-avatar/spaceAvatarInput';

const defaultLayout = { placement: 'side', hidden: false, positions: { side: 50, above: 50 } };

/** Where a page's cover is saved and displayed from. A note's cover lives in its document; a folder's is a
 * Core folder field. Everything else (placement, picker, hide, recovery) is shared. `coverOwner` is
 * `{ key, mediaReference(cover), setCover(cover, file), isActive() }`; without one the page is a note. */
function noteCoverOwner(model, page) {
  return {
    key: page.id,
    mediaReference: (cover) => ({ kind: 'page-attachment', pageId: page.id, attachmentId: cover.attachmentId, hash: cover.hash }),
    setCover: (cover, file) => model.setCover(page.id, cover, file),
    isActive: () => model.pageId === page.id,
  };
}

export function PageWithCover({ page, topBar, banner, onIconChange, model, ownerDocument, coverSuppressed, titlebarOverlay, dailyNav, coverOwner, titleActions: titleSlot, children }) {
  const savedNote = Boolean(children);
  const owner = coverOwner ?? noteCoverOwner(model, page);
  const [preview, setPreview] = useState(null);
  const [layouts, setLayouts] = useState(() => new Map());
  const [failedCover, setFailedCover] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [picker, setPicker] = useState(null);
  const layout = layouts.get(owner.key) ?? defaultLayout;
  const { placement, hidden } = layout;
  const asset = savedNote && page.cover?.provider === 'asset' ? page.cover : null;
  // A stored cover has a display URL from its first render, like an external one.
  const assetUrl = useMediaUrl(asset ? owner.mediaReference(asset) : null);
  const savedCover = useMemo(() => {
    if (!page.cover) return null;
    // Identical stored bytes are one presentation identity across pages, so a
    // duplicate keeps the decoded cover while its own authorized URL settles.
    if (page.cover.provider === 'asset') {
      return { src: assetUrl ?? '', identity: `asset:${page.cover.hash}`, isLocal: true, pending: !assetUrl };
    }
    return { src: page.cover.src, ...(page.cover.provider === 'unsplash' ? { unsplash: page.cover } : {}) };
  }, [page.cover, assetUrl]);
  const cover = savedNote ? savedCover : preview;
  const hasCover = savedNote ? Boolean(page.cover) : Boolean(cover);
  const headerActions = useRef(null);
  const coverActions = useRef(null);
  const focusAfterPlacement = useRef(false);
  // Keep React's portal target and image presentation mounted independently of
  // the two scroll contexts. Only the selected, connected slot moves the host.
  const [coverHost] = useState(() => {
    const host = ownerDocument.createElement('div');
    host.className = 'page-cover-host';
    return host;
  });
  const attachCover = useCallback((slot) => {
    if (slot && coverHost.parentNode !== slot) slot.appendChild(coverHost);
  }, [coverHost]);
  const coverFailed = cover !== null && failedCover === cover;
  const coverHidden = hidden || (placement === 'side' && coverSuppressed);
  const visibleCover = cover && !coverHidden && !coverFailed;
  const hasTopCover = placement === 'above' && Boolean(visibleCover);
  const bannerWithoutTopCover = Boolean(banner) && !hasTopCover;
  const bannerView = banner && <PageBanner {...banner} layout={hasTopCover ? 'inset' : 'full-width'} />;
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
    setLayouts((current) => new Map(current).set(owner.key, {
      ...(current.get(owner.key) ?? defaultLayout),
      ...change,
    }));
  }

  function changePlacement(next) {
    if (placement === next) return;
    focusAfterPlacement.current = getLastInputModality() === 'keyboard';
    updateLayout({ placement: next });
  }

  function closePicker() {
    picker?.handoff?.onClose();
    setPicker((current) => current === picker && current ? { ...current, open: false } : current);
  }

  async function selectCover(image, detail = {}) {
    const { signal } = detail;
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
    if (savedNote) {
      if (image.isLocal) {
        await owner.setCover(null, detail);
        URL.revokeObjectURL(image.src);
      } else await owner.setCover(image.unsplash ?? { provider: 'link', src: image.src });
    } else setPreview(image);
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
      if (savedNote) await owner.setCover(null);
      else setPreview(null);
      if (returnToTitle) headerActions.current?.focus({ preventScroll: true });
      setFailedCover(null);
      updateLayout(defaultLayout);
      closePicker();
    } catch {
      model.notify('Could not remove the cover. Try again.');
    }
  }

  // Escape steps back to the menu the picker was handed off from; without one it simply closes.
  function escapePicker() {
    if (!picker?.handoff) return closePicker();
    picker.handoff.onEscape();
    setPicker(current => current === picker ? { ...current, open: false } : current);
  }

  function openPicker(origin, handoff) {
    setPicker({ pageId: page.id, origin, open: true, handoff });
  }

  const titleActions = {
    'add-cover-image': (handoff) => openPicker('header', handoff),
    'add-description': !coverOwner && savedNote && page.descriptionAvailable && !page.hasDescription
      ? (id) => model.openDescription(id) : undefined,
    'show-cover-image': hidden && cover && !coverFailed
      ? () => updateLayout({ hidden: false }) : undefined,
  };

  // The top slot is in the active pane, but portal events follow the React
  // tree. Preserve the pane's existing focus/explicit-input notification.
  function selectCoverPane(userIntent = false) {
    const tab = model.navigation.activeTab, pane = model.navigation.activePane;
    if (tab && pane && owner.isActive()) model.selectPane(tab.id, pane.id, false, userIntent);
  }
  const inNotePane = savedNote && placement === 'above';
  const coverView = cover && (cover.pending ? (
    <aside className="page-cover" data-hidden={coverHidden || undefined} aria-busy="true" />
  ) : (
    <PageCover
      key={JSON.stringify([cover.identity ?? cover.src, attempt])}
      image={cover}
      resource={page}
      placement={placement}
      hidden={coverHidden}
      position={layout.positions[placement]}
      onSavePosition={(position) => updateLayout({ positions: { ...layout.positions, [placement]: position } })}
      onLoadFailureChange={reportCoverFailure}
      titlebarOverlay={titlebarOverlay}
      triggerRef={coverActions}
      onFocusCapture={inNotePane ? () => selectCoverPane() : undefined}
      onPointerDown={inNotePane ? () => selectCoverPane(true) : undefined}
      openExternal={model.openUnsplashLink}
      notify={(message) => model.notify(message)}
      handlers={{
        'change-cover-image': (handoff) => openPicker('cover', handoff),
        'cover-right': () => changePlacement('side'),
        'cover-top': () => changePlacement('above'),
        'hide-cover-image': hideCover,
        'remove-cover-image': removeCover,
      }}
    />
  ));

  const recovery = coverFailed && (
    <div className="page-cover-recovery" role="status">
      Couldn’t load the cover image.
      <Button size="small" variant="primary" isLink onClick={() => {
        setFailedCover(null);
        setAttempt((current) => current + 1);
      }}>Retry</Button>
      {page.status!=='trashed'&&<Button size="small" variant="primary" isLink onClick={() => openPicker('header')}>Change</Button>}
      {page.status!=='trashed'&&<Button size="small" variant="primary" isLink onClick={removeCover}>Remove</Button>}
    </div>
  );

  // A host that supplies its own owner (a folder) draws its own title controls from the pieces below.
  const controls = coverOwner ? undefined : (
    <PageHeaderControls key={page.id} page={page} actionsButton={headerActions}
      coverActions={titleActions} dailyNav={dailyNav} hasCover={hasCover && !coverFailed} saved={savedNote}
      prepareIcon={savedNote ? () => model.preparePageIcon(page.id, page.metadataRevision) : undefined}
      onIconChange={savedNote
        ? page.descriptionAvailable
          ? (choice, captured) => model.setPageIcon(page.id, captured, () => avatarInput(choice))
          : undefined
        : choice => onIconChange(choice?.type === 'emoji' ? { emoji: choice.emoji }
          : choice ? { image: choice } : {})} />
  );

  // Both slots stay in the layout while the cover exists. Empty slots and the
  // stable portal host have no layout box; only the cover contributes geometry.
  const topCover = cover && <div className="page-cover-slot" data-placement="above"
    ref={placement === 'above' ? attachCover : undefined} />;
  const sideCover = cover && <div className="page-cover-slot" data-placement="side"
    ref={placement === 'side' ? attachCover : undefined} />;

  return (
    <>
      <Page
        topBar={topBar}
        banner={savedNote ? undefined : bannerView}
        topCover={savedNote ? undefined : topCover}
        sideCover={sideCover}
        coverPlacement={cover ? placement : undefined}
        scrollable={!savedNote}
      >
        {savedNote ? children({
          banner: bannerView,
          topCover,
          controls,
          hasTopCover,
          recovery,
          titleSlot,
          coverActions: titleActions,
          hasCover: hasCover && !coverFailed,
          actionsButton: headerActions,
        }) : (
          <>
            <PageTitleSection title={page.title} controls={controls} actions={titleSlot} bannerWithoutTopCover={bannerWithoutTopCover} />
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
          onEscape={escapePicker}
          onSelect={selectCover}
          onRemove={hasCover ? removeCover : undefined}
        />
      </Page>
      {coverView && createPortal(coverView, coverHost)}
    </>
  );
}
