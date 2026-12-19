import React from 'react';
import { Entry } from './Entry.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
/**
 * The row that ends a capped list: "N more" while collapsed, "Show less" once expanded, both with the
 * horizontal three-dots icon. A plain Entry — normal row size, tertiary foreground — shared by every sidebar list that caps
 * its rows (Tasks groups, Notes folders).
 */
export function ShowMoreEntry({
  hiddenCount,
  isExpanded,
  onToggle,
  level,
  navigationId,
  capKey,
}) {
  return (
    <Entry
      className="show-more-entry"
      data-cap-key={capKey}
      navigationId={navigationId}
      level={level}
      leading={<AppIcon icon="moreHorizontal" />}
      onClick={onToggle}
    >
      {isExpanded ? 'Show less' : `${hiddenCount} more`}
    </Entry>
  );
}
