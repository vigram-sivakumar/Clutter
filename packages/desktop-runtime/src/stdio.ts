import { runMcpFrames } from './mcp-framing.ts';
import type { McpTool } from './mcp-framing.ts';
/** Stdio adapters share CoreClient; they contain no page rules or SQL. */
import { commandSchema, catalogue, MAX_COMMAND_FRAME_BYTES } from '../../core/src/contracts.ts';
import type { Command } from '../../core/src/contracts.ts';
import { CoreClient } from '../../core/src/client.ts';
const LIMIT = MAX_COMMAND_FRAME_BYTES;
const output = (x: unknown) => process.stdout.write(JSON.stringify(x) + '\n');
export async function runCli(
  client: CoreClient,
  args = process.argv.slice(2)
): Promise<void> {
  if (args.length === 1 && args[0] === '--help-json') {
    output({ commands: Object.keys(catalogue), inputSchema: commandSchema });
    return;
  }
  if (args.length) throw Error('Use JSON on stdin or --help-json');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > LIMIT) throw Error('FRAME_LIMIT');
    chunks.push(chunk);
  }
  try {
    const r = await client.execute(
      JSON.parse(Buffer.concat(chunks).toString('utf8'))
    );
    output(r);
    if (!r.ok) process.exitCode = 1;
  } catch {
    output({ ok: false, error: { code: 'INVALID_REQUEST' } });
    process.exitCode = 1;
  }
}
/** MCP and the historical proof bridge reuse one framer. */
export async function runMcp(client: Pick<CoreClient, 'execute'>): Promise<void> {
  const methods = ['recurrence.next', 'space.list', 'space.create', 'space.rename', 'space.delete', 'space.update', 'space.avatar.read', 'folder.list', 'folder.create', 'folder.icon.read', 'folder.cover.read', 'folder.rename', 'folder.update', 'folder.move', 'folder.trash', 'folder.restore', 'folder.delete', 'folder.duplicate', 'page.create', 'page.list', 'page.read', 'page.update', 'page.duplicate', 'page.metadata.list', 'page.metadata.update', 'page.trash', 'page.restore', 'page.move', 'page.delete', 'page.icon.read', 'resource.metadata.list', 'resource.opened', 'collection.view.list', 'collection.view.update', 'task.update', 'task.move', 'task.list'] as const;
  const tools: McpTool[] = methods.map(method => {
    const full = catalogue[method].json;
    const properties = { ...(full.properties as Record<string, object>) };
    delete properties.apiVersion;
    delete properties.method;
    const descriptions = {
      'recurrence.next': 'Calculate the next scheduled date strictly after an explicit cutoff, retaining the original anchor. Pure read: no task completion, scheduling daemon, notification or storage change. frequency hourly/daily/weekly/monthly/yearly, interval 1–10000, optional weekly weekdays MO–SU. invalidDate previous uses the last valid day and retains the anchor; omit skips invalid dates. Monthly tasks use previous. Optional end count counts scheduled occurrences from anchor, not completions; until is inclusive and has the same date/time kind as anchor. Date-only after is YYYY-MM-DD; timed after is canonical UTC. Hourly requires a time. Time recurrence uses the original named zone. Task repeat wiring and its remaining UX are separate.',
      'task.move': 'Move a task to Inbox (inNote null) or append it to an active note (inNote { noteId, expectedHead, blockId }) in destinationSpaceId. Guard the task expectedHead and its current placement with fromNote null for Inbox, otherwise { noteId, expectedHead }. Destination notes may have any existing eligible note role; folders themselves do not own tasks. Same-note moves retain the block position and identity. All source/destination roots and task history/media transfer commit atomically. The same task body, completion and page readiness persist; Inbox is always page-ready. Reuse every input and operationId for uncertain retries. Does not navigate a desktop window.',
      'task.list': 'Read current accepted tasks in this Space, excluding inactive tasks and tasks owned by effectively trashed notes/folders. filter is {type: all}, {type: inbox}, {type: note, noteId}, {type: day, day: YYYY-MM-DD}, or {type: focus}; omission means all. Inbox is placement, so dated tasks outside notes remain in Inbox. Optional completed filters current state; Focus always requires incomplete and rejects completed true. Day means the due calendar day in timeZone, not completion history or future recurrence expansion. now/timeZone are optional read-only classification overrides; returned context fixes both for paging. Rows carry title, task state, cover reference, accepted head/sequence and derived dueToday/overdue; no body. pageId order, afterId cursor, limit 1–100 (default 50); reuse context and refresh after accepted changes. No task mutation, opening activity or notifications.',
      'task.update': 'Change task completion or enable its full-page presentation using current expectedHead and operationId. Works for Inbox and note-owned tasks, preserving identity, body, properties, cover and attachments. completed true finishes the task; false reopens it. convert page enables a note task page without creating a new entity. restoreFrom is guarded conversion undo for note-owned tasks only; it cannot make an Inbox task inline. Reuse every input and operationId on retry. due sets a calendar day { type: date, date: YYYY-MM-DD } or a fixed UTC deadline { type: time, at: YYYY-MM-DDTHH:mm:ss.sssZ, timeZone: original named zone }; null clears it. Omission preserves the due value. Only incomplete tasks can be overdue: no due never is, date-only after its local day, timed after its fixed instant. Travel changes local display, not that instant. Use task.move for placement. repeat sets the shared recurrence rule, initially anchored to due; edits retain its original anchor; null clears repeat and retains due. Due is required, and monthly uses the previous valid day in a short month. An explicit due edit re-anchors a retained rule; clearing due clears repeat. completed true on an incomplete repeating task schedules the next slot after the current due and completion day/instant, preserving the same body and reopening incomplete. A finite rule with no next slot finishes the task at its final due value. No repeat-specific Undo or completion-log feature. Configure a new schedule separately from completing it. priority sets low, medium or high; null clears priority and omission preserves it.',
      'page.duplicate': 'Duplicate an active note and its owned tasks in the same location with new identities and fresh history. Prefix only its title with Copy of, without numbers; the copy of an untitled note stays untitled. Preserve content, media, task values and metadata except favorite status; references to other notes keep their targets. Does not open the copy. Supply current expectedHead and metadata expectedRevision; reuse all inputs and operationId on retry. To apply a template, use fromTemplate { parentFolderId, role? }: omit role or use note for a Notes note, specify template for a new template in Templates. Null means the top level of that area. The copy keeps the template title; NOT_A_TEMPLATE if the source is not a template.',
      'folder.duplicate': 'Duplicate the active folders and notes in a folder subtree in the same location atomically, including owned tasks, icons and container sorts. Skip trashed folders and their entire branches and directly trashed notes. Keep task values; copies start unfavorited. Assign new identities and fresh history. Prefix only the selected folder name with Copy of; child names stay unchanged. Identical sibling names are allowed. Does not open or select the copy. Supply expectedRevision and reuse all inputs and operationId on retry.',
      'space.list': 'List local Spaces with stable IDs, names and immutable createdAt UTC timestamps (null when unknown).',
      'space.create': 'Create a Space with a name and optional avatar. Returns a Core-assigned createdAt UTC timestamp. Reuse operationId on retry.',
      'space.rename': 'Rename a Space by ID. Reuse operationId on retry.',
      'space.delete': 'Permanently delete a Space including all notes and files. confirmationName must exactly match its current name. Reuse operationId on retry.',
      'space.update': 'Set or clear a Space avatar. Reuse operationId on retry.',
      'page.create': 'Create a saved page with explicit stable pageId and kind. Omit both content and properties for ordinary creation: a Notes folder with an active default template supplies the note, otherwise the note is blank. Explicit content (including a blank document) or properties bypass the default; supplied values are preserved. kind task creates a page-ready Inbox task with independent completion state by default. Optional inNote { noteId, expectedHead, blockId } appends its task block to an active note in this Space atomically with task creation. Supply the current destination head and a unique block ID; preserve all inputs on retry. Invalid, trashed or stale destinations refuse without an Inbox fallback. Optional due uses the same date/time shape as task.update, with a resolved UTC instant and original zone for timed deadlines. Task-kind creation accepts no folder, note role or day; inNote, due and repeat are task-only. Optional repeat accepts the same shared rule as task.update and requires due. Notes accept optional parentFolderId; omitted/null means unfiled. A template is a note created with role \'template\': it lives in Templates, so its parentFolderId is a Templates folder (a folder created with area templates) or null for the top level of Templates; a template cannot use a Notes folder and a note cannot use a Templates folder. For notes, an empty title is valid. A Daily Note is a note created with role \'daily-note\' and a calendar day (YYYY-MM-DD, set only at creation, one active Daily Note per day; DAILY_NOTE_EXISTS if taken). Its canonical title node must be empty; its calendar day supplies the displayed title. It has no folder and cannot be favorited. Find an existing one with page.metadata.list (role and day) before creating. Reuse the complete input and operationId on retry.',
      'page.list': 'List saved pages in a Space, including pageId, kind, title, cover (when the page has one: an Unsplash photo, an HTTP(S) link or a stored image reference), content head and sequence. Keyset pagination uses afterId and limit; no implicit folder membership or page opening. Templates and Daily Notes are listed too; page.metadata.list gives each note\'s role.',
      'page.read': 'Read a saved page by explicit Space and page ID, including structured content, properties, title, head and sequence. Optional atSequence reads a historical revision at or before that sequence; atHead reads an exact committed content head. Choose at most one. This is a passive read, not a desktop opening.',
      'page.update': 'Rename a plain note with patch.title (preserves title block identity and body; refuses rich-title flattening). Optionally include metadata: { expectedRevision, patch: { description, icon, favorite } } to edit details atomically with the document; metadata-only edits use page.metadata.update. Apply a guarded patch to a saved page using expectedHead from page.read or page.list. A Daily Note cannot change its title node or be favorited. Supplied content and properties replace those fields; omitted fields are preserved. Cover may be set to an Unsplash photo, HTTP(S) link or uploaded image (provider upload, name, MIME and base64 payload), or cleared with null. Read returns a scoped asset reference for uploads. Review the patch, retain existing block IDs where appropriate, and reuse all inputs and operationId on retry.',
      'page.icon.read': 'Read the uploaded icon of a saved note by Space ID, page ID and current hash.',
      'page.trash': 'Trash a note with guarded metadata revision; preserve readable content and history.',
      'page.restore': 'Restore a directly trashed note using expectedRevision; ancestor Trash remains effective.',
      'page.move': 'Move a note, history, owned tasks and attachments using expectedHead and expectedRevision; validate an active destination. A template moves only within Templates (a Templates folder, or null for the top level of Templates) and a note only within Notes; a Daily Note cannot be moved.',
      'page.delete': 'Permanently purge a trashed note and its owned tasks with expectedHead, expectedRevision and explicit confirm=true.',
      'page.metadata.list': 'List current saved note metadata (role note/daily-note/template, day and hasContent for a Daily Note (false until it has body content, a cover, a property, an icon or a description; then always true; a client lists only Daily Notes with hasContent), parentFolderId, description, icon, favorite and independent revision). A null parentFolderId means unfiled (Inbox) for a note, the top level of Templates for a template, and no folder for a Daily Note; the role tells them apart, not the Folders root. Does not read history or record an opening.',
      'page.metadata.update': 'Edit description, icon and/or favorite of a saved note. Set favorite true to add or false to remove; Daily Notes cannot be favorited. Omitted fields stay unchanged. Use expectedRevision from page.metadata.list; null clears it. Changes current metadata, not content history. Reuse operationId and all inputs on retry.',
      'resource.metadata.list': 'Read creation, last-edited and last-opened timestamps for folders and pages in a Space. Unknown historical times are null. Reading does not record an open.',
      'resource.opened': 'Record an explicit actual page opening for a folder or page, separate from content edits. Do not call for expansion, listing, search, prefetch or passive reads. Does not navigate a desktop window. Reuse operationId and inputs on retry.',
      'collection.view.list': 'Read saved per-container sort, manual orders and property choices in a Space area (notes, assets, templates, or unsorted: the one saved view of the Inbox page, the notes with no folder, whose parentFolderId is always null). An absent container uses Last edited newest first with no saved order or property choices, revision zero.',
      'collection.view.update': 'Set a container sort with expectedRevision and operationId. parentFolderId null means the folder tree root for notes/assets, Inbox for unsorted, and the Templates root for templates. Keys: name, created, updated, opened, manual. Manual has descending false. Omit manualOrder to preserve it; supply typed active folder/page sibling IDs to replace it; Inbox accepts unfiled notes, and the Templates root accepts template notes and folders. Omit sort to keep the saved sort. properties sets which properties a folder shows and their order, shared by every layout (table, gallery, list): { visibility: { opened: true, cover: false }, order: [name, cover, updated] }. In visibility true shows and false hides; property IDs are name, description, created, updated, opened, cover. Name is always shown. order lists the properties first to last and one left out follows in the default order (a table draws Description under the title and the gallery draws the cover as its banner, wherever they are in the order; in a list Name is the divider between the leading properties above it and the trailing ones below). layout chooses how the folder is drawn (table, gallery or list); omit it to keep the saved layout, send null to return to the default (table). Omit properties to keep the saved choices, send null to return the properties to their defaults, or an object to replace them. Alternatively use propertiesPatch with the same visibility/order shape to change only the supplied visibility IDs and optionally the order (an empty order returns to the default order); omit other choices to preserve them. Do not combine properties and propertiesPatch. Supply at least one of sort, manualOrder, properties, propertiesPatch or layout. Reuse every input on retry.',
      'folder.trash': 'Move a folder subtree to recoverable Trash. Does not permanently delete files. Supply expectedRevision and reuse all inputs/operationId on retry.',
      'folder.restore': 'Clear this folder’s own Trash flag; independently trashed children stay in Trash. Inherited hiding requires restoring the ancestor. Supply expectedRevision and operationId.',
      'folder.delete': 'Irreversibly purge a folder subtree only when effectively trashed. Requires exact confirmationName, expectedRevision and operationId. Removes metadata/obsolete receipts and unshared folder images; old create/edit requests cannot resurrect purged data. Permanently deletes contained notes and their owned tasks; unfiled pages outside the subtree are not deleted.',
      'folder.list': 'List folders in a Space area. status defaults active; trashed or all includes inactive folders and effective inherited status. Parent omitted lists all matching folders; null lists roots; ID lists direct children.',
      'folder.create': 'Create a folder in a Space and area. Use null parentFolderId for the root. Reuse operationId on retry.',
      'folder.rename': 'Rename a folder by ID and expectedRevision. Preserve ID and contents. Reuse operationId and expectedRevision on retry.',
      'folder.update': 'Edit any combination of name, description, icon, cover, favorite and defaultTemplateId in one update. defaultTemplateId (a Notes folder only) names the template note used for ordinary page.create in the folder across UI, CLI and MCP; null clears it. Set favorite true to add to Favorites or false to remove. Cover may be set to an Unsplash photo, HTTP(S) link or uploaded image (provider upload, name, MIME and base64 payload, up to 20 MiB), exactly as for a page cover; read an uploaded cover with folder.cover.read. Omit unchanged fields; null clears description, icon or cover. A folder in Trash refuses edits. Supply expectedRevision and reuse the same inputs and operationId on retry.',
      'folder.move': 'Optional position (anchorFolderId, edge before/after, expectedViewRevision) places among destination siblings, atomically with the move and Manual sort; same-parent placement changes only the view. Move a folder subtree within its area, optionally to another Space, preserving IDs. spaceId is the source; destinationSpaceId and nullable parentFolderId select the destination. Rejects cycles and stale revisions; identical sibling names are allowed. Reuse every input including operationId and expectedRevision on retry. Moving to its current location is a no-op.',
      'folder.icon.read': 'Read the uploaded icon of a folder by Space ID, folder ID and hash.',
      'folder.cover.read': 'Read the uploaded cover image of a folder by Space ID, folder ID and hash.',
      'space.avatar.read': 'Read the current uploaded Space avatar using its Space ID and hash.',
    };
    return {
      name: 'clutter_' + method.replaceAll('.', '_'), description: descriptions[method],
      inputSchema: { type: 'object', properties,
        required: (full.required as string[]).filter(key => !['apiVersion', 'method'].includes(key)), additionalProperties: false },
      annotations: { readOnlyHint: method === 'task.list' || method === 'recurrence.next' || method === 'space.list' || method === 'space.avatar.read' || method === 'folder.list' || method === 'folder.icon.read' || method === 'folder.cover.read' || method === 'page.list' || method === 'page.read' || method === 'page.metadata.list' || method === 'page.icon.read' || method === 'resource.metadata.list' || method === 'collection.view.list',
        destructiveHint: method === 'space.delete' || method === 'folder.delete' || method === 'page.delete' || method === 'page.update', openWorldHint: false },
      execute: async value => {
        if (!value || typeof value !== 'object' || Array.isArray(value) ||
            'apiVersion' in value || 'method' in value)
          return { ok: false, error: { code: 'INVALID_REQUEST' } };
        return client.execute({ ...value, apiVersion: 1, method } as Command);
      },
    };
  });
  return runMcpFrames({
    execute: (command) => client.execute(command as Command),
    schema: commandSchema,
    name: 'clutter',
    toolName: 'clutter_command',
    tools,
    isError: (value) =>
      !!value &&
      typeof value === 'object' &&
      'ok' in value &&
      value.ok === false,
  });
}
