import React from 'react';
import { buildActivationProps } from '../../interaction/buildActivationProps.ts';
import { AppIcon } from '../icon/AppIcon.jsx';
import { SelectableLeading, withSelectionToggle, selectionCaptureProps, selectionRowProps } from '../selectable-leading/SelectableLeading.jsx';

/**
 * One card for every collection: an optional media area flush with the top, then one padded section holding a header
 * (an icon or emoji, a title, a description and metadata lines), an optional divider and inset content that fills what is
 * left. The caller supplies content only; this knows nothing about what the card is.
 *
 * - `leading` replaces the icon and emoji when the caller draws its own (an uploaded image icon).
 * - `description` is one truncated line; `metadata` is one plain string per line, each truncated on its own.
 * - `order` (optional) is the order the header's parts are drawn in, as ids: `'title'`, `'description'` and the `id` of each
 *   metadata line (`metadata` items may be `{ id, text }`). Parts it leaves out follow in the default order (title, description,
 *   then the lines). The leading icon stays with the title wherever it is.
 * - `aspectRatio` fixes the card's shape (`'4 / 5'`); omit it and the card is as tall as its content.
 * - A card with `onOpen` is one target: click, or Enter/Space on the focused card. Without it the card is inert.
 *
 * @param {{
 *   title: string,
 *   icon?: string,
 *   emoji?: string,
 *   leading?: React.ReactNode,
 *   description?: string,
 *   order?: string[],
 *   metadata?: string[],
 *   media?: React.ReactNode,
 *   divider?: boolean,
 *   aspectRatio?: string | number,
 *   selected?: boolean,
 *   selection?: import('../selectable-leading/SelectableLeading.jsx').ItemSelection,
 *   onOpen?: () => void,
 *   className?: string,
 *   children?: React.ReactNode,
 * } & Omit<React.HTMLAttributes<HTMLDivElement>, 'title' | 'children'>} props
 */
export function Card({ title, icon, emoji, leading, description, metadata, order, media, divider = false, aspectRatio, selected = false, selection, onOpen, className, style, children, ...props }) {
  // A selectable card swaps its icon for a checkbox (a card with no icon keeps a slot for the box).
  const hasLeading = Boolean(leading || icon || emoji || selection);
  const glyph = leading ?? (icon || emoji ? <AppIcon icon={icon} emoji={emoji} /> : null);
  // Header parts as { id, node }, in the default order, then placed by `order`.
  const lines = (metadata ?? []).map((line, index) => (typeof line === 'string' ? { id: `metadata-${index}`, text: line } : line)).filter(line => line?.text);
  const parts = [
    { id: 'title', node: (
      <div key="title" className="card__heading">
        {hasLeading && <span className="card__leading">{selection ? <SelectableLeading leading={glyph} selection={selection} /> : glyph}</span>}
        <span className="card__title">{title}</span>
      </div>
    ) },
    ...(description ? [{ id: 'description', node: <div key="description" className="card__description">{description}</div> }] : []),
    ...lines.map(line => ({ id: line.id, node: <div key={line.id} className="card__metadata"><span className="card__metadata-item">{line.text}</span></div> })),
  ];
  const rank = (id) => { const at = (order ?? []).indexOf(id); return at === -1 ? Infinity : at; };
  const placed = parts.map((part, index) => ({ ...part, index })).sort((a, b) => (rank(a.id) - rank(b.id) || a.index - b.index) || 0);
  const hasContent = children !== undefined && children !== null && children !== false;
  return (
    <div
      {...props}
      {...buildActivationProps({ onActivate: withSelectionToggle(selection, onOpen) })}
      {...selectionCaptureProps(selection, onOpen !== undefined)}
      {...selectionRowProps(selection)}
      aria-current={selected || undefined}
      className={['card', selected && 'card--selected', selection?.checked && 'card--checked', className].filter(Boolean).join(' ')}
      style={aspectRatio === undefined ? style : { aspectRatio: String(aspectRatio), ...style }}
    >
      {media && <div className="card__media">{media}</div>}
      <div className={['card__main', hasContent && 'card__main--content'].filter(Boolean).join(' ')}>
        <div className={['card__header', hasLeading && 'card__header--with-leading'].filter(Boolean).join(' ')}>
          {placed.map(part => part.node)}
        </div>
        {hasContent && divider && <div className="card__divider" role="separator" />}
        {hasContent && <div className="card__content">{children}</div>}
      </div>
    </div>
  );
}
