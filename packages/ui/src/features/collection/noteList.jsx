import React from 'react';
import { PROPERTY_IDS } from '@clutter/core';
import { formatActivityDate, formatDateDisplay } from '../../components/calendar/dates/dateDisplay.mjs';
import { ListText } from '../../components/list/List.jsx';
import { NoteCover, NoteLeading } from './NoteCells.jsx';
import { SelectableLeading } from '../../components/selectable-leading/SelectableLeading.jsx';

/** Notes (from `folderNotes`) as items of the shared `List`. The note-specific part is only which value goes where;
 * drawing the rows is the list's job. `onOpen(pageId)` opens a note; `visible` is the properties the list shows, in the
 * layout's order, with Name as the divider: what comes before it is the row's leading slot and what comes after it the
 * trailing slot. The description is an ordinary text value (cut at a maximum width), the cover a thumbnail. A value a note has
 * none of (a note never opened, no description) is left out. `onContextMenu(event, note)` is the row's right-click. */
export function noteListItems(notes, { onOpen, onContextMenu, selectionFor, dragFor, now = new Date(), visible = PROPERTY_IDS } = {}) {
  const split = visible.indexOf('name');
  const before = split === -1 ? [] : visible.slice(0, split), after = split === -1 ? visible : visible.slice(split + 1);
  return notes.map(note => {
    const value = id => ({
      description: () => note.description && <ListText key="description">{note.description}</ListText>,
      created: () => formatDateDisplay(note.createdAt, now),
      updated: () => formatActivityDate(note.lastEditedAt, now),
      opened: () => formatActivityDate(note.lastOpenedAt, now),
      cover: () => note.cover && <NoteCover key="cover" pageId={note.pageId} cover={note.cover} title={note.title} />,
    })[id]?.();
    return {
      id: note.pageId,
      leading: selectionFor ? <SelectableLeading leading={<NoteLeading note={note} />} selection={selectionFor(note)} /> : <NoteLeading note={note} />,
      ...(selectionFor ? { selection: selectionFor(note) } : {}),
      ...(dragFor ? { dragProps: dragFor('note', note.pageId) } : {}),
      title: note.title,
      ...(onOpen ? { onOpen: () => onOpen(note.pageId) } : {}),
      ...(onContextMenu ? { onContextMenu: event => onContextMenu(event, note) } : {}),
      leadingValues: before.map(value).filter(Boolean),
      values: after.map(value).filter(Boolean),
    };
  });
}
