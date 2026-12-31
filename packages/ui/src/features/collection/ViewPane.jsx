import React, { memo, useMemo, useState } from 'react';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IdentityImageContext } from '../../components/icon/IdentityImageContext';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { Search } from '../../components/search/Search';
import { Entry } from '../../components/entry/Entry.jsx';
import { EmptyEntry } from '../../components/entry/EmptyEntry.jsx';
import { useToast } from '../../components/toast/ToastProvider';
import { toISODate } from '../../components/calendar/dates/toISODate.ts';
import { runResourceMenuChange } from '../resource-actions/resourceChangeToast.jsx';
import { SettingsSection } from '../settings/settings-section/SettingsSection';
import { formatActivityDate, formatDailyTitle, formatDateDisplay } from '../../components/calendar/dates/dateDisplay.mjs';
import { useDateClock, useCalendarDay } from '../../components/calendar/dates/dateClock.mjs';
import { toDate } from '../../components/calendar/dates/toDate';
import { addDays, addWeeks } from '../../components/calendar/dates/math';
import { DEFAULT_WEEK_START, startOfWeek } from '../../components/calendar/dates/weekStart';
import { TaskPeriodControls } from '../tasks/TaskPeriodControls.jsx';
import { TaskDayView } from '../tasks/TaskDayView.jsx';
import { TaskWeekView } from '../tasks/TaskWeekView.jsx';
import { CollectionPage } from './CollectionPage.jsx';
import { CreateCards } from './CreateCards.jsx';
import { viewDescriptor } from './collectionDescriptors.mjs';

const RECENTLY_OPENED_MAX = 10;

function RecentLeading({ item }) {
  const glyph = item.kind === 'task' ? 'circleTick' : item.role === 'template' ? 'template' : item.role === 'daily-note' ? 'calendarToday' : 'note';
  const image = useResourceIconSource(item.icon, { kind: 'page-icon', pageId: item.pageId });
  if (item.icon?.type !== 'image') return <AppIcon icon={glyph} noteId={item.pageId} day={item.day} emoji={item.icon?.emoji} />;
  return (
    <IdentityImageContext.Provider value={() => image}>
      <AppIcon icon={glyph} noteId={item.pageId} day={item.day} iconImage={item.icon.hash ?? item.icon.src} />
    </IdentityImageContext.Provider>
  );
}

/** Available New tab create actions use the window's one create path. The Task creation form is deferred. */
function NewTabCreate({ model }) {
  const toast = useToast();
  const run = (change, icon) => () => void runResourceMenuChange(toast, change, icon);
  return (
    <CreateCards
      unavailable={{ 'new-task': 'Coming soon' }}
      handlers={model.frozen ? {} : {
        'new-note': run(() => model.create(), 'note'),
        // The day is read when chosen, so a page left open past midnight still opens today's note.
        'open-todays-daily-note': run(() => model.openDailyNote(toISODate(new Date())), 'calendarToday'),
        'new-template': run(() => model.create(null, undefined, 'template'), 'template'),
      }}
    />
  );
}

/** System-view header in a pane: Today and Week read Core day projections with pane-local period navigation.
 * Only New tab's create cards write, through the window's create path; task views read the Core projections the CLI and MCP already expose. */
