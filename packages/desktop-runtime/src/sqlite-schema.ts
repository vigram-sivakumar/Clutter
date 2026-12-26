export const schemaVersion = 28;

export const profileFolderLifecycleColumns = `
  ALTER TABLE folders ADD COLUMN trashed_at TEXT;
`;
export const profileFolderLifecycleSchema = `
  CREATE TABLE IF NOT EXISTS folder_retired_operations (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    operation_id TEXT NOT NULL, actor_id TEXT NOT NULL, request_hash TEXT NOT NULL,
    kind TEXT NOT NULL, result TEXT, PRIMARY KEY(space_id,operation_id)
  );
  CREATE TABLE IF NOT EXISTS unreferenced_assets (hash TEXT PRIMARY KEY NOT NULL);
`;

export const profileFolderFavoriteSchema = `
  ALTER TABLE folders ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1));
`;

/** Existing dates are unknown. Never substitute migration time for creation. */
export const profileCreationTimeSchema = `
  ALTER TABLE spaces ADD COLUMN created_at TEXT;
  ALTER TABLE space_creations ADD COLUMN created_at TEXT;
  UPDATE space_updates SET result=json_set(result,'$.createdAt',NULL);
  UPDATE space_operations SET result=json_set(result,'$.createdAt',NULL);
`;

export const profileSpaceSchema = `
  CREATE TABLE profile_workspace (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    space_id TEXT NOT NULL REFERENCES spaces(space_id)
  );
  CREATE TABLE space_creations (
    operation_id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL UNIQUE REFERENCES spaces(space_id),
    display_name TEXT NOT NULL,
    actor_id TEXT NOT NULL
  );
`;

export const profileAvatarSchema = `
  ALTER TABLE space_creations ADD COLUMN avatar TEXT;
  CREATE TABLE space_avatars (
    space_id TEXT PRIMARY KEY REFERENCES spaces(space_id),
    value TEXT NOT NULL,
    hash TEXT,
    FOREIGN KEY (space_id, hash) REFERENCES space_assets(space_id, hash)
  );
  CREATE TABLE space_updates (
    operation_id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL REFERENCES spaces(space_id),
    actor_id TEXT NOT NULL,
    avatar TEXT
  );
`;

export const profileAvatarReceiptSchema = `
  ALTER TABLE space_updates ADD COLUMN result TEXT;
  UPDATE space_updates SET result = (
    SELECT CASE WHEN space_updates.avatar IS NULL
      THEN json_object('spaceId', spaces.space_id, 'displayName', spaces.display_name)
      ELSE json_object('spaceId', spaces.space_id, 'displayName', spaces.display_name,
        'avatar', json(space_updates.avatar)) END
    FROM spaces WHERE spaces.space_id = space_updates.space_id
  );
`;

export const profileLifecycleSchema = `
  CREATE TABLE profile_journal (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    space_id TEXT NOT NULL REFERENCES spaces(space_id)
  );
  INSERT INTO profile_journal SELECT singleton,space_id FROM profile_workspace;
  CREATE TABLE removed_spaces (
    space_id TEXT PRIMARY KEY NOT NULL REFERENCES spaces(space_id)
  );
  CREATE TABLE space_operations (
    operation_id TEXT PRIMARY KEY NOT NULL,
    actor_id TEXT NOT NULL,
    request TEXT NOT NULL,
    result TEXT NOT NULL
  );
`;

export const profileDeletionSchema = `
  ALTER TABLE profile_journal RENAME TO previous_profile_journal;
  CREATE TABLE profile_journal (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    space_id TEXT NOT NULL
  );
  INSERT INTO profile_journal SELECT * FROM previous_profile_journal;
  DROP TABLE previous_profile_journal;
  DROP TABLE removed_spaces;
  DELETE FROM space_operations WHERE json_extract(request,'$.method') IN ('remove','restore');
  INSERT OR IGNORE INTO profile_workspace
    SELECT 1,space_id FROM spaces ORDER BY display_name,space_id LIMIT 1;
  CREATE TABLE space_deletions (
    operation_id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL UNIQUE,
    actor_id TEXT NOT NULL,
    confirmation_hash TEXT NOT NULL,
    legacy_journal INTEGER NOT NULL,
    complete INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE deleted_space_assets (
    space_id TEXT NOT NULL,
    hash TEXT NOT NULL,
    PRIMARY KEY (space_id,hash)
  );
  CREATE TABLE retired_space_creations (
    operation_id TEXT PRIMARY KEY NOT NULL,
    actor_id TEXT NOT NULL
  );
`;

