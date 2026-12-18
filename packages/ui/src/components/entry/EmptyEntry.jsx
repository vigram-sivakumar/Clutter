import React from 'react';
import { Entry } from './Entry.jsx';
/**
 * The row a list shows when it has nothing in it: an Entry with muted text and no hover or
 * selection of its own, so it sits among sibling rows at their height and indent. Generic — it
 * knows nothing about what the list holds, and the caller decides where (and whether) to draw it.
 */
export function EmptyEntry({ children, level, leading, onClick }) {
  return (
    <Entry
      className="empty-entry"
      level={level}
      leading={leading}
      onClick={onClick}
      role={onClick ? undefined : 'status'}
    >
      {children}
    </Entry>
  );
}
