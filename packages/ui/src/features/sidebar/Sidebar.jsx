import React from 'react';
import { RowContextMenuEnabled } from '../../components/entry/EntryMenuContext.jsx';

/** Layout for sidebar controls, a view tab strip, the active view and a footer. */
export function Sidebar({
  controls,
  tabs,
  children,
  footer,
  contentProps,
  'aria-label': label = 'Sidebar',
}) {
  return (
    <aside className="sidebar" aria-label={label}>
      {(controls || tabs) && (
        <div className="sidebar__header">
          {controls && <div className="sidebar__controls">{controls}</div>}
          {tabs && <div className="sidebar--tabs">{tabs}</div>}
        </div>
      )}
      <div {...contentProps} className="sidebar--content">
        <RowContextMenuEnabled value>{children}</RowContextMenuEnabled>
      </div>
      {footer && <div className="sidebar__footer">{footer}</div>}
    </aside>
  );
}
