import test from 'node:test';
import assert from 'node:assert/strict';
import { folderNotes, formatTableDate, noteTableColumns } from '../../ui/src/features/collection/noteTableData.mjs';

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

test('table dates are short and add the year only outside the current one', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  assert.equal(formatTableDate('2026-12-02T12:00:00Z', now, 'en-US'), 'Dec 2');
  assert.equal(formatTableDate('2025-12-02T12:00:00Z', now, 'en-US'), 'Dec 2, 2025');
  assert.equal(formatTableDate(null, now, 'en-US'), undefined);
  assert.equal(formatTableDate('not a date', now, 'en-US'), undefined);
});
