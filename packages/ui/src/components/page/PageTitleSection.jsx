import React from 'react';

/**
 * The title section's layout: header controls, then the title block. Main's
 * Page.TitleSection geometry. Saved notes pass no `title` because their title is
 * the editor document's own first block.
 */
export function PageTitleSection({ as: Element = 'div', className, controls, title }) {
  return (
    <Element className={['page-title-section', className].filter(Boolean).join(' ')}>
      {controls}
      {title && (
        <div className="page-title-section__content">
          <div className="page-title-section__row">{title}</div>
        </div>
      )}
    </Element>
  );
}
