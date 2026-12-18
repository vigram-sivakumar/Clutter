import React from 'react';
import { NavigationRows } from '../../interaction/rowNavigation.jsx';
export function SidebarView({
  navigation,
  children,
  contentProps,
  rowNavigation,
}) {
  return (
    <div className="view">
      <div className="view--navigation">{navigation}</div>
      <div
        {...rowNavigation?.groupProps}
        {...contentProps}
        className="view--content"
        data-scroll-viewport=""
      >
        {rowNavigation ? (
          <NavigationRows value={rowNavigation.rowProps}>
            {children}
          </NavigationRows>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
