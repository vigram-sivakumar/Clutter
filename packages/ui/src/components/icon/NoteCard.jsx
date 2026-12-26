import React from 'react';

/** Line lengths, top to bottom. The lines start at the top with an equal gap; the count and the lengths vary. */
const LINE_PATTERNS = [
  [4.5, 9],
  [4.5, 4.5, 9],
  [9, 9, 4.5, 4.5],
  [9, 9, 4.5],
  [4.5, 4.5, 9, 9],
  [4.5, 9, 9, 9],
  [4.5, 9, 9],
  [9, 4.5, 4.5],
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

/** The one template drawing: a wireframe box with two text lines under it. */
const TEMPLATE_BOX = [4, 4.5, 9, 5.5];
const TEMPLATE_LINES = [[4, 12.5, 9], [4, 15, 6]];

/**
 * A miniature page that stands for one note with no icon of its own. It is decoration drawn from the note's ID, not a preview of
 * its text. It has its own surface and colours, so it is not system icon artwork; `AppIcon` draws it when it is given a `noteId`.
 * A template (`variant="template"`) is the same page with the fixed template drawing instead of ID-based lines.
 * A task (`variant="task"`) is a solid checkbox in the tertiary tone over two lines. Storybook only for now; no app code uses it.
 */
export function NoteCard({ noteId, variant = 'note', day }) {
  if (variant === 'task') {
    return (
      <svg className="note-card" viewBox="0 0 17 20" fill="none" aria-hidden="true" focusable="false">
        <rect className="note-card__page" x={0.75} y={0.75} width={15.5} height={18.5} rx={3} />
        <rect x={3.75} y={3.75} width={6.5} height={6.5} rx={1.75} fill="var(--foreground-tertiary)" fillOpacity="var(--opacity-medium)" />
        <path d="M5.4 7.1l1.2 1.2 2.1-2.6" stroke="var(--surface-primary)" strokeWidth={1.1} strokeLinecap="round" strokeLinejoin="round" />
        <path className="note-card__lines" d="M4 13h9M4 16h6" />
      </svg>
    );
  }
  if (variant === 'daily') {
    return (
      <svg className="note-card" viewBox="0 0 17 20" fill="none" aria-hidden="true" focusable="false">
        <rect className="note-card__page" x={0.75} y={0.75} width={15.5} height={18.5} rx={3} />
        <text x="3.5" y="8.9" fill="var(--foreground-primary)" fontSize="6.5" fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif">{String(day).padStart(2, '0')}</text>
        <path className="note-card__lines" d="M4 12.2h9M4 15.2h6" />
      </svg>
    );
  }
  if (variant === 'template') {
    const [x, y, w, h] = TEMPLATE_BOX;
    const cross = `M${x + 0.35} ${y + 0.35}L${x + w - 0.35} ${y + h - 0.35}M${x + w - 0.35} ${y + 0.35}L${x + 0.35} ${y + h - 0.35}`;
    const text = TEMPLATE_LINES.map(([lx, ly, length]) => `M${lx} ${ly}h${length}`).join('');
    return (
      <svg className="note-card" viewBox="0 0 17 20" fill="none" aria-hidden="true" focusable="false">
        <rect className="note-card__page" x={0.75} y={0.75} width={15.5} height={18.5} rx={3} />
        <rect className="note-card__lines" x={x} y={y} width={w} height={h} rx={1} />
        <path className="note-card__lines" d={`${cross}${text}`} />
      </svg>
    );
  }
  const lines = patternFor(noteId).map((length, index) => `M${LINE_START} ${FIRST_LINE + index * LINE_GAP}h${length}`).join('');
  return (
    <svg className="note-card" viewBox="0 0 17 20" fill="none" aria-hidden="true" focusable="false">
      <rect className="note-card__page" x={0.75} y={0.75} width={15.5} height={18.5} rx={3} />
      <path className="note-card__lines" d={lines} />
    </svg>
  );
}
