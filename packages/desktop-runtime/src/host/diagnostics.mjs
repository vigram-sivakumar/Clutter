import { closeSync, constants, fchmodSync, fstatSync, lstatSync, openSync, renameSync, writeSync } from 'node:fs';
import { join } from 'node:path';

const fields = new Set(['event', 'requestId', 'method', 'spaceId', 'pageId', 'folderId', 'operationId',
  'windowId', 'settlementId', 'stage', 'code', 'bundleId', 'safe', 'ok']);
const identifier = /^[a-zA-Z0-9_.:-]{1,128}$/;
function redacted(value, limit = 768) {
  return String(value).slice(0, 4096)
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(?:https?|file|ipc):\/\/[^\s)]+/gi, '[url]')
    .replace(/(?:\/[\w.@~%+-]+){2,}(?::\d+(?::\d+)?)?/g, '[path]')
    .replace(/\b(payload|content|title|description|token|secret)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1=[redacted]')
    .replace(/[A-Za-z0-9+/=]{128,}/g, '[data]').slice(0, limit);
}
function failure(error, depth = 0) {
  if (!error || depth > 1) return undefined;
  return Object.fromEntries([
    ['name', redacted(error.name ?? 'Error', 80)],
    ['code', error.code && redacted(error.code, 80)],
    ['message', redacted(error.message ?? error)],
    ['sqliteCode', error.errcode], ['sqliteMessage', error.errstr && redacted(error.errstr)],
    ['stack', error.stack && redacted(error.stack, 1200)],
    ['cause', error.cause && failure(error.cause, depth + 1)],
  ].filter(([, value]) => value !== undefined));
}

/** Bounded private, local diagnostics. Never log requests or document content. */
export function createDiagnostics(directory, { maxBytes = 2 * 1024 * 1024, now = () => new Date().toISOString() } = {}) {
  const path = join(directory, 'diagnostics.jsonl');
  let warned = false;
  const check = file => {
    try {
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw Error('UNSAFE_DIAGNOSTICS_FILE');
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  };
  return (event, details = {}, error) => {
    let fd;
    try {
      const record = { at: now(), event };
      for (const [key, value] of Object.entries(details))
        if (fields.has(key) && (typeof value === 'boolean' || typeof value === 'string' && identifier.test(value))) record[key] = value;
      if (error !== undefined) record.error = failure(error);
      let line = JSON.stringify(record);
      if (Buffer.byteLength(line) > 4095) line = JSON.stringify({ ...record, error: { name: record.error?.name, code: record.error?.code, message: record.error?.message } });
      check(path);
      fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW, 0o600);
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1) throw Error('UNSAFE_DIAGNOSTICS_FILE');
      fchmodSync(fd, 0o600);
      if (stat.size + Buffer.byteLength(line) + 1 > maxBytes) {
        closeSync(fd); fd = undefined;
        check(path + '.1'); renameSync(path, path + '.1');
        fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      }
      writeSync(fd, line + '\n');
    } catch {
      if (!warned) { warned = true; process.stderr.write('DIAGNOSTICS_UNAVAILABLE\n'); }
    } finally { if (fd !== undefined) try { closeSync(fd); } catch {} }
  };
}

export function parseClientDiagnostic(value) {
  const allowed = new Set(['method', 'spaceId', 'pageId', 'operationId', 'windowId', 'settlementId', 'stage', 'code']);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.entries(value).some(([key, item]) => !allowed.has(key) || typeof item !== 'string' || !identifier.test(item)) ||
      !value.stage || !value.windowId) throw Error('INVALID_DIAGNOSTIC');
  return value;
}
