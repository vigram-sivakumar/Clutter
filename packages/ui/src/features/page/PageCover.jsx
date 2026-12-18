import React, { useState } from 'react';
import { useDisplayImage } from '../../components/image-picker/useDisplayImage';
import { unsplashCoverUrl, withUnsplashReferral, UNSPLASH_HOME_URL } from '../../components/image-picker/unsplashImageUrls';
import { OverflowMenu } from '../../components/menu/OverflowMenu';
import { buildPageCoverMenu } from '../resource-actions/buildResourceMenu.ts';

export function PageCover({ image, resource, placement, triggerRef, handlers, openExternal }) {
  const [open, setOpen] = useState(false);
  const source = image.unsplash ? unsplashCoverUrl(image.src) : image.src;
  const { presentation, visibleRef } = useDisplayImage(source, { scope: JSON.stringify([resource.id, image.unsplash?.photoId ?? source]) });
  const retained = presentation.retainedImage;
  const failed = presentation.status === 'failed' && !retained;
  const images = retained?.key === presentation.imageKey
    ? [{ src: presentation.src, key: presentation.imageKey }]
    : [...(retained ? [retained] : []), { src: presentation.src, key: presentation.imageKey }];

  function followCredit(event, url) {
    if (!openExternal) return;
    event.preventDefault();
    openExternal(url);
  }

  return (
    <div className="page-cover">
      {failed ? (
        <span className="page-cover__error" role="status">Couldn’t load the cover image.</span>
      ) : (
        images.map(({ src, key }) => {
          const current = key === presentation.imageKey;
          return <img
            key={key}
            ref={retained ? (current ? undefined : visibleRef) : visibleRef}
            className="page-cover__image"
            data-pending={(retained && current) || undefined}
            src={src}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={current ? (event) => presentation.onLoad(event.currentTarget) : undefined}
            onError={current ? presentation.onError : undefined}
          />;
        })
      )}
      {image.unsplash && (
        <span className="page-cover__credit">
          Photo by <a href={withUnsplashReferral(image.unsplash.profile)} target="_blank" rel="noreferrer"
            onClick={(event) => followCredit(event, event.currentTarget.href)}>{image.unsplash.photographer}</a>
          {' on '}
          <a href={UNSPLASH_HOME_URL} target="_blank" rel="noreferrer"
            onClick={(event) => followCredit(event, UNSPLASH_HOME_URL)}>Unsplash</a>
        </span>
      )}
      <div className="page-cover__controls" data-load-failed={failed || undefined}>
        <OverflowMenu
          {...buildPageCoverMenu(resource, placement, handlers)}
          triggerRef={triggerRef}
          open={open}
          onOpenChange={setOpen}
          alignment="end"
          icon="moreHorizontal"
          buttonSize="small"
          menuLabel="Cover actions"
          buttonProps={{ 'aria-label': 'Cover actions', isActive: open }}
        />
      </div>
    </div>
  );
}
