import React, { useLayoutEffect, useRef, useState } from 'react';
import { buildActivationProps } from '../../interaction/buildActivationProps.ts';
import { AppIcon } from '../icon/AppIcon.jsx';
import { withSelectionToggle, selectionCaptureProps, selectionRowProps } from '../selectable-leading/SelectableLeading.jsx';

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   width?: string,
 *   sort?: 'ascending' | 'descending',
 *   onSort?: () => void,
 * }} TableColumn
 * @typedef {{
 *   id: string,
 *   cells: Record<string, React.ReactNode>,
 *   selected?: boolean,
 *   onOpen?: () => void,
 *   onContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void,
 *   dragProps?: Record<string, unknown>,
 *   selection?: import('../selectable-leading/SelectableLeading.jsx').ItemSelection,
 * }} TableRow
 */

const SORT_LABEL = { ascending: 'Sorted ascending', descending: 'Sorted descending' };

/**
 * One table for every collection. The columns are the single source of the grid: the header and every row repeat the
 * same column template, so the columns line up. A width must therefore not depend on a row's cells (fixed, `fr` or
 * `minmax(px, 1fr)`, never `max-content`), or each row would size it differently.
 *
 * A cell is plain content: a string draws as a muted value, anything else is drawn as given (`TableName`, a pill,
 * a thumbnail). A column a row has no value for draws an empty cell, so the grid stays aligned. A row with
 * `onOpen` is one target: click, or Enter/Space on the focused row.
 *
 * @param {{ columns: TableColumn[], rows: TableRow[], label: string, className?: string } & React.HTMLAttributes<HTMLDivElement>} props
 */
export function Table({ columns, rows, label, className, style, ...props }) {
  const ref = useRef(null);
  const scrolls = useHorizontalOverflow(ref);
  // The same template on the table and on every row. A column's width must not depend on its cells (no `max-content`): each
  // row lays itself out, so a width taken from content would differ row to row.
  const template = columns.map((column) => column.width ?? '1fr').join(' ');
  return (
    <div
      {...props}
      ref={ref}
      role="table"
      aria-label={label}
      className={['table', scrolls && 'table--scrolls', className].filter(Boolean).join(' ')}
      style={{ gridTemplateColumns: template, '--table-columns': template, ...style }}
    >
      <div className="table__header" role="row">
        {columns.map((column) => (
          <div
            key={column.id}
            role="columnheader"
            aria-sort={column.sort}
            className={['table__header-cell', column.sort && 'table__header-cell--sorted'].filter(Boolean).join(' ')}
          >
            {column.onSort ? (
              <button type="button" className="table__sort" onClick={column.onSort}>
                {column.label}
                <SortArrow sort={column.sort} reserve />
              </button>
            ) : (
              <>
                {column.label}
                <SortArrow sort={column.sort} />
              </>
            )}
          </div>
        ))}
      </div>
      <div className="table__body" role="rowgroup">
        {rows.map((row) => (
          <div
            key={row.id}
            {...buildActivationProps({ onActivate: withSelectionToggle(row.selection, row.onOpen), role: 'row' })}
            {...selectionCaptureProps(row.selection, row.onOpen !== undefined)}
            {...selectionRowProps(row.selection)}
            role="row"
            aria-selected={(row.selection ? row.selection.checked : row.selected) || undefined}
            onContextMenu={row.onContextMenu}
            {...row.dragProps}
            className={['table__row', row.selected && !row.selection?.checked && 'table__row--selected', row.selection?.checked && 'table__row--checked'].filter(Boolean).join(' ')}
          >
            {columns.map((column) => {
              const value = row.cells[column.id];
              return (
                <div key={column.id} role="cell" className="table__cell">
                  {typeof value === 'string' ? <span className="table__text">{value}</span> : value}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The arrow's slot is always there on a sortable column, so sorting it never shifts the label or the columns. */
function SortArrow({ sort, reserve = false }) {
  if (!sort && !reserve) return null;
  return (
    <span
      className="table__sort-arrow"
      {...(sort ? { role: 'img', 'aria-label': SORT_LABEL[sort], title: SORT_LABEL[sort] } : { 'aria-hidden': true })}
    >
      {sort && <AppIcon icon={sort === 'descending' ? 'arrowDown' : 'arrowUp'} size={12} slotSize={12} />}
    </span>
  );
}

/**
 * The row's name cell: an icon or emoji, the title and, muted under it, a description. `leading` replaces the
 * icon and emoji when the caller draws its own (an uploaded image icon, for one).
 *
 * @param {{ icon?: string, emoji?: string, leading?: React.ReactNode, title: string, description?: string }} props
 */
export function TableName({ icon, emoji, leading, title, description }) {
  return (
    <div className="table-name">
      {(leading || icon || emoji) && (
        <span className="table-name__leading">{leading ?? <AppIcon icon={icon} emoji={emoji} />}</span>
      )}
      <span className="table-name__text">
        <span className="table-name__title">{title}</span>
        {description && <span className="table-name__description">{description}</span>}
      </span>
    </div>
  );
}

/**
 * A small picture for a cell (a note's cover). With no `src` yet, or once the image fails to load, only the empty
 * frame is drawn, so the row never shows a broken image.
 *
 * @param {{ src?: string, label: string }} props
 */
export function TableThumbnail({ src, label }) {
  const [failed, setFailed] = useState(null);
  return (
    <span className="table-thumbnail">
      {src && failed !== src && (
        <img src={src} alt={label} loading="lazy" draggable={false} onError={() => setFailed(src)} />
      )}
    </span>
  );
}

/**
 * Whether the table's content is genuinely wider than the table (more than a rounded pixel, so a fractional track
 * is not an overflow). The table scrolls sideways only while this is true: a scroller with nothing to scroll still
 * lets the platform flash its scrollbar when a trackpad touch begins over it.
 */
function useHorizontalOverflow(ref) {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => setOverflows(element.scrollWidth - element.clientWidth > 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    Array.from(element.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [ref]);
  return overflows;
}