export const profileFolderEditSchema = `
  CREATE TABLE folder_operations (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    operation_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    request TEXT NOT NULL,
    result TEXT NOT NULL,
    PRIMARY KEY (space_id,operation_id)
  );
`;

export const profileFolderTableSchema = `
  CREATE TABLE folders (
    folder_id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    area TEXT NOT NULL CHECK (area IN ('notes','assets','templates')),
    parent_folder_id TEXT,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    icon_hash TEXT,
    cover TEXT,
    cover_hash TEXT,
    default_template_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision >= 1),
    UNIQUE (space_id,area,folder_id),
    FOREIGN KEY (space_id,area,parent_folder_id) REFERENCES folders(space_id,area,folder_id),
    FOREIGN KEY (space_id,icon_hash) REFERENCES space_assets(space_id,hash),
    FOREIGN KEY (space_id,cover_hash) REFERENCES space_assets(space_id,hash)
  );
  CREATE INDEX folders_by_parent ON folders(space_id,area,parent_folder_id,name_key,folder_id);
`;

export const profileFolderSchema = `
  ${profileFolderTableSchema}
  CREATE TABLE folder_creations (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    operation_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    request TEXT NOT NULL,
    result TEXT NOT NULL,
    PRIMARY KEY (space_id,operation_id)
  );
`;

/** A nullable persisted Note destination. Placement writes remain gated by
 * the coordinated folder/page lifecycle; null is the conceptual Inbox. */
export const profilePagePlacementIndex = `
  CREATE INDEX IF NOT EXISTS page_metadata_by_parent
    ON page_metadata(space_id,parent_folder_id,page_id);
`;

/** A page's identity is this stored role, never its title. A day belongs to a
 * Daily Note and only to one, and only one active Daily Note owns a day. Existing
 * pages are plain notes. The two column definitions are shared by new stores and
 * by the migration, so both enforce the identical rules. */
export const pageRoleColumn =
  "role TEXT NOT NULL DEFAULT 'note' CHECK(role IN ('note','daily-note','template'))";
/** Sticky: set once a Daily Note has had body content, a cover, a property, an icon or a
 * description, and never cleared, so an emptied note stays listed. Only Daily Notes use it. */
export const pageHasContentColumn =
  'has_content INTEGER NOT NULL DEFAULT 0 CHECK(has_content IN (0,1))';
export const pageDailyDateColumn =
  "daily_date TEXT CHECK((role='daily-note')=(daily_date IS NOT NULL) AND (daily_date IS NULL OR daily_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'))";
const pageRoleColumns = `${pageRoleColumn},
    ${pageDailyDateColumn},
    ${pageHasContentColumn}`;
export const profilePageRoleIndex = `
  CREATE UNIQUE INDEX IF NOT EXISTS page_metadata_daily_day
    ON page_metadata(space_id,daily_date) WHERE daily_date IS NOT NULL AND trashed_at IS NULL;
`;

/** Current collection-view storage shape, shared by fresh creation, adding
 * a missing layout column and upgrading older CHECK constraints. */
export const collectionViewLayoutColumn =
  "layout TEXT CHECK(layout IS NULL OR layout IN ('list','table','gallery'))";
export const profileCollectionViewSchema = `
  CREATE TABLE IF NOT EXISTS collection_views (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    -- Schema 28: unsorted is the Inbox page's own saved view (parent_id is always empty); it is not a folder area.
    area TEXT NOT NULL CHECK(area IN ('notes','assets','templates','unsorted')),
    parent_id TEXT NOT NULL, sort_key TEXT NOT NULL CHECK(sort_key IN ('name','created','updated','opened','manual')),
    descending INTEGER NOT NULL CHECK(descending IN (0,1)), manual_order TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK(revision>=1),
    -- Shared property choices (JSON, intent only); NULL is no choices.
    properties TEXT,
    -- Chosen layout; NULL is the collection default.
    ${collectionViewLayoutColumn}, PRIMARY KEY(space_id,area,parent_id)
  );
`;

