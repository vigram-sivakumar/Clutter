import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CoreClient, ProfileSpaces, nextRecurrence } from '@clutter/core';
import { SqliteProfile } from '../src/sqlite-store.ts';

const date = date => ({ type: 'date', date });
const time = (at, timeZone = 'Asia/Kolkata') => ({ type: 'time', at, timeZone });
const monthly = { frequency: 'monthly', interval: 1, invalidDate: 'previous' };
const input = (anchor = '2027-01-31', after = anchor, rule = monthly) => ({ anchor: date(anchor), after, rule });
const plain = value => JSON.parse(JSON.stringify(value));
const ok = reply => { assert.equal(reply.ok, true, JSON.stringify(reply)); return reply.value; };

test('shared recurrence retains monthly anchors through short months, leap years and skipped periods', () => {
  for (const [anchor, after, expected] of [
    ['2027-01-31', '2027-01-31', '2027-02-28'], ['2027-01-31', '2027-02-28', '2027-03-31'],
    ['2028-01-31', '2028-01-31', '2028-02-29'], ['2027-01-12', '2027-03-15', '2027-04-12'],
    ['2027-01-12', '2027-02-12', '2027-03-12'], ['2027-01-31', '2027-01-01', '2027-01-31'],
  ]) assert.deepEqual(plain(nextRecurrence(input(anchor, after))), date(expected));
  assert.deepEqual(plain(nextRecurrence(input('2027-01-31', '2027-01-31', { ...monthly, interval: 3 }))), date('2027-04-30'));
  assert.deepEqual(plain(nextRecurrence(input('2027-01-31', '2027-04-30', { ...monthly, interval: 3 }))), date('2027-07-31'));
  assert.deepEqual(plain(nextRecurrence(input('2027-08-31', '2027-08-31', { ...monthly, interval: 6 }))), date('2028-02-29'));
});

test('frequency, interval and weekdays cover presets without separate scheduling algorithms', () => {
  const cases = [
    [{ frequency: 'daily', interval: 1 }, '2027-01-02'],
    [{ frequency: 'weekly', interval: 1 }, '2027-01-08'],
    [{ frequency: 'weekly', interval: 2 }, '2027-01-15'],
    [{ frequency: 'weekly', interval: 1, weekdays: ['MO', 'TU', 'WE', 'TH', 'FR'] }, '2027-01-04'],
    [{ frequency: 'weekly', interval: 1, weekdays: ['SA', 'SU'] }, '2027-01-02'],
    [{ frequency: 'yearly', interval: 1 }, '2028-01-01'],
  ];
  for (const [rule, expected] of cases) assert.deepEqual(plain(nextRecurrence(input('2027-01-01', '2027-01-01', rule))), date(expected));
  assert.deepEqual(plain(nextRecurrence({ anchor: time('2027-01-01T03:30:00.123Z'), after: '2027-01-01T03:30:00.123Z', rule: { frequency: 'hourly', interval: 2 } })), time('2027-01-01T05:30:00.123Z'));
});

test('generic ends count scheduled matches and until is inclusive; calendar policy is explicit', () => {
  assert.equal(nextRecurrence(input('2027-01-31', '2027-02-28', { ...monthly, end: { type: 'count', count: 2 } })), null);
  assert.deepEqual(plain(nextRecurrence(input('2027-01-31', '2027-01-31', { ...monthly, end: { type: 'until', value: date('2027-02-28') } }))), date('2027-02-28'));
  assert.equal(nextRecurrence(input('2027-01-31', '2027-02-28', { ...monthly, end: { type: 'until', value: date('2027-02-28') } })), null);
  assert.deepEqual(plain(nextRecurrence(input('2027-01-31', '2027-01-31', { ...monthly, invalidDate: 'omit' }))), date('2027-03-31'));
  for (const [invalidDate, expected] of [['previous', '2029-02-28'], ['omit', '2032-02-29']])
    assert.deepEqual(plain(nextRecurrence(input('2028-02-29', '2028-02-29', { frequency: 'yearly', interval: 1, invalidDate }))), date(expected));
});

