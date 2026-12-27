import React from 'react';
import { forwardRef } from 'react';
import { Entry } from '../../components/entry/Entry.jsx';
// Forwards its ref to the row so a row that opens an anchored menu (Tags'
// Configure) can hand it to `Overlay` as the anchor.
export const SidebarNavigation = forwardRef(function SidebarNavigation(
  { title, leading, tooltip, ...entryProps },
  ref
) {
  return (
    <Entry
      className="sidebar__navigation"
      {...entryProps}
      ref={ref}
      leading={leading}
      title={tooltip}
    >
      {title}
    </Entry>
  );
});
