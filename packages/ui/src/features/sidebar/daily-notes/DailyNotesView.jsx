import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { scrollRowIntoView } from '../../../interaction/scrollRowIntoView';
import { Calendar } from '../../../components/calendar/Calendar.jsx';
import { DailyNotesList, groupDailyNotes, visibleDailyEntries } from './DailyNotesList';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { SidebarSection } from '../SidebarSection.jsx';
import { SidebarView } from '../SidebarView.jsx';

export function DailyNotesView({ entries, today, state, setState, onOpenDate, buildEntryMenu, showIcons, prepareIcon, onIconChange }) {
  const [mode, setMode] = useState('week');
  const list = useRef(null);
  const pendingReveal = useRef(null);
  const groups = useMemo(
    () => groupDailyNotes(entries, today),
    [entries, today]
  );
  const navigation = useRovingNavigation(
    visibleDailyEntries(groups, state).map(({ date }) => date),
    state.selected,
    'vertical',
    { rowControls: true, recoverFocus: { enabled: () => true } }
  );
  const notedDates = useMemo(
    () => new Set(entries.map(({ date }) => date)),
    [entries]
  );

  useLayoutEffect(() => {
    if (!pendingReveal.current) return;
    const date = pendingReveal.current;
    pendingReveal.current = null;
    const row = list.current?.querySelector(`[data-daily-date="${date}"]`);
    if (row) scrollRowIntoView(row);
  });

  function selectCalendarDate(date) {
    // Live: any day opens its Daily Note (made on first open). Sample: only today and noted days.
    if (onOpenDate) onOpenDate(date);
    else if (date !== today && !notedDates.has(date)) return;
    const month = date.slice(0, 7);
    const currentMonth = today.slice(0, 7);
    pendingReveal.current = date;
    setState((value) => ({
      ...value,
      selected: date,
      earlier: value.earlier || month < currentMonth,
      upcoming: value.upcoming || month > currentMonth,
    }));
  }

  return (
    <SidebarView
      rowNavigation={navigation}
      contentProps={{ ref: list }}
      navigation={
        <SidebarSection>
          <Calendar
            mode={mode}
            onModeChange={setMode}
            selectedDate={state.selected}
            notedDates={notedDates}
            onSelectedDateChange={selectCalendarDate}
          />
        </SidebarSection>
      }
    >
      <DailyNotesList
        groups={groups}
        today={today}
        state={state}
        setState={setState}
        buildEntryMenu={buildEntryMenu}
        showIcons={showIcons}
        prepareIcon={prepareIcon}
        onIconChange={onIconChange}
        onSelect={(date) => {
          if (onOpenDate) onOpenDate(date);
          setState((value) => ({ ...value, selected: date }));
        }}
      />
    </SidebarView>
  );
}
