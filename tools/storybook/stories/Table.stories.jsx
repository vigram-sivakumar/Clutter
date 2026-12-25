import React, { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Table, TableName, TableThumbnail } from '../../../packages/ui/src/components/table/Table.jsx';
import { Pill } from '../../../packages/ui/src/components/pill/Pill.tsx';
import { Case } from '../storyHelpers.jsx';
import { brokenImage, sampleSquare, sampleWide } from '../sampleMedia.mjs';
import { folderNotes, noteTableColumns } from '../../../packages/ui/src/features/collection/noteTableData.mjs';
import { folderSource } from '../../../packages/ui/src/features/collection/samples/noteTableSamples.mjs';
import { noteTableRows } from '../../../packages/ui/src/features/collection/noteTable.jsx';

export default { title: 'Components/Table', component: Table };

const Frame = ({ width = 720, children }) => <div style={{ width, display: 'grid', gap: 24 }}>{children}</div>;

const COLUMNS = [
  { id: 'name', label: 'Name', width: 'minmax(240px, 1fr)' },
  { id: 'tags', label: 'Tags', width: '160px' },
  { id: 'updated', label: 'Last edited', width: '112px' },
  { id: 'created', label: 'Created', width: '112px' },
];

const NOTES = [
  { id: 'n1', title: 'Fruit', description: 'Apples, pears and plums', icon: 'note', tags: ['food'], updated: 'Today', created: 'Dec 2' },
  { id: 'n2', title: 'Garden plan', description: 'Beds, soil and watering', emoji: '🌱', tags: ['home', 'spring'], updated: 'Yesterday', created: 'Nov 28' },
  { id: 'n3', title: 'Reading list', icon: 'note', tags: [], updated: 'Dec 14', created: 'Oct 3' },
  { id: 'n4', title: 'A note whose title is long enough that it has to be cut with an ellipsis in its cell', description: 'And a description that is cut too', icon: 'note', tags: ['long'], updated: 'Dec 1', created: 'Sep 9' },
];

const rows = (items, extra = () => ({})) =>
  items.map((note) => ({
    id: note.id,
    cells: {
      name: <TableName icon={note.icon} emoji={note.emoji} title={note.title} description={note.description} />,
      tags: note.tags.length ? note.tags.map((tag) => <Pill key={tag} size="small">{`#${tag}`}</Pill>) : undefined,
      updated: note.updated,
      created: note.created,
    },
    ...extra(note),
  }));

export const Default = {
  render: () => (
    <Frame>
      <Table label="Notes" columns={COLUMNS} rows={rows(NOTES)} />
    </Frame>
  ),
};

export const Rows = {
  render: () => (
    <Frame>
      <Case name="inert rows (no onOpen: no role, not focusable)">
        <Table label="Inert" columns={COLUMNS} rows={rows(NOTES.slice(0, 2))} />
      </Case>
      <Case name="openable rows (click, Enter or Space)">
        <Table label="Openable" columns={COLUMNS} rows={rows(NOTES.slice(0, 2), () => ({ onOpen: () => {} }))} />
      </Case>
      <Case name="selected row">
        <Table label="Selected" columns={COLUMNS} rows={rows(NOTES.slice(0, 3), (note) => ({ selected: note.id === 'n2', onOpen: () => {} }))} />
      </Case>
      <Case name="empty cells keep the grid aligned (Reading list has no tags)">
        <Table label="Empty cells" columns={COLUMNS} rows={rows(NOTES.slice(1, 3))} />
      </Case>
    </Frame>
  ),
};

export const Truncation = {
  render: () => (
    <Frame width={480}>
      <Table label="Truncation" columns={COLUMNS.slice(0, 1).concat(COLUMNS.slice(2, 3))} rows={rows(NOTES)} />
    </Frame>
  ),
};

// A table wider than its container scrolls sideways, and only then.
export const SidewaysScroll = {
  render: () => (
    <Frame width={420}>
      <Table label="Scrolling" columns={COLUMNS} rows={rows(NOTES)} />
    </Frame>
  ),
};

function Sortable() {
  const [sort, setSort] = useState({ id: 'updated', direction: 'descending' });
  const pick = (id) => setSort((current) => ({ id, direction: current.id === id && current.direction === 'descending' ? 'ascending' : 'descending' }));
  const columns = COLUMNS.map((column) =>
    column.id === 'tags' ? column : { ...column, onSort: () => pick(column.id), sort: sort.id === column.id ? sort.direction : undefined }
  );
  return <Table label="Sortable" columns={columns} rows={rows(NOTES)} />;
}

