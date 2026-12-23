import React from 'react';
import { buildActivationProps } from '../../interaction/buildActivationProps.ts';
import { AppIcon } from '../icon/AppIcon.jsx';
import { withSelectionToggle, selectionCaptureProps, selectionRowProps } from '../selectable-leading/SelectableLeading.jsx';

/**
 * @typedef {{
 *   id: string,
 *   icon?: string,
 *   emoji?: string,
 *   leading?: React.ReactNode,
 *   title: string,
 *   description?: string,
 *   leadingValues?: React.ReactNode[],
 *   values?: React.ReactNode[],
 *   selected?: boolean,
 *   onOpen?: () => void,
 *   onContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void,
 *   dragProps?: Record<string, unknown>,
 *   selection?: import('../selectable-leading/SelectableLeading.jsx').ItemSelection,
 * }} ListItem
 */

/**
 * One list for every collection: a flush column of rows, each a leading icon, a title with a muted description beside
 * it, any number of leading values (before the icon and title) and any number of trailing values (dates, a kind label, a thumbnail). The caller supplies content only; this knows
 * nothing about what an item is.
 *
 * A value is plain content: a string draws as a muted caption, anything else is drawn as given (a pill, a thumbnail).
 * `leading` replaces the icon and emoji when the caller draws its own (an uploaded image icon, for one). A row with
 * `onOpen` is one target: click, or Enter/Space on the focused row. A row without it is inert.
 *
 * @param {{ items: ListItem[], label: string, className?: string } & React.HTMLAttributes<HTMLUListElement>} props
 */
/** A text value for a row (a description, a note's summary): one line that is cut with an ellipsis at a maximum width, so a long
 * text never pushes the title or the other values out of the row. */
export function ListText({ children }) {
  return <span className="list__text">{children}</span>;
}

const hasContent = (values) => values?.some((value) => value !== undefined && value !== null && value !== '');

export function List({ items, label, className, ...props }) {
  return (
    <ul {...props} aria-label={label} className={['list', className].filter(Boolean).join(' ')}>
      {items.map((item) => (
        <li key={item.id} className="list__item">
          <div
            {...buildActivationProps({ onActivate: withSelectionToggle(item.selection, item.onOpen) })}
            {...selectionCaptureProps(item.selection, item.onOpen !== undefined)}
            {...selectionRowProps(item.selection)}
            aria-current={item.selected || undefined}
            onContextMenu={item.onContextMenu}
            {...item.dragProps}
            className={['list__row', item.selected && 'list__row--selected', item.selection?.checked && 'list__row--checked'].filter(Boolean).join(' ')}
          >
            <div className="list__body">
              {hasContent(item.leadingValues) && (
                <span className="list__values list__values--leading">
                  {item.leadingValues.map((value, index) => (
                    <span key={index} className="list__value">{value}</span>
                  ))}
                </span>
              )}
              {(item.leading || item.icon || item.emoji) && (
                <span className="list__leading">{item.leading ?? <AppIcon icon={item.icon} emoji={item.emoji} />}</span>
              )}
              <span className="list__title">{item.title}</span>
              {item.description && <span className="list__description">{item.description}</span>}
            </div>
            {hasContent(item.values) && (
              <div className="list__values">
                {item.values.map((value, index) => (
                  <span key={index} className="list__value">{value}</span>
                ))}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
