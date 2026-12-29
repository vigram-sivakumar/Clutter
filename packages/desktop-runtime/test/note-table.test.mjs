import test from 'node:test';
import assert from 'node:assert/strict';
import { folderNotes, noteTableColumns } from '../../ui/src/features/collection/noteTableData.mjs';

import { formatDateDisplay, formatActivityDate, formatDailyTitle, formatDateMention, formatOrdinalDay, formatTaskDue, formatScheduleDisplay } from '../../ui/src/components/calendar/dates/dateDisplay.mjs';
import { createDateClock, useDateClock, useCalendarDay } from '../../ui/src/components/calendar/dates/dateClock.mjs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const page = (pageId, title, extra = {}) => ({ pageId, kind: 'note', title, head: 'h', sequence: 1, ...extra });
const meta = (pageId, extra = {}) => ({ pageId, parentFolderId: 'fruit', description: null, icon: null, favorite: false, revision: 1, role: 'note', ...extra });
const date = (pageId, createdAt, lastEditedAt, lastOpenedAt) => ({ resourceType: 'page', resourceId: pageId, createdAt, lastEditedAt, lastOpenedAt });
const source = {
  folderId: 'fruit',
  pages: [
    page('a', 'Apple', { cover: { provider: 'link', src: 'https://example.test/a.png' } }),
    page('b', 'Banana'), page('c', 'Cherry'), page('d', 'Elsewhere'), page('e', 'Trashed'), page('f', 'Daily'), page('t', 'Task', { kind: 'task' }), page('n', ''),
  ],
  pageMetadata: [
    meta('a', { description: 'Red' }), meta('b'), meta('c'), meta('d', { parentFolderId: 'veg' }),
    meta('e', { status: 'trashed' }), meta('f', { role: 'daily-note' }), meta('t'), meta('n'),
  ],
  resourceMetadata: [
    date('a', '2026-01-01T00:00:00Z', '2026-03-01T00:00:00Z', '2026-03-05T00:00:00Z'),
    date('b', '2026-02-01T00:00:00Z', '2026-04-01T00:00:00Z', null),
    date('c', '2026-03-01T00:00:00Z', '2026-02-01T00:00:00Z', '2026-06-01T00:00:00Z'),
    { resourceType: 'folder', resourceId: 'a', createdAt: '2000-01-01T00:00:00Z', lastEditedAt: '2000-01-01T00:00:00Z', lastOpenedAt: '2000-01-01T00:00:00Z' },
  ],
};
const ids = notes => notes.map(note => note.pageId);

test('a folder table lists only the folder\'s active, non-daily notes with their dates, cover and description', () => {
  const notes = folderNotes({ ...source, view: { sort: { key: 'name', descending: false } } });
  assert.deepEqual(ids(notes), ['a', 'b', 'c', 'n'], 'Apple, Banana, Cherry, then the untitled note as New note; not the other folder, Trash, Daily Notes or a task');
  const apple = notes.find(note => note.pageId === 'a');
  assert.equal(apple.description, 'Red');
  assert.deepEqual(apple.cover, { provider: 'link', src: 'https://example.test/a.png' });
  assert.equal(apple.createdAt, '2026-01-01T00:00:00Z');
  assert.equal(apple.lastEditedAt, '2026-03-01T00:00:00Z');
  assert.equal(apple.lastOpenedAt, '2026-03-05T00:00:00Z', 'a folder with the same id as a note does not lend its dates');
  assert.equal(notes.find(note => note.pageId === 'n').title, 'New note', 'an untitled note reads as in the sidebar');
  assert.equal(notes.find(note => note.pageId === 'b').lastOpenedAt, null);
});

test('the folder table follows the saved sort, with the default being last edited, newest first', () => {
  assert.deepEqual(ids(folderNotes({ ...source })).slice(0, 3), ['b', 'a', 'c']);
  const by = (key, descending) => ids(folderNotes({ ...source, view: { sort: { key, descending } } })).filter(id => 'abc'.includes(id));
  assert.deepEqual(by('created', false), ['a', 'b', 'c']);
  assert.deepEqual(by('created', true), ['c', 'b', 'a']);
  assert.deepEqual(by('opened', true), ['c', 'a', 'b'], 'a note never opened sorts last in either direction');
  assert.deepEqual(by('opened', false), ['a', 'c', 'b']);
  assert.deepEqual(ids(folderNotes({ ...source, view: { sort: { key: 'manual', descending: false }, manualOrder: [{ resourceType: 'page', resourceId: 'c' }, { resourceType: 'page', resourceId: 'a' }] } })).slice(0, 3), ['c', 'a', 'b']);
});