export const profileFolderActivityTrigger = `
  CREATE TRIGGER IF NOT EXISTS folder_activity_delete AFTER DELETE ON folders BEGIN
    DELETE FROM resource_activity WHERE space_id=OLD.space_id AND resource_type='folder' AND resource_id=OLD.folder_id;
    DELETE FROM collection_views WHERE space_id=OLD.space_id AND area=OLD.area AND parent_id=OLD.folder_id;
  END;
`;

export const profilePageMetadataBackfill = `
  INSERT OR IGNORE INTO page_metadata(space_id,page_id,created_at,updated_at) SELECT space_id,page_id,NULL,NULL FROM heads;
`;

/** Content dates and personal activity/views are separate owners. Legacy page
 * dates remain unknown; migration time is never a substitute for creation. */
export const profileResourceSchema = `
  CREATE TABLE IF NOT EXISTS page_metadata (
    space_id TEXT NOT NULL, page_id TEXT NOT NULL,
    created_at TEXT, updated_at TEXT,
    description TEXT, metadata_revision INTEGER NOT NULL DEFAULT 1 CHECK(metadata_revision>=1),
    icon TEXT, icon_hash TEXT,
    favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
    parent_folder_id TEXT REFERENCES folders(folder_id),
    trashed_at TEXT,
    ${pageRoleColumns},
    PRIMARY KEY(space_id,page_id),
    FOREIGN KEY(space_id,page_id) REFERENCES heads(space_id,page_id) ON DELETE CASCADE
  );
  ${profilePageMetadataBackfill}
  CREATE TABLE IF NOT EXISTS resource_activity (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    resource_type TEXT NOT NULL CHECK(resource_type IN ('folder','page')),
    resource_id TEXT NOT NULL, opened_at TEXT NOT NULL,
    PRIMARY KEY(space_id,resource_type,resource_id)
  );
  ${profileCollectionViewSchema}
  CREATE TABLE IF NOT EXISTS resource_operations (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    operation_id TEXT NOT NULL, actor_id TEXT NOT NULL, request TEXT NOT NULL, result TEXT NOT NULL,
    PRIMARY KEY(space_id,operation_id)
  );
  ${profileFolderActivityTrigger}
  CREATE TRIGGER IF NOT EXISTS page_activity_delete AFTER DELETE ON heads BEGIN
    DELETE FROM resource_activity WHERE space_id=OLD.space_id AND resource_type='page' AND resource_id=OLD.page_id;
  END;
`;

/** Immutable commit origin and current revision/protection ownership are
 * separate. Existing sequences retain their original values; future commits
 * use a profile-wide high-water mark to avoid collisions after transfer. */
export const profileCommitHistorySchema = `
  CREATE TABLE commits (
    space_id TEXT NOT NULL,
    prepared_space_id TEXT REFERENCES spaces(space_id),
    sequence INTEGER NOT NULL,
    operation_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    receipt TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    PRIMARY KEY (space_id, sequence),
    UNIQUE (space_id, operation_id)
  );
  CREATE TABLE revisions (
    space_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    commit_space_id TEXT NOT NULL,
    page_id TEXT NOT NULL,
    root_hash TEXT NOT NULL,
    PRIMARY KEY (space_id, sequence, page_id),
    FOREIGN KEY (commit_space_id, sequence) REFERENCES commits(space_id, sequence),
    FOREIGN KEY (space_id, page_id, root_hash) REFERENCES roots(space_id, page_id, root_hash)
  );
  CREATE INDEX revisions_by_page ON revisions(space_id, page_id, sequence DESC);
  CREATE INDEX revisions_by_commit ON revisions(commit_space_id, sequence);
  CREATE TABLE retired_revisions (
    commit_space_id TEXT NOT NULL, sequence INTEGER NOT NULL,
    page_id TEXT NOT NULL, root_hash TEXT NOT NULL,
    PRIMARY KEY(commit_space_id,sequence,page_id),
    FOREIGN KEY(commit_space_id,sequence) REFERENCES commits(space_id,sequence) ON DELETE CASCADE
  );
`;

