// Presentation and argument translation only. Core owns validation and writes.
import { Command } from 'commander';
import shellQuote from 'shell-quote';
import { createInterface } from 'node:readline/promises';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, extname, resolve, basename } from 'node:path';
import { homedir } from 'node:os';
import { stripVTControlCharacters } from 'node:util';
import { MAX_ASSET_BYTES, MAX_COMMAND_FRAME_BYTES, isCalendarDay } from '../../core/src/contracts.ts';
import { pageContent, paragraph } from '@clutter/editor/schema';
import { readAccess, setAccess } from './host/session.mjs';
import { FOLDER_COLLECTION, isPropertyId, resolveLayout, resolveProperties } from '../../core/src/collection-properties.ts';

const clean = value => stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f]/g, ' ');
const failure = (code, message) => Object.assign(new Error(message), { code });
const shellPath = value => shellQuote.quote([value]);
function jsonInput(value, label) {
  try { return JSON.parse(value); }
  catch { throw failure('INVALID_ARGUMENT', label + ' must contain valid JSON.'); }
}
function jsonFile(path, label) {
  if (statSync(path).size > MAX_COMMAND_FRAME_BYTES)
    throw failure('FRAME_LIMIT', label + ' exceeds the command frame limit.');
  return jsonInput(readFileSync(path, 'utf8'), label);
}
function plainPageContent(title, body = '') {
  const [first, ...rest] = body.split(/\r\n|\r|\n/);
  const content = pageContent(title, first);
  for (const [index, line] of rest.entries())
    content.value.content.push(paragraph('paragraph-' + (index + 2), line));
  return content;
}
export function installCommand(resources, directory = join(homedir(), '.local', 'bin')) {
  mkdirSync(directory, { recursive: true });
  const target = join(resolve(directory), 'clutter');
  // Refuse overwriting unrelated executables. No shell profile edits.
  writeFileSync(target, '#!/bin/sh\nexec ' + shellPath(join(resources, 'bin/clutter')) + ' "$@"\n',
    { flag: 'wx', mode: 0o755 });
  return { executable: target, directory: resolve(directory),
    ...(process.env.PATH?.split(process.platform === 'win32' ? ';' : ':').includes(resolve(directory)) ? {} : {
      next: 'Add this directory to your terminal PATH. For zsh/bash, run export PATH=' + shellPath(resolve(directory)) + ':"$PATH"',
    }) };
}
const mimeTypes = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.heic': 'image/heic', '.heif': 'image/heif', '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff',
};
function imageFileInput(path) {
  const mime = mimeTypes[extname(path).toLowerCase()];
  if (!mime) throw failure('INVALID_ARGUMENT', 'Use an image file with a recognized extension.');
  if (statSync(path).size > MAX_ASSET_BYTES) throw failure('FRAME_LIMIT', 'Image files must be 20 MiB or smaller.');
  return { mime, payload: readFileSync(path).toString('base64') };
}
function avatar(options) {
  const values = ['emoji', 'imageUrl', 'file', 'clear'].filter(key => options[key]);
  if (values.length > 1) throw failure('INVALID_ARGUMENT', 'Choose one avatar source.');
  if (options.clear) return null;
  if (options.emoji) return { type: 'emoji', emoji: options.emoji };
  if (options.imageUrl) return { type: 'image', src: options.imageUrl };
  if (options.file) return { type: 'image', ...imageFileInput(options.file) };
  return undefined;
}
const messages = {
  TASK_REQUIRED: 'Choose a task page; this page is a note.',
  TASK_PLACEMENT_CONFLICT: 'Read the task and its owning note, then supply its current placement and note head.',
  NOTE_REQUIRED: 'Choose a note as the task destination; tasks cannot contain tasks.',
  DAILY_NOTE_EXISTS: 'That day already has a Daily Note. Use clutter pages daily DAY to open it.',
  DAILY_NOTE_TITLE_READ_ONLY: 'A Daily Note has no title of its own: its title is its date and cannot be changed.',
  DAILY_NOTE_NOT_FAVORITABLE: 'A Daily Note cannot be added to Favorites.',
  DAILY_NOTE_NOT_MOVABLE: 'A Daily Note cannot be moved.',
  DAILY_NOTE_NOT_DUPLICABLE: 'A Daily Note cannot be duplicated.',
  FOLDER_HAS_NO_DEFAULT_TEMPLATE: 'Only a Notes folder can have a default template.',
  NOT_A_TEMPLATE: 'That note is not a template. Choose an existing template in Templates.',
  RICH_TITLE: 'This title contains links, dates or references. Read its structured content and use --patch or --patch-file to edit it.',
  FOLDER_INACTIVE: 'Restore this folder and its ancestors before editing or moving it.',
  FOLDER_PARENT_INACTIVE: 'Restore the trashed parent first.',
  FOLDER_NOT_INACTIVE: 'This folder is already active.',
  FOLDER_NOT_TRASHED: 'Move this folder to Trash before permanently deleting it.',
  FOLDER_NAME_MISMATCH: 'The confirmation must exactly match the current folder name.',
  FOLDER_DELETED: 'That folder was permanently deleted; its old operations cannot recreate it.',
  FOLDER_NOT_FOUND: 'That folder no longer exists in this Space.',
  CONFLICT: 'The folder has changed. List folders and use its current revision.',
  FOLDER_PARENT_NOT_FOUND: 'That parent folder does not exist in this Space and area.',
  FOLDER_CYCLE: 'Choose a destination outside this folder and its subfolders.',
  INVALID_ORDER: 'Manual order must contain unique IDs of items in this location.',
  RESOURCE_NOT_FOUND: 'That item no longer exists in this Space.',
  INVALID_FOLDER_NAME: 'Enter a folder name without control characters.',
  SPACE_NOT_FOUND: 'That Space no longer exists. Run clutter spaces list.',
  SPACE_NAME_MISMATCH: 'The confirmation must match the current Space name exactly.',
  FORBIDDEN: 'This connection does not have permission for that action.',
  ACCESS_REVOKED: 'CLI/MCP access was revoked. Run clutter access enable to reconnect.',
  INVALID_REQUEST: 'Core rejected the inputs. Check the command help.',
  OPERATION_ID_REUSED: 'That operation ID was already used with different inputs.',
  OUTCOME_UNKNOWN: 'The result is uncertain. Retry the same inputs with the operation ID below.',
};

