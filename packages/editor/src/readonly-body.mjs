import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { noteSchema, parse } from './schema.mjs';
import { tableBlockView } from './table-interactions.mjs';
import { dateNodeView } from './date-node-view.mjs';
import { imageBlockView } from './image-block-view.mjs';
import { listMarkerPresentation } from './list-markers.mjs';

// A read-only render of a note's body, for places that show a note without editing it (a collection card's preview).
// It is the real editor's view of the real document: the same schema, the same table and image node views and the same
// Editor.css, so a note looks the same as in the editor. What it leaves out is everything that edits or syncs: no Yjs,
// no history, no selection, formatting, insertion or table plugins, and the view is not editable. Nothing is saved and
// nothing is read from the document owner; the caller passes the page's content (`page.read` -> `content.value`).
// A pure marker-presentation plugin derives numbering/column references for the shown blocks.

/** The blocks a body holds, after the title (a document is a title and then blocks). */
const bodyBlocks = (json) => (Array.isArray(json?.content) ? json.content.slice(1) : []);

/** Whether a gallery body preview has nothing to show: no block after the title, or only blank paragraphs.
 * Structural blocks such as blank headings and lists still render; this is not Daily Note activity. */
export function isBodyPreviewEmpty(json) {
  return bodyBlocks(json).every((block) => block.type === 'paragraph' && !(block.content ?? []).some(
    (node) => node.type !== 'text' || node.text?.trim()
  ));
}

/** Maximum body blocks in a bounded read-only preview. */
export const READ_ONLY_BODY_MAX_BLOCKS = 40;

/** The document cut to its title and its first `maxBlocks` blocks. A card clips the body anyway, so the rest is never built. */
export function truncateBody(json, maxBlocks) {
  const blocks = bodyBlocks(json);
  return blocks.length <= maxBlocks ? json : { ...json, content: [json.content[0], ...blocks.slice(0, maxBlocks)] };
}

/**
 * Mounts a non-editable view of `json` (a note's ProseMirror document JSON) into `target`.
 *
 * - `imageSource(attachmentId, hash)` resolves an image's display URL, as for the editor; `watchImages(retry)` is optional.
 * - `maxBlocks` bounds how much of a long note is built (default 40 blocks).
 * - Returns `{ destroy }`. Throws if `json` is not a valid note document; the caller decides what to show instead.
 *
 * The title is part of the document and is drawn by the view; a host that shows the title elsewhere hides `[data-title]`.
 */
export function createReadOnlyBody(target, json, { imageSource, watchImages, formatDateMention, watchCalendarDay, maxBlocks = READ_ONLY_BODY_MAX_BLOCKS } = {}) {
  const doc = parse(noteSchema, truncateBody(json, maxBlocks));
  const view = new EditorView(target, {
    state: EditorState.create({ schema: noteSchema, doc, plugins: [listMarkerPresentation()] }),
    editable: () => false,
    nodeViews: {
      ...(formatDateMention ? { date: (node, parent) => dateNodeView(node, parent, { format: formatDateMention, watch: watchCalendarDay }) } : {}),
      // The table view's add-row and add-column buttons are disabled for a view that cannot edit.
      table: (node, parent, getPos) => tableBlockView(node, parent, getPos, { nextId: () => '', canEdit: () => false }),
      ...(imageSource ? { image_block: (node, parent) => imageBlockView(node, parent, { source: imageSource, watch: watchImages }) } : {}),
    },
  });
  return { destroy: () => view.destroy() };
}
