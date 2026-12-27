import { resolveFolderStatuses } from '../../core/src/folder-lifecycle.ts';
import { folderMoveError } from '../../core/src/folder-placement.ts';
import { activeFolderCopySources } from '../../core/src/resource-duplication.ts';
import { defaultCollectionSort, placeResource } from '../../core/src/resource-sort.ts';
import { applyPropertyPatch, normalizePropertySettings, upgradePropertySettings } from '../../core/src/collection-properties.ts';
import type { CollectionLayout, PropertySettings } from '../../core/src/collection-properties.ts';
import { purgeSpaceFiles } from './purge-space-files.mjs';
import { hash } from './media-formats.mjs';
import { directories, publish, readObject, syncDirectory, purgeAssetFiles } from './media-files.mjs';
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
  parseSpaceAvatar,
  parseFolderCover,
  parseFolder,
  parseFolderDeletion,
  parsePageDeletion,
  parseResourceDuplication,
  parseTaskMove,
  folderNameKey,
  parseSpaceCreatedAt,
  parseResourceMetadata,
  parsePageMetadata,
  parseCollectionView,
  pageArea,
  pageCollectionArea,
  isActiveCollectionPage,
  assertPageFavoriteAllowed,
} from '../../core/src/contracts.ts';
import type {
  Mutation,
  Receipt,
  AssetLinks,
  AssetMeta,
  AssetLink,
  Space,
  SpaceAvatar,
  SpaceDeletion,
  Folder,
  FolderArea,
  CollectionViewArea,
  PageRole,
  ResourceMetadata,
  PageMetadata,
  ResourceRef,
  CollectionView,
  CollectionSort,
  FolderPosition,
  FolderStatusFilter,
  FolderDeletion,
  PageDeletion,
  DuplicateCommand,
  ResourceDuplication,
  TaskMove,
  TaskMoveCommand,
} from '../../core/src/contracts.ts';
import type {
  Root,
  ProfileSpaceStore,
  PageMetadataPatch,
  PageTransfer,
  PageSortProjection,
  NewFolder,
  FolderPatch,
  FolderUpdateOutcome,
  SpaceOperation,
  Stored,
  SpaceStore,
  RootChange,
  CommitOptions,
  RecoveryRoot,
  DuplicationPlan,
  TaskMovePlan,
} from '../../core/src/ports.ts';
import { atomic, CommitUnknown } from './sql-transaction.ts';
import { profileAvatarSchema, profileAvatarReceiptSchema, profileCreationTimeSchema, profileDeletionSchema, profileFolderEditSchema, profileFolderFavoriteSchema, profileFolderLifecycleColumns, profileFolderLifecycleSchema, profileFolderSchema, profileFolderTableSchema, profileFolderActivityTrigger, profilePageMetadataBackfill, profileResourceSchema, profileCollectionViewSchema, collectionViewLayoutColumn, profilePagePlacementIndex, pageRoleColumn, pageDailyDateColumn, pageHasContentColumn, profilePageRoleIndex, profileCommitHistorySchema, profileProtectionSchema, profileHistoryClockSchema, profileLifecycleSchema, profileSchema, profileSpaceSchema, schemaVersion } from './sqlite-schema.ts';
const digest = hash;
const markerName = 'I1-DISPOSABLE.json';
const disposableFormat = 'CLUTTER-I1-DISPOSABLE-25';
const profileFormat = 'CLUTTER-PROFILE';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
type Hooks = {
  assetPhase?: (name: string, command: Mutation) => Promise<void> | void;
  beforeCommit?: (command: Mutation | DuplicateCommand | TaskMoveCommand) => void;
  afterCommit?: (command: Mutation | DuplicateCommand | TaskMoveCommand) => void;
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
      const storedVersion = this.db.prepare('PRAGMA user_version').get()?.user_version;
      const version = typeof storedVersion === 'number' && Number.isInteger(storedVersion)
        ? storedVersion : -1;
      const disposableUpgrade = Boolean(existingDisposableId && !initialize && version === 3);
      // Only the known contiguous Structured development schemas may upgrade.
      // Do not implicitly admit a future schema just because the current version changes.
      const profileUpgrade = version >= 4 && version <= 27;
      if (!initialize && !disposableUpgrade && !profileUpgrade && version !== schemaVersion)
        throw new Fault('UNSUPPORTED_STORE');
      this.db.exec(
        (process.platform === 'darwin'
          ? 'PRAGMA fullfsync=ON; PRAGMA checkpoint_fullfsync=ON; '
          : '') +
          'PRAGMA busy_timeout=0; PRAGMA locking_mode=EXCLUSIVE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON;'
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
      } else if (profileUpgrade && version >= 21) {
        atomic(this.db, () => {
          this.db.exec('DROP INDEX IF EXISTS folders_sibling_name');
          this.ensureCurrentResourceColumns();
          this.verify(existingDisposableId);
          this.db.exec(`PRAGMA user_version=${schemaVersion}`);
        });
      } else if (disposableUpgrade && existingDisposableId) {
        this.upgradeDisposable(existingDisposableId);
        return;
      } else if (profileUpgrade) {
        // Rebuilding referenced history tables requires legacy rename behaviour.
        // Disable FK enforcement ONLY during the closed, exclusive migration;
        // verify all foreign keys before commit and restore enforcement afterwards.
        this.db.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON;');
        try { atomic(this.db, () => {
          // Each version records the last admitted schema. Apply the missing
          // historical steps in their existing order, not a nested list of
          // every later version that already contains them.
          if (version === 4) {
            this.db.exec(profileSpaceSchema);
            // Preserve the Space v4 would have reopened.
            this.db.exec(`INSERT INTO profile_workspace
              SELECT 1,space_id FROM spaces ORDER BY display_name,space_id LIMIT 1`);
          }
          if (version <= 5) this.db.exec(profileAvatarSchema);
          if (version <= 6) this.db.exec(profileLifecycleSchema);
          if (version <= 7) this.db.exec(profileAvatarReceiptSchema);
          if (version <= 8) this.db.exec(profileDeletionSchema);
          if (version <= 9) this.db.exec(profileCreationTimeSchema);
          if (version <= 10) this.db.exec(profileFolderSchema);
          if (version <= 11) this.db.exec(profileFolderEditSchema);
          if (version <= 12) this.db.exec(profileResourceSchema);
          if (version <= 13) this.db.exec(profileFolderFavoriteSchema);
          if (!this.db.prepare("PRAGMA table_info(folders)").all().some(row => row.name === 'trashed_at'))
            this.db.exec(profileFolderLifecycleColumns);
          this.db.exec(profileFolderLifecycleSchema);
          // The temporary schema15 had two lifecycle states. Preserve actual
          // Trash dates, convert independently archived folders, and remove
          // the old column and reply fields rather than supporting two APIs.
          if (this.db.prepare("PRAGMA table_info(folders)").all().some(row => row.name === 'archived_at'))
            this.migrateFolderTrash();
          const pageColumns = this.db.prepare("PRAGMA table_info(page_metadata)").all();
          if (!pageColumns.some(row => row.name === 'description'))
            this.db.exec('ALTER TABLE page_metadata ADD COLUMN description TEXT');
          if (!pageColumns.some(row => row.name === 'metadata_revision'))
            this.db.exec('ALTER TABLE page_metadata ADD COLUMN metadata_revision INTEGER NOT NULL DEFAULT 1 CHECK(metadata_revision>=1)');
          if (!pageColumns.some(row => row.name === 'icon'))
            this.db.exec('ALTER TABLE page_metadata ADD COLUMN icon TEXT');
          if (!pageColumns.some(row => row.name === 'icon_hash'))
            this.db.exec('ALTER TABLE page_metadata ADD COLUMN icon_hash TEXT');
          if (!pageColumns.some(row => row.name === 'favorite'))
            this.db.exec('ALTER TABLE page_metadata ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1))');
          if (!pageColumns.some(row => row.name === 'parent_folder_id'))
            this.db.exec('ALTER TABLE page_metadata ADD COLUMN parent_folder_id TEXT REFERENCES folders(folder_id)');
          if (!pageColumns.some(row=>row.name==='trashed_at')) this.db.exec('ALTER TABLE page_metadata ADD COLUMN trashed_at TEXT');
          this.db.exec(profilePagePlacementIndex);
          this.ensureCurrentResourceColumns();
          // Schema 17 receipts are still exactly replayable: their original
          // metadata snapshot had no icon, even if a later edit adds one.
          this.db.exec(`UPDATE resource_operations SET result=json_set(result,'$.icon',NULL)
            WHERE CASE WHEN json_valid(request) THEN json_extract(request,'$.method') END='page.metadata.update' AND json_type(result,'$.icon') IS NULL`);
          this.db.exec(`UPDATE resource_operations SET result=json_set(result,'$.favorite',json('false'))
            WHERE CASE WHEN json_valid(request) THEN json_extract(request,'$.method') END='page.metadata.update' AND json_type(result,'$.favorite') IS NULL`);
          // Existing notes were unfiled; the historical metadata receipt
          // describes that original location, not any future placement.
          this.db.exec(`UPDATE resource_operations SET result=json_set(result,'$.parentFolderId',NULL)
            WHERE CASE WHEN json_valid(request) THEN json_extract(request,'$.method') END='page.metadata.update' AND json_type(result,'$.parentFolderId') IS NULL`);
          this.migrateHistoryOwnership();
          this.db.exec('DROP INDEX IF EXISTS folders_sibling_name');
          this.verify(existingDisposableId);
          this.db.exec(`PRAGMA user_version=${schemaVersion}`);
        }); } finally {
          this.db.exec('PRAGMA legacy_alter_table=OFF; PRAGMA foreign_keys=ON;');
        }
      }
      this.migrateCollectionViewSchema();
      this.migrateFolderCoverConstraint();
      this.verify(existingDisposableId);
      this.finishSpaceDeletions();
      this.finishUnreferencedAssets();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  /** Both profile-upgrade paths converge on the same resource columns.
   * Keep historical receipt/history conversion in its existing transaction. */
  private ensureCurrentResourceColumns(): void {
    this.ensurePageRoleColumns();
    this.ensureFolderCoverColumns();
    this.ensureCollectionViewProperties();
    this.ensureCollectionViewLayout();
    this.ensureFolderDefaultTemplateColumn();
  }

  /** Schema 24: a folder cover, stored like the folder icon (JSON plus the hash of an uploaded image). */
  private ensureFolderCoverColumns(): void {
    const columns = this.db.prepare('PRAGMA table_info(folders)').all();
    if (!columns.some(row => row.name === 'cover')) this.db.exec('ALTER TABLE folders ADD COLUMN cover TEXT');
    if (!columns.some(row => row.name === 'cover_hash')) this.db.exec('ALTER TABLE folders ADD COLUMN cover_hash TEXT');
  }

  /** Older stores added cover_hash as a plain column. Reuse the actual
   * fresh folder table and its activity trigger, including current-version
   * stores with the older constraint. Preserve every row and its identity. */
  private migrateFolderCoverConstraint(): void {
    const keys = this.db.prepare('PRAGMA foreign_key_list(folders)').all();
    const cover = keys.find(key => key.table === 'space_assets' && key.from === 'cover_hash' && key.to === 'hash');
    if (cover && keys.some(key => key.id === cover.id && key.from === 'space_id' && key.to === 'space_id')) return;
    // The closed profile is exclusively locked. Foreign-key enforcement
    // must be disabled before the transaction to keep referenced table names
    // stable during the rename; check all constraints before committing.
    this.db.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON;');
    try {
      atomic(this.db, () => {
        const previous = this.db.prepare('PRAGMA table_info(folders)').all().map(row => String(row.name));
        this.db.exec(`DROP TRIGGER IF EXISTS folder_activity_delete;
          ALTER TABLE folders RENAME TO folders_before_cover_constraint;
          DROP INDEX folders_by_parent;
          ${profileFolderTableSchema}
          ${profileFolderFavoriteSchema}
          ${profileFolderLifecycleColumns}`);
        const columns = this.db.prepare('PRAGMA table_info(folders)').all().map(row => String(row.name));
        if (previous.length !== columns.length || columns.some(column => !previous.includes(column)))
          throw new Fault('BROKEN_STORE');
        const names = columns.join(',');
        this.db.exec(`INSERT INTO folders(${names}) SELECT ${names} FROM folders_before_cover_constraint;
          DROP TABLE folders_before_cover_constraint;
          ${profileFolderActivityTrigger}`);
        if (this.db.prepare('PRAGMA foreign_key_check').all().length) throw new Fault('BROKEN_STORE');
      });
    } finally { this.db.exec('PRAGMA legacy_alter_table=OFF; PRAGMA foreign_keys=ON;'); }
  }

  /** Schema 27: a folder's default template (a template note's id; NULL: none). Not a foreign key: a template that is trashed
   * or deleted simply stops resolving, and the choice is kept. */
  private ensureFolderDefaultTemplateColumn(): void {
    if (!this.db.prepare('PRAGMA table_info(folders)').all().some(row => row.name === 'default_template_id'))
      this.db.exec('ALTER TABLE folders ADD COLUMN default_template_id TEXT');
  }

  /** Schema 25: the user's property choices on a collection view (NULL: none). */
  private ensureCollectionViewProperties(): void {
    if (!this.db.prepare('PRAGMA table_info(collection_views)').all().some(row => row.name === 'properties'))
      this.db.exec('ALTER TABLE collection_views ADD COLUMN properties TEXT');
  }

  /** Older Structured development stores may still have the gallery's former
   * name or lack the Inbox area, even when user_version is already current.
   * Rebuild at most once, using precisely the fresh-store schema. */
  private migrateCollectionViewSchema(): void {
    const table = this.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='collection_views'").get();
    if (!table) return;
    const sql = String(table.sql);
    if (!sql.includes("'card'") && sql.includes("'unsorted'")) return;
    // Triggers on other tables must keep referring to collection_views.
    this.db.exec('PRAGMA legacy_alter_table=ON');
    try {
      atomic(this.db, () => {
        this.db.exec('ALTER TABLE collection_views RENAME TO collection_views_before_upgrade');
        this.db.exec(profileCollectionViewSchema);
        this.db.exec(`INSERT INTO collection_views(space_id,area,parent_id,sort_key,descending,manual_order,revision,properties,layout)
          SELECT space_id,area,parent_id,sort_key,descending,manual_order,revision,properties,
            CASE layout WHEN 'card' THEN 'gallery' ELSE layout END
          FROM collection_views_before_upgrade`);
        this.db.exec('DROP TABLE collection_views_before_upgrade');
      });
    } finally { this.db.exec('PRAGMA legacy_alter_table=OFF'); }
  }

  /** Schema 26: the layout the user chose on a collection view (NULL: the collection's default). */
  private ensureCollectionViewLayout(): void {
    if (!this.db.prepare('PRAGMA table_info(collection_views)').all().some(row => row.name === 'layout'))
      this.db.exec(`ALTER TABLE collection_views ADD COLUMN ${collectionViewLayoutColumn}`);
  }

  /** Schema 23. Existing pages become plain notes; no day is invented. Fresh
   * stores already have the columns from the shared definitions. */
  private ensurePageRoleColumns(): void {
    const columns = this.db.prepare('PRAGMA table_info(page_metadata)').all();
    if (!columns.some(row => row.name === 'role'))
      this.db.exec(`ALTER TABLE page_metadata ADD COLUMN ${pageRoleColumn}`);
    if (!columns.some(row => row.name === 'daily_date'))
      this.db.exec(`ALTER TABLE page_metadata ADD COLUMN ${pageDailyDateColumn}`);
    if (!columns.some(row => row.name === 'has_content'))
      this.db.exec(`ALTER TABLE page_metadata ADD COLUMN ${pageHasContentColumn}`);
    this.db.exec(profilePageRoleIndex);
  }

  private migrateFolderTrash(): void {
    this.db.exec(`UPDATE folders SET trashed_at=COALESCE(trashed_at,archived_at);
      ALTER TABLE folders DROP COLUMN archived_at;`);
    for (const table of ['folder_creations', 'folder_operations']) {
      for (const row of this.db.prepare('SELECT * FROM ' + table).all()) {
        const saved = JSON.parse(String(row.result));
        const request = JSON.parse(String(row.request));
        // Archive commands and a legacy partial restore are not valid
        // commands in the single-state lifecycle. Retain operation identity
        // so neither can become a new mutation through a reused ID.
        if (request.method === 'folder.archive' || (request.method === 'folder.restore' && saved.archivedAt)) {
          this.db.prepare('INSERT INTO folder_retired_operations VALUES (?,?,?,?,?,NULL)').run(
            row.space_id!, row.operation_id!, row.actor_id!, digest(String(row.request)), 'superseded');
          this.db.prepare('DELETE FROM ' + table + ' WHERE space_id=? AND operation_id=?').run(row.space_id!, row.operation_id!);
          continue;
        }
        if (saved.status === 'archived') saved.status = 'trashed';
        if (saved.archivedAt && !saved.trashedAt) saved.trashedAt = saved.archivedAt;
        delete saved.archivedAt;
        this.db.prepare('UPDATE ' + table + ' SET result=? WHERE space_id=? AND operation_id=?')
          .run(stable(saved), row.space_id!, row.operation_id!);
      }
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
      for (const table of ['roots', 'asset_refs'])
        this.db.prepare(`INSERT INTO ${table} SELECT ?,* FROM v3_${table}`).run(id);
      this.db.prepare(`INSERT INTO commits(space_id,sequence,operation_id,fingerprint,receipt,actor_id,prepared_space_id)
        SELECT ?,sequence,operation_id,fingerprint,receipt,actor_id,
        CASE WHEN json_extract(receipt,'$.preparedAsset') IS NOT NULL THEN ? END FROM v3_commits`).run(id,id);
      this.db.prepare(`INSERT INTO revisions(space_id,sequence,commit_space_id,page_id,root_hash)
        SELECT ?,sequence,?,page_id,root_hash FROM v3_revisions`).run(id,id);
      this.db.prepare('INSERT INTO heads SELECT ?,* FROM v3_heads').run(id);
      // Initializing the fresh schema precedes importing heads. Apply the
      // same unknown-date backfill once those historical heads exist.
      this.db.exec(profilePageMetadataBackfill);
      this.db.prepare(`INSERT INTO protections(space_id,sequence,commit_space_id,page_id,context_id,actor_id,generation,base_head,root_hash,pending)
        SELECT ?,sequence,?,page_id,context_id,actor_id,generation,base_head,root_hash,pending FROM v3_protections`).run(id,id);
      this.db.exec('UPDATE history_clock SET last_sequence=(SELECT COALESCE(MAX(sequence),0) FROM commits)');
      for (const table of tables.reverse()) this.db.exec(`DROP TABLE v3_${table}`);
      this.verify(id);
    });
  }

  private migrateHistoryOwnership(): void {
    // Some older-version test fixtures already have the current history
    // columns; the migration is based on the actual schema, not guesses.
    if (this.db.prepare('PRAGMA table_info(revisions)').all().some(row => row.name === 'commit_space_id')) return;
    this.db.exec(`
      DROP INDEX revisions_by_page;
      ALTER TABLE protections RENAME TO legacy_protections;
      ALTER TABLE revisions RENAME TO legacy_revisions;
      ALTER TABLE commits RENAME TO legacy_commits;
      ${profileCommitHistorySchema}
      ${profileProtectionSchema}
      INSERT INTO commits(space_id,sequence,operation_id,fingerprint,receipt,actor_id,prepared_space_id)
        SELECT space_id,sequence,operation_id,fingerprint,receipt,actor_id,
          CASE WHEN json_extract(receipt,'$.preparedAsset') IS NOT NULL THEN space_id END FROM legacy_commits;
      INSERT INTO revisions(space_id,sequence,commit_space_id,page_id,root_hash)
        SELECT space_id,sequence,space_id,page_id,root_hash FROM legacy_revisions;
      INSERT INTO protections(space_id,sequence,commit_space_id,page_id,context_id,actor_id,generation,base_head,root_hash,pending)
        SELECT space_id,sequence,space_id,page_id,context_id,actor_id,generation,base_head,root_hash,pending FROM legacy_protections;
      DROP TABLE legacy_protections;
      DROP TABLE legacy_revisions;
      DROP TABLE legacy_commits;
      ${profileHistoryClockSchema}
    `);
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
    // Metadata owns note role, placement and lifecycle. A missing row must
    // not hide an accepted note or be guessed from its document content.
    // Only the validated historical importer may backfill unknown metadata.
    if (this.db.prepare(`SELECT 1 FROM heads h
      JOIN revisions v ON v.space_id=h.space_id AND v.sequence=h.sequence AND v.page_id=h.page_id
      JOIN roots r ON r.space_id=v.space_id AND r.page_id=v.page_id AND r.root_hash=v.root_hash
      LEFT JOIN page_metadata m ON m.space_id=h.space_id AND m.page_id=h.page_id
      WHERE r.kind='note' AND m.page_id IS NULL LIMIT 1`).get())
      throw new Fault('BROKEN_STORE');
    // The folder ID FK protects existence; current note kind and Space/area
    // membership are independently checked as profile integrity constraints.
    if (this.db.prepare(`SELECT 1 FROM page_metadata m
      JOIN heads h ON h.space_id=m.space_id AND h.page_id=m.page_id
      JOIN revisions v ON v.space_id=h.space_id AND v.sequence=h.sequence AND v.page_id=h.page_id
      JOIN roots r ON r.space_id=v.space_id AND r.page_id=v.page_id AND r.root_hash=v.root_hash
      JOIN folders f ON f.folder_id=m.parent_folder_id
      WHERE r.kind!='note' OR f.space_id!=m.space_id OR f.area!=CASE m.role WHEN 'template' THEN 'templates' ELSE 'notes' END LIMIT 1`).get())
      throw new Fault('BROKEN_STORE');
    for (const asset of this.db.prepare('SELECT hash,mime,bytes FROM asset_objects').all()) {
      const { hash, ...metadata } = asset;
      if (typeof hash !== 'string') throw new Fault('BROKEN_STORE');
      readObject({ dir: this.directory }, hash, parseAssetMeta(metadata));
    }
    for (const space of this.listSpaces()) this.storeFor(space.spaceId).verify();
    this.verifyHistory();
  }

  private verifyHistory(): void {
    const clock = this.db.prepare('SELECT last_sequence FROM history_clock WHERE singleton=1').get();
    const maximum = this.db.prepare('SELECT COALESCE(MAX(sequence),0) AS n FROM commits').get()!.n;
    if (!clock || !Number.isSafeInteger(clock.last_sequence) || Number(clock.last_sequence) < Number(maximum))
      throw new Fault('BROKEN_STORE');
    for (const c of this.db.prepare('SELECT * FROM commits ORDER BY space_id,sequence').all()) {
      const r = JSON.parse(String(c.receipt)) as Receipt;
      const revisions = this.db.prepare(
        `SELECT page_id,root_hash FROM revisions WHERE commit_space_id=? AND sequence=?
        UNION ALL SELECT page_id,root_hash FROM retired_revisions WHERE commit_space_id=? AND sequence=? ORDER BY page_id`
      ).all(c.space_id!, c.sequence!, c.space_id!, c.sequence!);
      const heads = Object.fromEntries(revisions.map(v => [v.page_id, v.root_hash]));
      if (
        !Number.isSafeInteger(c.sequence) || Number(c.sequence) < 1 ||
        r.sequence !== c.sequence || r.operationId !== c.operation_id ||
        (!r.protection && !r.preparedAsset && (!revisions.length || r.head !== heads[r.pageId])) ||
        (r.preparedAsset && (r.protection || revisions.length || !c.prepared_space_id ||
          !this.storeFor(String(c.prepared_space_id)).findRoot(r.pageId, r.head) ||
          !this.storeFor(String(c.prepared_space_id)).assetMeta(r.preparedAsset))) ||
        (!r.preparedAsset && c.prepared_space_id !== null) ||
        stable(r.changedHeads) !== stable(heads)
      ) throw new Fault('BROKEN_STORE');
      if (r.protection) {
        const p = this.db.prepare('SELECT * FROM protections WHERE commit_space_id=? AND sequence=?')
          .get(c.space_id!, c.sequence!);
        if (!p || revisions.length || r.head !== p.root_hash || r.pageId !== p.page_id ||
          r.protection.contextId !== p.context_id || r.protection.generation !== p.generation ||
          r.protection.baseHead !== p.base_head || c.actor_id !== p.actor_id ||
          !this.storeFor(String(p.space_id)).findRoot(r.pageId, p.base_head as string))
          throw new Fault('BROKEN_PROTECTION');
        if (p.pending) {
          const command = parseCommand(JSON.parse(String(p.pending)));
          if (command.method !== 'editor.apply' || command.spaceId !== c.space_id ||
            command.pageId !== r.pageId || command.contextId !== p.context_id ||
            command.generation > Number(p.generation)) throw new Fault('BROKEN_PROTECTION');
        }
      }
    }
  }

  private insertSpace(spaceId: string, displayName: string, createdAt: string | null = null): Space {
    this.db.prepare('INSERT INTO spaces(space_id,display_name,created_at) VALUES (?,?,?)').run(spaceId, displayName, createdAt);
    this.db.prepare(
      'INSERT INTO profile_workspace VALUES (1,?) ON CONFLICT(singleton) DO NOTHING'
    ).run(spaceId);
    this.db.prepare('INSERT INTO profile_journal VALUES (1,?) ON CONFLICT(singleton) DO NOTHING').run(spaceId);
    return { spaceId, displayName, createdAt };
  }

  private writeProfile<T>(write: () => T, afterCommit?: () => void): T {
    if (this.failed || this.uncertain) throw new Fault('STORE_UNAVAILABLE');
    try {
      return atomic(this.db, write, afterCommit);
    } catch (error) {
      if (error instanceof CommitUnknown) {
        this.failed = true;
        throw new Fault('OUTCOME_UNKNOWN');
      }
      throw error;
    }
  }

  private saveAvatar(spaceId: string, avatar: SpaceAvatar | null): void {
    if (!avatar) {
      this.db.prepare('DELETE FROM space_avatars WHERE space_id=?').run(spaceId);
      return;
    }
    const hash = 'hash' in avatar ? avatar.hash : null;
    if ('hash' in avatar)
      this.registerAsset(spaceId, avatar.hash, { mime: avatar.mime, bytes: avatar.bytes });
    this.db.prepare(`INSERT INTO space_avatars VALUES (?,?,?)
      ON CONFLICT(space_id) DO UPDATE SET value=excluded.value,hash=excluded.hash`)
      .run(spaceId, stable(avatar), hash);
  }

  registerAsset(spaceId: string, hash: string, metadata: AssetMeta): void {
    const meta = parseAssetMeta(metadata);
    const old = this.db.prepare('SELECT mime,bytes FROM asset_objects WHERE hash=?').get(hash);
    if (old && stable(old) !== stable(meta)) throw new Fault('ASSET_METADATA_MISMATCH');
    readObject({ dir: this.directory }, hash, meta);
    this.db.prepare('INSERT OR IGNORE INTO asset_objects VALUES(?,?,?)').run(hash, meta.mime, meta.bytes);
    this.db.prepare('INSERT OR IGNORE INTO space_assets VALUES(?,?)').run(spaceId, hash);
  }

  async publishAvatarImage(mime: string, bytes: Uint8Array): Promise<Extract<SpaceAvatar, { hash: string }>> {
    if (this.failed || this.uncertain) throw new Fault('STORE_UNAVAILABLE');
    parseAssetMeta({ mime, bytes: bytes.length });
    const result = await publish({ dir: this.directory, phase: async () => {} }, { mime }, Buffer.from(bytes));
    return { type: 'image', hash: result.digest, mime, bytes: result.meta.bytes };
  }

  avatarAsset(spaceId: string, hash: string): AssetMeta {
    const avatar = this.findSpace(spaceId)?.avatar;
    if (!avatar || !('hash' in avatar) || avatar.hash !== hash)
      throw new Fault('AVATAR_NOT_FOUND');
    return { mime: avatar.mime, bytes: avatar.bytes };
  }

  readAvatarImage(spaceId: string, hash: string): { mime: string; bytes: Uint8Array } {
    const asset = this.avatarAsset(spaceId, hash);
    return { mime: asset.mime, bytes: readObject({ dir: this.directory }, hash, asset) };
  }

  listResourceMetadata(spaceId: string): ResourceMetadata[] {
    return this.resourceMetadata(spaceId);
  }

  listPageMetadata(spaceId: string): PageMetadata[] {
    return this.pageMetadata(spaceId);
  }

  duplicateOutcome(command: DuplicateCommand, operation: SpaceOperation): ResourceDuplication | undefined {
    if (this.failed || this.uncertain) throw new Fault('STORE_UNAVAILABLE');
    if (!this.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
    const prior = this.db.prepare('SELECT * FROM resource_operations WHERE space_id=? AND operation_id=?')
      .get(command.spaceId, operation.id);
    if (!prior) return;
    if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
    if (prior.request !== stable(command)) throw new Fault('OPERATION_ID_REUSED');
    return parseResourceDuplication(JSON.parse(String(prior.result)));
  }

  duplicateResources(command: DuplicateCommand, operation: SpaceOperation, plan: DuplicationPlan, timestamp: string): ResourceDuplication {
    const prior = this.duplicateOutcome(command, operation);
    if (prior) return prior;
    const spaceId = command.spaceId;
    return this.writeProfile(() => {
      // Applying a template validates its destination against the requested copy role in the same transaction.
      const target = command.method === 'page.duplicate' ? command.fromTemplate : undefined;
      if (target?.parentFolderId) this.assertNoteDestination(spaceId, target.parentFolderId, target.role);
      // Source snapshots and complete membership are guarded before any write.
      const actualMetadata = this.listPageMetadata(spaceId);
      for (const { source } of plan.folders)
        if (stable(this.currentFolder(spaceId, source.folderId)) !== stable(source)) throw new Fault('CONFLICT');
      if (command.method === 'folder.duplicate') {
        const selected = this.currentFolder(spaceId, command.folderId);
        const eligible = activeFolderCopySources(this.listFolders(spaceId, selected.area, undefined, 'all'), actualMetadata, command.folderId);
        const actual = eligible.folders.map(folder => folder.folderId).sort();
        const ids = plan.folders.map(item => item.source.folderId).sort();
        if (stable(actual) !== stable(ids)) throw new Fault('CONFLICT');
        const noteIds = eligible.notes.map(page => page.pageId).sort();
        if (stable(noteIds) !== stable(plan.pages.filter(page => page.source.kind === 'note').map(page => page.source.pageId).sort())) throw new Fault('CONFLICT');
      }
      const store = this.storeFor(spaceId);
      this.assertCopySources(spaceId, plan.pages);
      for (const { copy } of plan.folders) {
        const icon = copy.icon;
        if (icon && 'hash' in icon) this.registerAsset(spaceId, icon.hash, { mime: icon.mime, bytes: icon.bytes });
        const cover = copy.cover;
        if (cover?.provider === 'asset') this.registerAsset(spaceId, cover.hash, { mime: cover.mime, bytes: cover.bytes });
        this.db.prepare(`INSERT INTO folders(folder_id,space_id,area,parent_folder_id,name,name_key,description,icon,icon_hash,cover,cover_hash,created_at,updated_at,revision,favorite,trashed_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(copy.folderId, spaceId, copy.area, copy.parentFolderId, copy.name, folderNameKey(copy.name),
            copy.description ?? null, icon ? stable(icon) : null, icon && 'hash' in icon ? icon.hash : null,
            cover ? stable(cover) : null, cover?.provider === 'asset' ? cover.hash : null,
            timestamp, timestamp, 1, copy.favorite ? 1 : 0, copy.trashedAt ?? null);
      }
      if (plan.creation) {
        // Existing root/head/asset/reference writer joins this profile transaction.
        store.commitInTransaction(plan.creation, plan.pages.map(page => ({ root: page.root, expectedHead: null, links: page.links })),
          { actorId: operation.actorId, timestamp });
      }
      this.applyCopiedPageMetadata(spaceId, plan.pages);
      for (const { source, copy } of plan.views) {
        const current = this.listCollectionViews(spaceId, source.area).find(view => view.parentFolderId === source.parentFolderId);
        if (stable(current) !== stable(source)) throw new Fault('CONFLICT');
        this.db.prepare('INSERT INTO collection_views(space_id,area,parent_id,sort_key,descending,manual_order,revision,properties,layout) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(spaceId, copy.area, copy.parentFolderId!, copy.sort.key, copy.sort.descending ? 1 : 0, stable(copy.manualOrder), 1,
            copy.properties ? stable(copy.properties) : null, copy.layout ?? null);
      }
      const sourceId = command.method === 'folder.duplicate' ? command.folderId : command.pageId;
      const folders = plan.folders.map(item => ({ sourceId: item.source.folderId, resourceId: item.copy.folderId }));
      const pages = plan.pages.map(item => ({ sourceId: item.source.pageId, resourceId: item.root.pageId }));
      const resourceType = command.method === 'folder.duplicate' ? 'folder' : 'page';
      const result = parseResourceDuplication({ spaceId, operationId: operation.id, resourceType, sourceId,
        resourceId: (resourceType === 'folder' ? folders : pages).find(item => item.sourceId === sourceId)!.resourceId, folders, pages });
      this.db.prepare('INSERT INTO resource_operations VALUES (?,?,?,?,?)').run(spaceId, operation.id, operation.actorId, stable(command), stable(result));
      if (!plan.creation) this.hooks.beforeCommit?.(command);
      return result;
    }, () => this.hooks.afterCommit?.(plan.creation ?? command));
  }

  taskMoveOutcome(command: TaskMoveCommand, operation: SpaceOperation): TaskMove | undefined {
    if (this.failed || this.uncertain) throw new Fault('STORE_UNAVAILABLE');
    if (!this.findSpace(command.spaceId)) throw new Fault('SPACE_NOT_FOUND');
    const prior = this.db.prepare('SELECT * FROM resource_operations WHERE space_id=? AND operation_id=?')
      .get(command.spaceId, operation.id);
    if (!prior) return;
    if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
    if (prior.request !== stable(command)) throw new Fault('OPERATION_ID_REUSED');
    const result = parseTaskMove(JSON.parse(String(prior.result)));
    if (!this.findSpace(result.destinationSpaceId)) throw new Fault('SPACE_NOT_FOUND');
    const current = this.storeFor(result.destinationSpaceId).load(result.pageId);
    if (!current) {
      this.storeFor(result.destinationSpaceId).assertPageCreationAvailable(result.pageId);
      throw new Fault('NOT_FOUND');
    }
    return result;
  }

  moveTask(command: TaskMoveCommand, operation: SpaceOperation, plan: TaskMovePlan, timestamp: string): TaskMove {
    const prior = this.taskMoveOutcome(command, operation);
    if (prior) return prior;
    return this.writeProfile(() => {
      // Guard all accepted roots and memberships before moving ownership or writing either Space.
      const source = this.storeFor(command.spaceId);
      source.assertWritablePages([plan.task.pageId, ...(command.fromNote ? [command.fromNote.noteId] : [])]);
      if (source.load(plan.task.pageId)?.head !== plan.task.head) throw new Fault('CONFLICT');
      if (command.fromNote && source.load(command.fromNote.noteId)?.head !== command.fromNote.expectedHead) throw new Fault('CONFLICT');
      if (command.inNote) {
        const destination = this.storeFor(command.destinationSpaceId);
        destination.assertWritablePages([command.inNote.noteId]);
        if (destination.load(command.inNote.noteId)?.head !== command.inNote.expectedHead) throw new Fault('CONFLICT');
      }
      for (const group of plan.groups) {
        const store = this.storeFor(group.spaceId);
        store.assertWritablePages(group.changes.filter(change => change.root.kind === 'note').map(change => change.root.pageId));
        for (const change of group.changes) {
          const current = group.spaceId === command.destinationSpaceId && change.root.pageId === command.pageId
            ? plan.task : store.load(change.root.pageId);
          if (current?.head !== change.expectedHead) throw new Fault('CONFLICT');
        }
      }
      if (command.spaceId !== command.destinationSpaceId)
        this.transferPages(command.spaceId, command.destinationSpaceId, undefined,
          [{ pageId: plan.task.pageId, expectedHead: plan.task.head, kind: 'task' }], timestamp);
      const changes: TaskMove['changes'] = [];
      for (const group of plan.groups) {
        // Per-Space history uses the existing root writer inside this one profile transaction.
        const receipt = this.storeFor(group.spaceId).commitInTransaction({ ...command, spaceId: group.spaceId, pageId: group.pageId },
          group.changes, { timestamp, actorId: operation.actorId, writablePageIds: group.changes.map(change => change.root.pageId) });
        for (const [pageId, head] of Object.entries(receipt.changedHeads)) changes.push({ spaceId: group.spaceId, pageId, head, sequence: receipt.sequence });
      }
      const task = changes.find(change => change.spaceId === command.destinationSpaceId && change.pageId === command.pageId)!;
      const result = parseTaskMove({ spaceId: command.spaceId, destinationSpaceId: command.destinationSpaceId,
        operationId: command.operationId, pageId: command.pageId, head: task.head, task: plan.state, changes });
      this.db.prepare('INSERT INTO resource_operations VALUES (?,?,?,?,?)').run(command.spaceId, operation.id, operation.actorId, stable(command), stable(result));
      return result;
    }, () => this.hooks.afterCommit?.(command));
  }

  noteCreationContext(spaceId: string, folderId: string) {
    this.assertNoteDestination(spaceId, folderId);
    const folder = this.currentFolder(spaceId, folderId);
    const template = folder.defaultTemplateId ? this.pageMetadata(spaceId, folder.defaultTemplateId)[0] : undefined;
    return { folder, template };
  }

  assertCopySources(spaceId: string, pages: DuplicationPlan['pages'], folder?: Folder): void {
    if (!this.db.isTransaction) throw new Fault('TRANSACTION_REQUIRED');
    if (folder && stable(this.currentFolder(spaceId, folder.folderId)) !== stable(folder)) throw new Fault('CONFLICT');
    const store = this.storeFor(spaceId);
    for (const page of pages) {
      const current = page.metadata && this.pageMetadata(spaceId, page.source.pageId)[0];
      if (store.load(page.source.pageId)?.head !== page.source.head ||
          (page.metadata && (!current || stable(current) !== stable(page.metadata)))) throw new Fault('CONFLICT');
      store.assertPageCreationAvailable(page.root.pageId);
    }
  }

  applyCopiedPageMetadata(spaceId: string, pages: DuplicationPlan['pages']): void {
    if (!this.db.isTransaction) throw new Fault('TRANSACTION_REQUIRED');
    for (const page of pages) {
      const m = page.metadata;
      if (!m) continue; // Task metadata has no independent editable fields.
      const icon = m.icon;
      if (icon && 'hash' in icon) this.registerAsset(spaceId, icon.hash, { mime: icon.mime, bytes: icon.bytes });
      this.db.prepare(`UPDATE page_metadata SET parent_folder_id=?,description=?,icon=?,icon_hash=?,favorite=?,trashed_at=?,role=?
        WHERE space_id=? AND page_id=?`).run(page.parentFolderId, m.description, icon ? stable(icon) : null,
          icon && 'hash' in icon ? icon.hash : null, page.favorite ? 1 : 0, m.trashedAt ?? null, page.role, spaceId, page.root.pageId);
    }
  }

  private pageMetadata(spaceId: string, pageId?: string): PageMetadata[] {
    if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
    return this.db.prepare(`SELECT m.* FROM page_metadata m
      JOIN heads h ON h.space_id=m.space_id AND h.page_id=m.page_id
      JOIN revisions v ON v.space_id=h.space_id AND v.sequence=h.sequence AND v.page_id=h.page_id
      JOIN roots r ON r.space_id=v.space_id AND r.page_id=v.page_id AND r.root_hash=v.root_hash
      WHERE m.space_id=? AND r.kind='note' ${pageId ? 'AND m.page_id=?' : ''}
      ORDER BY m.page_id`).all(spaceId, ...(pageId ? [pageId] : []))
      .map(row => parsePageMetadata({ spaceId, pageId: row.page_id,
        parentFolderId: row.parent_folder_id, ...this.pageLifecycle(spaceId,row.trashed_at,row.parent_folder_id), description: row.description, revision: row.metadata_revision, favorite: Boolean(row.favorite),
        role: row.role, day: row.daily_date === null ? null : String(row.daily_date),
        ...(row.role === 'daily-note' ? { hasContent: Boolean(row.has_content) } : {}),
        icon: row.icon === null ? null : JSON.parse(String(row.icon)) }));
  }

  updatePageMetadata(spaceId: string, pageId: string, expectedRevision: number,
    patch: PageMetadataPatch, operation: SpaceOperation, updatedAt: string): PageMetadata {
    return this.resourceOperation(spaceId, { method: 'page.metadata.update', pageId, expectedRevision, patch },
      operation, parsePageMetadata, () => {
        return this.applyPageMetadata(spaceId, pageId, expectedRevision, patch, updatedAt);
      });
  }

  /** Shared metadata write, inside the caller's existing SQLite transaction. */
  applyPageMetadata(spaceId: string, pageId: string, expectedRevision: number,
    patch: PageMetadataPatch, updatedAt: string): PageMetadata {
    if (!this.db.isTransaction) throw new Fault('TRANSACTION_REQUIRED');
    const previous = this.pageMetadata(spaceId, pageId)[0];
    if (!previous) throw new Fault('PAGE_NOT_FOUND');
    this.assertPageWritable(spaceId, pageId);
    if (previous.revision !== expectedRevision) throw new Fault('CONFLICT');
    assertPageFavoriteAllowed(previous.role, patch.favorite);
    const next = parsePageMetadata({ ...previous, ...patch, revision: expectedRevision + 1 });
    const iconHash = next.icon && 'hash' in next.icon ? next.icon.hash : null;
    if (patch.icon && 'hash' in patch.icon) this.registerAsset(spaceId, patch.icon.hash, { mime: patch.icon.mime, bytes: patch.icon.bytes });
    this.db.prepare('UPDATE page_metadata SET description=?,metadata_revision=?,updated_at=?,icon=?,icon_hash=?,favorite=? WHERE space_id=? AND page_id=?')
      .run(next.description, next.revision, updatedAt, next.icon ? stable(next.icon) : null, iconHash, next.favorite ? 1 : 0, spaceId, pageId);
    // A Daily Note with an icon or description counts as having content, and stays that way.
    if (next.role === 'daily-note' && (next.icon || next.description))
      this.db.prepare('UPDATE page_metadata SET has_content=1 WHERE space_id=? AND page_id=?').run(spaceId, pageId);
    return next.role === 'daily-note' && (next.icon || next.description) ? { ...next, hasContent: true } : next;
  }

  pageIconAsset(spaceId: string, pageId: string, hash: string): AssetMeta {
    const icon = this.pageMetadata(spaceId, pageId)[0]?.icon;
    if (!icon || !('hash' in icon) || icon.hash !== hash) throw new Fault('PAGE_ICON_NOT_FOUND');
    return { mime: icon.mime, bytes: icon.bytes };
  }

  readPageIcon(spaceId: string, pageId: string, hash: string): { mime: string; bytes: Uint8Array } {
    const asset = this.pageIconAsset(spaceId, pageId, hash);
    return { mime: asset.mime, bytes: readObject({ dir: this.directory }, hash, asset) };
  }

  private resourceMetadata(spaceId: string, resource?: ResourceRef): ResourceMetadata[] {
    if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
    return this.db.prepare(`SELECT r.*,a.opened_at FROM (
      SELECT space_id,'folder' AS resource_type,folder_id AS resource_id,created_at,updated_at FROM folders
      UNION ALL SELECT h.space_id,'page',h.page_id,m.created_at,m.updated_at FROM heads h
        LEFT JOIN page_metadata m ON m.space_id=h.space_id AND m.page_id=h.page_id
      ) r LEFT JOIN resource_activity a ON a.space_id=r.space_id
        AND a.resource_type=r.resource_type AND a.resource_id=r.resource_id
      WHERE r.space_id=? ${resource ? 'AND r.resource_type=? AND r.resource_id=?' : ''}
      ORDER BY r.resource_type,r.resource_id`).all(spaceId, ...(resource ? [resource.resourceType, resource.resourceId] : []))
      .map(row => parseResourceMetadata({
        spaceId, resourceType: row.resource_type, resourceId: row.resource_id,
        createdAt: row.created_at, lastEditedAt: row.updated_at, lastOpenedAt: row.opened_at,
      }));
  }

  private resourceOperation<T>(spaceId: string, input: unknown, operation: SpaceOperation,
    parse: (value: unknown) => T, write: () => T): T {
    return this.writeProfile(() => {
      if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
      const request = stable(input);
      const prior = this.db.prepare('SELECT * FROM resource_operations WHERE space_id=? AND operation_id=?').get(spaceId, operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.request !== request) throw new Fault('OPERATION_ID_REUSED');
        // The stored request is an opaque replay fingerprint. Optional values
        // in older accepted fingerprints are not necessarily JSON. Core has
        // already validated this input; do not parse the fingerprint as data.
        const operationRequest = input as { method: string; pageId: string };
        if (operationRequest.method === 'page.metadata.update' &&
          !this.pageMetadata(spaceId, operationRequest.pageId).length) throw new Fault('NOT_FOUND');
        return parse(JSON.parse(String(prior.result)));
      }
      const result = write();
      this.db.prepare('INSERT INTO resource_operations VALUES (?,?,?,?,?)').run(spaceId, operation.id, operation.actorId, request, stable(result));
      return result;
    });
  }

  recordResourceOpened(spaceId: string, resource: ResourceRef, operation: SpaceOperation, openedAt: string): ResourceMetadata {
    return this.resourceOperation(spaceId, { method: 'resource.opened', ...resource }, operation, parseResourceMetadata, () => {
      if (resource.resourceType === 'folder') this.assertActiveFolder(spaceId, resource.resourceId);
      const metadata = this.resourceMetadata(spaceId, resource)[0];
      if (!metadata) throw new Fault('RESOURCE_NOT_FOUND');
      // One profile's activity is shared across its windows, not content history.
      const lastOpenedAt = metadata.lastOpenedAt && metadata.lastOpenedAt > openedAt ? metadata.lastOpenedAt : openedAt;
      this.db.prepare(`INSERT INTO resource_activity VALUES (?,?,?,?) ON CONFLICT(space_id,resource_type,resource_id)
        DO UPDATE SET opened_at=excluded.opened_at`).run(spaceId, resource.resourceType, resource.resourceId, lastOpenedAt);
      return { ...metadata, lastOpenedAt };
    });
  }

  listCollectionViews(spaceId: string, area: CollectionViewArea): CollectionView[] {
    if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
    return this.db.prepare('SELECT * FROM collection_views WHERE space_id=? AND area=? ORDER BY parent_id').all(spaceId, area)
      .map(row => {
        // Choices saved per layout, before the layouts shared them, are read as the shared choices of the folder's layout.
        const properties = row.properties === null || row.properties === undefined ? undefined
          : upgradePropertySettings(JSON.parse(String(row.properties)), row.layout === null ? null : String(row.layout));
        return parseCollectionView({ spaceId, area, parentFolderId: row.parent_id || null,
          sort: { key: row.sort_key, descending: Boolean(row.descending) }, manualOrder: JSON.parse(String(row.manual_order)), revision: row.revision,
          ...(properties ? { properties } : {}),
          ...(row.layout === null || row.layout === undefined ? {} : { layout: String(row.layout) }) });
      });
  }

  updateCollectionView(spaceId: string, area: CollectionViewArea, parentFolderId: string | null, expectedRevision: number,
    sort: CollectionSort | undefined, manualOrder: ResourceRef[] | undefined, properties: PropertySettings | null | undefined,
    propertiesPatch: PropertySettings | undefined, layout: CollectionLayout | null | undefined, operation: SpaceOperation): CollectionView {
    // The request keeps its original shape when only the sort or order changes, so earlier receipts still replay exactly.
    return this.resourceOperation(spaceId, { method: 'collection.view.update', area, parentFolderId, expectedRevision,
      ...(sort ? { sort } : {}), manualOrder, ...(properties !== undefined ? { properties } : {}),
      ...(propertiesPatch !== undefined ? { propertiesPatch } : {}), ...(layout !== undefined ? { layout } : {}) },
      operation, parseCollectionView, () => {
        // Inbox is one page for the notes with no folder: it has no parent folder.
        if (area === 'unsorted' && parentFolderId !== null) throw new Fault('FOLDER_PARENT_NOT_FOUND');
        if (parentFolderId && area !== 'unsorted') this.assertFolderParent(spaceId, area, parentFolderId);
        const previous = this.listCollectionViews(spaceId, area).find(view => view.parentFolderId === parentFolderId);
        if ((previous?.revision ?? 0) !== expectedRevision) throw new Fault('CONFLICT');
        if (manualOrder) {
          const seen = new Set<string>();
          const pages = manualOrder.some(resource => resource.resourceType === 'page')
            ? new Set(this.listPageMetadata(spaceId).filter(page => isActiveCollectionPage(page, area, parentFolderId)).map(page => page.pageId))
            : new Set<string>();
          for (const resource of manualOrder) {
            const key = resource.resourceType + ':' + resource.resourceId;
            if (seen.has(key)) throw new Fault('INVALID_ORDER');
            seen.add(key);
            // A Space-wide page index does not establish folder membership.
            const sibling = resource.resourceType === 'folder' ? this.db.prepare(
              'SELECT 1 FROM folders WHERE space_id=? AND area=? AND parent_folder_id IS ? AND folder_id=? AND trashed_at IS NULL')
              .get(spaceId, area, parentFolderId, resource.resourceId)
              : pages.has(resource.resourceId);
            if (!sibling) throw new Fault('INVALID_ORDER');
          }
        }
        // Omitted fields keep what was saved; a view that only holds property choices starts from the default sort.
        const nextSort = sort ?? previous?.sort ?? defaultCollectionSort;
        const nextProperties = propertiesPatch ? applyPropertyPatch(previous?.properties, propertiesPatch)
          : properties === undefined ? previous?.properties : normalizePropertySettings(properties ?? undefined);
        const nextLayout = layout === undefined ? previous?.layout : layout ?? undefined;
        const result = parseCollectionView({ spaceId, area, parentFolderId, sort: nextSort,
          manualOrder: manualOrder ?? previous?.manualOrder ?? [], revision: expectedRevision + 1,
          ...(nextProperties ? { properties: nextProperties } : {}), ...(nextLayout ? { layout: nextLayout } : {}) });
        this.db.prepare(`INSERT INTO collection_views(space_id,area,parent_id,sort_key,descending,manual_order,revision,properties,layout) VALUES (?,?,?,?,?,?,?,?,?)
          ON CONFLICT(space_id,area,parent_id) DO UPDATE SET sort_key=excluded.sort_key,descending=excluded.descending,
          manual_order=excluded.manual_order,revision=excluded.revision,properties=excluded.properties,layout=excluded.layout`)
          .run(spaceId, area, parentFolderId ?? '', nextSort.key, nextSort.descending ? 1 : 0, stable(result.manualOrder), result.revision,
            result.properties ? stable(result.properties) : null, result.layout ?? null);
        return result;
      });
  }

  private folderFromRow(row: Record<string, unknown>): Folder {
    return parseFolder({
      folderId: row.folder_id, spaceId: row.space_id, area: row.area,
      parentFolderId: row.parent_folder_id, name: row.name,
      createdAt: row.created_at, updatedAt: row.updated_at, revision: row.revision,
      favorite: Boolean(row.favorite),
      status: row.trashed_at ? 'trashed' : 'active',
      ...(row.trashed_at ? { trashedAt: row.trashed_at } : {}),
      ...(row.description === null ? {} : { description: row.description }),
      ...(row.icon === null ? {} : { icon: JSON.parse(String(row.icon)) }),
      ...(row.cover === null || row.cover === undefined ? {} : { cover: JSON.parse(String(row.cover)) }),
      ...(row.default_template_id ? { defaultTemplateId: row.default_template_id } : {}),
    });
  }

  listFolders(spaceId: string, area: FolderArea, parentFolderId?: string | null, status: FolderStatusFilter = 'active'): Folder[] {
    if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
    if (parentFolderId && !this.db.prepare('SELECT 1 FROM folders WHERE space_id=? AND area=? AND folder_id=?').get(spaceId, area, parentFolderId))
      throw new Fault('FOLDER_PARENT_NOT_FOUND');
    const folders = this.db.prepare('SELECT * FROM folders WHERE space_id=? AND area=? ORDER BY name_key,folder_id').all(spaceId, area).map(row => this.folderFromRow(row));
    const statuses = resolveFolderStatuses(folders);
    return folders.map(folder => ({ ...folder, status: statuses.get(folder.folderId)! }))
      .filter(folder => (parentFolderId === undefined || folder.parentFolderId === parentFolderId) && (status === 'all' || folder.status === status));
  }

  private currentFolder(spaceId: string, folderId: string): Folder {
    const row = this.db.prepare('SELECT * FROM folders WHERE space_id=? AND folder_id=?').get(spaceId, folderId);
    if (!row) throw new Fault('FOLDER_NOT_FOUND');
    return this.listFolders(spaceId, row.area as FolderArea, undefined, 'all').find(folder => folder.folderId === folderId)!;
  }

  /** Check actual persisted membership with the existing inherited folder
   * lifecycle resolver. No UI state or independently stored status flag. */
  private pageLifecycle(spaceId:string,trashedAt:unknown,parentFolderId:unknown):{status?:'trashed';trashedAt?:string;restoreFolderId?:string} {
    if (trashedAt) return {status:'trashed',trashedAt:String(trashedAt)};
    let parent=typeof parentFolderId==='string'?parentFolderId:null;
    while(parent) { const folder=this.currentFolder(spaceId,parent); if(folder.trashedAt)return {status:'trashed',restoreFolderId:folder.folderId};parent=folder.parentFolderId; }
    return {};
  }
  noteStatus(spaceId: string, noteId: string): 'active' | 'trashed' {
    const note = this.pageMetadata(spaceId, noteId)[0];
    if (!note) throw new Fault('BROKEN_STORE');
    return note.status ?? 'active';
  }
  assertPageWritable(spaceId:string,pageId:string):void {
    const row=this.db.prepare('SELECT trashed_at,parent_folder_id FROM page_metadata WHERE space_id=? AND page_id=?').get(spaceId,pageId);
    if(row && this.pageLifecycle(spaceId,row.trashed_at,row.parent_folder_id).status==='trashed') throw new Fault('PAGE_TRASHED');
  }
  /** A day has at most one active Daily Note. Checked inside the writing transaction. */
  assertDailyDayFree(spaceId:string,day:string):void {
    if(this.db.prepare('SELECT 1 FROM page_metadata WHERE space_id=? AND daily_date=? AND trashed_at IS NULL').get(spaceId,day))
      throw new Fault('DAILY_NOTE_EXISTS');
  }
  pageRole(spaceId:string,pageId:string):PageRole {
    const row=this.db.prepare('SELECT role FROM page_metadata WHERE space_id=? AND page_id=?').get(spaceId,pageId);
    return (row?.role as PageRole|undefined)??'note';
  }
  changePageLifecycle(spaceId:string,pageId:string,expectedRevision:number,action:'trash'|'restore',operation:SpaceOperation,timestamp:string):PageMetadata {
    return this.resourceOperation(spaceId,{method:'page.'+action,pageId,expectedRevision},operation,parsePageMetadata,()=>{
      const current=this.pageMetadata(spaceId,pageId)[0];if(!current)throw new Fault('PAGE_NOT_FOUND');
      if(current.revision!==expectedRevision)throw new Fault('CONFLICT');
      if(action==='trash' && current.status==='trashed')throw new Fault('PAGE_TRASHED');
      if(action==='restore' && !current.trashedAt)throw new Fault(current.restoreFolderId?'PAGE_PARENT_TRASHED':'PAGE_NOT_TRASHED');
      if(action==='restore' && current.day)this.assertDailyDayFree(spaceId,current.day);
      this.db.prepare('UPDATE page_metadata SET trashed_at=?,metadata_revision=metadata_revision+1,updated_at=? WHERE space_id=? AND page_id=?').run(action==='trash'?timestamp:null,timestamp,spaceId,pageId);
      return this.pageMetadata(spaceId,pageId)[0]!;
    });
  }
  movePage(spaceId:string,pageId:string,expectedRevision:number,expectedHead:string,destinationSpaceId:string,parentFolderId:string|null,operation:SpaceOperation,timestamp:string,pages:readonly PageTransfer[]):PageMetadata {
    return this.resourceOperation(spaceId,{method:'page.move',pageId,expectedRevision,expectedHead,destinationSpaceId,parentFolderId},operation,parsePageMetadata,()=>{
      const current=this.pageMetadata(spaceId,pageId)[0];if(!current)throw new Fault('PAGE_NOT_FOUND');
      if(current.revision!==expectedRevision || this.storeFor(spaceId).load(pageId)?.head!==expectedHead)throw new Fault('CONFLICT');
      if(current.role==='daily-note')throw new Fault('DAILY_NOTE_NOT_MOVABLE');
      this.assertPageWritable(spaceId,pageId);if(!this.findSpace(destinationSpaceId))throw new Fault('SPACE_NOT_FOUND');
      const area=pageArea(current.role);
      if(parentFolderId)this.assertFolderParent(destinationSpaceId,area,parentFolderId);
      if(destinationSpaceId===spaceId && parentFolderId===current.parentFolderId)return current;
      const sourceCollection = pageCollectionArea(current.role, current.parentFolderId)!; // Daily Notes were refused above.
      const previousView = this.listCollectionViews(spaceId, sourceCollection).find(view => view.parentFolderId === current.parentFolderId);
      if (previousView?.manualOrder.some(item => item.resourceType === 'page' && item.resourceId === pageId))
        this.db.prepare('UPDATE collection_views SET manual_order=?,revision=revision+1 WHERE space_id=? AND area=? AND parent_id=?')
          .run(stable(previousView.manualOrder.filter(item => item.resourceType !== 'page' || item.resourceId !== pageId)), spaceId, sourceCollection, current.parentFolderId ?? '');
      if(destinationSpaceId!==spaceId)this.transferPages(spaceId,destinationSpaceId,undefined,pages,timestamp);
      this.db.prepare('UPDATE page_metadata SET parent_folder_id=?,metadata_revision=metadata_revision+?,updated_at=? WHERE space_id=? AND page_id=?')
        .run(parentFolderId,destinationSpaceId===spaceId?1:0,timestamp,destinationSpaceId,pageId);
      return this.pageMetadata(destinationSpaceId,pageId)[0]!;
    });
  }
  deletePage(spaceId:string,pageId:string,expectedRevision:number,expectedHead:string,operation:SpaceOperation,pages:readonly PageTransfer[]):PageDeletion {
    const result=this.resourceOperation(spaceId,{method:'page.delete',pageId,expectedRevision,expectedHead},operation,parsePageDeletion,()=>{
      const current=this.pageMetadata(spaceId,pageId)[0];if(!current)throw new Fault('PAGE_NOT_FOUND');
      if(current.revision!==expectedRevision || this.storeFor(spaceId).load(pageId)?.head!==expectedHead)throw new Fault('CONFLICT');
      if(current.status!=='trashed')throw new Fault('PAGE_NOT_TRASHED');
      const hashes=this.purgeFolderPages(spaceId,undefined,pages);
      for(const hash of hashes)this.retireUnusedFolderAsset(hash);
      return parsePageDeletion({spaceId,pageId,operationId:operation.id,deleted:true,pageIds:pages.map(p=>p.pageId)});
    });
    try {this.finishUnreferencedAssets();} catch {throw new Fault('OUTCOME_UNKNOWN');}
    return result;
  }

  /** Transfer the complete Core-projected page group in the same profile
   * transaction as its folder. Immutable commit provenance and root hashes
   * stay unchanged; only present-day ownership moves. */
  private transferPages(source: string, destination: string, folderIds: readonly string[] | undefined,
    pages: readonly PageTransfer[], updatedAt: string): void {
    const actualNotes = folderIds === undefined ? pages.filter(p=>p.kind==='note').map(p=>p.pageId).sort() : this.db.prepare(`SELECT page_id FROM page_metadata WHERE space_id=?
      AND parent_folder_id IN (SELECT value FROM json_each(?)) ORDER BY page_id`).all(source, stable(folderIds))
      .map(row => String(row.page_id));
    const noteIds = pages.filter(page => page.kind === 'note').map(page => page.pageId).sort();
    if (stable(actualNotes) !== stable(noteIds)) throw new Fault('PAGE_TRANSFER_CONFLICT');
    if (!pages.length) return;
    const ids = pages.map(page => page.pageId);
    if (new Set(ids).size !== ids.length) throw new Fault('PAGE_TRANSFER_CONFLICT');
    const selection = stable(ids);
    for (const page of pages) {
      const current = this.storeFor(source).load(page.pageId);
      if (!current || current.head !== page.expectedHead || current.kind !== page.kind)
        throw new Fault('PAGE_TRANSFER_CONFLICT');
      // Explicit IDs may coincide in unrelated Spaces. Refuse rather than
      // overwrite or silently change any note/task identity.
      if (this.storeFor(destination).load(page.pageId) || this.db.prepare('SELECT 1 FROM retired_pages WHERE space_id=? AND page_id=?').get(destination,page.pageId)) throw new Fault('PAGE_ID_CONFLICT');
    }
    // Attachment identities must remain unambiguous in the destination.
    // Historical image ownership is also exclusive, matching PageOperations.
    if (this.db.prepare(`SELECT 1 FROM asset_refs incoming JOIN asset_refs existing
      ON incoming.attachment_id=existing.attachment_id
      WHERE incoming.space_id=? AND incoming.page_id IN (SELECT value FROM json_each(?))
      AND existing.space_id=? AND (
        incoming.role='image' OR existing.role='image' OR (
          EXISTS(SELECT 1 FROM heads h JOIN revisions v ON v.space_id=h.space_id AND v.page_id=h.page_id AND v.sequence=h.sequence
            WHERE h.space_id=incoming.space_id AND h.page_id=incoming.page_id AND v.root_hash=incoming.root_hash)
          AND EXISTS(SELECT 1 FROM heads h JOIN revisions v ON v.space_id=h.space_id AND v.page_id=h.page_id AND v.sequence=h.sequence
            WHERE h.space_id=existing.space_id AND h.page_id=existing.page_id AND v.root_hash=existing.root_hash)
        )) LIMIT 1`).get(source,selection,destination)) throw new Fault('IMAGE_ATTACHMENT_CONFLICT');
    const hashes = this.db.prepare(`SELECT DISTINCT a.hash,a.mime,a.bytes FROM asset_objects a WHERE a.hash IN (
      SELECT hash FROM asset_refs WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))
      UNION SELECT icon_hash FROM page_metadata WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))
      UNION SELECT json_extract(receipt,'$.preparedAsset') FROM commits WHERE prepared_space_id=?
        AND json_extract(receipt,'$.pageId') IN (SELECT value FROM json_each(?))
    )`).all(source, selection, source, selection, source, selection);
    for (const { hash, mime, bytes } of hashes)
      this.registerAsset(destination, String(hash), parseAssetMeta({ mime, bytes }));
    // All affected composite keys are changed in the existing atomic profile
    // transaction. Deferred FK checks validate the final state at COMMIT;
    // no unconstrained writes or intermediate visible copy.
    this.db.exec('PRAGMA defer_foreign_keys=ON');
    for (const table of ['roots','asset_refs','revisions','heads','protections','page_metadata'])
      this.db.prepare(`UPDATE ${table} SET space_id=? WHERE space_id=?
        AND page_id IN (SELECT value FROM json_each(?))`).run(destination, source, selection);
    this.db.prepare(`UPDATE page_metadata SET metadata_revision=metadata_revision+1,updated_at=?
      WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))`).run(updatedAt,destination,selection);
    this.db.prepare(`UPDATE resource_activity SET space_id=? WHERE space_id=? AND resource_type='page'
      AND resource_id IN (SELECT value FROM json_each(?))`).run(destination, source, selection);
    this.db.prepare(`UPDATE commits SET prepared_space_id=? WHERE prepared_space_id=?
      AND json_extract(receipt,'$.pageId') IN (SELECT value FROM json_each(?))`).run(destination, source, selection);
    // Keep immutable objects and any grants still needed by other current,
    // historical, protected or prepared references.
    for (const { hash } of hashes) this.retireUnusedFolderAsset(String(hash));
  }

  private assertActiveFolder(spaceId: string, folderId: string): void {
    if (this.currentFolder(spaceId, folderId).status !== 'active') throw new Fault('FOLDER_INACTIVE');
  }

  assertFolderOperationAvailable(spaceId: string, operation: SpaceOperation): void {
    const retired = this.db.prepare('SELECT actor_id,kind FROM folder_retired_operations WHERE space_id=? AND operation_id=?').get(spaceId, operation.id);
    if (retired) throw new Fault(retired.actor_id !== operation.actorId ? 'OPERATION_NOT_OWNED'
      : retired.kind === 'superseded' ? 'OPERATION_ID_REUSED' : 'FOLDER_DELETED');
  }

  /** A template lives in the templates area (its own folders and root), every other note in the notes area. */
  assertNoteDestination(spaceId:string,parentFolderId:string,role:PageRole='note'):void {this.assertFolderParent(spaceId,pageArea(role),parentFolderId);}
  private assertFolderParent(spaceId: string, area: FolderArea, parentFolderId: string): void {
    if (!this.db.prepare('SELECT 1 FROM folders WHERE space_id=? AND area=? AND folder_id=?')
        .get(spaceId, area, parentFolderId)) throw new Fault('FOLDER_PARENT_NOT_FOUND');
    this.assertActiveFolder(spaceId, parentFolderId);
  }

  createFolder(input: NewFolder, operation: SpaceOperation, createdAt: string): Folder {
    return this.writeProfile(() => {
      const { spaceId, area, parentFolderId, name, nameKey, description, icon } = input;
      const request = stable(input);
      this.assertFolderOperationAvailable(spaceId, operation);
      const edit = this.db.prepare('SELECT actor_id FROM folder_operations WHERE space_id=? AND operation_id=?')
        .get(spaceId, operation.id);
      if (edit) throw new Fault(edit.actor_id === operation.actorId ? 'OPERATION_ID_REUSED' : 'OPERATION_NOT_OWNED');

      const prior = this.db.prepare('SELECT * FROM folder_creations WHERE space_id=? AND operation_id=?')
        .get(spaceId, operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.request !== request) throw new Fault('OPERATION_ID_REUSED');
        return parseFolder(JSON.parse(String(prior.result)));
      }
      if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
      if (parentFolderId) this.assertFolderParent(spaceId, area, parentFolderId);
      const folder = parseFolder({
        folderId: randomUUID(), spaceId, area, parentFolderId, name, createdAt,
        updatedAt: createdAt, revision: 1, favorite: false, status: 'active', ...(description ? { description } : {}), ...(icon ? { icon } : {}),
      });
      const iconHash = icon && 'hash' in icon ? icon.hash : null;
      if (icon && 'hash' in icon) this.registerAsset(spaceId, icon.hash, { mime: icon.mime, bytes: icon.bytes });
      this.db.prepare('INSERT INTO folders(folder_id,space_id,area,parent_folder_id,name,name_key,description,icon,icon_hash,created_at,updated_at,revision) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
        folder.folderId, spaceId, area, parentFolderId, name, nameKey, description ?? null,
        icon ? stable(icon) : null, iconHash, createdAt, createdAt, folder.revision);
      this.db.prepare('INSERT INTO folder_creations VALUES (?,?,?,?,?)')
        .run(spaceId, operation.id, operation.actorId, request, stable(folder));
      return folder;
    });
  }

  updateFolder(spaceId: string, folderId: string, expectedRevision: number, patch: FolderPatch,
    operation: SpaceOperation, updatedAt: string): FolderUpdateOutcome {
    return this.writeProfile(() => {
      if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
      const request = stable({ folderId, expectedRevision, patch });
      this.assertFolderOperationAvailable(spaceId, operation);
      const creation = this.db.prepare('SELECT actor_id FROM folder_creations WHERE space_id=? AND operation_id=?')
        .get(spaceId, operation.id);
      if (creation) throw new Fault(creation.actor_id === operation.actorId ? 'OPERATION_ID_REUSED' : 'OPERATION_NOT_OWNED');

      const prior = this.db.prepare('SELECT * FROM folder_operations WHERE space_id=? AND operation_id=?')
        .get(spaceId, operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.request !== request) throw new Fault('OPERATION_ID_REUSED');
        return { folder: parseFolder(JSON.parse(String(prior.result))), replayed: true };
      }
      const row = this.db.prepare('SELECT * FROM folders WHERE space_id=? AND folder_id=?').get(spaceId, folderId);
      if (!row) throw new Fault('FOLDER_NOT_FOUND');
      const folder = this.folderFromRow(row);
      if (folder.revision !== expectedRevision) throw new Fault('CONFLICT');
      this.assertActiveFolder(spaceId, folderId);
      if (patch.favorite !== undefined)
        this.db.prepare('UPDATE folders SET favorite=? WHERE folder_id=?').run(patch.favorite ? 1 : 0, folderId);
      if (patch.defaultTemplateId !== undefined) {
        // Only a Notes folder has one, and only a live template of this Space can be chosen; null clears it.
        if (patch.defaultTemplateId !== null) {
          if (row.area !== 'notes') throw new Fault('FOLDER_HAS_NO_DEFAULT_TEMPLATE');
          const template = this.db.prepare("SELECT trashed_at,parent_folder_id FROM page_metadata WHERE space_id=? AND page_id=? AND role='template'").get(spaceId, patch.defaultTemplateId);
          if (!template || this.pageLifecycle(spaceId, template.trashed_at, template.parent_folder_id).status === 'trashed') throw new Fault('NOT_A_TEMPLATE');
        }
        this.db.prepare('UPDATE folders SET default_template_id=? WHERE folder_id=?').run(patch.defaultTemplateId, folderId);
      }
      if (patch.name !== undefined) {
        this.db.prepare('UPDATE folders SET name=?,name_key=? WHERE folder_id=?')
          .run(patch.name, patch.nameKey!, folderId);
      }
      if (patch.description !== undefined)
        this.db.prepare('UPDATE folders SET description=? WHERE folder_id=?').run(patch.description, folderId);
      if (patch.icon !== undefined) {
        const icon = patch.icon;
        const iconHash = icon && 'hash' in icon ? icon.hash : null;
        if (icon && 'hash' in icon) this.registerAsset(spaceId, icon.hash, { mime: icon.mime, bytes: icon.bytes });
        this.db.prepare('UPDATE folders SET icon=?,icon_hash=? WHERE folder_id=?')
          .run(icon ? stable(icon) : null, iconHash, folderId);
      }
      if (patch.cover !== undefined) {
        const cover = patch.cover;
        const coverHash = cover?.provider === 'asset' ? cover.hash : null;
        if (cover?.provider === 'asset') this.registerAsset(spaceId, cover.hash, { mime: cover.mime, bytes: cover.bytes });
        this.db.prepare('UPDATE folders SET cover=?,cover_hash=? WHERE folder_id=?')
          .run(cover ? stable(cover) : null, coverHash, folderId);
      }
      this.db.prepare('UPDATE folders SET updated_at=?,revision=revision+1 WHERE folder_id=?').run(updatedAt, folderId);
      const saved = this.folderFromRow(this.db.prepare('SELECT * FROM folders WHERE folder_id=?').get(folderId)!);
      this.db.prepare('INSERT INTO folder_operations VALUES (?,?,?,?,?)')
        .run(spaceId, operation.id, operation.actorId, request, stable(saved));
      return { folder: saved, replayed: false, previousCover: folder.cover };
    });
  }

  moveFolder(spaceId: string, folderId: string, expectedRevision: number, destinationSpaceId: string,
    parentFolderId: string | null, operation: SpaceOperation, updatedAt: string, position?: FolderPosition, pages: readonly PageTransfer[] = [], pageSiblings: readonly PageSortProjection[] = []): Folder {
    return this.writeProfile(() => {
      if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
      const request = stable({ folderId, expectedRevision, destinationSpaceId, parentFolderId, ...(position ? { position } : {}) });
      this.assertFolderOperationAvailable(spaceId, operation);
      const creation = this.db.prepare('SELECT actor_id FROM folder_creations WHERE space_id=? AND operation_id=?')
        .get(spaceId, operation.id);
      if (creation) throw new Fault(creation.actor_id === operation.actorId ? 'OPERATION_ID_REUSED' : 'OPERATION_NOT_OWNED');
      const prior = this.db.prepare('SELECT * FROM folder_operations WHERE space_id=? AND operation_id=?')
        .get(spaceId, operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.request !== request) throw new Fault('OPERATION_ID_REUSED');
        return parseFolder(JSON.parse(String(prior.result)));
      }
      if (!this.findSpace(destinationSpaceId)) throw new Fault('SPACE_NOT_FOUND');
      const row = this.db.prepare('SELECT * FROM folders WHERE space_id=? AND folder_id=?').get(spaceId, folderId);
      if (!row) throw new Fault('FOLDER_NOT_FOUND');
      const folder = this.folderFromRow(row);
      if (folder.revision !== expectedRevision) throw new Fault('CONFLICT');
      this.assertActiveFolder(spaceId, folderId);
      if (parentFolderId) this.assertFolderParent(destinationSpaceId, folder.area, parentFolderId);
      // Materialize before updating Space IDs: every descendant is transferred in
      // one statement so composite parent foreign keys remain valid throughout.
      const subtree = `WITH RECURSIVE subtree(folder_id) AS MATERIALIZED (
        SELECT folder_id FROM folders WHERE space_id=? AND folder_id=?
        UNION SELECT child.folder_id FROM folders child JOIN subtree parent
          ON child.parent_folder_id=parent.folder_id WHERE child.space_id=?
      )`;
      const descendants = this.db.prepare(subtree + ' SELECT folders.* FROM folders JOIN subtree USING(folder_id)')
        .all(spaceId, folderId, spaceId);
      const destinationError = folderMoveError(folder, [...this.listFolders(spaceId, folder.area, undefined, 'all'),
        ...(destinationSpaceId !== spaceId ? this.listFolders(destinationSpaceId, folder.area, undefined, 'all') : [])], destinationSpaceId, parentFolderId);
      if (destinationError) throw new Fault(destinationError);
      let placement: CollectionView | undefined;
      if (position) {
        const view = this.listCollectionViews(destinationSpaceId, folder.area).find(view => view.parentFolderId === parentFolderId);
        if ((view?.revision ?? 0) !== position.expectedViewRevision) throw new Fault('CONFLICT');
        const siblings = this.listFolders(destinationSpaceId, folder.area, parentFolderId);
        if (position.anchorFolderId === folderId || !siblings.some(sibling => sibling.folderId === position.anchorFolderId))
          throw new Fault('INVALID_ORDER');
        const dates = new Map(this.listResourceMetadata(destinationSpaceId).map(item => [item.resourceType + ':' + item.resourceId, item]));
        const actualPages = this.listPageMetadata(destinationSpaceId).filter(page =>
          isActiveCollectionPage(page, folder.area, parentFolderId));
        if (stable(actualPages.map(page => page.pageId).sort()) !== stable(pageSiblings.map(page => page.pageId).sort()) ||
          pageSiblings.some(page => this.storeFor(destinationSpaceId).load(page.pageId)?.head !== page.expectedHead))
          throw new Fault('PAGE_TRANSFER_CONFLICT');
        const mixedSiblings = [
          ...siblings.map(sibling => ({ ...dates.get('folder:' + sibling.folderId), resourceType: 'folder' as const, resourceId: sibling.folderId, title: sibling.name })),
          ...pageSiblings.map(page => ({ ...dates.get('page:' + page.pageId), resourceType: 'page' as const, resourceId: page.pageId, title: page.title })),
        ];
        const manualOrder = placeResource(mixedSiblings,
          { resourceType: 'folder', resourceId: folderId }, { resourceType: 'folder', resourceId: position.anchorFolderId }, position.edge,
          view?.sort, view?.manualOrder);
        placement = parseCollectionView({ spaceId: destinationSpaceId, area: folder.area, parentFolderId,
          sort: { key: 'manual', descending: false }, manualOrder, revision: position.expectedViewRevision + 1 });
      }
      if (spaceId !== destinationSpaceId || folder.parentFolderId !== parentFolderId) {
        const previous = this.listCollectionViews(spaceId, folder.area).find(view => view.parentFolderId === folder.parentFolderId);
        if (previous?.manualOrder.some(item => item.resourceType === 'folder' && item.resourceId === folderId)) {
          this.db.prepare('UPDATE collection_views SET manual_order=?,revision=revision+1 WHERE space_id=? AND area=? AND parent_id=?')
            .run(stable(previous.manualOrder.filter(item => item.resourceType !== 'folder' || item.resourceId !== folderId)),
              spaceId, folder.area, folder.parentFolderId ?? '');
        }
      }
      if (spaceId !== destinationSpaceId) {
        this.transferPages(spaceId, destinationSpaceId, descendants.map(row => String(row.folder_id)), pages, updatedAt);
        for (const child of descendants) {
          if (child.icon_hash !== null) {
            const icon = parseSpaceAvatar(JSON.parse(String(child.icon)));
            if ('hash' in icon) this.registerAsset(destinationSpaceId, icon.hash, { mime: icon.mime, bytes: icon.bytes });
          }
          if (child.cover_hash !== null && child.cover_hash !== undefined) {
            const cover = parseFolderCover(JSON.parse(String(child.cover)));
            if (cover.provider === 'asset') this.registerAsset(destinationSpaceId, cover.hash, { mime: cover.mime, bytes: cover.bytes });
          }
        }
        this.db.prepare(subtree + ` UPDATE resource_activity SET space_id=? WHERE space_id=? AND resource_type='folder'
          AND resource_id IN (SELECT folder_id FROM subtree)`).run(spaceId, folderId, spaceId, destinationSpaceId, spaceId);
        this.db.prepare(subtree + ` UPDATE collection_views SET space_id=? WHERE space_id=?
          AND parent_id IN (SELECT folder_id FROM subtree)`).run(spaceId, folderId, spaceId, destinationSpaceId, spaceId);
        this.db.prepare(subtree + ` UPDATE folders SET space_id=?,
          parent_folder_id=CASE WHEN folder_id=? THEN ? ELSE parent_folder_id END,
          updated_at=?,revision=revision+1 WHERE folder_id IN (SELECT folder_id FROM subtree)`)
          .run(spaceId, folderId, spaceId, destinationSpaceId, folderId, parentFolderId, updatedAt);
      } else if (folder.parentFolderId !== parentFolderId) {
        this.db.prepare('UPDATE folders SET parent_folder_id=?,updated_at=?,revision=revision+1 WHERE folder_id=?')
          .run(parentFolderId, updatedAt, folderId);
      }
      if (placement) this.db.prepare(`INSERT INTO collection_views(space_id,area,parent_id,sort_key,descending,manual_order,revision) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(space_id,area,parent_id) DO UPDATE SET sort_key=excluded.sort_key,descending=excluded.descending,manual_order=excluded.manual_order,revision=excluded.revision`)
        .run(destinationSpaceId, folder.area, parentFolderId ?? '', 'manual', 0, stable(placement.manualOrder), placement.revision);
      const saved = this.folderFromRow(this.db.prepare('SELECT * FROM folders WHERE folder_id=?').get(folderId)!);
      this.db.prepare('INSERT INTO folder_operations VALUES (?,?,?,?,?)')
        .run(spaceId, operation.id, operation.actorId, request, stable(saved));
      return saved;
    });
  }

  changeFolderLifecycle(spaceId: string, folderId: string, expectedRevision: number,
    action: 'trash' | 'restore', operation: SpaceOperation, timestamp: string): Folder {
    return this.writeProfile(() => {
      if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
      this.assertFolderOperationAvailable(spaceId, operation);
      const request = stable({ method: 'folder.' + action, folderId, expectedRevision });
      const creation = this.db.prepare('SELECT actor_id FROM folder_creations WHERE space_id=? AND operation_id=?').get(spaceId, operation.id);
      if (creation) throw new Fault(creation.actor_id === operation.actorId ? 'OPERATION_ID_REUSED' : 'OPERATION_NOT_OWNED');
      const prior = this.db.prepare('SELECT * FROM folder_operations WHERE space_id=? AND operation_id=?').get(spaceId, operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.request !== request) throw new Fault('OPERATION_ID_REUSED');
        return parseFolder(JSON.parse(String(prior.result)));
      }
      const folder = this.currentFolder(spaceId, folderId);
      if (folder.revision !== expectedRevision) throw new Fault('CONFLICT');
      if (action === 'restore' && !folder.trashedAt)
        throw new Fault(folder.status === 'active' ? 'FOLDER_NOT_INACTIVE' : 'FOLDER_PARENT_INACTIVE');
      if (action === 'trash' && folder.status !== 'active') throw new Fault('FOLDER_INACTIVE');
      this.db.prepare('UPDATE folders SET trashed_at=?,updated_at=?,revision=revision+1 WHERE folder_id=?')
        .run(action === 'trash' ? timestamp : null, timestamp, folderId);
      const result = this.currentFolder(spaceId, folderId);
      this.db.prepare('INSERT INTO folder_operations VALUES (?,?,?,?,?)').run(spaceId, operation.id, operation.actorId, request, stable(result));
      return result;
    });
  }

  deleteFolder(spaceId: string, folderId: string, expectedRevision: number, confirmationName: string, operation: SpaceOperation, pages: readonly PageTransfer[] = []): FolderDeletion {
    const requestHash = digest(stable({ method: 'folder.delete', folderId, expectedRevision, confirmationName }));
    const result = this.writeProfile(() => {
      if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
      const retired = this.db.prepare('SELECT * FROM folder_retired_operations WHERE space_id=? AND operation_id=?').get(spaceId, operation.id);
      if (retired) {
        if (retired.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (retired.kind !== 'purge' || retired.request_hash !== requestHash) throw new Fault('OPERATION_ID_REUSED');
        return parseFolderDeletion(JSON.parse(String(retired.result)));
      }
      for (const table of ['folder_creations', 'folder_operations']) {
        const prior = this.db.prepare('SELECT actor_id FROM ' + table + ' WHERE space_id=? AND operation_id=?').get(spaceId, operation.id);
        if (prior) throw new Fault(prior.actor_id === operation.actorId ? 'OPERATION_ID_REUSED' : 'OPERATION_NOT_OWNED');
      }
      const folder = this.currentFolder(spaceId, folderId);
      if (folder.revision !== expectedRevision) throw new Fault('CONFLICT');
      if (folder.status !== 'trashed') throw new Fault('FOLDER_NOT_TRASHED');
      if (folder.name !== confirmationName) throw new Fault('FOLDER_NAME_MISMATCH');
      const subtree = this.db.prepare(`WITH RECURSIVE subtree(folder_id) AS (
        SELECT folder_id FROM folders WHERE space_id=? AND folder_id=? UNION
        SELECT f.folder_id FROM folders f JOIN subtree p ON f.parent_folder_id=p.folder_id WHERE f.space_id=?
      ) SELECT f.* FROM folders f JOIN subtree USING(folder_id)`).all(spaceId, folderId, spaceId);
      const ids = new Set(subtree.map(row => String(row.folder_id)));
      const candidates = new Set<string>();
      const candidate = (hash: unknown) => { if (typeof hash === 'string') candidates.add(hash); };
      for (const row of subtree) { candidate(row.icon_hash); candidate(row.cover_hash); }
      for (const hash of this.purgeFolderPages(spaceId, [...ids], pages)) candidate(hash);
      // Scrub earlier locations/metadata too: moved folders keep stable IDs.
      for (const table of ['folder_creations', 'folder_operations']) {
        for (const row of this.db.prepare('SELECT * FROM ' + table).all()) {
          const previous = JSON.parse(String(row.result));
          if (!ids.has(previous.folderId)) continue;
          candidate(previous.icon?.hash);
          candidate(previous.cover?.hash);
          this.db.prepare('INSERT INTO folder_retired_operations VALUES (?,?,?,?,?,NULL)').run(
            row.space_id!, row.operation_id!, row.actor_id!, digest(String(row.request)), 'retired');
          this.db.prepare('DELETE FROM ' + table + ' WHERE space_id=? AND operation_id=?').run(row.space_id!, row.operation_id!);
        }
      }
      for (const view of this.db.prepare('SELECT * FROM collection_views').all()) {
        const order = JSON.parse(String(view.manual_order)) as ResourceRef[];
        const next = order.filter(item => item.resourceType !== 'folder' || !ids.has(item.resourceId));
        if (next.length !== order.length) this.db.prepare('UPDATE collection_views SET manual_order=?,revision=revision+1 WHERE space_id=? AND area=? AND parent_id=?')
          .run(stable(next), view.space_id!, view.area!, view.parent_id!);
      }
      for (const row of this.db.prepare('SELECT * FROM resource_operations').all()) {
        const result = JSON.parse(String(row.result));
        if ('sourceId' in result) continue; // Duplicate replay identities contain no source content.
        // Canonical receipts describe accepted activity/views. Request
        // fingerprints are opaque and cannot safely be decoded as JSON.
        if ((result.resourceType === 'folder' && ids.has(result.resourceId)) || ids.has(result.parentFolderId) ||
            result.manualOrder?.some((item: ResourceRef) => item.resourceType === 'folder' && ids.has(item.resourceId)))
          this.db.prepare('DELETE FROM resource_operations WHERE space_id=? AND operation_id=?').run(row.space_id!, row.operation_id!);
      }
      // Immediate parent references require children before parents; one statement removes the whole set.
      this.db.prepare(`WITH RECURSIVE subtree(folder_id) AS (
        SELECT folder_id FROM folders WHERE space_id=? AND folder_id=? UNION
        SELECT f.folder_id FROM folders f JOIN subtree p ON f.parent_folder_id=p.folder_id WHERE f.space_id=?
      ) DELETE FROM folders WHERE folder_id IN (SELECT folder_id FROM subtree)`).run(spaceId, folderId, spaceId);
      for (const hash of candidates) this.retireUnusedFolderAsset(hash);
      const receipt = parseFolderDeletion({ spaceId, folderId, operationId: operation.id, deleted: true, deletedFolders: ids.size });
      this.db.prepare('INSERT INTO folder_retired_operations VALUES (?,?,?,?,?,?)')
        .run(spaceId, operation.id, operation.actorId, requestHash, 'purge', stable(receipt));
      return receipt;
    });
    try { this.finishUnreferencedAssets(); }
    catch { throw new Fault('OUTCOME_UNKNOWN'); }
    return result;
  }

  private purgeFolderPages(spaceId: string, folderIds: readonly string[] | undefined, pages: readonly PageTransfer[]): string[] {
    const notes = folderIds === undefined ? pages.filter(p=>p.kind==='note').map(p=>p.pageId).sort() : this.db.prepare(`SELECT page_id FROM page_metadata WHERE space_id=?
      AND parent_folder_id IN (SELECT value FROM json_each(?)) ORDER BY page_id`).all(spaceId, stable(folderIds))
      .map(row => String(row.page_id));
    if (stable(notes) !== stable(pages.filter(page => page.kind === 'note').map(page => page.pageId).sort()))
      throw new Fault('PAGE_TRANSFER_CONFLICT');
    if (!pages.length) return [];
    const ids = pages.map(page => page.pageId), selection = stable(ids);
    for (const page of pages)
      if (this.storeFor(spaceId).load(page.pageId)?.head !== page.expectedHead) throw new Fault('PAGE_TRANSFER_CONFLICT');
    const assets = new Set<string>();
    for (const row of this.db.prepare(`SELECT hash FROM asset_refs WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))
      UNION SELECT icon_hash AS hash FROM page_metadata WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))
      UNION SELECT json_extract(receipt,'$.preparedAsset') AS hash FROM commits WHERE prepared_space_id=?
        AND json_extract(receipt,'$.pageId') IN (SELECT value FROM json_each(?))`).all(spaceId,selection,spaceId,selection,spaceId,selection))
      if (typeof row.hash === 'string') assets.add(row.hash);
    // Minimal tombstones retain idempotency without retaining purged content.
    const commits = this.db.prepare(`SELECT DISTINCT c.* FROM commits c WHERE
      (prepared_space_id=? AND json_extract(receipt,'$.pageId') IN (SELECT value FROM json_each(?)))
      OR EXISTS(SELECT 1 FROM revisions r WHERE r.commit_space_id=c.space_id AND r.sequence=c.sequence
        AND r.space_id=? AND r.page_id IN (SELECT value FROM json_each(?)))
      OR EXISTS(SELECT 1 FROM protections p WHERE p.commit_space_id=c.space_id AND p.sequence=c.sequence
        AND p.space_id=? AND p.page_id IN (SELECT value FROM json_each(?)))`)
      .all(spaceId,selection,spaceId,selection,spaceId,selection);
    for (const page of pages)
      this.db.prepare('INSERT OR IGNORE INTO retired_pages VALUES(?,?)').run(spaceId,page.pageId);
    for (const c of commits) if (this.findSpace(String(c.space_id)))
      this.db.prepare('INSERT OR IGNORE INTO retired_page_operations VALUES(?,?,?,?)')
        .run(c.space_id!,c.operation_id!,c.actor_id!,c.fingerprint!);
    for (const row of this.db.prepare('SELECT * FROM resource_operations').all()) {
      const result = JSON.parse(String(row.result));
      // Duplicate receipts contain IDs only and no pageId/content. Their
      // retry identity survives source purge. Inspect the canonical receipt,
      // not a potentially non-JSON request fingerprint.
      if ((result.pageId && ids.includes(result.pageId)) && row.space_id === spaceId) {
        const hash = result.icon?.hash;
        if (typeof hash === 'string') assets.add(hash);
        this.db.prepare('DELETE FROM resource_operations WHERE space_id=? AND operation_id=?').run(row.space_id!,row.operation_id!);
      }
    }
    this.db.prepare(`INSERT INTO retired_revisions SELECT commit_space_id,sequence,page_id,root_hash
      FROM revisions WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))`).run(spaceId,selection);
    for (const table of ['asset_refs','heads','protections','revisions','roots'])
      this.db.prepare(`DELETE FROM ${table} WHERE space_id=? AND page_id IN (SELECT value FROM json_each(?))`).run(spaceId, selection);
    for (const c of commits)
      this.db.prepare(`DELETE FROM commits WHERE space_id=? AND sequence=?
        AND NOT EXISTS(SELECT 1 FROM revisions r WHERE r.commit_space_id=commits.space_id AND r.sequence=commits.sequence)
        AND NOT EXISTS(SELECT 1 FROM protections p WHERE p.commit_space_id=commits.space_id AND p.sequence=commits.sequence)`)
        .run(c.space_id!, c.sequence!);
    for (const view of this.db.prepare('SELECT * FROM collection_views WHERE space_id=?').all(spaceId)) {
      const previous = JSON.parse(String(view.manual_order)) as ResourceRef[];
      const next = previous.filter(item => item.resourceType !== 'page' || !ids.includes(item.resourceId));
      if (next.length !== previous.length)
        this.db.prepare('UPDATE collection_views SET manual_order=?,revision=revision+1 WHERE space_id=? AND area=? AND parent_id=?')
          .run(stable(next),spaceId,view.area!,view.parent_id!);
    }
    return [...assets];
  }

  private retireUnusedFolderAsset(hash: string): void {
    // A move can leave a grant in a former or destination Space without a
    // matching receipt there. Consider every grant for this candidate only.
    // Preserve current and historical references, including prepared page media
    // and historical Space avatars (not all grants are folder-owned).
    const referenced = this.db.prepare(`SELECT 1 FROM folders WHERE space_id=? AND icon_hash=?
      UNION ALL SELECT 1 FROM space_avatars WHERE space_id=? AND hash=?
      UNION ALL SELECT 1 FROM page_metadata WHERE space_id=? AND icon_hash=?
      UNION ALL SELECT 1 FROM resource_operations WHERE space_id=? AND CASE WHEN json_valid(request) THEN json_extract(request,'$.method') END='page.metadata.update' AND json_extract(result,'$.icon.hash')=?
      UNION ALL SELECT 1 FROM asset_refs WHERE space_id=? AND hash=?
      UNION ALL SELECT 1 FROM folder_creations WHERE space_id=? AND json_extract(result,'$.icon.hash')=?
      UNION ALL SELECT 1 FROM folder_operations WHERE space_id=? AND json_extract(result,'$.icon.hash')=?
      UNION ALL SELECT 1 FROM folders WHERE space_id=? AND cover_hash=?
      UNION ALL SELECT 1 FROM folder_creations WHERE space_id=? AND json_extract(result,'$.cover.hash')=?
      UNION ALL SELECT 1 FROM folder_operations WHERE space_id=? AND json_extract(result,'$.cover.hash')=?
      UNION ALL SELECT 1 FROM space_creations WHERE space_id=? AND json_extract(avatar,'$.hash')=?
      UNION ALL SELECT 1 FROM space_updates WHERE space_id=? AND json_extract(avatar,'$.hash')=?
      UNION ALL SELECT 1 FROM space_operations WHERE json_extract(result,'$.spaceId')=? AND json_extract(result,'$.avatar.hash')=?
      UNION ALL SELECT 1 FROM commits WHERE prepared_space_id=? AND json_extract(receipt,'$.preparedAsset')=? LIMIT 1`);
    for (const { space_id: spaceId } of this.db.prepare('SELECT space_id FROM space_assets WHERE hash=?').all(hash)) {
      const args = Array.from({ length: 14 }, () => [spaceId!, hash]).flat();
      if (!referenced.get(...args))
        this.db.prepare('DELETE FROM space_assets WHERE space_id=? AND hash=?').run(spaceId!, hash);
    }
    if (!this.db.prepare('SELECT 1 FROM space_assets WHERE hash=?').get(hash)) {
      this.db.prepare('DELETE FROM asset_objects WHERE hash=?').run(hash);
      this.db.prepare('INSERT OR IGNORE INTO unreferenced_assets VALUES (?)').run(hash);
    }
  }

  private finishUnreferencedAssets(): void {
    const hashes = this.db.prepare('SELECT hash FROM unreferenced_assets').all().map(row => String(row.hash));
    purgeAssetFiles(this.directory, hashes, hash => Boolean(this.db.prepare('SELECT 1 FROM space_assets WHERE hash=?').get(hash)));
    this.writeProfile(() => { for (const hash of hashes) this.db.prepare('DELETE FROM unreferenced_assets WHERE hash=?').run(hash); });
    const checkpoint = this.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    if (checkpoint?.busy) throw new Fault('STORE_UNAVAILABLE');
  }

  folderIconAsset(spaceId: string, folderId: string, hash: string): AssetMeta {
    const row = this.db.prepare('SELECT icon FROM folders WHERE space_id=? AND folder_id=? AND icon_hash=?')
      .get(spaceId, folderId, hash);
    if (!row) throw new Fault('FOLDER_ICON_NOT_FOUND');
    const icon = parseSpaceAvatar(JSON.parse(String(row.icon)));
    if (!('hash' in icon) || icon.hash !== hash) throw new Fault('FOLDER_ICON_NOT_FOUND');
    return { mime: icon.mime, bytes: icon.bytes };
  }

  folderCoverAsset(spaceId: string, folderId: string, hash: string): AssetMeta {
    const row = this.db.prepare('SELECT cover FROM folders WHERE space_id=? AND folder_id=? AND cover_hash=?')
      .get(spaceId, folderId, hash);
    if (!row) throw new Fault('FOLDER_COVER_NOT_FOUND');
    const cover = parseFolderCover(JSON.parse(String(row.cover)));
    if (cover.provider !== 'asset' || cover.hash !== hash) throw new Fault('FOLDER_COVER_NOT_FOUND');
    return { mime: cover.mime, bytes: cover.bytes };
  }

  readFolderCover(spaceId: string, folderId: string, hash: string): { mime: string; bytes: Uint8Array } {
    const asset = this.folderCoverAsset(spaceId, folderId, hash);
    return { mime: asset.mime, bytes: readObject({ dir: this.directory }, hash, asset) };
  }

  readFolderIcon(spaceId: string, folderId: string, hash: string): { mime: string; bytes: Uint8Array } {
    const asset = this.folderIconAsset(spaceId, folderId, hash);
    return { mime: asset.mime, bytes: readObject({ dir: this.directory }, hash, asset) };
  }

  assertSpaceCreationAvailable(operation: SpaceOperation): void {
    const retired = this.db.prepare('SELECT actor_id FROM retired_space_creations WHERE operation_id=?').get(operation.id);
    if (retired) throw new Fault(retired.actor_id === operation.actorId ? 'SPACE_DELETED' : 'OPERATION_NOT_OWNED');
  }

  createSpace(name: string, operation?: SpaceOperation, avatar?: SpaceAvatar, createdAt: string | null = null): Space {
    const displayName = name.trim();
    if (!displayName) throw new Fault('INVALID_SPACE_NAME');
    parseSpaceCreatedAt(createdAt);
    return this.writeProfile(() => {
      if (operation) this.assertSpaceCreationAvailable(operation);
      const savedAvatar = avatar ? stable(avatar) : null;
      const prior = operation && this.db.prepare(
        'SELECT space_id,display_name,actor_id,avatar,created_at FROM space_creations WHERE operation_id=?'
      ).get(operation.id);
      if (prior) {
        if (prior.actor_id !== operation?.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.display_name !== displayName || prior.avatar !== savedAvatar)
          throw new Fault('OPERATION_ID_REUSED');
        return { spaceId: String(prior.space_id), displayName, createdAt: parseSpaceCreatedAt(prior.created_at), ...(avatar ? { avatar } : {}) };
      }
      const created = this.insertSpace(randomUUID(), displayName, createdAt);
      if (avatar) this.saveAvatar(created.spaceId, avatar);
      if (operation) this.db.prepare('INSERT INTO space_creations(operation_id,space_id,display_name,actor_id,avatar,created_at) VALUES (?,?,?,?,?,?)')
        .run(operation.id, created.spaceId, displayName, operation.actorId, savedAvatar, created.createdAt);
      return { ...created, ...(avatar ? { avatar } : {}) };
    });
  }

  updateSpaceAvatar(spaceId: string, avatar: SpaceAvatar | null, operation: SpaceOperation): Space {
    return this.writeProfile(() => {
      const space = this.findSpace(spaceId);
      if (!space) throw new Fault('SPACE_NOT_FOUND');
      const savedAvatar = avatar ? stable(avatar) : null;
      const prior = this.db.prepare('SELECT * FROM space_updates WHERE operation_id=?').get(operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.space_id !== spaceId || prior.avatar !== savedAvatar)
          throw new Fault('OPERATION_ID_REUSED');
        return JSON.parse(String(prior.result)) as Space;
      }
      this.saveAvatar(spaceId, avatar);
      const result = { spaceId, displayName: space.displayName, createdAt: space.createdAt, ...(avatar ? { avatar } : {}) };
      this.db.prepare('INSERT INTO space_updates VALUES (?,?,?,?,?)')
        .run(operation.id, spaceId, operation.actorId, savedAvatar, stable(result));
      return result;
    });
  }

  private spaceOperation(
    request: { method: string; spaceId: string; name?: string },
    operation: SpaceOperation,
    change: (space: Space) => void
  ): Space {
    return this.writeProfile(() => {
      const fingerprint = stable(request);
      const prior = this.db.prepare('SELECT * FROM space_operations WHERE operation_id=?').get(operation.id);
      if (prior) {
        if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
        if (prior.request !== fingerprint) throw new Fault('OPERATION_ID_REUSED');
        return JSON.parse(String(prior.result)) as Space;
      }
      const space = this.findSpace(request.spaceId);
      if (!space) throw new Fault('SPACE_NOT_FOUND');
      change(space);
      const result = this.findSpace(request.spaceId)!;
      this.db.prepare('INSERT INTO space_operations VALUES (?,?,?,?)')
        .run(operation.id, operation.actorId, fingerprint, stable(result));
      return result;
    });
  }

  renameSpace(spaceId: string, name: string, operation: SpaceOperation): Space {
    const displayName = name.trim();
    if (!displayName || displayName.length > 4096) throw new Fault('INVALID_SPACE_NAME');
    return this.spaceOperation({ method: 'rename', spaceId, name: displayName }, operation, () => {
      this.db.prepare('UPDATE spaces SET display_name=? WHERE space_id=?').run(displayName, spaceId);
    });
  }

  deleteSpace(spaceId: string, confirmationName: string, operation: SpaceOperation): SpaceDeletion {
    const prior = this.db.prepare('SELECT * FROM space_deletions WHERE operation_id=?').get(operation.id);
    if (prior) {
      if (prior.actor_id !== operation.actorId) throw new Fault('OPERATION_NOT_OWNED');
      if (prior.space_id !== spaceId || prior.confirmation_hash !== digest(confirmationName))
        throw new Fault('OPERATION_ID_REUSED');
    } else {
      this.writeProfile(() => {
        const space = this.findSpace(spaceId);
        if (!space) throw new Fault('SPACE_NOT_FOUND');
        if (space.displayName !== confirmationName) throw new Fault('SPACE_NAME_MISMATCH');
        this.db.prepare('INSERT INTO space_deletions VALUES (?,?,?,?,?,0)')
          .run(operation.id, spaceId, operation.actorId, digest(confirmationName),
            this.journalSpaceId() === spaceId ? 1 : 0);
        this.db.prepare('INSERT INTO deleted_space_assets SELECT space_id,hash FROM space_assets WHERE space_id=?').run(spaceId);
        this.db.prepare(`INSERT INTO retired_space_creations
          SELECT operation_id,actor_id FROM space_creations WHERE space_id=?`).run(spaceId);
        this.db.prepare("DELETE FROM space_operations WHERE json_extract(request,'$.spaceId')=?").run(spaceId);
        this.db.prepare(`INSERT INTO retired_revisions SELECT commit_space_id,sequence,page_id,root_hash
          FROM revisions WHERE space_id=?`).run(spaceId);
        // Delete references before the rows they protect. The transaction is one atomic content purge.
        for (const table of ['space_avatars', 'space_updates', 'space_creations', 'asset_refs',
          'heads', 'protections', 'revisions', 'roots', 'folders', 'space_assets', 'profile_workspace'])
          this.db.prepare('DELETE FROM ' + table + ' WHERE space_id=?').run(spaceId);
        const unowned = `(prepared_space_id=? OR prepared_space_id IS NULL)
          AND NOT EXISTS(SELECT 1 FROM revisions WHERE commit_space_id=commits.space_id AND sequence=commits.sequence)
          AND NOT EXISTS(SELECT 1 FROM protections WHERE commit_space_id=commits.space_id AND sequence=commits.sequence)`;
        // A deleted destination can own a commit originally accepted in a
        // still-existing source. Keep a minimal retry tombstone in that source,
        // never its content or receipt, so stale creation cannot resurrect it.
        this.db.prepare(`INSERT OR IGNORE INTO retired_page_operations
          SELECT space_id,operation_id,actor_id,fingerprint FROM commits
          WHERE ${unowned} AND space_id!=? AND EXISTS(SELECT 1 FROM spaces WHERE spaces.space_id=commits.space_id)`).run(spaceId,spaceId);
        this.db.prepare(`DELETE FROM commits WHERE ${unowned}`).run(spaceId);
        this.db.prepare('DELETE FROM spaces WHERE space_id=?').run(spaceId);
        this.db.prepare(`DELETE FROM asset_objects WHERE hash IN
          (SELECT hash FROM deleted_space_assets WHERE space_id=?)
          AND NOT EXISTS (SELECT 1 FROM space_assets WHERE space_assets.hash=asset_objects.hash)`).run(spaceId);
        const next = this.listSpaces()[0];
        if (next) this.db.prepare('INSERT OR IGNORE INTO profile_workspace VALUES (1,?)').run(next.spaceId);
      });
      this.spaces.delete(spaceId);
    }
    try {
      this.finishSpaceDeletions();
    } catch {
      throw new Fault('OUTCOME_UNKNOWN');
    }
    return { spaceId, operationId: operation.id, deleted: true };
  }

  private finishSpaceDeletions(): void {
    for (const row of this.db.prepare('SELECT * FROM space_deletions WHERE complete=0').all()) {
      const spaceId = String(row.space_id);
      const assets = this.db.prepare('SELECT hash FROM deleted_space_assets WHERE space_id=?')
        .all(spaceId).map(row => String(row.hash));
      purgeSpaceFiles(this.directory, spaceId, row.legacy_journal === 1, assets,
        hash => Boolean(this.db.prepare('SELECT 1 FROM space_assets WHERE hash=?').get(hash)));
      this.writeProfile(() => {
        this.db.prepare('DELETE FROM deleted_space_assets WHERE space_id=?').run(spaceId);
        this.db.prepare('UPDATE space_deletions SET complete=1 WHERE space_id=?').run(spaceId);
      });
    }
    const checkpoint = this.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    if (checkpoint?.busy) throw new Fault('STORE_UNAVAILABLE');
  }

  isSpaceListed(spaceId: string): boolean {
    return Boolean(this.findSpace(spaceId));
  }

  listSpaces(): Space[] {
    return this.db.prepare(
      `SELECT s.space_id,s.display_name,s.created_at,a.value,a.hash FROM spaces s
        LEFT JOIN space_avatars a ON a.space_id=s.space_id
        ORDER BY s.display_name,s.space_id`
    ).all().map((row) => this.spaceSummary(row));
  }

  journalSpaceId(): string | undefined {
    const row = this.db.prepare('SELECT space_id FROM profile_journal WHERE singleton=1').get();
    return row && String(row.space_id);
  }

  startupSpace(): Space | undefined {
    const row = this.db.prepare('SELECT space_id FROM profile_workspace WHERE singleton=1').get();
    return row && this.findSpace(String(row.space_id));
  }

  findSpace(spaceId: string): Space | undefined {
    const row = this.db.prepare(`SELECT s.space_id,s.display_name,s.created_at,a.value,a.hash FROM spaces s
      LEFT JOIN space_avatars a ON a.space_id=s.space_id WHERE s.space_id=?`).get(spaceId);
    return row && this.spaceSummary(row);
  }

  private spaceSummary(row: Record<string, unknown>): Space {
    const space = { spaceId: String(row.space_id), displayName: String(row.display_name), createdAt: parseSpaceCreatedAt(row.created_at) };
    if (row.value === null) return space;
    const avatar = parseSpaceAvatar(JSON.parse(String(row.value)));
    if (('hash' in avatar ? avatar.hash : null) !== row.hash) throw new Fault('BROKEN_STORE');
    return { ...space, avatar };
  }

  space(spaceId: string): SpaceStore {
    return this.storeFor(spaceId);
  }

  private storeFor(spaceId: string): SqliteStore {
    if (!this.findSpace(spaceId)) throw new Fault('SPACE_NOT_FOUND');
    const open = this.spaces.get(spaceId);
    if (open) return open;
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

  noteCreationContext(folderId: string) {
    return this.owner.noteCreationContext(this.spaceId, folderId);
  }

  publishAvatarImage(mime: string, bytes: Uint8Array) {
    return this.owner.publishAvatarImage(mime, bytes);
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
  assertPageCreationAvailable(pageId: string): void {
    if (this.db.prepare('SELECT 1 FROM retired_pages WHERE space_id=? AND page_id=?').get(this.spaceId,pageId))
      throw new Fault('PAGE_DELETED');
  }
  pageRole(pageId: string): PageRole {
    return this.owner.pageRole(this.spaceId, pageId);
  }
  noteStatus(noteId: string): 'active' | 'trashed' {
    return this.owner.noteStatus(this.spaceId, noteId);
  }
  assertWritablePages(pageIds: readonly string[]): void {
    if (!this.owner.findSpace(this.spaceId)) throw new Fault('SPACE_DELETED');
    for (const pageId of new Set(pageIds))
      this.owner.assertPageWritable(this.spaceId, pageId);
  }
  async publishAsset(
    command: Mutation & { mime: AssetMeta['mime'] },
    bytes: Uint8Array
  ): Promise<{ hash: string; meta: AssetMeta }> {
    if (command.spaceId !== this.spaceId) throw new Fault('FORBIDDEN');
    if (!this.owner.findSpace(this.spaceId)) throw new Fault('SPACE_DELETED');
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
  outcome(command: Mutation | TaskMoveCommand, actorId = ''): Receipt | undefined {
    if (command.spaceId !== this.spaceId) throw new Fault('FORBIDDEN');
    if (!this.owner.findSpace(this.spaceId)) throw new Fault('SPACE_DELETED');
    if (this.owner.failed) throw new Fault('STORE_UNAVAILABLE');
    const operation = this.spaceId + ':' + command.operationId;
    const retired = this.db.prepare('SELECT actor_id,fingerprint FROM retired_page_operations WHERE space_id=? AND operation_id=?')
      .get(this.spaceId, command.operationId);
    if (retired) {
      if (retired.actor_id !== actorId) throw new Fault('OPERATION_NOT_OWNED');
      if (retired.fingerprint !== digest(stable(command))) throw new Fault('OPERATION_ID_REUSED');
      throw new Fault('PAGE_DELETED');
    }
    const row = this.db
      .prepare('SELECT * FROM commits WHERE space_id=? AND operation_id=?')
      .get(this.spaceId, command.operationId);
    if (row) {
      if (row.actor_id !== actorId) throw new Fault('OPERATION_NOT_OWNED');
      if (row.fingerprint !== digest(stable(command)))
        throw new Fault('OPERATION_ID_REUSED');
      const receipt = JSON.parse(String(row.receipt)) as Receipt;
      // Original transaction identity is not permission to access a moved
      // note. Exact replay remains valid only while all affected resources
      // belong to the command's current Space.
      const current = receipt.preparedAsset
        ? row.prepared_space_id === this.spaceId
        : receipt.protection
          ? Boolean(this.db.prepare('SELECT 1 FROM protections WHERE commit_space_id=? AND sequence=? AND space_id=?')
              .get(this.spaceId, row.sequence!, this.spaceId))
          : Number(this.db.prepare('SELECT COUNT(*) AS n FROM revisions WHERE commit_space_id=? AND sequence=? AND space_id=?')
              .get(this.spaceId, row.sequence!, this.spaceId)!.n) === Object.keys(receipt.changedHeads).length;
      if (!current) throw new Fault('NOT_FOUND');
      if (this.owner.uncertain === operation) this.owner.uncertain = undefined;
      return receipt;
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
    return this.commitRoots(command, changes, options);
  }
  /** Only SqliteProfile may compose roots with folder/metadata writes. */
  commitInTransaction(command: Mutation | TaskMoveCommand, changes: readonly RootChange[], options: CommitOptions): Receipt {
    if (!this.db.isTransaction) throw new Fault('TRANSACTION_REQUIRED');
    return this.commitRoots(command, changes, options, true);
  }
  private commitRoots(command: Mutation | TaskMoveCommand, changes: readonly RootChange[], options: CommitOptions, inTransaction = false): Receipt {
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
      const write = () => {
          // Recheck persisted lifecycle after asynchronous media publication,
          // inside the same transaction as roots, heads and the receipt.
          this.assertWritablePages(options.writablePageIds ?? []);
          if(command.method==='page.create' && options.creationFolderId)this.owner.assertNoteDestination(this.spaceId,options.creationFolderId,options.creationRole);
          if (command.method === 'page.create') this.assertPageCreationAvailable(command.pageId);
          if (command.method === 'page.create' && options.creationDay) this.owner.assertDailyDayFree(this.spaceId, options.creationDay);
          if (options.defaultTemplateCopy) this.owner.assertCopySources(this.spaceId,
            options.defaultTemplateCopy.pages, options.defaultTemplateCopy.folder);
          // All guards are checked before any root/head/outcome write.
          for (const { root, expectedHead } of changes)
            if ((this.load(root.pageId)?.head ?? null) !== expectedHead)
              throw new Fault('CONFLICT');
          const metadata = options.metadata && this.owner.applyPageMetadata(this.spaceId,
            command.pageId, options.metadata.expectedRevision, options.metadata.patch, options.timestamp!);
          const sequence = Number(
            this.db
              .prepare('UPDATE history_clock SET last_sequence=last_sequence+1 WHERE singleton=1 RETURNING last_sequence AS n')
              .get()!.n
          );
          if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Fault('HISTORY_SEQUENCE_LIMIT');
          for (const [hash, meta] of Object.entries(options.objects ?? {}))
            this.owner.registerAsset(this.spaceId, hash, meta);
          const receipt = {
            operationId: command.operationId,
            ...(metadata ? { metadata } : {}),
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
            .prepare('INSERT INTO commits(space_id,prepared_space_id,sequence,operation_id,fingerprint,receipt,actor_id) VALUES(?,?,?,?,?,?,?)')
            .run(
              this.spaceId,
              preparation ? this.spaceId : null,
              sequence,
              command.operationId,
              digest(stable(command)),
              stable(receipt),
              actorId
            );
          if (protection)
            this.db
              .prepare('INSERT INTO protections(space_id,sequence,commit_space_id,page_id,context_id,actor_id,generation,base_head,root_hash,pending) VALUES(?,?,?,?,?,?,?,?,?,?)')
              .run(
                this.spaceId,
                sequence,
                this.spaceId,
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
              .prepare('INSERT INTO revisions(space_id,sequence,commit_space_id,page_id,root_hash) VALUES(?,?,?,?,?)')
              .run(this.spaceId, sequence, this.spaceId, root.pageId, root.head);
            this.db
              .prepare(
                'INSERT INTO heads VALUES(?,?,?) ON CONFLICT(space_id,page_id) DO UPDATE SET sequence=excluded.sequence'
              )
              .run(this.spaceId, root.pageId, sequence);
            const change = changes.find(change => change.root.pageId === root.pageId)!;
            if (change.expectedHead !== root.head) {
              this.db.prepare(`INSERT INTO page_metadata(space_id,page_id,created_at,updated_at) VALUES (?,?,?,?)
                ON CONFLICT(space_id,page_id) DO UPDATE SET updated_at=excluded.updated_at`)
                .run(this.spaceId, root.pageId, options.timestamp ?? null, options.timestamp ?? null);
            }
          }
          if(command.method==='page.create' && options.creationRole==='template')this.db.prepare("UPDATE page_metadata SET role='template' WHERE space_id=? AND page_id=?").run(this.spaceId,command.pageId);
          if(command.method==='page.create' && options.creationDay)this.db.prepare("UPDATE page_metadata SET role='daily-note',daily_date=? WHERE space_id=? AND page_id=?").run(options.creationDay,this.spaceId,command.pageId);
          for (const change of changes) if (change.hasContent && this.owner.pageRole(this.spaceId, change.root.pageId) === 'daily-note' && change.hasContent())
            this.db.prepare('UPDATE page_metadata SET has_content=1 WHERE space_id=? AND page_id=?').run(this.spaceId, change.root.pageId);
          if(command.method==='page.create' && options.creationFolderId)this.db.prepare('UPDATE page_metadata SET parent_folder_id=? WHERE space_id=? AND page_id=?').run(options.creationFolderId,this.spaceId,command.pageId);
          if (options.defaultTemplateCopy) this.owner.applyCopiedPageMetadata(this.spaceId, options.defaultTemplateCopy.pages);
          this.hooks.beforeCommit?.(command);
          return receipt;
        };
      return inTransaction ? write() : atomic(this.db, write, () => this.hooks.afterCommit?.(command));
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