export async function runHumanCli(args, { connect, connection, resources, session = null,
  input = process.stdin, output = process.stdout, errorOutput = process.stderr, ask } = {}) {
  const tty = Boolean(input.isTTY && output.isTTY);
  const state = session ?? { spaceId: null, name: null };
  let json = args.includes('--json');
  const write = value => output.write(value + '\n');
  const result = value => {
    if (json) return write(JSON.stringify(value));
    if (value.spaces) {
      write(value.spaces.length ? 'SPACE ID\tNAME\tCREATED AT' : 'No Spaces yet. Run clutter spaces create.');
      for (const space of value.spaces) write([space.spaceId, space.displayName, space.createdAt ?? 'Unknown'].map(clean).join('\t'));
    } else if (Array.isArray(value.metadata)) {
      write(value.metadata.length ? 'PAGE ID\tTYPE\tDAY\tCONTENT\tREVISION\tDESCRIPTION\tICON\tFAVORITE' : 'No notes in this Space.');
      for (const item of value.metadata) write([item.pageId, item.role ?? 'note', item.day ?? '-', item.hasContent === undefined ? '-' : item.hasContent ? 'Yes' : 'No', item.revision, item.description ?? '-', item.icon?.emoji ?? item.icon?.src ?? item.icon?.hash ?? '-', item.favorite ? 'Yes' : 'No'].map(clean).join('\t'));
    } else if (value.resources) {
      write(value.resources.length ? 'TYPE\tID\tCREATED\tLAST EDITED\tLAST OPENED' : 'No items here yet.');
      for (const item of value.resources) write([item.resourceType, item.resourceId, item.createdAt ?? 'Unknown',
        item.lastEditedAt ?? 'Unknown', item.lastOpenedAt ?? 'Never'].map(clean).join('\t'));
    } else if (value.views) {
      write('PARENT ID\tSORT\tDESCENDING\tREVISION');
      for (const view of value.views) write([view.parentFolderId ?? 'Root', view.sort.key, view.sort.descending, view.revision].map(clean).join('\t'));
    } else if (value.sort) {
      write([value.parentFolderId ?? 'Root', value.sort.key, value.sort.descending, value.revision].map(clean).join('\t'));
    } else if (value.folders) {
      write(value.folders.length ? 'FOLDER ID\tREVISION\tPARENT ID\tNAME\tFAVORITE\tSTATUS\tTRASHED AT' : 'No folders here yet.');
      for (const folder of value.folders) write([folder.folderId, folder.revision, folder.parentFolderId ?? 'Root', folder.name, folder.favorite ? 'Yes' : 'No', folder.status ?? 'active', folder.trashedAt ?? '-'].map(clean).join('\t'));
    } else if (value.folderId && value.name) {
      write([value.folderId, value.revision, value.parentFolderId ?? 'Root', value.name, value.favorite ? 'Yes' : 'No', value.status ?? 'active', value.trashedAt ?? '-'].map(clean).join('\t'));
    } else if (Array.isArray(value.tasks)) {
      write(value.tasks.length ? 'TASK ID\tCOMPLETED\tDUE\tNOTE\tHEAD\tTITLE' : 'No tasks in this view.');
      for (const row of value.tasks) write([row.pageId, row.task.completed, row.task.due?.type === 'date' ? row.task.due.date : row.task.due?.at ?? '',
        row.task.noteId ?? 'Inbox', row.head, row.title || 'Untitled'].map(clean).join('\t'));
    } else if (value.pages) {
      write(value.pages.length ? 'PAGE ID\tKIND\tHEAD\tSEQUENCE\tTITLE' : 'No pages in this Space.');
      for (const page of value.pages) write([page.pageId, page.kind, page.head, page.sequence, page.title || (page.kind === 'note' ? 'New note' : 'Untitled')].map(clean).join('\t'));
      if (value.next) write('Next page token ' + clean(value.next));
    } else if (value.deleted) write(value.folderId ? 'Folder permanently deleted.' : 'Space deleted.');
    else if (value.displayName) write([value.displayName, value.spaceId, value.createdAt ?? 'Unknown'].map(clean).join('\t'));
    else write(JSON.stringify(value, null, 2));
  };
  let client;
  const execute = async command => {
    client ??= await connect();
    const reply = await client.execute(command);
    if (!reply.ok) throw Object.assign(failure(reply.error.code,
      reply.error.code === 'CONFLICT' && command.method === 'page.create' && command.inNote
        ? 'The destination note has changed. Read it again and review its current head before a new creation attempt.'
        : reply.error.code === 'CONFLICT' && command.method === 'task.move'
        ? 'The task or one of its notes has changed. Read their current heads and review the move before a new attempt.'
        : reply.error.code === 'CONFLICT' && (command.method === 'page.update' || command.method === 'task.update')
        ? 'The page has changed. Read it again and use its current head with a reviewed patch.'
        : reply.error.code === 'CONFLICT' && command.method === 'page.metadata.update'
          ? 'The note metadata has changed. List pages metadata and use its current revision.'
          : messages[reply.error.code] ?? reply.error.code),
      { operationId: command.operationId });
    return reply.value;
  };
  const prompt = async (message, options) => {
    if (!tty || options.noInput || json)
      throw failure('INPUT_REQUIRED', message + ' Supply it as an argument or flag.');
    if (ask) return ask(message + ' ');
    const rl = createInterface({ input, output });
    try { return await rl.question(message + ' '); } finally { rl.close(); }
  };
  const target = async (value, options) => {
    if (!value && state.spaceId) value = state.spaceId;
    const { spaces } = await execute({ apiVersion: 1, method: 'space.list' });
    if (!value) {
      if (!tty || options.noInput || json) throw failure('SPACE_REQUIRED', 'Specify a Space ID. Run clutter spaces list.');
      result({ spaces });
      value = await prompt('Space ID or name?', options);
    }
    const exact = spaces.find(space => space.spaceId === value);
    if (exact) { if (state.spaceId === exact.spaceId) state.name = exact.displayName; return exact; }
    const matches = spaces.filter(space => space.displayName === value);
    if (matches.length > 1) throw failure('AMBIGUOUS_SPACE', 'Several Spaces have that name. Use the Space ID from clutter spaces list.');
    if (!matches.length) {
      if (value === state.spaceId) { state.spaceId = null; state.name = null; }
      throw failure('SPACE_NOT_FOUND', messages.SPACE_NOT_FOUND);
    }
    return matches[0];
  };
  const base = (method, options, spaceId) => ({ apiVersion: 1, method,
    ...(spaceId ? { spaceId } : {}), operationId: options.operationId ?? randomUUID() });
  const program = new Command().name('clutter').description('Manage your local Clutter Spaces and pages.')
    .version('0.1.0').option('--json', 'Print only JSON results')
    .option('--no-input', 'Never prompt; fail when an input is missing')
    .showHelpAfterError().showSuggestionAfterError().exitOverride();
  program.configureOutput({ writeOut: text => output.write(text), writeErr: text => errorOutput.write(text), outputError: () => {} });
  program.command('mcp').description('Start the MCP server over standard input and output')
    .addHelpText('after', '\nConfigure your AI client to launch clutter with the argument mcp. Uses the same local profile and access settings as the CLI.');
  const optionsFor = command => { const options = command.optsWithGlobals(); options.noInput = options.input === false; json = Boolean(options.json); return options; };
  const action = (command, fn, mutation = false) => {
    if (mutation) command.option('--operation-id <id>', 'Reuse this ID with identical inputs when retrying');
    command.action(async (...values) => { const command = values.pop(); values.pop(); await fn(values, optionsFor(command)); });
    return command;
  };
  const avatarFlags = command => command.option('--emoji <emoji>', 'Use an emoji avatar')
    .option('--image-url <url>', 'Use a supported image URL').option('--file <path>', 'Upload an image file');
  const spaces = program.command('spaces').description('List, create, rename and delete Spaces');
  action(spaces.command('list').description('List all Spaces'), async () => result(await execute({ apiVersion: 1, method: 'space.list' })));
  action(avatarFlags(spaces.command('create [name]').description('Create a Space')), async ([name], options) => {
    name ??= await prompt('Space name?', options);
    const image = avatar(options);
    result(await execute({ ...base('space.create', options), name, ...(image ? { avatar: image } : {}) }));
  }, true);
  action(spaces.command('rename <space> [name]').description('Rename a Space by ID or unique name'), async ([id, name], options) => {
    const space = await target(id, options);
    name ??= await prompt('New name?', options);
    result(await execute({ ...base('space.rename', options, space.spaceId), name }));
  }, true);
  action(spaces.command('delete <space>').description('Permanently delete a Space, including all notes and files')
    .option('--confirm-name <name>', 'Exact current name, required for noninteractive deletion'), async ([id], options) => {
    // An explicit ID can replay deletion even after the Space has disappeared.
    const space = options.confirmName && /^[a-f0-9-]{36}$/.test(id)
      ? { spaceId: id } : await target(id, options);
    const confirmationName = options.confirmName ?? await prompt(
      `Permanently delete ${clean(space.displayName)} and all its notes and files. Type the Space name to confirm.`, options);
    result(await execute({ ...base('space.delete', options, space.spaceId), confirmationName }));
    if (state.spaceId === space.spaceId) { state.spaceId = null; state.name = null; }
  }, true);
  action(avatarFlags(spaces.command('avatar <space>').description('Set or clear a Space avatar')).option('--clear', 'Remove the avatar'), async ([id], options) => {
    const space = await target(id, options), image = avatar(options);
    if (image === undefined) throw failure('INPUT_REQUIRED', 'Choose --emoji, --image-url, --file or --clear.');
    result(await execute({ ...base('space.update', options, space.spaceId), patch: { avatar: image } }));
  }, true);
  action(spaces.command('avatar-read <space>').requiredOption('--hash <hash>', 'Current avatar hash'), async ([id], options) => {
    const space = await target(id, options);
    result(await execute({ apiVersion: 1, method: 'space.avatar.read', spaceId: space.spaceId, hash: options.hash }));
  });
  action(spaces.command('use <space>').description('Select a Space for this interactive terminal session'), async ([id], options) => {
    if (!session) throw failure('SESSION_REQUIRED', 'Run clutter to open a persistent session, then use spaces use.');
    const space = await target(id, options); state.spaceId = space.spaceId; state.name = space.displayName;
    result(space);
  });
  const folders = program.command('folders').description('Create, list, edit, move and duplicate folders in a Space');
  const folderOptions = command => command.option('--space <id>', 'Space ID or unique name')
    .option('--area <area>', 'notes, assets, or templates (unsorted for the saved view of the Inbox page, with folders sorts, properties and layout)', 'notes');
  action(folderOptions(folders.command('list')).option('--parent <id>', 'List immediate children of a folder ID')
    .option('--root', 'List only root folders').option('--status <status>', 'active, trashed or all', 'active'), async (_, options) => {
    if (options.root && options.parent) throw failure('INVALID_ARGUMENT', 'Choose --root or --parent.');
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'folder.list', spaceId: space.spaceId, area: options.area, status: options.status,
      ...(options.root ? { parentFolderId: null } : options.parent ? { parentFolderId: options.parent } : {}) }));
  });
  action(avatarFlags(folderOptions(folders.command('create [name]')))
    .option('--parent <id>', 'Parent folder ID, defaults to the Space root')
    .option('--description <text>', 'Folder description'), async ([name], options) => {
    const space = await target(options.space, options);
    name ??= await prompt('Folder name?', options);
    const icon = avatar(options);
    result(await execute({ ...base('folder.create', options, space.spaceId), name, area: options.area,
      parentFolderId: options.parent ?? null, ...(options.description ? { description: options.description } : {}),
      ...(icon ? { icon } : {}) }));
  }, true);
  const folderRevision = command => command.option('--space <id>', 'Space ID or unique name')
    .requiredOption('--revision <number>', 'Expected folder revision from folders list; keep it on retry', Number);
  action(folderRevision(folders.command('duplicate <folder>').description('Copy a folder and its contents in the same location; prefix only its name with Copy of')), async ([folderId], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('folder.duplicate', options, space.spaceId), folderId, expectedRevision: options.revision }));
  }, true);
  for (const actionName of ['trash', 'restore']) {
    action(folderRevision(folders.command(actionName + ' <folder>'))
      .description(actionName === 'restore' ? 'Restore this folder from Trash' : 'Apply ' + actionName + ' to this folder and its subtree'), async ([folderId], options) => {
      const space = await target(options.space, options);
      result(await execute({ ...base('folder.' + actionName, options, space.spaceId), folderId, expectedRevision: options.revision }));
    }, true);
  }
  action(folderRevision(folders.command('delete <folder>'))
    .description('Permanently delete a trashed folder subtree and its unshared files')
    .option('--confirm-name <name>', 'Exact current folder name, required noninteractively'), async ([folderId], options) => {
    const space = await target(options.space, options);
    const confirmationName = options.confirmName ?? await prompt('Permanently delete this trashed folder and its subfolders. Type the folder name to confirm.', options);
    result(await execute({ ...base('folder.delete', options, space.spaceId), folderId, expectedRevision: options.revision, confirmationName }));
  }, true);
  for (const [name, favorite] of [['favorite', true], ['unfavorite', false]]) {
    action(folderRevision(folders.command(name + ' <folder>'))
      .description(favorite ? 'Add a folder to Favorites' : 'Remove a folder from Favorites'), async ([folderId], options) => {
      const space = await target(options.space, options);
      result(await execute({ ...base('folder.update', options, space.spaceId), folderId,
        expectedRevision: options.revision, patch: { favorite } }));
    }, true);
  }
  action(folderRevision(folders.command('default-template <folder> <template>'))
    .description('Make a template the default for new notes in a Notes folder (use "none" to clear it)'), async ([folderId, template], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('folder.update', options, space.spaceId), folderId,
      expectedRevision: options.revision, patch: { defaultTemplateId: template === 'none' ? null : template } }));
  }, true);
  action(folderRevision(folders.command('move <folder>'))
    .description('Move a folder and its subfolders, preserving IDs and area')
    .option('--to-space <id>', 'Destination Space ID or unique name; defaults to the source Space')
    .option('--parent <id>', 'Destination folder ID').option('--root', 'Move outside folders')
    .option('--before <id>', 'Place before this destination sibling').option('--after <id>', 'Place after this destination sibling')
    .option('--view-revision <number>', 'Expected destination sort revision; zero before first setting', Number), async ([folderId], options) => {
    if (Boolean(options.root) === Boolean(options.parent))
      throw failure('INVALID_ARGUMENT', 'Choose exactly one destination: --parent <folder-id> or --root.');
    if ((options.before && options.after) || ((options.before || options.after) ? options.viewRevision === undefined : options.viewRevision !== undefined))
      throw failure('INVALID_ARGUMENT', 'Use one of --before/--after with --view-revision.');
    const source = await target(options.space, options);
    const destination = options.toSpace ? await target(options.toSpace, options) : source;
    result(await execute({ ...base('folder.move', options, source.spaceId), folderId,
      expectedRevision: options.revision, destinationSpaceId: destination.spaceId, parentFolderId: options.parent ?? null,
      ...((options.before || options.after) ? { position: { anchorFolderId: options.before ?? options.after,
        edge: options.before ? 'before' : 'after', expectedViewRevision: options.viewRevision } } : {}) }));
  }, true);
  action(folderRevision(folders.command('rename <folder> <name>')), async ([folderId, name], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('folder.rename', options, space.spaceId), folderId, name, expectedRevision: options.revision }));
  }, true);
  action(avatarFlags(folderRevision(folders.command('icon <folder>'))).option('--clear', 'Remove the folder icon'), async ([folderId], options) => {
    const space = await target(options.space, options);
    const icon = avatar(options);
    if (icon === undefined) throw failure('INPUT_REQUIRED', 'Choose --emoji, --image-url, --file or --clear.');
    result(await execute({ ...base('folder.update', options, space.spaceId), folderId,
      expectedRevision: options.revision, patch: { icon } }));
  }, true);
  action(folderRevision(folders.command('cover <folder>')).description('Set or clear a folder cover image')
    .option('--file <path>', 'Use an image file (up to 20 MiB), like pages edit --cover-file')
    .option('--url <url>', 'Use an HTTP(S) image link')
    .option('--clear', 'Remove the folder cover'), async ([folderId], options) => {
    const sources = ['file', 'url', 'clear'].filter(key => options[key]);
    if (sources.length === 0) throw failure('INPUT_REQUIRED', 'Choose --file, --url or --clear.');
    if (sources.length > 1) throw failure('INVALID_ARGUMENT', 'Choose one cover source.');
    let cover = null;
    if (options.file) {
      const { mime, payload } = imageFileInput(options.file);
      cover = { provider: 'upload', name: basename(options.file).slice(0, 256), mime, payload };
    } else if (options.url) cover = { provider: 'link', src: options.url };
    const space = await target(options.space, options);
    result(await execute({ ...base('folder.update', options, space.spaceId), folderId,
      expectedRevision: options.revision, patch: { cover } }));
  }, true);
  action(folderRevision(folders.command('description <folder> [text]'))
    .description('Set or clear a folder description').option('--clear', 'Remove the description'), async ([folderId, text], options) => {
    if (options.clear && text !== undefined) throw failure('INVALID_ARGUMENT', 'Choose description text or --clear.');
    if (text === undefined && !options.clear) throw failure('INPUT_REQUIRED', 'Supply description text or --clear.');
    const space = await target(options.space, options);
    result(await execute({ ...base('folder.update', options, space.spaceId), folderId,
      expectedRevision: options.revision, patch: { description: options.clear ? null : text } }));
  }, true);
  action(avatarFlags(folderRevision(folders.command('edit <folder>')))
    .description('Edit folder fields together in one update')
    .option('--name <name>', 'New folder name').option('--description <text>', 'New description')
    .option('--clear-description', 'Remove the description').option('--clear-icon', 'Remove the icon'), async ([folderId], options) => {
    if (options.clearDescription && options.description !== undefined)
      throw failure('INVALID_ARGUMENT', 'Choose --description or --clear-description.');
    const patch = {};
    if (options.name !== undefined) patch.name = options.name;
    if (options.description !== undefined || options.clearDescription)
      patch.description = options.clearDescription ? null : options.description;
    const icon = avatar({ ...options, clear: options.clearIcon });
    if (icon !== undefined) patch.icon = icon;
    if (!Object.keys(patch).length) throw failure('INPUT_REQUIRED', 'Choose a name, description or icon to edit.');
    const space = await target(options.space, options);
    result(await execute({ ...base('folder.update', options, space.spaceId), folderId,
      expectedRevision: options.revision, patch }));
  }, true);
  action(folderOptions(folders.command('sorts').description('List saved sort and manual order settings')), async (_, options) => {
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'collection.view.list', spaceId: space.spaceId, area: options.area }));
  });
  const collectionOptions = command => folderOptions(command).option('--parent <id>', 'Sort this folder’s children; omit for top level')
    .requiredOption('--revision <number>', 'Expected settings revision; zero before the first saved setting', Number);
  action(collectionOptions(folders.command('sort').description('Set how one level sorts folders'))
    .requiredOption('--by <key>', 'name, created, updated, opened or manual')
    .option('--ascending', 'A–Z or oldest first').option('--descending', 'Z–A or newest first'), async (_, options) => {
    if (options.ascending && options.descending) throw failure('INVALID_ARGUMENT', 'Choose --ascending or --descending.');
    const space = await target(options.space, options);
    result(await execute({ ...base('collection.view.update', options, space.spaceId), area: options.area,
      parentFolderId: options.parent ?? null, expectedRevision: options.revision,
      sort: { key: options.by, descending: options.ascending ? false : options.descending ? true : !['name', 'manual'].includes(options.by) } }));
  }, true);
  action(collectionOptions(folders.command('order').description('Save a manual sibling order without dragging'))
    .requiredOption('--items <items>', 'Comma-separated folder:ID or page:ID entries; empty text clears the saved order'), async (_, options) => {
    const space = await target(options.space, options);
    const manualOrder = options.items ? options.items.split(',').map(value => {
      const split = value.indexOf(':');
      if (split < 0) throw failure('INVALID_ARGUMENT', 'Use folder:ID or page:ID for each entry.');
      return { resourceType: value.slice(0, split), resourceId: value.slice(split + 1) };
    }) : [];
    result(await execute({ ...base('collection.view.update', options, space.spaceId), area: options.area,
      parentFolderId: options.parent ?? null, expectedRevision: options.revision,
      sort: { key: 'manual', descending: false }, manualOrder }));
  }, true);
  // Properties are what a folder's items show, the same in every layout. The registry (ids, labels, order, defaults) is Core's;
  // these two commands only translate arguments, and the write is the same collection.view.update the app uses.
  const propertyIds = (value, label) => (value ? value.split(',').map(id => id.trim()).filter(Boolean) : []).map(id => {
    if (!isPropertyId(id)) throw failure('INVALID_ARGUMENT', label + ' has an unknown property: ' + id);
    return id;
  });
  const savedView = async (space, options) => (await execute({ apiVersion: 1, method: 'collection.view.list', spaceId: space.spaceId, area: options.area }))
    .views?.find(view => (view.parentFolderId ?? null) === (options.parent ?? null));
  action(folderOptions(folders.command('properties').description('Show which properties a folder shows, and which can be turned on or off'))
    .option('--parent <id>', 'The folder; omit for top level'), async (_, options) => {
    const space = await target(options.space, options);
    const view = await savedView(space, options);
    result({ parentFolderId: options.parent ?? null, revision: view?.revision ?? 0,
      ...resolveProperties(FOLDER_COLLECTION, view?.properties),
      overrides: view?.properties?.visibility ?? {}, order: view?.properties?.order ?? [] });
  });
  action(folderOptions(folders.command('set-properties').description('Show, hide or reorder the properties of a folder, for every layout'))
    .option('--parent <id>', 'The folder; omit for top level')
    .option('--show <ids>', 'Comma-separated property IDs to show').option('--hide <ids>', 'Comma-separated property IDs to hide')
    .option('--order <ids>', 'Comma-separated property IDs in the order to show them; a property left out follows; empty restores default order')
    .option('--reset', 'Return the properties and their order to the default')
    .requiredOption('--revision <number>', 'Expected settings revision; zero before the first saved setting', Number), async (_, options) => {
    const show = propertyIds(options.show, '--show'), hide = propertyIds(options.hide, '--hide'), order = propertyIds(options.order, '--order');
    if (options.reset && (show.length || hide.length || options.order !== undefined)) throw failure('INVALID_ARGUMENT', 'Choose --reset or --show/--hide/--order.');
    if (!options.reset && !show.length && !hide.length && options.order === undefined) throw failure('INPUT_REQUIRED', 'Choose --show, --hide, --order or --reset.');
    if (show.some(id => hide.includes(id))) throw failure('INVALID_ARGUMENT', 'A property cannot be both shown and hidden.');
    const space = await target(options.space, options);
    // Send the user's partial intent; never rebuild a receipt from a subsequent read.
    const visibility = Object.fromEntries([...show.map(id => [id, true]), ...hide.map(id => [id, false])]);
    const propertiesPatch = { ...(show.length || hide.length ? { visibility } : {}), ...(options.order !== undefined ? { order } : {}) };
    result(await execute({ ...base('collection.view.update', options, space.spaceId), area: options.area,
      parentFolderId: options.parent ?? null, expectedRevision: options.revision,
      ...(options.reset ? { properties: null } : { propertiesPatch }) }));
  }, true);
  action(folderOptions(folders.command('layout').description('Show the layout a folder opens in, and the layouts it offers'))
    .option('--parent <id>', 'The folder; omit for top level'), async (_, options) => {
    const space = await target(options.space, options);
    const view = await savedView(space, options);
    result({ parentFolderId: options.parent ?? null, layout: resolveLayout(FOLDER_COLLECTION, view?.layout), saved: view?.layout ?? null,
      default: FOLDER_COLLECTION.defaultLayout, offered: FOLDER_COLLECTION.layouts, revision: view?.revision ?? 0 });
  });
  action(folderOptions(folders.command('set-layout').description('Choose the layout a folder opens in, or return it to the default'))
    .option('--parent <id>', 'The folder; omit for top level').option('--layout <layout>', 'table, gallery or list')
    .option('--reset', 'Return to the default layout')
    .requiredOption('--revision <number>', 'Expected settings revision; zero before the first saved setting', Number), async (_, options) => {
    if (Boolean(options.reset) === Boolean(options.layout)) throw failure('INVALID_ARGUMENT', 'Choose --layout or --reset.');
    if (options.layout && !FOLDER_COLLECTION.layouts.includes(options.layout))
      throw failure('INVALID_ARGUMENT', '--layout must be one of: ' + FOLDER_COLLECTION.layouts.join(', ') + '.');
    const space = await target(options.space, options);
    result(await execute({ ...base('collection.view.update', options, space.spaceId), area: options.area,
      parentFolderId: options.parent ?? null, expectedRevision: options.revision, layout: options.reset ? null : options.layout }));
  }, true);
  const resourceCommands = program.command('resources').description('Read item dates or record explicit page-opening activity');
  action(resourceCommands.command('list').option('--space <id>', 'Space ID or unique name'), async (_, options) => {
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'resource.metadata.list', spaceId: space.spaceId }));
  });
  action(resourceCommands.command('opened <type> <id>').description('Record an actual page opening; does not navigate a desktop window')
    .option('--space <id>', 'Space ID or unique name'), async ([resourceType, resourceId], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('resource.opened', options, space.spaceId), resourceType, resourceId }));
  }, true);
  const pages = program.command('pages').description('Create, list, read, edit and duplicate saved pages in a Space');
  const pageOptions = command => command.option('--space <id>', 'Space ID or unique name');
  const taskDueOptions = command => command.option('--due <day>', 'Due calendar day (YYYY-MM-DD), without a time')
    .option('--due-at <utc>', 'Fixed UTC deadline (YYYY-MM-DDTHH:mm:ss.sssZ)')
    .option('--time-zone <zone>', 'Original named time zone, required with --due-at');
  const taskDueInput = options => {
    if (options.due !== undefined && options.dueAt !== undefined) throw failure('INVALID_ARGUMENT', 'Choose --due or --due-at.');
    if ((options.dueAt !== undefined) !== (options.timeZone !== undefined)) throw failure('INVALID_ARGUMENT', 'Use --due-at and --time-zone together.');
    return options.due !== undefined ? { type: 'date', date: options.due }
      : options.dueAt !== undefined ? { type: 'time', at: options.dueAt, timeZone: options.timeZone } : undefined;
  };
  const tasks = program.command('tasks').description('Create, move, prioritise and complete tasks; use pages read/edit for their content');
  action(pageOptions(tasks.command('list').description('Read current accepted tasks with Inbox, note, day or Focus filters'))
    .option('--inbox', 'Tasks outside notes, including dated tasks')
    .option('--note <id>', 'Tasks placed in this note')
    .option('--day <date>', 'Due calendar day (YYYY-MM-DD), in the selected time zone')
    .option('--focus', 'Incomplete tasks due today or overdue')
    .option('--completed', 'Completed tasks only').option('--incomplete', 'Incomplete tasks only')
    .option('--now <utc>', 'Read-only classification instant; retain it while paging')
    .option('--time-zone <zone>', 'Named display/filter time zone; retain it while paging')
    .option('--after <id>', 'Exclusive task identity cursor from next')
    .option('--limit <number>', 'Maximum tasks (1–100; default 50)', Number), async (_, options) => {
      if ([!!options.inbox, options.note !== undefined, options.day !== undefined, !!options.focus].filter(Boolean).length > 1 ||
          (options.completed && options.incomplete)) throw failure('INVALID_ARGUMENT', 'Choose one view and one completion filter.');
      const filter = options.inbox ? { type: 'inbox' } : options.note !== undefined ? { type: 'note', noteId: options.note }
        : options.day !== undefined ? { type: 'day', day: options.day } : options.focus ? { type: 'focus' } : { type: 'all' };
      const space = await target(options.space, options);
      result(await execute({ apiVersion: 1, method: 'task.list', spaceId: space.spaceId, filter,
        ...(options.completed ? { completed: true } : options.incomplete ? { completed: false } : {}),
        ...(options.now !== undefined ? { now: options.now } : {}), ...(options.timeZone !== undefined ? { timeZone: options.timeZone } : {}),
        ...(options.after !== undefined ? { afterId: options.after } : {}), ...(options.limit !== undefined ? { limit: options.limit } : {}) }));
    });
  action(taskDueOptions(pageOptions(tasks.command('create [title]').description('Create a page-ready task in Inbox or append it to a note')))
    .option('--body <text>', 'Plain text task body, one paragraph per line')
    .option('--repeat <json>', 'Shared recurrence rule; requires a due date')
    .option('--note <id>', 'Destination note in this Space; Inbox when omitted')
    .option('--note-head <hash>', 'Destination content head from pages read; required with --note, keep on retry')
    .option('--page-id <id>', 'Explicit stable task ID; otherwise derived from the Space and operation ID'), async ([title], options) => {
    if (Boolean(options.note) !== Boolean(options.noteHead)) throw failure('INVALID_ARGUMENT', 'Use --note and --note-head together.');
    const due = taskDueInput(options);
    const space = await target(options.space, options);
    const command = base('page.create', options, space.spaceId);
    const pageId = options.pageId ?? 'task-' + createHash('sha256').update(space.spaceId + '\0' + command.operationId).digest('hex');
    const inNote = options.note ? { noteId: options.note, expectedHead: options.noteHead,
      blockId: 'task-block-' + createHash('sha256').update(space.spaceId + '\0' + command.operationId).digest('hex') } : undefined;
    result(await execute({ ...command, pageId, kind: 'task', ...(inNote ? { inNote } : {}), ...(due ? { due } : {}),
      ...(options.repeat !== undefined ? { repeat: jsonInput(options.repeat, '--repeat') } : {}),
      content: plainPageContent(title ?? '', options.body), properties: {} }));
  }, true);
  for (const [name, completed] of [['complete', true], ['reopen', false]]) {
    action(pageOptions(tasks.command(name + ' <task>').description(completed ? 'Complete a task without changing its body' : 'Mark a task as incomplete'))
      .requiredOption('--head <hash>', 'Current task head from pages read; keep it on retry'), async ([pageId], options) => {
      const space = await target(options.space, options);
      result(await execute({ ...base('task.update', options, space.spaceId), pageId, expectedHead: options.head, completed }));
    }, true);
  }
  action(pageOptions(tasks.command('repeat <task>').description('Set or clear a task recurrence rule; completion schedules its next due date'))
    .requiredOption('--head <hash>', 'Current task head; retain all inputs on retry')
    .option('--rule <json>', 'Shared frequency/interval/weekday rule; requires a due date')
    .option('--clear', 'Stop repeating and retain the current due date'), async ([pageId], options) => {
      if ((options.rule !== undefined) === !!options.clear) throw failure('INVALID_ARGUMENT', 'Choose --rule or --clear.');
      const space = await target(options.space, options);
      result(await execute({ ...base('task.update', options, space.spaceId), pageId, expectedHead: options.head,
        repeat: options.clear ? null : jsonInput(options.rule, '--rule') }));
    }, true);
  action(taskDueOptions(pageOptions(tasks.command('due <task>').description('Set or clear the due date/time without changing the task body')))
    .requiredOption('--head <hash>', 'Current task head; retain all inputs on retry')
    .option('--clear', 'Remove the due date and time'), async ([pageId], options) => {
      if ([options.due !== undefined, options.dueAt !== undefined, !!options.clear].filter(Boolean).length !== 1)
        throw failure('INVALID_ARGUMENT', 'Choose exactly one of --due, --due-at or --clear.');
      const due = taskDueInput(options), space = await target(options.space, options);
      result(await execute({ ...base('task.update', options, space.spaceId), pageId, expectedHead: options.head, due: options.clear ? null : due }));
    }, true);
  action(pageOptions(tasks.command('priority <task>').description('Set or clear task priority'))
    .requiredOption('--head <hash>', 'Current task head; retain all inputs on retry')
    .requiredOption('--priority <priority>', 'none, low, medium or high'), async ([pageId], options) => {
      if (!['none', 'low', 'medium', 'high'].includes(options.priority)) throw failure('INVALID_ARGUMENT', '--priority must be none, low, medium or high.');
      const space = await target(options.space, options);
      result(await execute({ ...base('task.update', options, space.spaceId), pageId, expectedHead: options.head,
        priority: options.priority === 'none' ? null : options.priority }));
    }, true);
  action(pageOptions(tasks.command('move <task>').description('Move the same task to Inbox or a note, in this Space or another'))
    .requiredOption('--head <hash>', 'Current task head; retain all inputs on uncertain retry')
    .option('--from-note <id>', 'Current owning note; omit when the task is in Inbox')
    .option('--from-note-head <hash>', 'Current owning note content head; required with --from-note')
    .option('--to-space <id>', 'Destination Space ID or unique name; defaults to the source Space')
    .option('--note <id>', 'Destination note')
    .option('--note-head <hash>', 'Destination note content head; required with --note')
    .option('--inbox', 'Move to the destination Space Inbox'), async ([pageId], options) => {
      if (Boolean(options.fromNote) !== Boolean(options.fromNoteHead)) throw failure('INVALID_ARGUMENT', 'Use --from-note and --from-note-head together.');
      if (Boolean(options.note) !== Boolean(options.noteHead)) throw failure('INVALID_ARGUMENT', 'Use --note and --note-head together.');
      if (Boolean(options.note) === Boolean(options.inbox)) throw failure('INVALID_ARGUMENT', 'Choose --note or --inbox.');
      const source = await target(options.space, options), destination = options.toSpace ? await target(options.toSpace, options) : source;
      const command = base('task.move', options, source.spaceId);
      result(await execute({ ...command, pageId, expectedHead: options.head, destinationSpaceId: destination.spaceId,
        fromNote: options.fromNote ? { noteId: options.fromNote, expectedHead: options.fromNoteHead } : null,
        inNote: options.note ? { noteId: options.note, expectedHead: options.noteHead,
          blockId: 'task-block-' + createHash('sha256').update(source.spaceId + '\0' + command.operationId).digest('hex') } : null }));
    }, true);
  action(pageOptions(pages.command('duplicate <page>').description('Copy a note in the same location with a Copy of title (an untitled note stays untitled)'))
    .requiredOption('--revision <number>', 'Current metadata revision', Number)
    .requiredOption('--head <hash>', 'Current content head'), async ([pageId], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('page.duplicate', options, space.spaceId), pageId,
      expectedRevision: options.revision, expectedHead: options.head }));
  }, true);
  action(pageOptions(pages.command('from-template <template>').description('Make a note or template from a template, retaining its title'))
    .option('--folder <id>', 'The destination folder in Notes or Templates; omit for the top level')
    .option('--template', 'Make a new template in Templates instead of a note in Notes')
    .requiredOption('--revision <number>', 'The template\'s current metadata revision', Number)
    .requiredOption('--head <hash>', 'The template\'s current content head'), async ([pageId], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('page.duplicate', options, space.spaceId), pageId,
      expectedRevision: options.revision, expectedHead: options.head, fromTemplate: { parentFolderId: options.folder ?? null, ...(options.template ? { role: 'template' } : {}) } }));
  }, true);
  for(const lifecycle of ['trash','restore','delete']) {
    let command=pageOptions(pages.command(lifecycle+' <page>')).requiredOption('--revision <number>','Current metadata revision',Number);
    if(lifecycle==='delete')command=command.requiredOption('--head <hash>','Current content head').requiredOption('--confirm','Confirm permanent deletion');
    action(command,async([pageId],options)=>{
      const space=await target(options.space,options);
      result(await execute({...base('page.'+lifecycle,options,space.spaceId),pageId,expectedRevision:options.revision,
        ...(lifecycle==='delete'?{expectedHead:options.head,confirm:options.confirm}:{})}));
    },true);
  }
  action(pageOptions(pages.command('move <page>')).requiredOption('--revision <number>','Current metadata revision',Number)
    .requiredOption('--head <hash>','Current content head').option('--to-space <id>','Destination Space').option('--folder <id>','Destination folder').option('--inbox','Move to Inbox'),async([pageId],options)=>{
      if(Boolean(options.folder)===Boolean(options.inbox))throw failure('INVALID_ARGUMENT','Choose --folder or --inbox.');
      const source=await target(options.space,options),destination=options.toSpace?await target(options.toSpace,options):source;
      result(await execute({...base('page.move',options,source.spaceId),pageId,expectedRevision:options.revision,expectedHead:options.head,destinationSpaceId:destination.spaceId,parentFolderId:options.folder??null}));
    },true);
  action(pageOptions(pages.command('metadata').description('List current note descriptions, icons, Favorites and metadata revisions')), async (_, options) => {
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'page.metadata.list', spaceId: space.spaceId }));
  });
  action(pageOptions(pages.command('description <page> [text]').description('Set or clear a note description'))
    .requiredOption('--revision <number>', 'Expected metadata revision from pages metadata; keep it on retry', Number)
    .option('--clear', 'Remove the description'), async ([pageId, text], options) => {
    if (options.clear && text !== undefined) throw failure('INVALID_ARGUMENT', 'Choose description text or --clear.');
    if (text === undefined && !options.clear) throw failure('INPUT_REQUIRED', 'Supply description text or --clear.');
    const space = await target(options.space, options);
    result(await execute({ ...base('page.metadata.update', options, space.spaceId), pageId,
      expectedRevision: options.revision, patch: { description: options.clear ? null : text } }));
  }, true);
  action(avatarFlags(pageOptions(pages.command('icon <page>')))
    .requiredOption('--revision <number>', 'Expected metadata revision from pages metadata; keep it on retry', Number)
    .option('--clear', 'Remove the note icon'), async ([pageId], options) => {
    const space = await target(options.space, options);
    const icon = avatar(options);
    if (icon === undefined) throw failure('INPUT_REQUIRED', 'Choose --emoji, --image-url, --file or --clear.');
    result(await execute({ ...base('page.metadata.update', options, space.spaceId), pageId,
      expectedRevision: options.revision, patch: { icon } }));
  }, true);
  for (const [name, favorite] of [['favorite', true], ['unfavorite', false]]) {
    action(pageOptions(pages.command(name + ' <page>'))
      .description(favorite ? 'Add a note to Favorites' : 'Remove a note from Favorites')
      .requiredOption('--revision <number>', 'Expected metadata revision from pages metadata; keep it on retry', Number),
      async ([pageId], options) => {
        const space = await target(options.space, options);
        result(await execute({ ...base('page.metadata.update', options, space.spaceId), pageId,
          expectedRevision: options.revision, patch: { favorite } }));
      }, true);
  }
  action(pageOptions(pages.command('create [title]').description('Create a note; ordinary creation uses the folder default template'))
    .option('--folder <id>','Create directly in this folder (a Notes folder, or a Templates folder with --template)')
    .option('--template', 'Create a template note, in Templates (at the top level, or in a Templates folder with --folder)')
    .option('--day <date>', 'Create the Daily Note for this day (YYYY-MM-DD); it has no title or folder')
    .option('--blank', 'Create a blank note instead of using the folder default template')
    .option('--body <text>', 'Plain text body, one paragraph per line')
    .option('--content-file <path>', 'Structured page content JSON instead of title/body')
    .option('--properties <json>', 'Typed properties as JSON')
    .option('--page-id <id>', 'Explicit stable page ID; otherwise derived from the Space and operation ID'), async ([title], options) => {
    if (options.contentFile !== undefined && (title !== undefined || options.body !== undefined))
      throw failure('INVALID_ARGUMENT', 'Choose --content-file or a plain title/body.');
    if (options.template && options.day !== undefined) throw failure('INVALID_ARGUMENT', 'A Daily Note cannot be a template.');
    if (options.day !== undefined && !isCalendarDay(options.day)) throw failure('INVALID_ARGUMENT', 'Use a real day as YYYY-MM-DD.');
    if (options.blank && (title !== undefined || options.body !== undefined || options.contentFile !== undefined || options.properties !== undefined))
      throw failure('INVALID_ARGUMENT', '--blank cannot be combined with supplied content or properties.');
    const explicit = options.blank || options.template || options.day !== undefined || title !== undefined || options.body !== undefined || options.contentFile !== undefined || options.properties !== undefined;
    const content = explicit ? (options.contentFile !== undefined ? jsonFile(options.contentFile, 'Content file') : plainPageContent(title ?? '', options.body)) : undefined;
    const properties = options.properties === undefined ? undefined : jsonInput(options.properties, 'Properties');
    const space = await target(options.space, options);
    const command = base('page.create', options, space.spaceId);
    // Stable translation: an uncertain create must retry with exactly the same page identity.
    const pageId = options.pageId ?? 'page-' + createHash('sha256').update(space.spaceId + '\0' + command.operationId).digest('hex');
    result(await execute({ ...command, pageId, kind:'note',...(explicit ? {content,properties:properties ?? {}} : {}),...(options.folder?{parentFolderId:options.folder}:{}),...(options.day?{role:'daily-note',day:options.day}:{}),...(options.template?{role:'template'}:{}) }));
  }, true);
  action(pageOptions(pages.command('daily [day]').description('Open the Daily Note for a day (default: today in your time zone), creating it when it does not exist')), async ([day], options) => {
    const now = new Date(), pad = value => String(value).padStart(2, '0');
    const date = day ?? now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    if (!isCalendarDay(date)) throw failure('INVALID_ARGUMENT', 'Use a real day as YYYY-MM-DD.');
    const space = await target(options.space, options);
    const find = async () => (await execute({ apiVersion: 1, method: 'page.metadata.list', spaceId: space.spaceId }))
      .metadata.find(item => item.role === 'daily-note' && item.day === date && item.status !== 'trashed');
    const existing = await find();
    if (existing) return result({ pageId: existing.pageId, day: date, created: false });
    const command = base('page.create', options, space.spaceId);
    const pageId = options.pageId ?? 'page-' + createHash('sha256').update(space.spaceId + '\0' + command.operationId).digest('hex');
    try {
      await execute({ ...command, pageId, kind: 'note', role: 'daily-note', day: date, content: plainPageContent(''), properties: {} });
    } catch (error) {
      // Another window or client created the day first: open that one.
      if (error.code !== 'DAILY_NOTE_EXISTS') throw error;
      const raced = await find();
      if (!raced) throw error;
      return result({ pageId: raced.pageId, day: date, created: false });
    }
    result({ pageId, day: date, created: true });
  }, true);
  action(pageOptions(pages.command('list'))
    .option('--limit <number>', 'Maximum number of pages', Number).option('--after <id>', 'Pagination token'), async (_, options) => {
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'page.list', spaceId: space.spaceId,
      ...(options.limit !== undefined ? { limit: options.limit } : {}), ...(options.after !== undefined ? { afterId: options.after } : {}) }));
  });
  action(pageOptions(pages.command('read <page>'))
    .option('--at-sequence <number>', 'Read the saved page revision at or before this sequence', Number)
    .option('--at-head <hash>', 'Read an exact saved content head'), async ([pageId], options) => {
    if (options.atSequence !== undefined && options.atHead !== undefined)
      throw failure('INVALID_ARGUMENT', 'Choose --at-sequence or --at-head.');
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'page.read', spaceId: space.spaceId, pageId,
      ...(options.atSequence !== undefined ? { atSequence: options.atSequence } : {}),
      ...(options.atHead !== undefined ? { atHead: options.atHead } : {}) }));
  });
  action(pageOptions(pages.command('rename <page> <title>').description('Rename a plain note title without changing its body'))
    .requiredOption('--head <hash>', 'Current content head'), async ([pageId, title], options) => {
    const space = await target(options.space, options);
    result(await execute({ ...base('page.update', options, space.spaceId), pageId, expectedHead: options.head, patch: { title } }));
  }, true);
  action(avatarFlags(pageOptions(pages.command('edit <page>').description('Edit note title, description and icon together, or apply a guarded document patch')))
    .option('--head <hash>', 'Expected content head; required for title or document changes')
    .option('--revision <number>', 'Expected metadata revision; required for description or icon changes', Number)
    .option('--title <text>', 'Change a plain title; empty text clears it')
    .option('--description <text>', 'New description').option('--clear-description', 'Remove the description')
    .option('--clear-icon', 'Remove the icon')
    .option('--patch <json>', 'Core page.update patch JSON')
    .option('--patch-file <path>', 'Read the Core patch from a JSON file instead')
    .option('--cover-file <path>', 'Set a cover from an image file'), async ([pageId], options) => {
    const documentInputs = [options.title, options.patch, options.patchFile, options.coverFile].filter(value => value !== undefined).length;
    if (documentInputs > 1) throw failure('INVALID_ARGUMENT', 'Choose exactly one of --title, --patch, --patch-file or --cover-file.');
    if (options.clearDescription && options.description !== undefined) throw failure('INVALID_ARGUMENT', 'Choose --description or --clear-description.');
    const details = {};
    if (options.description !== undefined || options.clearDescription) details.description = options.clearDescription ? null : options.description;
    const icon = avatar({ ...options, clear: options.clearIcon });
    if (icon !== undefined) details.icon = icon;
    const hasMetadata = Object.keys(details).length > 0;
    if (!documentInputs && !hasMetadata) throw failure('INVALID_ARGUMENT', 'Choose a title, description, icon or document patch.');
    if (documentInputs && !options.head) throw failure('INPUT_REQUIRED', 'Supply --head for title or document changes.');
    if (hasMetadata && options.revision === undefined) throw failure('INPUT_REQUIRED', 'Supply --revision for description or icon changes.');
    const space = await target(options.space, options);
    if (!documentInputs) {
      result(await execute({ ...base('page.metadata.update', options, space.spaceId), pageId, expectedRevision: options.revision, patch: details }));
      return;
    }
    let patch;
    if (options.coverFile !== undefined) {
      const { mime, payload } = imageFileInput(options.coverFile);
      patch = { cover: { provider: 'upload', name: basename(options.coverFile).slice(0, 256), mime, payload } };
    } else if (options.title !== undefined) patch = { title: options.title };
    else patch = options.patch === undefined ? jsonFile(options.patchFile, 'Patch file') : jsonInput(options.patch, 'Patch');
    result(await execute({ ...base('page.update', options, space.spaceId), pageId, expectedHead: options.head, patch,
      ...(hasMetadata ? { metadata: { expectedRevision: options.revision, patch: details } } : {}) }));
  }, true);
  action(program.command('command <json>').description('Execute an advanced raw Core command'), async ([command]) => result(await execute(JSON.parse(command))));
  const access = program.command('access').description('Manage this device’s local CLI and MCP connection');
  const accessDirectory = async () => {
    const directory = await connection();
    if (basename(directory) !== 'connection') throw failure('DEVELOPMENT_SESSION', 'Access controls apply to the installed profile connection.');
    return directory;
  };
  action(access.command('status'), async () => {
    const value = readAccess(await accessDirectory()); result({ enabled: value.token !== null, scopes: value.scopes });
  });
  action(access.command('enable').option('--read-only', 'Allow reads only'), async (_, options) => {
    setAccess(await accessDirectory(), { enabled: true, readOnly: options.readOnly }); result({ enabled: true });
  });
  action(access.command('revoke'), async () => { setAccess(await accessDirectory(), { enabled: false }); result({ enabled: false }); });
  const cli = program.command('cli').description('Install the terminal command');
  action(cli.command('install').option('--directory <path>', 'Installation directory'), async (_, options) => result(installCommand(resources, options.directory)));
  if (args.length === 0) { program.outputHelp(); return { ok: true }; }
  try {
    await program.parseAsync(args, { from: 'user' });
    return { ok: true };
  } catch (error) {
    if (['commander.helpDisplayed', 'commander.help', 'commander.version'].includes(error.code)) return { ok: true };
    const value = { code: error.code ?? 'COMMAND_FAILED', message: error.message,
      ...(error.operationId ? { operationId: error.operationId } : {}) };
    if (json) write(JSON.stringify({ ok: false, error: value }));
    else { errorOutput.write(clean(value.message) + '\n'); if (value.operationId) errorOutput.write('Retry operation ID ' + value.operationId + '\n'); }
    return { ok: false };
  }
}

