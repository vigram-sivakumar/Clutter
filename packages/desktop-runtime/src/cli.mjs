// Presentation and argument translation only. Core owns validation and writes.
import { Command } from 'commander';
import shellQuote from 'shell-quote';
import { createInterface } from 'node:readline/promises';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, extname, resolve, basename } from 'node:path';
import { homedir } from 'node:os';
import { stripVTControlCharacters } from 'node:util';
import { MAX_ASSET_BYTES } from '../../core/src/contracts.ts';
import { readAccess, setAccess } from './host/session.mjs';

const clean = value => stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f]/g, ' ');
const failure = (code, message) => Object.assign(new Error(message), { code });
const shellPath = value => shellQuote.quote([value]);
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
function avatar(options) {
  const values = ['emoji', 'imageUrl', 'file', 'clear'].filter(key => options[key]);
  if (values.length > 1) throw failure('INVALID_ARGUMENT', 'Choose one avatar source.');
  if (options.clear) return null;
  if (options.emoji) return { type: 'emoji', emoji: options.emoji };
  if (options.imageUrl) return { type: 'image', src: options.imageUrl };
  if (options.file) {
    const mime = mimeTypes[extname(options.file).toLowerCase()];
    if (!mime) throw failure('INVALID_ARGUMENT', 'Use an image file with a recognized extension.');
    if (statSync(options.file).size > MAX_ASSET_BYTES) throw failure('FRAME_LIMIT', 'Image files must be 20 MiB or smaller.');
    return { type: 'image', mime, payload: readFileSync(options.file).toString('base64') };
  }
  return undefined;
}
const messages = {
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
    } else if (value.pages) {
      write(value.pages.length ? 'PAGE ID\tKIND\tTITLE' : 'No pages in this Space.');
      for (const page of value.pages) write([page.pageId, page.kind, page.title || 'Untitled'].map(clean).join('\t'));
      if (value.next) write('Next page token ' + clean(value.next));
    } else if (value.deleted) write('Space deleted.');
    else if (value.displayName) write([value.displayName, value.spaceId, value.createdAt ?? 'Unknown'].map(clean).join('\t'));
    else write(JSON.stringify(value, null, 2));
  };
  let client;
  const execute = async command => {
    client ??= await connect();
    const reply = await client.execute(command);
    if (!reply.ok) throw Object.assign(failure(reply.error.code, messages[reply.error.code] ?? reply.error.code),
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
  const pages = program.command('pages').description('Read saved pages in an explicit Space');
  action(pages.command('list').option('--space <id>', 'Space ID or unique name')
    .option('--limit <number>', 'Maximum number of pages', Number).option('--after <id>', 'Pagination token'), async (_, options) => {
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'page.list', spaceId: space.spaceId,
      ...(options.limit !== undefined ? { limit: options.limit } : {}), ...(options.after ? { afterId: options.after } : {}) }));
  });
  action(pages.command('read <page>').option('--space <id>', 'Space ID or unique name'), async ([pageId], options) => {
    const space = await target(options.space, options);
    result(await execute({ apiVersion: 1, method: 'page.read', spaceId: space.spaceId, pageId }));
  });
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
  const completions = ['spaces list', 'spaces create', 'spaces rename', 'spaces delete', 'spaces avatar', 'spaces use', 'pages list', 'pages read', 'access status', 'help', 'exit'];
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
