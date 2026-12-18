import { hash } from './media-formats.mjs';
import { directories, publish, readObject, syncDirectory } from './media-files.mjs';
import type { AssetFileHost } from './media-files.mjs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  openSync,
  closeSync,
  realpathSync,
  writeFileSync,
  lstatSync,
  readFileSync,
  chmodSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import {
  Fault,
  stable,
  parseCommand,
  parseAssetLinks,
  parseAssetMeta,
} from '../../core/src/contracts.ts';
import type {
  Mutation,
  Receipt,
  AssetLinks,
  AssetMeta,
  AssetLink,
  Space,
} from '../../core/src/contracts.ts';
import type {
  Root,
  ProfileSpaceStore,
  Stored,
  SpaceStore,
  RootChange,
  CommitOptions,
  RecoveryRoot,
} from '../../core/src/ports.ts';
import { atomic, CommitUnknown } from './sql-transaction.ts';
import { profileSchema, profileSpaceSchema, schemaVersion } from './sqlite-schema.ts';
const digest = hash;
const markerName = 'I1-DISPOSABLE.json';
const disposableFormat = 'CLUTTER-I1-DISPOSABLE-25';
const profileFormat = 'CLUTTER-PROFILE';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
type Hooks = {
  assetPhase?: (name: string, command: Mutation) => Promise<void> | void;
  beforeCommit?: (command: Mutation) => void;
  afterCommit?: (command: Mutation) => void;
};
type Row = {
  page_id: string;
  kind: 'note' | 'task';
  root_hash: string;
  payload: Uint8Array;
  sequence: number;
};

function regularFile(path: string): void {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
    throw new Fault('UNSAFE_STORE_FILE');
}

function disposableId(directory: string): string {
  const canonical = realpathSync(directory);
  if (
    canonical !== directory ||
    dirname(canonical) !== realpathSync(tmpdir()) ||
    !/^clutter-i1-[A-Za-z0-9]+$/.test(basename(canonical)) ||
    lstatSync(directory).isSymbolicLink()
  )
    throw new Fault('NOT_DISPOSABLE');
  const path = join(directory, markerName);
  regularFile(path);
  const marker = JSON.parse(readFileSync(path, 'utf8'));
  if (
    !marker || Object.keys(marker).sort().join() !== 'format,spaceId' ||
    marker.format !== disposableFormat || !uuid.test(marker.spaceId)
  )
    throw new Fault('NOT_DISPOSABLE');
  return marker.spaceId;
}

/** The desktop runtime opens one profile. All Space stores share its connection. */
export class SqliteProfile implements ProfileSpaceStore {
  readonly directory: string;
  private readonly db: DatabaseSync;
  private readonly hooks: Hooks;
  private readonly spaces = new Map<string, SqliteStore>();
  private closed = false;
  uncertain?: string;
  failed = false;

