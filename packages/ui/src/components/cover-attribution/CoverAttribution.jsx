import React from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import {
  isUnsplashImageUrl,
  UNSPLASH_HOME_URL,
  withUnsplashReferral,
} from '../image-picker/unsplashImageUrls';

export function CoverAttribution({ source, credit, openExternal }) {
  if (!credit && !isUnsplashImageUrl(source)) return null;

  function openLink(event) {
    event.stopPropagation();
    if (!openExternal) return;
    event.preventDefault();
    openExternal(event.currentTarget.href);
  }

  const linkProps = {
    target: '_blank',
    rel: 'noreferrer',
    onClick: openLink,
    onKeyDown: (event) => event.stopPropagation(),
  };

  return (
    <p className="cover-attribution page-cover__credit">
      {credit && <>
        <AppIcon icon="signature" className="cover-attribution__icon" aria-hidden="true" />
        <span className="cover-attribution__sr-only">Photo by </span>
        <a
          {...linkProps}
          className="cover-attribution__name"
          href={withUnsplashReferral(credit.profile)}
          title={credit.photographer}
          aria-label={`${credit.photographer} on Unsplash`}
        >
          {credit.photographer}
        </a>
      </>}
      <span className="cover-attribution__text">{credit ? ' on ' : 'by '}</span>
      <a {...linkProps} className="cover-attribution__unsplash" href={UNSPLASH_HOME_URL}>Unsplash</a>
    </p>
  );
}
