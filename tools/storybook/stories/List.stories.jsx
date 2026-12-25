import React, { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { List } from '../../../packages/ui/src/components/list/List.jsx';
import { TableThumbnail } from '../../../packages/ui/src/components/table/Table.jsx';
import { Pill } from '../../../packages/ui/src/components/pill/Pill.tsx';
import { Case } from '../storyHelpers.jsx';
import { sampleSquare, sampleWide } from '../sampleMedia.mjs';
import { folderNotes } from '../../../packages/ui/src/features/collection/noteTableData.mjs';
import { folderSource } from '../../../packages/ui/src/features/collection/samples/noteTableSamples.mjs';
import { noteListItems } from '../../../packages/ui/src/features/collection/noteList.jsx';

export default { title: 'Components/List', component: List };

const Frame = ({ width = 720, children }) => <div style={{ width, display: 'grid', gap: 24 }}>{children}</div>;

const NOTES = [
  { id: 'n1', title: 'Fruit', description: 'Apples, pears and plums', icon: 'note', values: ['Today'] },
  { id: 'n2', title: 'Garden plan', description: 'Beds, soil and watering', emoji: '🥕', values: ['Yesterday', 'Nov 28'] },
  { id: 'n3', title: 'Reading list', icon: 'note', values: ['Dec 14', 'Oct 3'] },
  { id: 'n4', title: 'A note whose title is long enough that it has to be cut with an ellipsis in its row', description: 'And a description that is cut too', icon: 'note', values: ['Dec 1', 'Sep 9'] },
];

const withOpen = (items, extra = () => ({})) => items.map((item) => ({ ...item, onOpen: () => {}, ...extra(item) }));

export const Default = {
  render: () => (
    <Frame>
      <List label="Notes" items={NOTES} />
    </Frame>
  ),
};

export const Dark = { ...Default, globals: { theme: 'dark' } };

export const Rows = {
  render: () => (
    <Frame>
      <Case name="inert rows (no onOpen: no role, not focusable)">
        <List label="Inert" items={NOTES.slice(0, 2)} />
      </Case>
      <Case name="openable rows (click, Enter or Space)">
        <List label="Openable" items={withOpen(NOTES.slice(0, 2))} />
      </Case>
      <Case name="selected row">
        <List label="Selected" items={withOpen(NOTES.slice(0, 3), (item) => ({ selected: item.id === 'n2' }))} />
      </Case>
      <Case name="no values, no description">
        <List label="Bare" items={[{ id: 'b1', title: 'Just a title', icon: 'note' }, { id: 'b2', title: 'Another', emoji: '🥕' }]} />
      </Case>
    </Frame>
  ),
};

export const Truncation = {
  render: () => (
    <Frame width={360}>
      <Case name="narrow: the description gives way first, then the title; the values keep their room">
        <List label="Narrow" items={NOTES} />
      </Case>
    </Frame>
  ),
};

export const Values = {
  render: () => (
    <Frame>
      <Case name="a value is plain content: text, a pill or a thumbnail">
        <List
          label="Values"
          items={[
            { id: 'v1', title: 'Fruit', icon: 'note', values: [<Pill key="p" size="small">#food</Pill>, 'Today'] },
            { id: 'v2', title: 'With a cover', icon: 'note', values: ['Dec 14', <TableThumbnail key="t" src={sampleWide} label="Cover of With a cover" />] },
            { id: 'v3', title: 'No cover yet', icon: 'note', values: ['Dec 2', <TableThumbnail key="t" label="" />] },
          ]}
        />
      </Case>
    </Frame>
  ),
};

function OpenableNotes({ onOpen }) {
  const [selected, setSelected] = useState(null);
  return (
    <Frame>
      <List
        label="Notes"
        items={NOTES.slice(0, 3)
          .map((item) => ({ ...item, selected: selected === item.id, onOpen: () => { setSelected(item.id); onOpen(item.id); } }))
          .concat([{ id: 'inert', title: 'Inert row', icon: 'note' }])}
      />
    </Frame>
  );
}

export const Activation = {
  args: { onOpen: fn() },
  render: ({ onOpen }) => <OpenableNotes onOpen={onOpen} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole('button');
    // Only the rows with onOpen are buttons; the inert one is neither a button nor a tab stop.
    expect(rows).toHaveLength(3);
    expect(canvas.getByText('Inert row').closest('.list__row').hasAttribute('tabindex')).toBe(false);
    await userEvent.click(rows[0]);
    expect(args.onOpen).toHaveBeenLastCalledWith('n1');
    rows[1].focus();
    await userEvent.keyboard('{Enter}');
    expect(args.onOpen).toHaveBeenLastCalledWith('n2');
    await userEvent.keyboard(' ');
    expect(args.onOpen).toHaveBeenCalledTimes(3);
    // The opened row is marked as current.
    expect(rows[1].getAttribute('aria-current')).toBe('true');
    expect(rows[0].getAttribute('aria-current')).toBeNull();
    // The list is a list of items.
    expect(canvas.getByRole('list', { name: 'Notes' }).querySelectorAll('li')).toHaveLength(4);
  },
};

// The folder page's real list: the same data builder and item builder the app uses, over sample notes.
function FolderNotes({ visible }) {
  const [opened, setOpened] = useState('');
  const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort: { key: 'updated', descending: true } } });
  return (
    <>
      <List label="Notes in Fruit" items={noteListItems(notes, { onOpen: setOpened, visible, now: new Date('2026-12-22T12:00:00Z') })} />
      <p style={{ margin: 0, color: 'var(--foreground-tertiary)' }}>Opened: {opened || 'nothing yet'}</p>
    </>
  );
}

export const FolderNotesList = {
  render: () => (
    <Frame width={860}>
      <Case name="the list default: Name only"><FolderNotes visible={['name']} /></Case>
      <Case name="Description, Last edited and Cover image on: all trailing, the description cut at a maximum width"><FolderNotes visible={['name', 'description', 'updated', 'cover']} /></Case>
      <Case name="Cover image moved above Name: a leading thumbnail, then the icon and title"><FolderNotes visible={['cover', 'name', 'description', 'updated']} /></Case>
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [plain, rich, leading] = canvas.getAllByRole('list');
    expect(plain.querySelectorAll('.list__value')).toHaveLength(0);
    expect(plain.querySelectorAll('.list__text')).toHaveLength(0);
    expect(rich.querySelectorAll('.list__values:not(.list__values--leading) .list__text').length).toBeGreaterThan(0);
    expect(rich.querySelectorAll('.list__values--leading')).toHaveLength(0);
    expect(within(rich).getByText('Yesterday')).toBeInTheDocument();
    expect(within(rich).getByText('1 week ago')).toBeInTheDocument();
    expect(within(rich).getByText('1 year ago')).toBeInTheDocument();
    // What is above Name is a leading value, drawn before the title.
    expect(leading.querySelectorAll('.list__values--leading .table-thumbnail').length).toBeGreaterThan(0);
    expect(rich.querySelectorAll('.list__value .table-thumbnail').length).toBeGreaterThan(0);
    await userEvent.click(within(plain).getByText('Reading list'));
    expect(canvas.getAllByText('Opened: c')).toHaveLength(1);
  },
};
