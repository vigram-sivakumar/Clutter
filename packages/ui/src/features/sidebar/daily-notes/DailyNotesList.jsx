import React, { useRef, useState } from 'react';
import { useMenuHandoff } from '../../../components/menu/useMenuHandoff';
import { useNoteIconPicker } from '../../page/useNoteIconPicker.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { formatDate } from '../../../components/calendar/dates/format';
import { toDate } from '../../../components/calendar/dates/toDate';
import { DateLabel } from '../../../components/date-label/DateLabel.jsx';
import { CountBadge } from '../../../components/count-badge/CountBadge.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { useResourceIconSource } from '../../../components/icon/useResourceIconSource';
import { IdentityImageContext } from '../../../components/icon/IdentityImageContext';
import { buildResourceMenu } from '../../resource-actions/buildResourceMenu.ts';
import { SidebarEntryActions } from '../SidebarEntryActions.jsx';
import { SidebarSection } from '../SidebarSection.jsx';
import { useSidebarMenus } from '../useSidebarMenus.ts';

/** A Daily Note's own icon, drawn in the row's trailing slot. The leading slot is the day number. */
function DailyNoteIcon({ pageId, icon }) {
  const image = useResourceIconSource(icon, { kind: 'page-icon', pageId });
  return (
    <IdentityImageContext.Provider value={() => image}>
      <AppIcon icon="note" emoji={icon?.emoji} iconImage={icon?.hash ?? icon?.src} />
    </IdentityImageContext.Provider>
  );
}

/** One Daily Note row. Change icon follows the Note row: the same picker, captured revision and write. */
function DailyNoteRow({ entry, isToday, selected, isEmpty, showIcon, prepareIcon, onIconChange, onSelect, menu }) {
  const triggerRef = useRef(null);
  const iconPicker = useNoteIconPicker({
    resource: { id: entry.pageId, icon: entry.icon, revision: entry.revision, status: 'active' },
    triggerRef, prepareIcon, onIconChange,
  });
  const dailyMenu = menu?.({ 'change-icon': iconPicker.openPicker && (() => handoff.openChild(iconPicker.openPicker)) });
  const handoff = useMenuHandoff(dailyMenu ?? {}, triggerRef);
  const { date, title } = entry;
  return (
    <>
      <Entry
        data-daily-date={date}
        navigationId={date}
        selected={selected}
        aria-current={isToday ? 'date' : undefined}
        onClick={onSelect}
        forceHover={handoff.active}
        actions={dailyMenu && <SidebarEntryActions menu={dailyMenu} active={handoff.active} triggerRef={triggerRef} />}
        trailing={showIcon && entry.icon ? <DailyNoteIcon pageId={entry.pageId} icon={entry.icon} /> : undefined}
        leading={<DateLabel isToday={isToday} date={toDate(date).getDate()} />}
      >
        <span className={[
          'sidebar__note-title',
          'daily-note__title',
          isEmpty && 'daily-note__title--placeholder',
        ].filter(Boolean).join(' ')}>
          {isEmpty ? 'Start typing…' : title}
        </span>
      </Entry>
      {iconPicker.picker}
    </>
  );
}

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

/** The rows on screen, in order. The view feeds these to its row navigation. */
export function visibleDailyEntries({ earlier, current, upcoming }, state) {
  return [
    ...(state.earlier ? earlier.flatMap(([, entries]) => entries) : []),
    ...current,
    ...(state.upcoming ? upcoming.flatMap(([, entries]) => entries) : []),
  ];
}

/** Sibling sections inside the view, like Favorites and Folders, so the view's own spacing applies. */
export function DailyNotesList({ groups, today, state, setState, onSelect, buildEntryMenu, showIcons = true, prepareIcon, onIconChange }) {
  const menu = useSidebarMenus();
  const { earlier, current, upcoming } = groups;
  const toggle = (group) =>
    setState((value) => ({ ...value, [group]: !value[group] }));
  const rows = (entries) =>
    entries.map(entry => {
      const { date, title, isVirtual } = entry;
      const isEmpty = !title?.trim();
      return (
        <DailyNoteRow
          key={date}
          entry={entry}
          isToday={date === today}
          selected={date === state.selected}
          isEmpty={isEmpty}
          showIcon={showIcons}
          prepareIcon={prepareIcon}
          onIconChange={onIconChange}
          onSelect={() => onSelect(date)}
          menu={isVirtual ? undefined : handlers => menu(
            date,
            buildEntryMenu ? buildEntryMenu(entry, handlers) : buildResourceMenu({ kind: 'daily-note', id: date }, handlers)
          )}
        />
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
    <>
      {state.earlier && months(earlier)}
      {earlier.length > 0 && (
        <SidebarSection>
          <EarlierDisclosure
            expanded={state.earlier}
            onToggle={() => toggle('earlier')}
          />
        </SidebarSection>
      )}
      <SidebarSection>{rows(current)}</SidebarSection>
      {upcoming.length > 0 && (
        <SidebarSection
          hasHeader
          title="Upcoming"
          isCollapsible
          isTitleToggle
          trailing={<CountBadge size="small" count={upcoming.reduce((total, [, entries]) => total + entries.length, 0)} className="count-badge--on-sidebar-hover" />}
          isExpanded={state.upcoming}
          onExpandedChange={(expanded) => setState((value) => ({ ...value, upcoming: expanded }))}
        >
          {months(upcoming)}
        </SidebarSection>
      )}
    </>
  );
}