export async function runInteractiveCli(options) {
  const { input = process.stdin, output = process.stdout } = options;
  const state = { spaceId: null, name: null };
  output.write('Clutter\nType help for commands, or exit to leave.\n');
  const completions = ['spaces list', 'spaces create', 'spaces rename', 'spaces delete', 'spaces avatar', 'spaces use', 'folders create', 'folders list', 'folders rename', 'folders move', 'folders sort', 'folders sorts', 'folders order', 'resources list', 'resources opened', 'folders icon', 'folders cover', 'folders default-template', 'folders properties', 'folders layout', 'folders description', 'folders edit', 'pages create', 'pages from-template', 'pages daily', 'pages list', 'pages read', 'pages edit', 'pages metadata', 'pages description', 'pages icon', 'access status', 'help', 'exit'];
  // Node's public readline owns editing, completion, history and cancellation.
  const rl = createInterface({ input, output, terminal: true,
    completer: line => [completions.filter(value => value.startsWith(line)), line] });
  let busy = false, asking = null;
  const ask = async message => {
    asking = new AbortController();
    try { return await rl.question(message, { signal: asking.signal }); }
    finally { asking = null; }
  };
  rl.on('SIGINT', () => {
    if (asking) { asking.abort(); return; }
    if (busy) { output.write('\nWaiting for the current command result.\n'); return; }
    rl.write(null, { ctrl: true, name: 'u' }); output.write('\n'); rl.prompt();
  });
  try {
    rl.setPrompt('clutter> '); rl.prompt();
    for await (const line of rl) {
      if (line.trim() === 'exit') break;
      let parsed;
      try { parsed = shellQuote.parse(line, {}); }
      catch { output.write('Check the quotation marks in that command.\n'); rl.prompt(); continue; }
      if (parsed.some(value => typeof value !== 'string')) { output.write('Enter a Clutter command. Shell operators are unavailable here.\n'); rl.prompt(); continue; }
      if (!parsed.length) { rl.prompt(); continue; }
      busy = true;
      try {
        await runHumanCli(parsed[0] === 'help' ? ['--help'] : parsed,
          { ...options, session: state, ask });
      } finally { busy = false; }
      rl.setPrompt(state.spaceId ? `clutter[${clean(state.name)}]> ` : 'clutter> '); rl.prompt();
    }
  } finally { rl.close(); }
}
