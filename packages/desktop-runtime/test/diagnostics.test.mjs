import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createDiagnostics, parseClientDiagnostic } from '../src/host/diagnostics.mjs';
import { commandIdentity, reportCommandFailure } from '@clutter/core';

test('diagnostics bounds and rotates private records without command content or credentials', t => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-diagnostics-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const log = createDiagnostics(directory, { maxBytes: 4096, now: () => 'fixed' });
  const input = { method: 'page.delete', pageId: 'note', operationId: 'operation',
    payload: 'PRIVATE_BODY', title: 'PRIVATE_TITLE', token: 'PRIVATE_TOKEN', spaceId: '/private/path' };
  const error = Object.assign(Error('SQLITE_CONSTRAINT title="PRIVATE_TITLE" token=PRIVATE_TOKEN https://private.example/secret'), { code: 'ERR_SQLITE_ERROR', errcode: 1811, errstr: 'constraint failed' });
  for (let i = 0; i < 20; i++) log('core.failure', { ...input, ...commandIdentity(input) }, error);
  const file = join(directory, 'diagnostics.jsonl');
  const data = readFileSync(file, 'utf8') + readFileSync(file + '.1', 'utf8');
  assert.ok(!/PRIVATE_BODY|PRIVATE_TITLE|PRIVATE_TOKEN|private.example/.test(data));
  const records = data.trim().split('\n').map(JSON.parse);
  assert.ok(records.every(record => record.error.sqliteCode === 1811 && record.method === 'page.delete'));
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(statSync(file).size <= 4096 && statSync(file + '.1').size <= 4096);
  assert.ok(records.every(record => Buffer.byteLength(JSON.stringify(record)) < 4096));
  assert.deepEqual(commandIdentity(input), { method: 'page.delete', pageId: 'note', operationId: 'operation' });
  assert.doesNotThrow(() => reportCommandFailure(() => { throw Error('reporter failed'); }, input, error));
});

test('diagnostics refuses unsafe files and client content, reporting remains best effort', t => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-diagnostics-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const target = join(directory, 'target'); writeFileSync(target, 'unchanged');
  symlinkSync(target, join(directory, 'diagnostics.jsonl'));
  assert.doesNotThrow(() => createDiagnostics(directory)('test', {}, Error('failure')));
  assert.equal(readFileSync(target, 'utf8'), 'unchanged');
  assert.deepEqual(parseClientDiagnostic({ stage: 'window.flush', windowId: 'window', code: 'SAVE_REQUIRED' }),
    { stage: 'window.flush', windowId: 'window', code: 'SAVE_REQUIRED' });
  assert.throws(() => parseClientDiagnostic({ stage: 'window.flush', windowId: 'window', payload: 'private' }), /INVALID_DIAGNOSTIC/);
});
