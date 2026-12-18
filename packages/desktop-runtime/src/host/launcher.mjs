// UI bootstrap, CLI and MCP attach to the same headless Core. No UI-to-CLI writes.
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CoreClient } from '@clutter/core';
import { runCli, runMcp } from '@clutter/desktop-runtime/stdio';
import { readSession, profileConnection, readAccess } from './session.mjs';
import { runHumanCli, runInteractiveCli } from '../cli.mjs';
export async function ensureOwner(resources, directory, { developmentUrl } = {}) {
  const m = readSession(directory, resources),
    url = `http://127.0.0.1:${m.port}`;
  const status = async () => {
    let r;
    try {
      r = await fetch(url + '/status', {
        headers: { authorization: 'Bearer ' + m.tokens.ui },
        signal: AbortSignal.timeout(500),
      });
    } catch {
      return null;
    }
    if (r.status === 503) return null;
    if (!r.ok) throw Error('OWNER_UNAVAILABLE_NO_FALLBACK');
    const s = await r.json();
    if (!(m.profileDir ? s.sessionId === m.id : s.spaceId === m.spaceId) ||
        s.ready !== true || s.runtimeBundled !== true) throw Error('OWNER_UNAVAILABLE_NO_FALLBACK');
    if (s.bundleId === m.bundleId) return s;
    if (m.format !== 'clutter-profile-connection-v1') throw Error('OWNER_BUNDLE_MISMATCH');
    // An app update may replace an idle background owner. Never stop live views.
    const stopped = await fetch(url + '/control', {
      method: 'POST', headers: { authorization: 'Bearer ' + m.tokens.admin, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'stop-if-idle' }), signal: AbortSignal.timeout(2000),
    });
    if (!stopped.ok) throw Error('Close the Clutter windows using the previous build, then retry.');
    for (let attempt = 0; attempt < 60; attempt++) {
      try { await fetch(url + '/status', { signal: AbortSignal.timeout(200) }); }
      catch { return null; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('OWNER_STILL_STOPPING');
  };
  let s = await status();
  if (s) return { ...s, url };
  const fd = openSync(join(directory, 'owner-error.txt'), 'a', 0o600);
  const child = spawn(
    join(resources, 'runtime/node'),
    [join(resources, 'owner.mjs'), resources, directory],
    {
      detached: true,
      stdio: ['ignore', 'ignore', fd],
      env: { ...process.env, CLUTTER_DEVELOPMENT_URL: developmentUrl ?? '' },
    }
  );
  closeSync(fd);
  child.on('error', () => {});
  child.unref();
  for (let i = 0; i < 120; i++) {
    s = await status();
    if (s) return { ...s, url };
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error('OWNER_UNAVAILABLE_NO_FALLBACK');
}
export async function main(resources, args) {
  const i = args.indexOf('--session');
  if (i >= 0 && !args[i + 1]) throw Error('SESSION_REQUIRED');
  let directory = i >= 0 ? args[i + 1] : null;
  if (i >= 0) args = [...args.slice(0, i), ...args.slice(i + 2)];
  const connection = async () => directory ??= await profileConnection(resources);
  let client;
  const connect = async () => {
    if (client) return client;
    await connection();
    const m = readSession(directory, resources), d = await ensureOwner(resources, directory);
    const token = m.format === 'clutter-profile-connection-v1' ? readAccess(directory).token : m.tokens.automation;
    if (!token) throw Object.assign(Error('CLI/MCP access is disabled. Run clutter access enable to reconnect.'), { code: 'ACCESS_REVOKED' });
    client = new CoreClient(async c => {
      let r;
      try {
        r = await fetch(d.url + '/api', {
          method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
          body: JSON.stringify(c), signal: AbortSignal.timeout(10000),
        });
      } catch { throw Error('RPC_UNAVAILABLE'); }
      if (r.status === 403) return { ok: false, error: { code: 'ACCESS_REVOKED' } };
      if (!r.ok) throw Error('RPC_FAILED');
      return r.json();
    });
    return client;
  };
  const options = { connect, connection, resources };
  if (['mcp', '--mcp'].includes(args[0]) && args.length === 2 && ['--help', '-h'].includes(args[1]))
    return runHumanCli(['mcp', '--help'], options);
  if (!['--ensure', '--control', '--mcp', 'mcp', '--help-json', '--raw'].includes(args[0]) &&
      (args.length || (process.stdin.isTTY && process.stdout.isTTY))) {
    if (!args.length) return runInteractiveCli(options);
    const result = await runHumanCli(args, options);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  // Development administration remains private and explicitly session-scoped.
  if (['--ensure', '--control'].includes(args[0]) && i < 0) throw Error('SESSION_REQUIRED');
  if (args[0] === '--help-json') {
    // Catalogue help is available offline.
    return runCli(null, args);
  }
  if (['--mcp', 'mcp'].includes(args[0])) {
    if (args.length !== 1) throw Error('INVALID_MCP_ARGUMENT');
    // Initialize and list tools offline. Connect only when a tool is called.
    return runMcp({ execute: async c => (await connect()).execute(c) });
  }
  await connection();
  const m = readSession(directory, resources), d = await ensureOwner(resources, directory);
  if (args[0] === '--ensure') {
    console.log(JSON.stringify({ ok: true, ...d }));
    return;
  }
  if (args[0] === '--control') {
    const c =
      args[1] === 'stop'
        ? { action: 'stop' }
        : { action: 'flags', flags: JSON.parse(args[1]) };
    const r = await fetch(d.url + '/control', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + m.tokens.admin,
        'content-type': 'application/json',
      },
      body: JSON.stringify(c),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error('CONTROL_FAILED');
    console.log(JSON.stringify(await r.json()));
    return;
  }
  await runCli(await connect(), args[0] === '--raw' ? args.slice(1) : args);
}
// The pinned Node runtime identifies direct execution independently of path
// aliases (/var vs /private/var on macOS). Importing helpers remains inert.
if (import.meta.main && basename(fileURLToPath(import.meta.url)) === 'launcher.mjs')
  main(dirname(fileURLToPath(import.meta.url)), process.argv.slice(2)).catch(
    error => {
      process.stderr.write((error.message || 'CLUTTER_LAUNCH_FAILED') + '\n');
      process.exitCode = 1;
    }
  );