export const ViewPane = memo(function ViewPane({ model, tabId, paneId, viewId, pages = [], pageMetadata = [], resourceMetadata = [], active, visible }) {
  const descriptor = viewDescriptor(viewId);
  const now = new Date(useDateClock());
  const today = useCalendarDay();
  // Browsing belongs to this pane, not task placement or stored due dates.
  // An unset position follows the current day/week across calendar rollover.
  const [periodDates, setPeriodDates] = useState({});
  const period = viewId === 'task-today' ? 'day' : viewId === 'task-week' ? 'week' : undefined;
  const selectedDay = periodDates[period] ?? today;
  const weekDay = toISODate(startOfWeek(toDate(selectedDay), DEFAULT_WEEK_START));
  const periodTitle = period === 'day' ? formatDailyTitle(selectedDay, toDate(today))
    : period === 'week' ? `Week of ${formatDateDisplay(weekDay, toDate(today))}` : undefined;
  const movePeriod = direction => setPeriodDates(value => ({ ...value,
    [period]: (period === 'week' ? addWeeks : addDays)(value[period] ?? today, direction) }));
  const recentlyOpened = useMemo(() => {
    if (viewId !== 'new-tab') return [];
    const metadataById = new Map(pageMetadata.map((item) => [item.pageId, item]));
    const openedById = new Map(
      resourceMetadata
        .filter((item) => item.resourceType === 'page' && item.lastOpenedAt)
        .map((item) => [item.resourceId, item.lastOpenedAt])
    );
    return pages
      .map((page) => {
        const meta = metadataById.get(page.pageId);
        const lastOpenedAt = openedById.get(page.pageId);
        if (!lastOpenedAt || meta?.status === 'trashed') return null;
        const role = meta?.role ?? 'note';
        const title = role === 'daily-note' && meta?.day ? formatDailyTitle(meta.day, toDate(today)) : page.title || (page.kind === 'task' ? 'New task' : 'New note');
        const day = role === 'daily-note' && meta?.day ? Number(meta.day.slice(-2)) : undefined;
        return { pageId: page.pageId, kind: page.kind, role, day, title, icon: meta?.icon, lastOpenedAt };
      })
      .filter(Boolean)
      .sort((a, b) => (a.lastOpenedAt < b.lastOpenedAt ? 1 : a.lastOpenedAt > b.lastOpenedAt ? -1 : a.pageId < b.pageId ? -1 : 1))
      .slice(0, RECENTLY_OPENED_MAX);
  }, [viewId, pages, pageMetadata, resourceMetadata, today]);

  return (
    <CollectionPage
      label={descriptor.title + ' pane'}
      visible={visible}
      paneProps={{
        'data-pane': paneId, 'data-view': viewId, 'data-active': active,
        onFocusCapture: () => model.selectPane(tabId, paneId),
        onPointerDown: () => model.selectPane(tabId, paneId, false, true),
      }}
      title={periodTitle ?? (viewId === 'new-tab' ? 'Create' : descriptor.title)}
      actions={period && <TaskPeriodControls period={period} disabled={model.frozen}
        onPrevious={() => movePeriod(-1)} onNext={() => movePeriod(1)}
        onCurrent={() => setPeriodDates(value => ({ ...value, [period]: undefined }))} />}
    >
      {viewId === 'task-today' && <TaskDayView model={model} day={selectedDay} now={now} pages={pages} pageMetadata={pageMetadata} />}
      {viewId === 'task-week' && <TaskWeekView model={model} week={weekDay} today={today} now={now} pages={pages} pageMetadata={pageMetadata} />}
      {['tasks', 'task-inbox'].includes(viewId) && <div className="collection-body"><EmptyEntry>This view is coming soon</EmptyEntry></div>}
      {viewId === 'new-tab' && (
        <div className="collection-body">
          <NewTabCreate model={model} />
          <Search
            hasBorder={false}
            size="large"
            disabled
            placeholder="Search · Coming soon"
            aria-label="Search — not available yet"
          />
          {recentlyOpened.length > 0 && (
            <SettingsSection title="Recently opened" className="new-tab__recent-section">
              <div className="new-tab__recent-list">
                {recentlyOpened.map((item) => (
                  <Entry
                    key={item.pageId}
                    leading={<RecentLeading item={item} />}
                    subtitle={formatActivityDate(item.lastOpenedAt, now)}
                    onClick={model.frozen ? undefined : () => void model.open(item.pageId)}
                  >
                    {item.title}
                  </Entry>
                ))}
              </div>
            </SettingsSection>
          )}
        </div>
      )}
    </CollectionPage>
  );
});
