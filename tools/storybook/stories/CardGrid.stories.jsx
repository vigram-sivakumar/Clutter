import React from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { Card } from '../../../packages/ui/src/components/card/Card.jsx';
import { CardGrid } from '../../../packages/ui/src/components/card-grid/CardGrid.jsx';
import { Case } from '../storyHelpers.jsx';
import { sampleSquare, sampleWide } from '../sampleMedia.mjs';
import { folderNotes } from '../../../packages/ui/src/features/collection/noteTableData.mjs';
import { folderSource, subfolderSource } from '../../../packages/ui/src/features/collection/samples/noteTableSamples.mjs';
import { FolderCardGrid, childFolders } from '../../../packages/ui/src/features/collection/FolderCardGrid.jsx';
import { NoteCardGrid } from '../../../packages/ui/src/features/collection/NoteCardGrid.jsx';
import { createNotePreviewSource } from '../../../packages/ui/src/features/collection/notePreviewSource.mjs';

export default { title: 'Components/CardGrid', component: CardGrid };

const FRUIT = [
  ['Apple', '🍎'], ['Banana', '🍌'], ['Cherry', '🍒'], ['Grapes', '🍇'], ['Lemon', '🍋'], ['Pear', '🍐'], ['Plum', '🍑'], ['Carrot', '🥕'],
];

const cards = (count = FRUIT.length) => FRUIT.slice(0, count).map(([title, emoji]) => (
  <Card key={title} title={title} emoji={emoji} description="A short description" metadata={['Last edited Dec 22']} aspectRatio="4 / 5" onOpen={() => {}} aria-label={title} />
));

export const Default = {
  render: () => (
    <div style={{ width: 900 }}>
      <CardGrid label="Notes">{cards()}</CardGrid>
    </div>
  ),
};

export const Dark = { ...Default, globals: { theme: 'dark' } };

export const Responsive = {
  render: () => (
    <div style={{ display: 'grid', gap: 24 }}>
      {[900, 600, 300].map((width) => (
        <Case key={width} name={`${width}px wide: columns drop as the container narrows (min 200, up to 5)`}>
          <div style={{ width }}><CardGrid label={`Notes at ${width}`}>{cards(6)}</CardGrid></div>
        </Case>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const lists = within(canvasElement).getAllByRole('list');
    const columns = (list) => new Set([...list.children].map((item) => item.getBoundingClientRect().left)).size;
    expect(columns(lists[0])).toBeGreaterThan(columns(lists[1]));
    expect(columns(lists[1])).toBeGreaterThan(columns(lists[2]));
    expect(columns(lists[2])).toBe(1);
  },
};

export const Options = {
  render: () => (
    <div style={{ width: 900, display: 'grid', gap: 24 }}>
      <Case name="compact gap, narrower columns (min 140, up to 7)"><CardGrid label="Compact" gap="compact" columns={{ min: 140, max: 7 }}>{cards(7)}</CardGrid></Case>
      <Case name="fixed rows (64px), header-only cards"><CardGrid label="Folders" rowHeight={64}>{FRUIT.slice(0, 4).map(([title, emoji]) => <Card key={title} title={title} emoji={emoji} description="3 notes" />)}</CardGrid></Case>
    </div>
  ),
};

// The folder page's real card grid: the same data builder and card builder the app uses, over sample notes. The preview area is
// the placeholder for now.
function FolderNoteCards({ visible }) {
  const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort: { key: 'updated', descending: true } } });
  return <NoteCardGrid label="Notes in Fruit" notes={notes} onOpen={() => {}} visible={visible} now={new Date('2026-12-22T12:00:00Z')} />;
}

