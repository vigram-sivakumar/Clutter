import React from 'react';

export const DIVIDER_VARIANTS = ['solid', 'wavy', 'dotted'];

/**
 * The rule between a page's header (title and description) and its body. Page layout, not Markdown: the page draws it
 * around the editor, it is never part of the document and is never saved. The wavy and dotted variants are the editor's
 * own horizontal-rule shapes (`--hr-wavy-mask`, `--hr-dotted-mask`). `variant` is `solid` (a 1px line) when omitted
 * or unrecognised.
 */
export function PageDivider({ variant = 'solid', ...rest }) {
  const shape = DIVIDER_VARIANTS.includes(variant) ? variant : 'solid';
  return <div {...rest} className={`page-divider page-divider--${shape}`} data-variant={shape} role="separator" />;
}