  private constructor(
    directory: string,
    initialize: boolean,
    hooks: Hooks = {},
    existingDisposableId?: string
  ) {
    if (realpathSync(directory) !== directory || !lstatSync(directory).isDirectory())
      throw new Fault('UNSAFE_STORE_DIRECTORY');
    this.directory = directory;
    this.hooks = hooks;
    const file = join(directory, existingDisposableId ? 'space.sqlite' : 'clutter.sqlite');
    if (initialize) closeSync(openSync(file, 'wx', 0o600));
    regularFile(file);
    for (const suffix of ['-wal', '-shm', '-journal']) {
      try {
        regularFile(file + suffix);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    this.db = new DatabaseSync(file, { open: true });
    try {
      const version = this.db.prepare('PRAGMA user_version').get()?.user_version;
      const upgrade = Boolean(existingDisposableId && !initialize && version === 3);
      if (!initialize && !upgrade && version !== 4 && version !== schemaVersion)
        throw new Fault('UNSUPPORTED_STORE');
      this.db.exec(
        (process.platform === 'darwin'
          ? 'PRAGMA fullfsync=ON; PRAGMA checkpoint_fullfsync=ON; '
          : '') +
          'PRAGMA busy_timeout=0; PRAGMA locking_mode=EXCLUSIVE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;'
      );
      if (this.db.prepare('PRAGMA journal_mode=WAL').get()?.journal_mode !== 'wal')
        throw new Fault('UNSUPPORTED_STORE');
      this.db.exec('BEGIN EXCLUSIVE; COMMIT;');
      directories({ dir: directory }, { create: initialize });
      if (initialize) {
        atomic(this.db, () => {
          this.initialize(existingDisposableId ?? randomUUID());
          if (existingDisposableId) this.insertSpace(existingDisposableId, 'Development');
        });
        syncDirectory(directory);
      } else if (upgrade && existingDisposableId) {
        this.upgradeDisposable(existingDisposableId);
        return;
      } else if (version === 4) {
        atomic(this.db, () => {
          this.db.exec(profileSpaceSchema);
          // Preserve the Space v4 would have reopened.
          this.db.exec(`INSERT INTO profile_workspace
            SELECT 1,space_id FROM spaces ORDER BY display_name,space_id LIMIT 1`);
          this.verify(existingDisposableId);
          this.db.exec(`PRAGMA user_version=${schemaVersion}`);
        });
        return;
      }
      this.verify(existingDisposableId);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  static create(directory: string, hooks: Hooks = {}): SqliteProfile {
    // The host supplies the dedicated storage directory under local app data.
    const parent = dirname(directory);
    if (realpathSync(parent) !== parent || join(parent, basename(directory)) !== directory)
      throw new Fault('UNSAFE_STORE_DIRECTORY');
    mkdirSync(directory, { mode: 0o700 });
    syncDirectory(parent);
    return new SqliteProfile(directory, true, hooks);
  }

  static reopen(directory: string, hooks: Hooks = {}): SqliteProfile {
    return new SqliteProfile(directory, false, hooks);
  }

  static openDisposable(directory: string, initialize: boolean, hooks: Hooks): SqliteStore {
    const id = disposableId(directory);
    const profile = new SqliteProfile(directory, initialize, hooks, id);
    return profile.storeFor(id);
  }

  private initialize(profileId: string): void {
    this.db.exec(profileSchema);
    this.db.prepare('INSERT INTO identity VALUES (?,?)').run(profileFormat, profileId);
    this.db.exec(`PRAGMA user_version=${schemaVersion}`);
  }

  private upgradeDisposable(id: string): void {
    atomic(this.db, () => {
      const identity = this.db.prepare('SELECT * FROM identity').all();
      if (
        identity.length !== 1 ||
        identity[0].format !== disposableFormat ||
        identity[0].space_id !== id
      )
        throw new Fault('UNSUPPORTED_STORE');
      // v3 was limited to a single marked development Space.
      const tables = ['identity', 'roots', 'commits', 'revisions', 'asset_objects', 'asset_refs', 'heads', 'protections'];
      for (const table of tables) this.db.exec(`ALTER TABLE ${table} RENAME TO v3_${table}`);
      this.initialize(id);
      this.insertSpace(id, 'Development');
      this.db.exec('INSERT INTO asset_objects SELECT * FROM v3_asset_objects');
      this.db.prepare('INSERT INTO space_assets SELECT ?,hash FROM asset_objects').run(id);
      for (const table of ['roots', 'commits', 'revisions', 'asset_refs', 'heads', 'protections'])
        this.db.prepare(`INSERT INTO ${table} SELECT ?,* FROM v3_${table}`).run(id);
      for (const table of tables.reverse()) this.db.exec(`DROP TABLE v3_${table}`);
      this.verify(id);
    });
  }

  private verify(expectedId?: string): void {
    const identity = this.db.prepare('SELECT * FROM identity').all();
    const id = identity[0]?.profile_id;
    const spaces = this.listSpaces();
    if (
      identity.length !== 1 || identity[0].format !== profileFormat ||
      typeof id !== 'string' || !uuid.test(id) ||
      (expectedId && (id !== expectedId || spaces.length !== 1 || spaces[0].spaceId !== expectedId)) ||
      Boolean(spaces.length) !== Boolean(this.startupSpace())
    )
      throw new Fault('UNSUPPORTED_STORE');
    if (
      this.db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' ||
      this.db.prepare('PRAGMA foreign_key_check').all().length
    )
      throw new Fault('BROKEN_STORE');
    for (const asset of this.db.prepare('SELECT hash,mime,bytes FROM asset_objects').all()) {
      const { hash, ...metadata } = asset;
      if (typeof hash !== 'string') throw new Fault('BROKEN_STORE');
      readObject({ dir: this.directory }, hash, parseAssetMeta(metadata));
    }
    for (const space of spaces) this.storeFor(space.spaceId).verify();
  }

  private insertSpace(spaceId: string, displayName: string): Space {
    this.db.prepare('INSERT INTO spaces VALUES (?,?)').run(spaceId, displayName);
    this.db.prepare(
      'INSERT INTO profile_workspace VALUES (1,?) ON CONFLICT(singleton) DO NOTHING'
    ).run(spaceId);
    return { spaceId, displayName };
  }

  createSpace(name: string, operation?: { id: string; actorId: string }): Space {
    const displayName = name.trim();
    if (!displayName) throw new Fault('INVALID_SPACE_NAME');
    if (this.failed || this.uncertain) throw new Fault('STORE_UNAVAILABLE');
    try {
      return atomic(this.db, () => {
        const prior = operation && this.db.prepare(
          'SELECT space_id,display_name,actor_id FROM space_creations WHERE operation_id=?'
        ).get(operation.id);
        if (prior) {
          if (prior.actor_id !== operation?.actorId) throw new Fault('OPERATION_NOT_OWNED');
          if (prior.display_name !== displayName) throw new Fault('OPERATION_ID_REUSED');
          return { spaceId: String(prior.space_id), displayName };
        }
        const created = this.insertSpace(randomUUID(), displayName);
        if (operation) this.db.prepare('INSERT INTO space_creations VALUES (?,?,?,?)')
          .run(operation.id, created.spaceId, displayName, operation.actorId);
        return created;
      });
    } catch (error) {
      if (error instanceof CommitUnknown) {
        this.failed = true;
        throw new Fault('OUTCOME_UNKNOWN');
      }
      throw error;
    }
  }

  listSpaces(): Space[] {
    return this.db.prepare(
      'SELECT space_id AS spaceId,display_name AS displayName FROM spaces ORDER BY display_name,space_id'
    ).all().map(({ spaceId, displayName }) => ({
      spaceId: String(spaceId),
      displayName: String(displayName),
    }));
  }

  startupSpace(): Space | undefined {
    const row = this.db.prepare(`SELECT s.space_id,s.display_name FROM profile_workspace w
      JOIN spaces s ON s.space_id=w.space_id WHERE w.singleton=1`).get();
    return row && { spaceId: String(row.space_id), displayName: String(row.display_name) };
  }

  space(spaceId: string): SpaceStore {
    return this.storeFor(spaceId);
  }

  private storeFor(spaceId: string): SqliteStore {
    const open = this.spaces.get(spaceId);
    if (open) return open;
    if (!this.db.prepare('SELECT 1 FROM spaces WHERE space_id=?').get(spaceId))
      throw new Fault('SPACE_NOT_FOUND');
    const store = new SqliteStore(this, this.db, spaceId, this.hooks);
    this.spaces.set(spaceId, store);
    return store;
  }

  close(): void {
    if (this.closed) return;
    this.db.close();
    this.closed = true;
  }
}

export class SqliteStore implements SpaceStore {
  readonly spaceId: string;
  private readonly owner: SqliteProfile;
  private readonly db: DatabaseSync;
  private readonly hooks: Hooks;
  private readonly fileHost: AssetFileHost;

  constructor(owner: SqliteProfile, db: DatabaseSync, spaceId: string, hooks: Hooks) {
    this.owner = owner;
    this.db = db;
    this.spaceId = spaceId;
    this.hooks = hooks;
    this.fileHost = {
      dir: owner.directory,
      phase: async (name, command) => {
        await hooks.assetPhase?.(name, command as Mutation);
      },
    };
  }

  get directory(): string {
    return this.owner.directory;
  }

  static createDisposable(hooks: Hooks = {}): SqliteStore {
    const directory = mkdtempSync(join(realpathSync(tmpdir()), 'clutter-i1-'));
    chmodSync(directory, 0o700);
    writeFileSync(
      join(directory, markerName),
      JSON.stringify({ format: disposableFormat, spaceId: randomUUID() }),
      { mode: 0o600, flag: 'wx' }
    );
    return SqliteProfile.openDisposable(directory, true, hooks);
  }

  static reopenDisposable(directory: string, hooks: Hooks = {}): SqliteStore {
    return SqliteProfile.openDisposable(directory, false, hooks);
  }

  verify(): void {
    for (const row of this.db
      .prepare('SELECT * FROM roots WHERE space_id=?')
      .all(this.spaceId) as unknown as Row[])
      this.root(row);
    const commits = this.db
      .prepare('SELECT * FROM commits WHERE space_id=? ORDER BY sequence')
      .all(this.spaceId);
    for (const [i, c] of commits.entries()) {
      const r = JSON.parse(c.receipt as string) as Receipt;
      const revisions = this.db
        .prepare(
          'SELECT page_id,root_hash FROM revisions WHERE space_id=? AND sequence=? ORDER BY page_id'
        )
        .all(this.spaceId, c.sequence!);
      const heads = Object.fromEntries(
        revisions.map((v) => [v.page_id, v.root_hash])
      );
      if (
        c.sequence !== i + 1 ||
        r.sequence !== c.sequence ||
        r.operationId !== c.operation_id ||
        (!r.protection && !r.preparedAsset && (!revisions.length || r.head !== heads[r.pageId])) ||
        (r.preparedAsset && (r.protection || revisions.length ||
          !this.findRoot(r.pageId, r.head) || !this.assetMeta(r.preparedAsset))) ||
        stable(r.changedHeads) !== stable(heads)
      )
        throw new Fault('BROKEN_STORE');
      if (r.protection) {
        const p = this.db
          .prepare('SELECT * FROM protections WHERE space_id=? AND sequence=?')
          .get(this.spaceId, c.sequence!);
        if (
          !p ||
          revisions.length ||
          r.head !== p.root_hash ||
          r.pageId !== p.page_id ||
          r.protection.contextId !== p.context_id ||
          r.protection.generation !== p.generation ||
          r.protection.baseHead !== p.base_head ||
          c.actor_id !== p.actor_id ||
          !this.findRoot(r.pageId, p.base_head as string)
        )
          throw new Fault('BROKEN_PROTECTION');
        if (p.pending) {
          const command = parseCommand(JSON.parse(p.pending as string));
          if (
            command.method !== 'editor.apply' ||
            command.spaceId !== this.spaceId ||
            command.pageId !== r.pageId ||
            command.contextId !== p.context_id ||
            command.generation > Number(p.generation)
          )
            throw new Fault('BROKEN_PROTECTION');
        }
      }
    }
    const bad = this.db
      .prepare(
        `SELECT r.page_id FROM revisions r WHERE r.space_id=? GROUP BY r.page_id
        HAVING MAX(r.sequence) != COALESCE((SELECT h.sequence FROM heads h
          WHERE h.space_id=r.space_id AND h.page_id=r.page_id),0)`
      )
      .all(this.spaceId);
    if (bad.length) throw new Fault('BROKEN_STORE');
  }

  private root(row: Row): Root {
    if (
      !['note', 'task'].includes(row.kind) ||
      digest(row.payload) !== row.root_hash
    )
      throw new Fault('BROKEN_ROOT');
    return {
      pageId: row.page_id,
      kind: row.kind,
      head: row.root_hash,
      bytes: new Uint8Array(row.payload),
    };
  }
  list(afterId: string, limit: number): Stored[] {
    if (!Number.isInteger(limit) || limit < 1 || limit > 101)
      throw new Fault('INVALID_REQUEST');
    return (
      this.db
        .prepare(
          `SELECT r.*,h.sequence FROM heads h
      JOIN revisions v ON v.space_id=h.space_id AND v.page_id=h.page_id AND v.sequence=h.sequence
      JOIN roots r ON r.space_id=v.space_id AND r.page_id=v.page_id AND r.root_hash=v.root_hash
      WHERE h.space_id=? AND h.page_id > ? ORDER BY h.page_id LIMIT ?`
        )
        .all(this.spaceId, afterId, limit) as Row[]
    ).map((row) => ({ ...this.root(row), sequence: row.sequence }));
  }
  load(pageId: string, atSequence?: number): Stored | undefined {
    const row = this.db
      .prepare(
        `SELECT r.*,v.sequence FROM revisions v JOIN roots r
        ON r.space_id=v.space_id AND r.page_id=v.page_id AND r.root_hash=v.root_hash
        WHERE v.space_id=? AND v.page_id=? AND v.sequence<=? ORDER BY v.sequence DESC LIMIT 1`
      )
      .get(this.spaceId, pageId, atSequence ?? Number.MAX_SAFE_INTEGER) as Row | undefined;
    return row ? { ...this.root(row), sequence: row.sequence } : undefined;
  }
  assetMeta(hash: string): AssetMeta {
    const row = this.db
      .prepare(`SELECT a.mime,a.bytes FROM space_assets s
        JOIN asset_objects a ON a.hash=s.hash WHERE s.space_id=? AND s.hash=?`)
      .get(this.spaceId, hash);
    if (!row) throw new Fault('ASSET_NOT_FOUND');
    return parseAssetMeta(row);
  }
  assetLinks(root: Root): AssetLinks {
    return parseAssetLinks(
      Object.fromEntries(
        this.db
          .prepare(
            'SELECT attachment_id,hash,name,role FROM asset_refs WHERE space_id=? AND page_id=? AND root_hash=? ORDER BY attachment_id'
          )
          .all(this.spaceId, root.pageId, root.head)
          .map((row) => [
            row.attachment_id,
            { hash: row.hash, name: row.name, role: row.role },
          ])
      )
    );
  }
  currentAttachment(
    attachmentId: string
  ): ({ pageId: string } & AssetLink) | undefined {
    const rows = this.db
      .prepare(
        `SELECT a.* FROM heads h
        JOIN revisions r ON r.space_id=h.space_id AND r.sequence=h.sequence AND r.page_id=h.page_id
        JOIN asset_refs a ON a.space_id=r.space_id AND a.page_id=r.page_id AND a.root_hash=r.root_hash
        WHERE h.space_id=? AND a.attachment_id=?`
      )
      .all(this.spaceId, attachmentId);
    if (rows.length > 1) throw new Fault('BROKEN_ASSET_INDEX');
    const row = rows[0];
    return row
      ? {
          pageId: row.page_id as string,
          ...parseAssetLinks({
            [attachmentId]: { hash: row.hash, name: row.name, role: row.role },
          })[attachmentId],
        }
      : undefined;
  }
  imageAttachmentOwners(attachmentId: string): string[] {
    return this.db.prepare(
      "SELECT DISTINCT page_id FROM asset_refs WHERE space_id=? AND attachment_id=? AND role='image'"
    ).all(this.spaceId, attachmentId).map((row) => row.page_id as string);
  }
  auditRoots(visitor: (root: Root, links: AssetLinks) => void): void {
    for (const row of this.db
      .prepare('SELECT * FROM roots WHERE space_id=?')
      .all(this.spaceId) as unknown as Row[]) {
      const root = this.root(row);
      visitor(root, this.assetLinks(root));
    }
  }
  async publishAsset(
    command: Mutation & { mime: AssetMeta['mime'] },
    bytes: Uint8Array
  ): Promise<{ hash: string; meta: AssetMeta }> {
    if (command.spaceId !== this.spaceId) throw new Fault('FORBIDDEN');
    try {
      const result = await publish(this.fileHost, command, Buffer.from(bytes));
      return { hash: result.digest, meta: parseAssetMeta(result.meta) };
    } catch (e) {
      throw new Fault((e as Error).message);
    }
  }
  readAsset(hash: string): Uint8Array {
    try {
      return readObject(this.fileHost, hash, this.assetMeta(hash));
    } catch (e) {
      throw e instanceof Fault ? e : new Fault((e as Error).message);
    }
  }
  private insertLinks(root: Root, links: AssetLinks = {}): void {
    for (const [id, link] of Object.entries(parseAssetLinks(links)))
      this.db
        .prepare('INSERT OR IGNORE INTO asset_refs VALUES(?,?,?,?,?,?,?)')
        .run(this.spaceId, root.pageId, root.head, id, link.hash, link.name, link.role);
    if (stable(this.assetLinks(root)) !== stable(links))
      throw new Fault('BROKEN_ASSET_INDEX');
  }
  findRoot(pageId: string, head: string): Stored | undefined {
    const row = this.db
      .prepare(
        `SELECT r.*,v.sequence FROM revisions v JOIN roots r
        ON r.space_id=v.space_id AND r.page_id=v.page_id AND r.root_hash=v.root_hash
        WHERE v.space_id=? AND v.page_id=? AND v.root_hash=? ORDER BY v.sequence DESC LIMIT 1`
      )
      .get(this.spaceId, pageId, head) as Row | undefined;
    return row ? { ...this.root(row), sequence: row.sequence } : undefined;
  }
  recovery(
    pageId: string,
    contextId: string,
    actorId: string
  ): RecoveryRoot | undefined {
    const row = this.db
      .prepare(
        `SELECT r.*,p.sequence,p.generation,p.base_head,p.pending FROM protections p
        JOIN roots r ON r.space_id=p.space_id AND r.page_id=p.page_id AND r.root_hash=p.root_hash
        WHERE p.space_id=? AND p.page_id=? AND p.context_id=? AND p.actor_id=?
        ORDER BY p.generation DESC LIMIT 1`
      )
      .get(this.spaceId, pageId, contextId, actorId) as
      | (Row & {
          generation: number;
          base_head: string;
          pending: string | null;
        })
      | undefined;
    return row
      ? {
          root: { ...this.root(row), sequence: row.sequence },
          contextId,
          generation: row.generation,
          baseHead: row.base_head,
          ...(row.pending ? { pending: JSON.parse(row.pending) } : {}),
        }
      : undefined;
  }
  outcome(command: Mutation, actorId = ''): Receipt | undefined {
    if (command.spaceId !== this.spaceId) throw new Fault('FORBIDDEN');
    if (this.owner.failed) throw new Fault('STORE_UNAVAILABLE');
    const operation = this.spaceId + ':' + command.operationId;
    const row = this.db
      .prepare('SELECT * FROM commits WHERE space_id=? AND operation_id=?')
      .get(this.spaceId, command.operationId);
    if (row) {
      if (row.actor_id !== actorId) throw new Fault('OPERATION_NOT_OWNED');
      if (row.fingerprint !== digest(stable(command)))
        throw new Fault('OPERATION_ID_REUSED');
      if (this.owner.uncertain === operation) this.owner.uncertain = undefined;
      return JSON.parse(row.receipt as string);
    }
    // This process retained a COMMIT uncertainty; reopen is required before a new write.
    if (this.owner.uncertain)
      throw new Fault(
        this.owner.uncertain === operation
          ? 'OUTCOME_UNKNOWN'
          : 'UNRESOLVED_OPERATION'
      );
    return undefined;
  }
  async commit(
    command: Mutation,
    changes: readonly RootChange[],
    options: CommitOptions = {}
  ): Promise<Receipt> {
    const actorId = options.actorId ?? '',
      protection = options.protection,
      preparation = options.preparation;
    const prior = this.outcome(command, actorId);
    if (prior) return prior;
    const changedHeads = Object.create(null) as Record<string, string>;
    for (const { root } of changes) {
      if (
        Object.hasOwn(changedHeads, root.pageId) ||
        !root.pageId ||
        digest(root.bytes) !== root.head ||
        root.bytes.length > 1500000
      )
        throw new Fault('INVALID_ROOT');
      changedHeads[root.pageId] = root.head;
    }
    if (protection) {
      const root = protection.root;
      if (
        changes.length ||
        root.pageId !== command.pageId ||
        digest(root.bytes) !== root.head ||
        root.bytes.length > 1500000 ||
        !actorId ||
        !this.findRoot(root.pageId, protection.baseHead)
      )
        throw new Fault('INVALID_PROTECTION');
      const old = this.recovery(root.pageId, protection.contextId, actorId);
      if (old && old.generation >= protection.generation)
        throw new Fault('STALE_PROTECTION');
    } else if (preparation) {
      if (command.method !== 'media.prepare' || changes.length ||
        preparation.root.pageId !== command.pageId ||
        !Object.hasOwn(options.objects ?? {}, preparation.hash) ||
        this.load(command.pageId)?.head !== preparation.root.head)
        throw new Fault('INVALID_PREPARATION');
    } else if (!Object.hasOwn(changedHeads, command.pageId))
      throw new Fault('INVALID_ROOT');
    try {
      return atomic(
        this.db,
        () => {
          // All guards are checked before any root/head/outcome write.
          for (const { root, expectedHead } of changes)
            if ((this.load(root.pageId)?.head ?? null) !== expectedHead)
              throw new Fault('CONFLICT');
          const sequence = Number(
            this.db
              .prepare('SELECT COALESCE(MAX(sequence),0)+1 AS n FROM commits WHERE space_id=?')
              .get(this.spaceId)!.n
          );
          for (const [hash, meta] of Object.entries(options.objects ?? {})) {
            parseAssetMeta(meta);
            const old = this.db
              .prepare('SELECT mime,bytes FROM asset_objects WHERE hash=?')
              .get(hash);
            if (old && stable(old) !== stable(meta))
              throw new Fault('ASSET_METADATA_MISMATCH');
            // Verify published bytes before allowing any SQL reference.
            readObject(this.fileHost, hash, meta);
            this.db
              .prepare('INSERT OR IGNORE INTO asset_objects VALUES(?,?,?)')
              .run(hash, meta.mime, meta.bytes);
            this.db
              .prepare('INSERT OR IGNORE INTO space_assets VALUES(?,?)')
              .run(this.spaceId, hash);
          }
          const receipt = {
            operationId: command.operationId,
            pageId: command.pageId,
            head: protection?.root.head ?? preparation?.root.head ?? changedHeads[command.pageId],
            ...(preparation ? { preparedAsset: preparation.hash } : {}),
            ...(protection
              ? {
                  protection: {
                    contextId: protection.contextId,
                    generation: protection.generation,
                    baseHead: protection.baseHead,
                  },
                }
              : {}),
            sequence,
            changedHeads: { ...changedHeads },
          };
          for (const { root } of changes)
            this.db
              .prepare('INSERT OR IGNORE INTO roots VALUES(?,?,?,?,?)')
              .run(this.spaceId, root.pageId, root.kind, root.head, root.bytes);
          if (protection) {
            const root = protection.root;
            this.db
              .prepare('INSERT OR IGNORE INTO roots VALUES(?,?,?,?,?)')
              .run(this.spaceId, root.pageId, root.kind, root.head, root.bytes);
          }
          for (const change of changes)
            this.insertLinks(change.root, change.links);
          if (protection) this.insertLinks(protection.root, protection.links);
          this.db
            .prepare('INSERT INTO commits VALUES(?,?,?,?,?,?)')
            .run(
              this.spaceId,
              sequence,
              command.operationId,
              digest(stable(command)),
              stable(receipt),
              actorId
            );
          if (protection)
            this.db
              .prepare('INSERT INTO protections VALUES(?,?,?,?,?,?,?,?,?)')
              .run(
                this.spaceId,
                sequence,
                command.pageId,
                protection.contextId,
                actorId,
                protection.generation,
                protection.baseHead,
                protection.root.head,
                protection.pending ? stable(protection.pending) : null
              );
          for (const { root } of changes) {
            this.db
              .prepare('INSERT INTO revisions VALUES(?,?,?,?)')
              .run(this.spaceId, sequence, root.pageId, root.head);
            this.db
              .prepare(
                'INSERT INTO heads VALUES(?,?,?) ON CONFLICT(space_id,page_id) DO UPDATE SET sequence=excluded.sequence'
              )
              .run(this.spaceId, root.pageId, sequence);
          }
          this.hooks.beforeCommit?.(command);
          return receipt;
        },
        () => this.hooks.afterCommit?.(command)
      );
    } catch (e) {
      if (e instanceof CommitUnknown) {
        this.owner.uncertain = this.spaceId + ':' + command.operationId;
        this.owner.failed = e.rollbackFailed;
        throw new Fault('OUTCOME_UNKNOWN');
      }
      throw e;
    }
  }
  profile() {
    return {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      schema: schemaVersion,
      sqlite: this.db.prepare('SELECT sqlite_version() AS version').get()!
        .version,
      sqlFullSyncConfigured: process.platform === 'darwin',
      pragmas: {
        fullfsync: this.db.prepare('PRAGMA fullfsync').get()!.fullfsync,
        checkpoint_fullfsync: this.db
          .prepare('PRAGMA checkpoint_fullfsync')
          .get()!.checkpoint_fullfsync,
      },
      nativeDurabilityQualified: false,
    };
  }
  close(): void {
    this.owner.close();
  }
}
