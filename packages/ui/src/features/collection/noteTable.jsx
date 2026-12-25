import React from 'react';
import { TableName } from '../../components/table/Table.jsx';
import { PROPERTY_IDS } from '@clutter/core';
import { formatActivityDate, formatDateDisplay } from '../../components/calendar/dates/dateDisplay.mjs';
import { NoteCover, NoteLeading } from './NoteCells.jsx';
import { SelectableLeading } from '../../components/selectable-leading/SelectableLeading.jsx';

/** Notes (from `folderNotes`) as rows of the shared `Table`. The note-specific part is only which value fills which
 * column; drawing the grid, header and rows is the table's job. `onOpen(pageId)` opens a note; `visible` is the properties the table shows (a hidden Description is not drawn under
 * the title; the other properties are the columns, which the table draws or leaves out). */
export function noteTableRows(notes, { onOpen, onContextMenu, selectionFor, dragFor, now = new Date(), visible = PROPERTY_IDS } = {}) {
  return notes.map(note => ({
    id: note.pageId,
    ...(onOpen ? { onOpen: () => onOpen(note.pageId) } : {}),
    ...(onContextMenu ? { onContextMenu: event => onContextMenu(event, note) } : {}),
    ...(selectionFor ? { selection: selectionFor(note) } : {}),
    ...(dragFor ? { dragProps: dragFor('note', note.pageId) } : {}),
    cells: {
      name: <NoteName note={note} showDescription={visible.includes('description')} selection={selectionFor?.(note)} />,
      created: formatDateDisplay(note.createdAt, now),
      updated: formatActivityDate(note.lastEditedAt, now),
      opened: formatActivityDate(note.lastOpenedAt, now),
      cover: note.cover ? <NoteCover pageId={note.pageId} cover={note.cover} title={note.title} /> : undefined,
    },
  }));
}

/** The name cell: the note's icon, title and description. */
function NoteName({ note, showDescription, selection }) {
  const icon = <NoteLeading note={note} />;
  return <TableName leading={selection ? <SelectableLeading leading={icon} selection={selection} /> : icon}
    title={note.title} description={showDescription ? note.description : undefined} />;
}
