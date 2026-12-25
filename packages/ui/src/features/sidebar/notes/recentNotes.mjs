/** How many rows Favorites and Recent show before "N more", and the most Recent ever lists (so it never grows into hundreds of notes). */
export const SIDEBAR_PREVIEW = 5;
export const RECENT_MAX = 10;

/** The Recent list: the notes (and templates) last edited, newest first, at most `RECENT_MAX`. "Edited" is the resource's own
 * `lastEditedAt` (the Last edited column), not when it was opened, so browsing never reorders it. A row with no edit time is left out.
 * `rows` are the sidebar's note rows (already active, with Daily Notes left out); equal times keep a stable order by id. */
export function recentNotes(rows) {
  return rows.filter(row => row.lastEditedAt)
    .sort((a, b) => (a.lastEditedAt < b.lastEditedAt ? 1 : a.lastEditedAt > b.lastEditedAt ? -1 : a.id < b.id ? -1 : 1))
    .slice(0, RECENT_MAX);
}

/** The open page keeps the edit time it had when it was opened (`hold`), so its row does not move while you edit it. Other rows
 * keep their live time. `hold` is `{ pageId, lastEditedAt }`; a hold for no listed page changes nothing. */
export function holdEditTime(rows, hold) {
  return rows.map(row => row.id === hold?.pageId ? { ...row, lastEditedAt: hold.lastEditedAt } : row);
}