test('the table columns follow the requested order and mark only the sorted one', () => {
  const columns = noteTableColumns({ key: 'updated', descending: true }, () => {});
  assert.deepEqual(columns.map(column => column.label), ['Name', 'Created', 'Last edited', 'Last opened', 'Cover image']);
  assert.deepEqual(columns.map(column => column.sort), [undefined, undefined, 'descending', undefined, undefined]);
  assert.deepEqual(columns.map(column => typeof column.onSort), ['function', 'function', 'function', 'function', 'undefined'], 'Cover image is not sortable');
  assert.equal(noteTableColumns({ key: 'name', descending: false }, () => {})[0].sort, 'ascending');
  assert.deepEqual(noteTableColumns({ key: 'manual', descending: false }, () => {}).map(column => column.sort), [undefined, undefined, undefined, undefined, undefined]);
  const picked = [];
  noteTableColumns(undefined, key => picked.push(key)).forEach(column => column.onSort?.());
  assert.deepEqual(picked, ['name', 'created', 'updated', 'opened'], 'each header asks for its own Core sort key');
  assert.equal(noteTableColumns(undefined, () => {}).every(column => column.sort === undefined), true, 'no chosen order, no arrow');
  assert.equal(noteTableColumns().every(column => column.onSort === undefined), true, 'no writer, no sort buttons');
});

test('absolute dates use full months, day–month order and a year only outside the current one', () => {
  const now = new Date(2026, 11, 25, 12);
  assert.equal(formatDateDisplay('2026-12-02', now, 'en-US'), '2 December');
  assert.equal(formatDateDisplay('2025-12-02', now, 'en-US'), '2 December 2025');
  assert.equal(formatDateDisplay(null, now, 'en-US'), undefined);
  assert.equal(formatDateDisplay('not a date', now, 'en-US'), undefined);
  assert.equal(formatDateDisplay('2026-02-30', now, 'en-US'), undefined);
  assert.equal(formatDateDisplay('2026-12-25', now, 'fr-FR'), '25 décembre');
  assert.equal(noteTableColumns().find(c => c.id === 'created').width, '152px');
  assert.equal(noteTableColumns().find(c => c.id === 'updated').width, '112px');
  assert.equal(noteTableColumns().find(c => c.id === 'opened').width, '112px');
});

test('activity dates use the approved minute, hour, day, week, month and year thresholds', () => {
  const now = new Date(2026, 11, 25, 12);
  const age = minutes => new Date(now.getTime() - minutes * 60_000);
  const label = value => formatActivityDate(value, now, 'en-US');
  assert.equal(label(age(0.99)), 'Just now');
  assert.equal(label(age(1)), '1 min ago');
  assert.equal(label(age(30)), '30 min ago');
  assert.equal(label(age(59.9)), '59 min ago');
  assert.equal(label(age(60)), '1 hour ago');
  assert.equal(label(age(120)), '2 hours ago');
  assert.equal(label('2026-12-24'), 'Yesterday');
  assert.equal(label('2026-12-23'), '2 days ago');
  assert.equal(label('2026-12-19'), '6 days ago');
  assert.equal(label('2026-12-18'), '1 week ago');
  assert.equal(label('2026-12-12'), '1 week ago');
  assert.equal(label('2026-12-11'), '2 weeks ago');
  assert.equal(label('2026-11-26'), '4 weeks ago');
  assert.equal(label('2026-11-25'), '1 month ago');
  assert.equal(label('2026-09-25'), '3 months ago');
  assert.equal(label('2025-12-26'), '11 months ago');
  assert.equal(label('2025-12-25'), '1 year ago');
  assert.equal(label('2024-12-25'), '2 years ago');
  assert.equal(label(new Date(now.getTime() + 30_000)), 'Just now');
  assert.equal(label('2026-12-26'), 'Just now');
  assert.equal(formatActivityDate('2026-01-31', new Date(2026, 1, 28), 'en-GB'), '1 month ago');
  assert.equal(formatActivityDate('2024-02-29', new Date(2025, 1, 28), 'en-GB'), '1 year ago');
  assert.equal(label(null), undefined);
  assert.equal(label('not a date'), undefined);
});

test('the daily title and date mention keep a fixed local date across midnight, DST and year boundaries', () => {
  const now = new Date(2026, 11, 25, 23, 59);
  const next = new Date(2026, 11, 26, 0, 1);
  assert.equal(formatDailyTitle('2026-12-25', now, 'en-GB'), 'Today, 25 December');
  assert.equal(formatDailyTitle('2026-12-25', next, 'en-GB'), 'Yesterday, 25 December');
  assert.equal(formatDailyTitle('2026-12-25', new Date(2026, 11, 27), 'en-GB'), 'Friday, 25 December');
  assert.equal(formatDailyTitle('2026-12-26', now, 'en-GB'), 'Tomorrow, 26 December');
  assert.equal(formatDailyTitle('2025-12-25', now, 'en-GB'), 'Thursday, 25 December 2025');
  assert.equal(formatDailyTitle('2026-12-31', new Date(2027, 0, 1), 'en-GB'), 'Yesterday, 31 December 2026');
  assert.equal(formatDateMention('2026-12-25', now, 'en-GB'), 'Today');
  assert.equal(formatDateMention('2026-12-25', next, 'en-GB'), 'Yesterday');
  assert.equal(formatDateMention('2026-12-25', new Date(2026, 11, 27), 'en-GB'), '25 December');
  assert.equal(formatDateMention('2026-03-08', new Date(2026, 2, 9, 0, 1), 'en-GB'), 'Yesterday');
  for (const day of Array.from({length: 31}, (_, i) => i + 1)) {
    const suffix = [1,21,31].includes(day) ? 'st' : [2,22].includes(day) ? 'nd' : [3,23].includes(day) ? 'rd' : 'th';
    assert.equal(formatOrdinalDay(new Date(2026, 11, day), 'en-GB'), day + suffix);
  }
});