export const profileProtectionSchema = `
  CREATE TABLE protections (
    space_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    commit_space_id TEXT NOT NULL,
    page_id TEXT NOT NULL,
    context_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    generation INTEGER NOT NULL,
    base_head TEXT NOT NULL,
    root_hash TEXT NOT NULL,
    pending TEXT,
    PRIMARY KEY (commit_space_id, sequence),
    UNIQUE (space_id, page_id, context_id, actor_id, generation),
    FOREIGN KEY (commit_space_id, sequence) REFERENCES commits(space_id, sequence),
    FOREIGN KEY (space_id, page_id, root_hash) REFERENCES roots(space_id, page_id, root_hash),
    FOREIGN KEY (space_id, page_id, base_head) REFERENCES roots(space_id, page_id, root_hash)
  );
  CREATE INDEX protections_by_page ON protections(space_id, page_id);
`;

export const profileHistoryClockSchema = `
  CREATE TABLE history_clock (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    last_sequence INTEGER NOT NULL CHECK(last_sequence>=0)
  );
  INSERT INTO history_clock SELECT 1,COALESCE(MAX(sequence),0) FROM commits;
  CREATE TABLE retired_pages (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    page_id TEXT NOT NULL,
    PRIMARY KEY(space_id,page_id)
  );
  CREATE TABLE retired_page_operations (
    space_id TEXT NOT NULL REFERENCES spaces(space_id) ON DELETE CASCADE,
    operation_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    PRIMARY KEY(space_id,operation_id)
  );
`;

export const profileSchema = `
  CREATE TABLE identity (
    format TEXT NOT NULL,
    profile_id TEXT NOT NULL
  );
  CREATE TABLE spaces (
    space_id TEXT PRIMARY KEY NOT NULL,
    display_name TEXT NOT NULL
  );
  ${profileSpaceSchema}
  CREATE TABLE roots (
    space_id TEXT NOT NULL REFERENCES spaces(space_id),
    page_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    root_hash TEXT NOT NULL,
    payload BLOB NOT NULL,
    PRIMARY KEY (space_id, page_id, root_hash)
  );
  ${profileCommitHistorySchema}
  CREATE TABLE asset_objects (
    hash TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL
  );
  CREATE TABLE space_assets (
    space_id TEXT NOT NULL REFERENCES spaces(space_id),
    hash TEXT NOT NULL REFERENCES asset_objects(hash),
    PRIMARY KEY (space_id, hash)
  );
  ${profileAvatarSchema}
  ${profileLifecycleSchema}
  ${profileAvatarReceiptSchema}
  ${profileDeletionSchema}
  ${profileCreationTimeSchema}
  ${profileFolderSchema}
  ${profileFolderEditSchema}
  ${profileFolderFavoriteSchema}
  ${profileFolderLifecycleColumns}
  ${profileFolderLifecycleSchema}
  CREATE TABLE asset_refs (
    space_id TEXT NOT NULL,
    page_id TEXT NOT NULL,
    root_hash TEXT NOT NULL,
    attachment_id TEXT NOT NULL,
    hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    PRIMARY KEY (space_id, page_id, root_hash, attachment_id),
    FOREIGN KEY (space_id, page_id, root_hash) REFERENCES roots(space_id, page_id, root_hash),
    FOREIGN KEY (space_id, hash) REFERENCES space_assets(space_id, hash)
  );
  CREATE INDEX asset_refs_by_attachment ON asset_refs(space_id, attachment_id);
  CREATE TABLE heads (
    space_id TEXT NOT NULL,
    page_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    PRIMARY KEY (space_id, page_id),
    FOREIGN KEY (space_id, sequence, page_id) REFERENCES revisions(space_id, sequence, page_id)
  );
  ${profileProtectionSchema}
  ${profileHistoryClockSchema}
  ${profileResourceSchema}
  ${profilePagePlacementIndex}
  ${profilePageRoleIndex}
`;
