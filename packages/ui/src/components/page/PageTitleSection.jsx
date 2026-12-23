import React from 'react';

/** Shared title-section layout. A saved note supplies its retained editor
 * as children: ProseMirror owns the title and body as one editable document.
 * A non-editor page supplies its title directly, and may fill `actions`: a slot on the right of the title, in the
 * same row, for anything (a collection's Create and Preferences buttons). The slot is as tall as one title line and
 * centers what it holds on that line. */
export function PageTitleSection({ title, controls, description, actions, children, bannerWithoutTopCover = false }) {
  const unifiedEditor = children != null;
  const Section = unifiedEditor ? 'div' : 'header';
  return (
    <Section className="page-title-section" data-unified-editor={unifiedEditor || undefined}
      data-banner-without-top-cover={bannerWithoutTopCover || undefined}>
      <div className="page-title-section__controls">{controls}</div>
      {unifiedEditor ? children : (
        <>
          <div className="page-title-section__row">
            <h1 className="page-title-section__title">{title}</h1>
            {actions && <div className="page-title-section__actions">{actions}</div>}
          </div>
          {/* A page with no editor can show a description under its title. */}
          {description && <div className="page-description-slot">{description}</div>}
        </>
      )}
    </Section>
  );
}