test('the shared clock owns one timer, updates day subscribers at rollover and refreshes on focus', () => {
  let time = new Date(2026, 11, 25, 23, 59, 30).getTime();
  const pending = new Map(), window = new EventTarget();
  window.document = new EventTarget();
  let id = 0, minuteNotifications = 0, dayNotifications = 0;
  const clock = createDateClock({
    now: () => time, window,
    schedule(fn, delay) { pending.set(++id, { fn, delay }); return id; },
    cancel(timer) { pending.delete(timer); },
  });
  const a = clock.subscribe(() => minuteNotifications++);
  const b = clock.subscribeDay(() => dayNotifications++);
  assert.equal(pending.size, 1);
  assert.equal([...pending.values()][0].delay, 30_000);
  time += 30_000;
  [...pending.values()][0].fn();
  assert.equal(clock.getDay(), '2026-12-26');
  assert.equal(dayNotifications, 1);
  assert.equal(pending.size, 1);
  time += 60_000;
  window.dispatchEvent(new Event('focus'));
  assert.equal(clock.getTime(), time);
  assert.equal(dayNotifications, 1);
  assert.equal(minuteNotifications, 3);
  assert.equal(pending.size, 1);
  a(); b();
  assert.equal(pending.size, 0);
});

// The real icon auditor renders registry components to static markup before
// measuring them in Chromium. Render the clock hooks through React itself.
test('shared date clock exposes stable snapshots to static React rendering', () => {
  function Snapshot() {
    const time = useDateClock(), day = useCalendarDay();
    return React.createElement('time', { dateTime: day }, String(time));
  }
  const result = renderToStaticMarkup(React.createElement(Snapshot));
  assert.match(result, /^<time dateTime="[0-9]{4}-[0-9]{2}-[0-9]{2}">[0-9]+<\/time>$/);
  assert.equal(renderToStaticMarkup(React.createElement(Snapshot)), result);
});


test('task due labels share date presentation and convert fixed instants with the local zone', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Kolkata';
    const now = new Date('2026-12-27T03:00:00.000Z');
    assert.equal(formatTaskDue(undefined, now, 'en-GB'), undefined);
    assert.equal(formatTaskDue({ type: 'date', date: '2026-12-27' }, now, 'en-GB'), 'Today');
    assert.equal(formatTaskDue({ type: 'date', date: '2026-12-28' }, now, 'en-GB'), 'Tomorrow');
    assert.equal(formatTaskDue({ type: 'date', date: '2026-12-26' }, now, 'en-GB'), 'Yesterday');
    assert.equal(formatTaskDue({ type: 'date', date: '2027-01-12' }, now, 'en-GB'), '12 January 2027');
    const due = { type: 'time', at: '2026-12-27T03:30:00.000Z', timeZone: 'Asia/Kolkata' };
    assert.equal(formatTaskDue(due, now, 'en-GB'), 'Today, 09:00');
    process.env.TZ = 'America/New_York';
    assert.equal(formatTaskDue(due, now, 'en-GB'), 'Today, 22:30');
    assert.equal(due.at, '2026-12-27T03:30:00.000Z');
    assert.equal(due.timeZone, 'Asia/Kolkata');
  } finally { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; }
});

test('schedule input labels keep wall time across zones and DST gaps without producing a due instant', () => {
  const original = process.env.TZ;
  const value = { date: '2026-03-08', time: '02:30' };
  try {
    for (const zone of ['Asia/Kolkata', 'America/New_York']) {
      process.env.TZ = zone;
      const now = new Date(2026, 2, 8, 12);
      assert.equal(formatScheduleDisplay({}, now, 'en-GB'), undefined);
      assert.equal(formatScheduleDisplay({ date: value.date }, now, 'en-GB'), 'Today');
      assert.equal(formatScheduleDisplay(value, now, 'en-GB'), 'Today, 02:30');
      assert.equal(formatScheduleDisplay({ date: '2026-03-09', time: '09:10' }, now, 'en-GB'), 'Tomorrow, 09:10');
    }
    assert.deepEqual(value, { date: '2026-03-08', time: '02:30' });
  } finally { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; }
});