export const Sorting = {
  render: () => <Frame><Sortable /></Frame>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole('columnheader', { name: /Last edited/ })).toHaveAttribute('aria-sort', 'descending');
    await userEvent.click(canvas.getByRole('button', { name: /Last edited/ }));
    expect(canvas.getByRole('columnheader', { name: /Last edited/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(canvas.getByRole('button', { name: 'Name' }));
    expect(canvas.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'descending');
    expect(canvas.getByRole('columnheader', { name: /Last edited/ })).not.toHaveAttribute('aria-sort');
    // Every sortable header keeps the arrow's slot, sorted or not.
    expect(canvasElement.querySelectorAll('.table__sort .table__sort-arrow')).toHaveLength(3);
    // Tags has no onSort: a plain header, not a button.
    expect(canvas.queryByRole('button', { name: 'Tags' })).toBeNull();
  },
};

export const Activation = {
  args: { onOpen: fn() },
  render: ({ onOpen }) => (
    <Frame>
      <Table label="Activation" columns={COLUMNS} rows={rows(NOTES.slice(0, 2), (note) => ({ onOpen: () => onOpen(note.id) }))} />
    </Frame>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByText('Fruit').closest('[role="row"]');
    await userEvent.click(row);
    expect(args.onOpen).toHaveBeenLastCalledWith('n1');
    row.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(args.onOpen).toHaveBeenCalledTimes(3);
  },
};

export const Thumbnails = {
  render: () => {
    const columns = [{ id: 'name', label: 'Name', width: 'minmax(200px, 1fr)' }, { id: 'cover', label: 'Cover image', width: '110px' }];
    const row = (id, title, cover) => ({ id, cells: { name: <TableName icon="note" title={title} />, cover } });
    return (
      <Frame width={480}>
        <Table label="Thumbnails" columns={columns} rows={[
          row('a', 'Square image', <TableThumbnail src={sampleSquare} label="Cover image for Square image" />),
          row('b', 'Wide image (cropped to the frame)', <TableThumbnail src={sampleWide} label="Cover image for Wide image" />),
          row('c', 'Still loading (no source yet)', <TableThumbnail label="Cover image for Still loading" />),
          row('d', 'Image failed to load (empty frame)', <TableThumbnail src={brokenImage} label="Cover image for Failed" />),
          row('e', 'No cover'),
        ]} />
      </Frame>
    );
  },
};

// The folder page's real table: the same data builder and row builder the app uses, over sample notes.
function FolderNotes() {
  const [sort, setSort] = useState({ key: 'updated', descending: true });
  const [opened, setOpened] = useState('');
  const pick = (key) => setSort((current) => ({ key, descending: current.key === key ? !current.descending : key !== 'name' }));
  const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort } });
  return (
    <>
      <Table label="Notes in Fruit" columns={noteTableColumns(sort, pick)} rows={noteTableRows(notes, { onOpen: setOpened, now: new Date('2026-12-22T12:00:00Z') })} />
      <p style={{ margin: 0, color: 'var(--foreground-tertiary)' }}>Opened: {opened || 'nothing yet'}</p>
    </>
  );
}

export const FolderNotesTable = {
  render: () => <Frame width={860}><FolderNotes /></Frame>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const titles = () => canvas.getAllByRole('row').slice(1).map((row) => within(row).getByText(/Fruit|Garden plan|Reading list|An older note/).textContent);
    expect(canvas.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Name', 'Created', 'Last edited', 'Last opened', 'Cover image']);
    expect(titles()).toEqual(['Fruit', 'Garden plan', 'Reading list', 'An older note from last year']);
    const first = canvas.getAllByRole('row')[1];
    expect(within(first).getByText('2 December')).toBeInTheDocument();
    expect(within(first).getByText('Yesterday')).toBeInTheDocument();
    expect(within(first).getByText('3 hours ago')).toBeInTheDocument();
    expect(canvas.getByText('1 week ago')).toBeInTheDocument();
    expect(canvas.getAllByText('1 year ago')).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: 'Name' }));
    expect(titles()).toEqual(['An older note from last year', 'Fruit', 'Garden plan', 'Reading list']);
    expect(canvas.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(canvas.getByText('Reading list'));
    expect(canvas.getByText('Opened: c')).toBeInTheDocument();
  },
};
