import React from 'react';

/**
 * A responsive grid and nothing else: `auto-fill` columns between `columns.min` px and 1/`columns.max` of the row, a
 * token-backed gap, and optionally fixed-height rows. It knows nothing about what it holds (a card, a tile, any element).
 * The numbers reach the stylesheet as custom properties, so a caller changes them without new CSS.
 *
 * @param {{
 *   columns?: { min: number, max: number },
 *   gap?: 'default' | 'compact',
 *   rowHeight?: number,
 *   label: string,
 *   children: React.ReactNode,
 * } & Omit<React.HTMLAttributes<HTMLUListElement>, 'children'>} props
 */
export function CardGrid({ columns = { min: 200, max: 5 }, gap = 'default', rowHeight, label, className, style, children, ...props }) {
  const gridStyle = {
    '--card-grid-min': `${Math.max(1, columns.min)}px`,
    '--card-grid-max': Math.max(1, Math.floor(columns.max)),
    ...(rowHeight === undefined ? {} : { '--card-grid-row-height': `${rowHeight}px` }),
    ...style,
  };
  return (
    <ul
      {...props}
      aria-label={label}
      className={['card-grid', gap === 'compact' && 'card-grid--compact', rowHeight !== undefined && 'card-grid--fixed-rows', className].filter(Boolean).join(' ')}
      style={gridStyle}
    >
      {React.Children.map(children, (child) => (child == null || child === false ? null : <li className="card-grid__item">{child}</li>))}
    </ul>
  );
}
