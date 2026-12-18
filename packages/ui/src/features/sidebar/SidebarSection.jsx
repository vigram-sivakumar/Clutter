import React from 'react';
import { NavigationRows } from '../../interaction/rowNavigation.jsx';
import { useState } from 'react';
import { SidebarSectionHeader } from './SidebarSectionHeader.jsx';
export function SidebarSection({
  children,
  contentProps,
  rowNavigation,
  hasHeader,
  isExpanded = true,
  isEmpty = false,
  onExpandedChange,
  ...headerProps
}) {
  // An empty section starts closed until the user explicitly toggles it.
  const [hasBeenToggled, setHasBeenToggled] = useState(false);
  const effectiveExpanded = isEmpty && !hasBeenToggled ? false : isExpanded;
  const handleExpandToggle = () => {
    setHasBeenToggled(true);
    onExpandedChange?.(!effectiveExpanded);
  };
  return (
    <div className={`section ${effectiveExpanded && 'section--expanded'}`}>
      {hasHeader && (
        <SidebarSectionHeader
          {...headerProps}
          isExpanded={effectiveExpanded}
          onExpandToggle={handleExpandToggle}
        />
      )}
      {effectiveExpanded && (
        <div
          {...rowNavigation?.groupProps}
          {...contentProps}
          className="section__content"
        >
          {rowNavigation ? (
            <NavigationRows value={rowNavigation.rowProps}>
              {children}
            </NavigationRows>
          ) : (
            children
          )}
        </div>
      )}
    </div>
  );
}
