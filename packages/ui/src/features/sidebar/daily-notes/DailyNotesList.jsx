import React, { useState } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { Button } from '../../../components/button/Button.jsx';
import { formatDate } from '../../../components/calendar/dates/format';
import { toDate } from '../../../components/calendar/dates/toDate';
import { DateLabel } from '../../../components/date-label/DateLabel.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { buildResourceMenu } from '../../resource-actions/buildResourceMenu.ts';
import { SidebarEntryActions } from '../SidebarEntryActions.jsx';
import { SidebarSection } from '../SidebarSection.jsx';
import { useSidebarMenus } from '../useSidebarMenus.ts';

export function groupDailyNotes(entries, today) {
  const timeline = entries.some((entry) => entry.date === today)
    ? entries
    : [...entries, { date: today, title: '', isVirtual: true }];
  const months = new Map();
  for (const entry of [...timeline].sort((a, b) =>
    a.date.localeCompare(b.date)
  )) {
    const month = entry.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(entry);
  }
  const currentMonth = today.slice(0, 7);
  const groups = [...months];
  return {
    earlier: groups.filter(([month]) => month < currentMonth).reverse(),
    current: months.get(currentMonth) ?? [],
    upcoming: groups.filter(([month]) => month > currentMonth),
  };
}

function EarlierDisclosure({ expanded, onToggle }) {
  const [hoverResetAt, setHoverResetAt] = useState(null);
  return (
    <Entry
      className="daily-notes-earlier-disclosure"
      hideTrailingOnHover={false}
      trailing={
        <Button
          className="daily-notes-earlier-disclosure__action"
          variant="ghost"
          interaction="subtle"
          size="xs"
          leading={<AppIcon icon="arrowUp" />}
          aria-expanded={expanded}
          data-hover-suppressed={hoverResetAt !== null || undefined}
          onClick={(event) => {
            if (event.detail > 0)
              setHoverResetAt([event.clientX, event.clientY]);
            onToggle();
          }}
          onMouseMove={(event) => {
            if (
              hoverResetAt &&
              (event.clientX !== hoverResetAt[0] ||
                event.clientY !== hoverResetAt[1])
            ) {
              setHoverResetAt(null);
            }
          }}
        >
          {expanded ? 'Hide earlier' : 'Show earlier'}
        </Button>
      }
    >
      <span
        className="daily-notes-earlier-disclosure__divider"
        aria-hidden="true"
      />
    </Entry>
  );
}

export function DailyNotesList({ groups, today, state, setState, onSelect }) {
  const menu = useSidebarMenus();
  const { earlier, current, upcoming } = groups;
  const visibleEntries = [
    ...(state.earlier ? earlier.flatMap(([, entries]) => entries) : []),
    ...current,
    ...(state.upcoming ? upcoming.flatMap(([, entries]) => entries) : []),
  ];
  const navigation = useRovingNavigation(
    visibleEntries.map(({ date }) => date),
    state.selected,
    'vertical',
    { rowControls: true, recoverFocus: { enabled: () => true } }
  );
  const toggle = (group) =>
    setState((value) => ({ ...value, [group]: !value[group] }));
  const rows = (entries) =>
    entries.map(({ date, title, isVirtual }) => {
      const isEmpty = !title?.trim();
      const actions = isVirtual ? undefined : menu(
        date,
        buildResourceMenu({ kind: 'daily-note', id: date })
      );
      return (
        <Entry
          key={date}
          data-daily-date={date}
          navigationId={date}
          selected={date === state.selected}
          aria-current={date === today ? 'date' : undefined}
          onClick={() => onSelect(date)}
          forceHover={actions?.open}
          actions={actions && <SidebarEntryActions menu={actions} />}
          leading={
            <DateLabel isToday={date === today} date={toDate(date).getDate()} />
          }
        >
          <span className={[
            'sidebar__note-title',
            'daily-note__title',
            isEmpty && 'daily-note__title--placeholder',
          ].filter(Boolean).join(' ')}>
            {isEmpty ? 'Start typing…' : title}
          </span>
        </Entry>
      );
    });
  const months = (groups) =>
    groups.map(([month, entries]) => (
      <SidebarSection
        key={month}
        hasHeader
        title={formatDate(
          `${month}-01`,
          month.slice(0, 4) === today.slice(0, 4) ? 'monthLong' : 'monthYear'
        )}
      >
        {rows(entries)}
      </SidebarSection>
    ));
  return (
    <SidebarSection rowNavigation={navigation}>
      {state.earlier && months(earlier)}
      {earlier.length > 0 && (
        <EarlierDisclosure
          expanded={state.earlier}
          onToggle={() => toggle('earlier')}
        />
      )}
      {rows(current)}
      {upcoming.length > 0 && (
        <Entry
          className="daily-notes-upcoming-disclosure"
          leading={<AppIcon icon="arrowDown" />}
          aria-expanded={state.upcoming}
          onClick={() => toggle('upcoming')}
        >
          {state.upcoming ? 'Hide upcoming' : 'Show upcoming'}
        </Entry>
      )}
      {state.upcoming && months(upcoming)}
    </SidebarSection>
  );
}
