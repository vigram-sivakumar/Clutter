import React from 'react';

/** Shared title-section layout. A saved note supplies its retained editor
 * as children: ProseMirror owns the title and body as one editable document.
 * A non-editor page supplies its title directly. */
export function PageTitleSection({ title, controls, children, bannerWithoutTopCover = false }) {
  const unifiedEditor = children != null;
  const Section = unifiedEditor ? 'div' : 'header';
  return (
    <Section className="page-title-section" data-unified-editor={unifiedEditor || undefined}
      data-banner-without-top-cover={bannerWithoutTopCover || undefined}>
      <div className="page-title-section__controls">{controls}</div>
      {unifiedEditor ? children : <h1 className="page-title-section__title">{title}</h1>}
    </Section>
  );
}
