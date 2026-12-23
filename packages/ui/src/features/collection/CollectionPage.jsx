import React, { useRef } from 'react';
import { PageBanner } from '../../components/page/PageBanner.jsx';
import { PageTitleSection } from '../../components/page/PageTitleSection.jsx';
import { EditableText } from '../../components/editable-text/EditableText';
import { usePageScrollClearance } from '../../interaction/usePageScrollClearance';
import { PageHeaderControls } from '../page/PageHeaderControls.jsx';

/** The one page layout every collection shares: banner, cover, title row (icon and actions), title, then a body.
 * Every part is optional and is drawn only when its prop is passed: no `identity`, no icon slot; no
 * `onTitleCommit`, a plain title; no `headerMenu`, no "…" button; no `actions`, an empty right side of the title row; no `heading`, no cover. The body slot is
 * empty until layouts exist. `heading` carries what the page host (`PageWithCover`) owns for a page that has a
 * cover: the banner, the top cover, the cover menu actions and the load-failure recovery. */
export function CollectionPage({
  paneProps, label, visible = true, title, titleLabel = 'Title', titlePlaceholder, onTitleCommit,
  identity, onIconChange, prepareIcon, headerMenu, headerHandlers, description, actions, banner, heading, children,
}) {
  const viewport = useRef(null);
  const actionsButton = useRef(null);
  usePageScrollClearance(viewport, visible);
  const titleView = onTitleCommit
    ? <EditableText value={title} ariaLabel={titleLabel} placeholder={titlePlaceholder} onCommit={onTitleCommit} />
    : title;
  const controls = (identity || headerMenu) && (
    <PageHeaderControls page={identity ?? {}} saved actionsButton={heading?.actionsButton ?? actionsButton}
      hasCover={heading?.hasCover ?? false} onIconChange={onIconChange} prepareIcon={prepareIcon}
      coverActions={{ ...heading?.coverActions, ...headerHandlers }} menuProfile={headerMenu ?? []} />
  );
  return (
    <section className="editor-pane" data-page-type="collection" aria-label={label} {...paneProps}>
      <div ref={viewport} className="note-scroll" data-scroll-viewport="">
        {heading?.banner ?? (banner && <PageBanner {...banner} />)}
        {heading?.topCover}
        <PageTitleSection title={titleView} controls={controls} description={description} actions={heading?.titleSlot ?? actions}
          bannerWithoutTopCover={Boolean(heading?.banner || banner) && !heading?.hasTopCover} />
        {heading?.recovery}
        {children}
      </div>
    </section>
  );
}
