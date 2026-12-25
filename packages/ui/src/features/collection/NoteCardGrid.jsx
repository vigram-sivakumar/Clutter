import React from 'react';
import { Card } from '../../components/card/Card.jsx';
import { CardGrid } from '../../components/card-grid/CardGrid.jsx';
import { formatActivityDate, formatDateDisplay } from '../../components/calendar/dates/dateDisplay.mjs';
import { NoteCoverBanner, NoteLeading } from './NoteCells.jsx';
import { NotePreviewBody } from './NotePreviewBody.jsx';

/** A note card is four fifths as wide as it is tall (as in main). */
const NOTE_CARD_ASPECT_RATIO = '4 / 5';
/** Cards are never narrower than 200px, and a row holds at most five. */
const NOTE_CARD_COLUMNS = { min: 200, max: 5 };

/** One note as a card. A card draws only what a card has a place for: the title (always), the description, the two dates as
 * their own lines (a date a note has none of is left out), and the cover banner. `visible` is the properties the card shows. */
function NoteCard({ note, onOpen, onContextMenu, selection, dragProps, now, visible, previewState, previewSource }) {
  const date = (id, label, value) => {
    if (!visible.includes(id)) return undefined;
    const text = (id === 'created' ? formatDateDisplay : formatActivityDate)(value, now);
    return text ? `${label} ${text}` : undefined;
  };
  const cover = visible.includes('cover') && note.cover;
  return (
    <Card
      title={note.title}
      leading={<NoteLeading note={note} />}
      description={visible.includes('description') ? note.description || undefined : undefined}
      metadata={[['created', 'Created', note.createdAt], ['updated', 'Last edited', note.lastEditedAt], ['opened', 'Last opened', note.lastOpenedAt]].map(([id, label, value]) => ({ id, text: date(id, label, value) }))}
      order={visible.filter(id => id !== 'cover').map(id => id === 'name' ? 'title' : id)}
      aspectRatio={NOTE_CARD_ASPECT_RATIO}
      divider
      onOpen={onOpen ? () => onOpen(note.pageId) : undefined}
      onContextMenu={onContextMenu ? event => onContextMenu(event, note) : undefined}
      selection={selection}
      {...dragProps}
      aria-label={note.title}
    >
      {cover && <NoteCoverBanner pageId={note.pageId} cover={note.cover} title={note.title} />}
      <NotePreviewBody state={previewState} pageId={note.pageId} head={note.head} source={previewSource} />
    </Card>
  );
}

/** Notes (from `folderNotes`) as a grid of the shared `Card`. The note-specific part is only which property goes where;
 * drawing the cards and laying them out is the shared components' job. `onOpen(pageId)` opens a note. `previewSource` supplies
 * each card's body preview (see `notePreviewSource`); `previewState` forces every card's preview area to one state instead
 * (the stories use it), and with neither a card shows the loading skeleton. */
export function NoteCardGrid({ notes, label, onOpen, onContextMenu, selectionFor, dragFor, now = new Date(), visible, previewState, previewSource }) {
  return (
    <CardGrid label={label} columns={NOTE_CARD_COLUMNS}>
      {notes.map(note => <NoteCard key={note.pageId} note={note} onOpen={onOpen} onContextMenu={onContextMenu} selection={selectionFor?.(note)} dragProps={dragFor?.('note', note.pageId)} now={now} visible={visible} previewState={previewState} previewSource={previewSource} />)}
    </CardGrid>
  );
}
