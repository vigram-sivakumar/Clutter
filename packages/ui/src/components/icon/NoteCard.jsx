import React from 'react';

/** Line lengths, top to bottom. The lines start at the top with an equal gap; the count and the lengths vary. */
const LINE_PATTERNS = [
  [6.5, 9],
  [6.5, 9, 4.5],
  [7, 4.5],
  [4.5, 8.5, 9, 6],
  [8.5, 9, 5, 7.5, 3.5],
  [8.5, 7, 9, 5.5],
  [5, 9, 7],
  [8, 5.5, 9],
];
const LINE_START = 4;
const FIRST_LINE = 5.5;
const LINE_GAP = 3;

/** The same note always gets the same pattern, so nothing is stored for it. */
function patternFor(noteId) {
  let hash = 0;
  for (let index = 0; index < noteId.length; index += 1) hash = (hash * 31 + noteId.charCodeAt(index)) >>> 0;
  return LINE_PATTERNS[hash % LINE_PATTERNS.length];
}

/**
 * A miniature page that stands for one note with no icon of its own. It is decoration drawn from the note's ID, not a preview of
 * its text. It has its own surface and colours, so it is not system icon artwork; `AppIcon` draws it when it is given a `noteId`.
 */
export function NoteCard({ noteId }) {
  const lines = patternFor(noteId).map((length, index) => `M${LINE_START} ${FIRST_LINE + index * LINE_GAP}h${length}`).join('');
  return (
    <svg className="note-card" viewBox="0 0 17 20" fill="none" aria-hidden="true" focusable="false">
      <rect className="note-card__page" x={0.75} y={0.75} width={15.5} height={18.5} rx={3} />
      <path className="note-card__lines" d={lines} />
    </svg>
  );
}
