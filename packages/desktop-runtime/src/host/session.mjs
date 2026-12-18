// Private installed/development connection discovery. No document authority.
import {
  constants as C,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  fstatSync,
  realpathSync,
  lstatSync,
  renameSync,
  fsyncSync,
  linkSync,
  unlinkSync,
} from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { SqliteStore } from '@clutter/desktop-runtime/sqlite';
import { syncDirectory } from '../media-files.mjs';
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const PROFILE_IDENTIFIER = 'com.clutter.structured.desktop.dev';
export function profileRoot(env = process.env, platform = process.platform, home = homedir()) {
  // Explicit override supports isolated profiles and portable integration tests.
  if (env.CLUTTER_PROFILE_ROOT) return resolve(env.CLUTTER_PROFILE_ROOT);
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', PROFILE_IDENTIFIER);
  if (platform === 'win32') return join(env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), PROFILE_IDENTIFIER);
  return join(env.XDG_DATA_HOME ?? join(home, '.local', 'share'), PROFILE_IDENTIFIER);
}
function privateDirectory(directory) {
  const stat = lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(directory) !== directory ||
      (process.platform !== 'win32' && ((stat.mode & 0o077) || stat.uid !== process.getuid())))
    throw Error('PRIVATE_DIRECTORY_REQUIRED');
}
function createPrivateOnce(path, value) {
  const temp = path + '.' + randomUUID() + '.part';
  privateJSON(temp, value);
  try {
    try { linkSync(temp, path); syncDirectory(dirname(path)); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  } finally { unlinkSync(temp); }
  return readJSON(path);
}
/** Stable per-profile connection. The kernel listener elects the sole owner. */
export async function profileConnection(resources, root = profileRoot()) {
  verifyBundle(resources);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  privateDirectory(root);
  const directory = join(root, 'connection');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  privateDirectory(directory);
  mkdirSync(join(directory, 'pending'), { recursive: true, mode: 0o700 });
  const probe = createServer();
  await new Promise((ok, no) => { probe.once('error', no); probe.listen({ host: '127.0.0.1', port: 0, exclusive: true }, ok); });
  const port = probe.address().port;
  await new Promise(ok => probe.close(ok));
  createPrivateOnce(join(directory, 'session.json'), {
    format: 'clutter-profile-connection-v1', id: randomUUID(), directory,
    profileDir: join(root, 'profile'), spaceId: null, port,
    tokens: { ui: randomUUID(), automation: randomUUID(), admin: randomUUID() },
  });
  createPrivateOnce(join(directory, 'access.json'), {
    token: randomUUID(), scopes: ['read', 'write'],
  });
  readSession(directory, resources);
  return directory;
}
export function readAccess(directory) {
  const access = readJSON(join(directory, 'access.json'));
  if (!access || Object.keys(access).sort().join() !== 'scopes,token' ||
      (access.token !== null && !/^[a-f0-9-]{36}$/.test(access.token)) ||
      !Array.isArray(access.scopes) || !access.scopes.length ||
      access.scopes.some(scope => !['read', 'write'].includes(scope)) || !access.scopes.includes('read'))
    throw Error('INVALID_INTEGRATION_ACCESS');
  return access;
}
export function setAccess(directory, { enabled, readOnly = false }) {
  privateDirectory(directory);
  privateJSON(join(directory, 'access.json'), {
    token: enabled ? randomUUID() : null,
    scopes: readOnly ? ['read'] : ['read', 'write'],
  });
}
export function privateJSON(path, value) {
  const temp = path + '.' + randomUUID() + '.part';
  const fd = openSync(
    temp,
    C.O_WRONLY | C.O_CREAT | C.O_EXCL | C.O_NOFOLLOW,
    0o600
  );
  try {
    writeFileSync(fd, JSON.stringify(value) + '\n');
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temp, path);
  syncDirectory(dirname(path));
}
export function readJSON(path) {
  const fd = openSync(path, C.O_RDONLY | C.O_NOFOLLOW);
  try {
    const s = fstatSync(fd);
    if (
      !s.isFile() ||
      s.size > 1048576 ||
      (process.platform !== 'win32' &&
        ((s.mode & 0o077) !== 0 || s.uid !== process.getuid()))
    )
      throw Error('PRIVATE_FILE_REQUIRED');
    return JSON.parse(readFileSync(fd, 'utf8'));
  } finally {
    closeSync(fd);
  }
}
export function verifyBundle(resources) {
  const m = readJSON(join(resources, 'bundle.json'));
  if (
    m.format !== 'clutter-structured-desktop53' ||
    !m.files ||
    !Object.keys(m.files).length
  )
    throw Error('WRONG_BUNDLE');
  for (const [name, digest] of Object.entries(m.files)) {
    if (
      name.startsWith('/') ||
      name.includes('\\') ||
      name.split('/').includes('..') ||
      !/^([a-f0-9]{64})$/.test(digest) ||
      hash(readFileSync(join(resources, name))) !== digest
    )
      throw Error('BUNDLE_INTEGRITY');
  }
  return hash(JSON.stringify(m));
}
export async function createSession(resources, { profileDir } = {}) {
  const bundleId = verifyBundle(resources),
    directory = mkdtempSync(
      join(realpathSync(tmpdir()), 'clutter-structured53-')
    );
  // A stable per-session port is the kernel-exclusive owner reservation. It is NOT
  // an authentication credential or PID/timeout lock; collision fails closed.
  const probe = createServer();
  await new Promise((ok, no) => {
    probe.once('error', no);
    probe.listen({ host: '127.0.0.1', port: 0, exclusive: true }, ok);
  });
  const port = probe.address().port;
  await new Promise((ok) => probe.close(ok));
  const vault = profileDir ? null : SqliteStore.createDisposable();
  const m = {
    format: 'clutter-structured-session53',
    id: basename(directory),
    directory,
    bundleId,
    ...(vault
      ? { vaultDir: vault.directory, spaceId: vault.spaceId }
      : { profileDir, spaceId: null }),
    port,
    tokens: { ui: randomUUID(), automation: randomUUID(), admin: randomUUID() },
  };
  vault?.close();
  mkdirSync(join(directory, 'pending'), { mode: 0o700 });
  privateJSON(join(directory, 'session.json'), m);
  return directory;
}
export function readSession(directory, resources) {
  // Installed connections live beside the one profile, independently of tmpdir.
  if (basename(directory) === 'connection') {
    privateDirectory(dirname(directory));
    privateDirectory(directory);
    const m = readJSON(join(directory, 'session.json'));
    if (m.format !== 'clutter-profile-connection-v1' || m.directory !== directory ||
        m.profileDir !== join(dirname(directory), 'profile') || m.spaceId !== null ||
        !/^[a-f0-9-]{36}$/.test(m.id) || !Number.isInteger(m.port) || m.port < 1024 || m.port > 65535 ||
        !m.tokens || Object.keys(m.tokens).sort().join() !== 'admin,automation,ui' ||
        Object.values(m.tokens).some(t => typeof t !== 'string' || !/^[a-f0-9-]{36}$/.test(t)))
      throw Error('INVALID_PROFILE_CONNECTION');
    privateDirectory(join(directory, 'pending'));
    return { ...m, bundleId: verifyBundle(resources) };
  }
  if (
    realpathSync(directory) !== directory ||
    dirname(directory) !== realpathSync(tmpdir()) ||
    !/^clutter-structured53-[a-zA-Z0-9]+$/.test(basename(directory))
  )
    throw Error('WRONG_DISPOSABLE_SESSION');
  const st = lstatSync(directory);
  if (
    !st.isDirectory() ||
    st.isSymbolicLink() ||
    (process.platform !== 'win32' &&
      ((st.mode & 0o077) !== 0 || st.uid !== process.getuid()))
  )
    throw Error('PRIVATE_SESSION_REQUIRED');
  const m = readJSON(join(directory, 'session.json'));
  if (
    m.format !== 'clutter-structured-session53' ||
    m.id !== basename(directory) ||
    m.directory !== directory ||
    m.bundleId !== verifyBundle(resources) ||
    !Number.isInteger(m.port) ||
    m.port < 1024 ||
    m.port > 65535 ||
    !m.tokens ||
    Object.keys(m.tokens).sort().join() !== 'admin,automation,ui' ||
    Object.values(m.tokens).some(
      (t) => typeof t !== 'string' || !/^[a-f0-9-]{36}$/.test(t)
    )
  )
    throw Error('INVALID_DISPOSABLE_SESSION');
  const pending = lstatSync(join(directory, 'pending'));
  if (!pending.isDirectory() || pending.isSymbolicLink())
    throw Error('UNSAFE_PENDING_DIRECTORY');
  if (m.spaceId === null) {
    if (typeof m.profileDir !== 'string' || m.vaultDir !== undefined)
      throw Error('INVALID_PROFILE_SESSION');
    const parent = dirname(m.profileDir);
    if (realpathSync(parent) !== parent || join(parent, basename(m.profileDir)) !== m.profileDir)
      throw Error('INVALID_PROFILE_SESSION');
  } else if (
    m.profileDir !== undefined || typeof m.vaultDir !== 'string' ||
    typeof m.spaceId !== 'string' || !/^[a-f0-9-]{36}$/.test(m.spaceId)
  ) {
    throw Error('INVALID_DISPOSABLE_SESSION');
  }
  return m;
}
