export const schemaVersion = 10;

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
  CREATE TABLE commits (
    space_id TEXT NOT NULL REFERENCES spaces(space_id),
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
    page_id TEXT NOT NULL,
    root_hash TEXT NOT NULL,
    PRIMARY KEY (space_id, sequence, page_id),
    FOREIGN KEY (space_id, sequence) REFERENCES commits(space_id, sequence),
    FOREIGN KEY (space_id, page_id, root_hash) REFERENCES roots(space_id, page_id, root_hash)
  );
  CREATE INDEX revisions_by_page ON revisions(space_id, page_id, sequence DESC);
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
  CREATE TABLE protections (
    space_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    page_id TEXT NOT NULL,
    context_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    generation INTEGER NOT NULL,
    base_head TEXT NOT NULL,
    root_hash TEXT NOT NULL,
    pending TEXT,
    PRIMARY KEY (space_id, sequence),
    UNIQUE (space_id, page_id, context_id, actor_id, generation),
    FOREIGN KEY (space_id, sequence) REFERENCES commits(space_id, sequence),
    FOREIGN KEY (space_id, page_id, root_hash) REFERENCES roots(space_id, page_id, root_hash),
    FOREIGN KEY (space_id, page_id, base_head) REFERENCES roots(space_id, page_id, root_hash)
  );
`;