export const FolderNoteCards_ = {
  name: 'Folder notes',
  render: () => (
    <div style={{ width: 900, display: 'grid', gap: 24 }}>
      <Case name="the card default: Name, Last edited and Cover image"><FolderNoteCards visible={['name', 'updated', 'cover']} /></Case>
      <Case name="Description and Created on: the lines under the title"><FolderNoteCards visible={['name', 'description', 'created', 'updated', 'cover']} /></Case>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [plain, rich] = within(canvasElement).getAllByRole('list');
    expect(plain.querySelectorAll('.card__description')).toHaveLength(0);
    expect(within(rich).getByText('Created 2 December')).toBeInTheDocument();
    expect(within(rich).getByText('Last edited Yesterday')).toBeInTheDocument();
    expect(within(rich).getByText('Last edited 1 week ago')).toBeInTheDocument();
    expect(within(rich).getByText('Last edited 1 year ago')).toBeInTheDocument();
    expect(rich.querySelectorAll('.card__description').length).toBeGreaterThan(0);
    expect(plain.querySelectorAll('.note-cover-banner img').length).toBeGreaterThan(0);
    expect(plain.querySelectorAll('.note-preview[data-preview-state="loading"]').length).toBe(plain.querySelectorAll('.card').length);
  },
};

// The preview area of a note card in each of its states: the loading skeleton (a soft highlight moves across the bars), the same
// skeleton held still (a card that is off screen or being refreshed), and an empty note (no body, so nothing is drawn).
function PreviewStates({ previewState, count = 3 }) {
  const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort: { key: 'updated', descending: true } } }).slice(0, count);
  return <NoteCardGrid label={`Notes, preview ${previewState}`} notes={notes} onOpen={() => {}} visible={['name', 'updated', 'cover']} previewState={previewState} now={new Date('2026-12-22T12:00:00Z')} />;
}

export const LoadingPreview = {
  render: () => (
    <div style={{ width: 780, display: 'grid', gap: 24 }}>
      <Case name="loading: the skeleton with its moving highlight (the first card has a cover, the second does not)"><PreviewStates previewState="loading" /></Case>
      <Case name="static: the same skeleton held still, for a card off screen or being refreshed (and under reduced motion)"><PreviewStates previewState="static" /></Case>
      <Case name="empty: a note with no body draws nothing, and is not a loading state"><PreviewStates previewState="empty" /></Case>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [loading, still, empty] = within(canvasElement).getAllByRole('list');
    const bars = (list) => list.querySelectorAll('.note-preview__skeleton-group > span');
    expect(bars(loading)).toHaveLength(3 * 6);
    expect(bars(still)).toHaveLength(3 * 6);
    expect(getComputedStyle(bars(loading)[0]).animationName).toBe('note-preview-shimmer');
    expect(getComputedStyle(bars(still)[0]).animationName).toBe('none');
    expect(empty.querySelectorAll('.note-preview__skeleton')).toHaveLength(0);
    expect(empty.querySelectorAll('.note-preview[data-preview-state="empty"]')).toHaveLength(3);
  },
};

export const LoadingPreviewDark = { ...LoadingPreview, globals: { theme: 'dark' }, play: undefined };

// The ready state: the note's real body, drawn by the editor's read-only view at the editor's width and scaled to the card, with
// the fade at the bottom. The source here answers from memory; the app reads each note through Core.
const block = (type, id, text, attrs = {}) => ({ type, attrs: { blockId: id, indent: 0, parentId: null, ...attrs }, ...(text ? { content: [{ type: 'text', text }] } : {}) });
const sampleBody = (name) => ({
  type: 'doc',
  content: [
    { type: 'title', attrs: { blockId: 't' }, content: [{ type: 'text', text: name }] },
    block('heading', 'h1', 'Harvest plan', { level: 2 }),
    block('paragraph', 'p1', 'Pick the ripe fruit in the morning, sort it by size, and keep the bruised ones for juice.'),
    block('list_item', 'l1', 'Apples and pears first', { listStyle: 'unordered' }),
    block('list_item', 'l2', 'Berries before the heat', { listStyle: 'unordered' }),
    block('list_item', 'l3', 'Carrots and beets last', { listStyle: 'unordered' }),
    block('heading', 'h2', 'Market notes', { level: 2 }),
    block('paragraph', 'p2', 'Prices for tomatoes and peppers held steady, while lettuce dropped a little after the rain.'),
    block('paragraph', 'p3', 'Bring crates, scales, change and a roll of paper bags for the stall.'),
    block('paragraph', 'p4', 'Everything below this line is clipped by the card and fades out before it reaches the edge.'),
  ],
});
const readySource = createNotePreviewSource(async (pageId, head) => ({ head, content: { value: pageId.startsWith('empty') ? { type: 'doc', content: [{ type: 'title', attrs: { blockId: 't' } }, block('paragraph', 'e')] } : sampleBody('Fruit notes') } }));