test('timed recurrence uses the original zone, preserves milliseconds and delegates DST to the library', () => {
  const request = { anchor: time('2027-03-27T08:00:00.123Z', 'Europe/London'), after: '2027-03-27T08:00:00.123Z', rule: { frequency: 'daily', interval: 1 } };
  assert.deepEqual(plain(nextRecurrence(request)), time('2027-03-28T07:00:00.123Z', 'Europe/London'));
  assert.deepEqual(plain(nextRecurrence({ ...request, anchor: time('2027-10-30T07:00:00.123Z', 'Europe/London'), after: '2027-10-30T07:00:00.123Z' })), time('2027-10-31T08:00:00.123Z', 'Europe/London'));
  // Library skips a nonexistent 01:30 London occurrence in the spring gap.
  assert.deepEqual(plain(nextRecurrence({ ...request, anchor: time('2027-03-27T01:30:00.000Z', 'Europe/London'), after: '2027-03-27T01:30:00.000Z' })), time('2027-03-29T00:30:00.000Z', 'Europe/London'));
  assert.deepEqual(plain(nextRecurrence({ anchor: time('2027-01-12T03:30:00.000Z'), after: '2027-03-15T00:00:00.000Z', rule: monthly })), time('2027-04-12T03:30:00.000Z'));
});

test('recurrence refuses invalid rules and mixed date kinds without a fallback', () => {
  for (const request of [
    input('2027-02-30'), { ...input(), after: '2027-02-30' },
    input(undefined, undefined, { ...monthly, interval: 0 }), input(undefined, undefined, { ...monthly, interval: 10001 }),
    input(undefined, undefined, { frequency: 'hourly', interval: 1 }),
    input(undefined, undefined, { frequency: 'weekly', interval: 1, weekdays: [] }),
    input(undefined, undefined, { frequency: 'weekly', interval: 1, weekdays: ['MO', 'MO'] }),
    input(undefined, undefined, { frequency: 'daily', interval: 1, weekdays: ['MO'] }),
    input(undefined, undefined, { ...monthly, end: { type: 'count', count: 0 } }),
    input(undefined, undefined, { ...monthly, end: { type: 'until', value: date('2026-01-01') } }),
    input(undefined, undefined, { ...monthly, end: { type: 'until', value: time('2027-02-01T00:00:00.000Z') } }),
    { ...input(), after: '2027-01-31T00:00:00.000Z' },
    { anchor: time('2027-01-01T03:30:00.000Z'), after: '2027-01-01', rule: monthly },
    { anchor: time('2027-01-01T03:30:00.000Z', 'Wrong/Zone'), after: '2027-01-01T03:30:00.000Z', rule: monthly },
  ]) assert.throws(() => nextRecurrence(request), { code: 'INVALID_REQUEST' });
});

test('recurrence query shares Core admission and reply validation without writing a profile', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'clutter-recurrence-'));
  const profile = SqliteProfile.create(join(directory, 'profile'));
  t.after(() => { profile.close(); rmSync(directory, { recursive: true, force: true }); });
  const owner = new ProfileSpaces(profile, () => { throw Error('Unexpected clock'); });
  const request = { apiVersion: 1, method: 'recurrence.next', ...input() };
  const client = new CoreClient(c => owner.execute(c, { scopes: ['read'] }));
  assert.deepEqual(plain(ok(await client.execute(request))), { next: date('2027-02-28') });
  assert.deepEqual(plain(ok(await client.execute(request))), { next: date('2027-02-28') });
  assert.deepEqual(profile.listSpaces(), []);
  assert.equal((await owner.execute(request, { scopes: [] })).error.code, 'FORBIDDEN');
  for (const next of [date('2027-02-30'), date('2027-01-31'), time('2027-02-28T00:00:00.000Z'), undefined]) {
    const forged = new CoreClient(async () => ({ ok: true, value: { next } }));
    assert.equal((await forged.execute(request)).error.code, 'TRANSPORT_UNAVAILABLE');
  }
  assert.deepEqual(ok(await new CoreClient(async () => ({ ok: true, value: { next: null } })).execute(request)), { next: null });
});

test('built browser Core delivers the shared recurrence library without platform modules', async () => {
  const bundled = await build({ entryPoints: ['packages/core/src/index.ts'], bundle: true, write: false,
    platform: 'browser', format: 'iife', globalName: 'ClutterCore', target: 'safari17', metafile: true });
  assert.ok(Object.keys(bundled.metafile.inputs).some(path => path.includes('rrule-temporal')));
  for (const module of Object.values(bundled.metafile.inputs))
    for (const dependency of module.imports) assert.doesNotMatch(dependency.path, /^node:/);
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  try {
    dom.window.eval(bundled.outputFiles[0].text + ';globalThis.core = ClutterCore;');
    assert.deepEqual(plain(dom.window.core.nextRecurrence(input('2027-01-31', '2027-02-28'))), date('2027-03-31'));
  } finally { dom.window.close(); }
});
