import React from 'react';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { formatTaskDue } from '../../components/calendar/dates/dateDisplay.mjs';

/** Shared compact due-date presentation for task detail rows. */
export function TaskDueDate({ due, now, overdue = false }) {
  const label = formatTaskDue(due, now);
  if (!label) return null;
  return <span className="task-row-due-date" data-overdue={overdue || undefined}>{label}</span>;
}

/** The owning note is a separate destination, not part of the task row's primary activation. */
export function TaskNoteDetail({ item, onOpen }) {
  const image = useResourceIconSource(item.icon, { kind: 'page-icon', pageId: item.id });
  const daily = item.role === 'daily-note';
  const glyph = daily ? 'calendarToday' : item.role === 'template' ? 'template' : 'note';
  return <button type="button" className="task-row-note" title={item.title}
    aria-label={`Open note: ${item.title}`} onClick={event => {
      event.stopPropagation();
      onOpen?.();
    }} disabled={!onOpen}>
    <span className="task-row-note__icon" aria-hidden="true">
      <IdentityImageContext.Provider value={() => image}>
        <AppIcon icon={glyph} size={12} slotSize={12} noteId={item.id}
          day={daily && item.day ? Number(item.day.slice(-2)) : undefined}
          emoji={item.icon?.emoji} iconImage={item.icon?.hash ?? item.icon?.src} />
      </IdentityImageContext.Provider>
    </span>
    <span className="task-row-note__title">{item.title}</span>
  </button>;
}