export const ReadyPreview = {
  render: () => {
    const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort: { key: 'updated', descending: true } } }).slice(0, 3).map(note => ({ ...note, head: 'sample-' + note.pageId }));
    return (
      <div style={{ width: 780 }}>
        <NoteCardGrid label="Notes, preview ready" notes={notes} onOpen={() => {}} visible={['name', 'updated', 'cover']} previewSource={readySource} now={new Date('2026-12-22T12:00:00Z')} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByText('Harvest plan');
    expect(canvasElement.querySelectorAll('.note-preview[data-preview-state="ready"]')).toHaveLength(3);
    expect(canvasElement.querySelectorAll('.note-preview__skeleton')).toHaveLength(0);
  },
};

export const ReadyPreviewDark = { ...ReadyPreview, globals: { theme: 'dark' }, play: undefined };

const unavailableSource = createNotePreviewSource(async () => { throw Error('Preview unavailable'); });

export const UnavailablePreview = {
  render: () => {
    const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort: { key: 'updated', descending: true } } }).slice(0, 1).map(note => ({ ...note, head: 'sample-' + note.pageId }));
    return <div style={{ width: 780 }}><NoteCardGrid label="Notes, preview unavailable" notes={notes} onOpen={() => {}} visible={['name', 'updated', 'cover']} previewSource={unavailableSource} now={new Date('2026-12-22T12:00:00Z')} /></div>;
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.note-preview[data-preview-state="unavailable"]')).toBeInTheDocument());
    expect(canvasElement.querySelectorAll('.note-preview__skeleton')).toHaveLength(0);
  },
};

// Subfolders: a row of compact header-only cards (title, then "N Subfolders" and "N Notes" with a gap), above the notes. There is no create card.
function SubfoldersAndNotes() {
  const folders = childFolders(subfolderSource);
  const notes = folderNotes({ ...folderSource({ wide: sampleWide, square: sampleSquare }), view: { sort: { key: 'updated', descending: true } } }).slice(0, 3);
  return (
    <div style={{ width: 780, display: 'grid', gap: 24 }}>
      <FolderCardGrid label="Subfolders in Fruit" folders={folders} onOpen={() => {}} />
      <NoteCardGrid label="Notes in Fruit" notes={notes} onOpen={() => {}} visible={['name', 'updated', 'cover']} previewState="static" now={new Date('2026-12-22T12:00:00Z')} />
    </div>
  );
}

export const Subfolders = {
  render: () => <SubfoldersAndNotes />,
  play: async ({ canvasElement }) => {
    const cards = within(canvasElement).getAllByRole('list')[0].querySelectorAll('.card');
    expect([...cards].map(card => card.querySelector('.card__title').textContent.slice(0, 7))).toEqual(['Berries', 'Citrus', 'Stone f']);
    const counts = card => [...card.querySelectorAll('.folder-summary > span')].map(node => node.textContent).join(' | ');
    expect(counts(cards[0])).toBe('1 Subfolders | 2 Notes');
    expect(counts(cards[1])).toBe('0 Subfolders | 1 Notes');
  },
};

export const SubfoldersDark = { ...Subfolders, globals: { theme: 'dark' }, play: undefined };
