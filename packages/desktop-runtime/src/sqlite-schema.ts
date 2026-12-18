export const schemaVersion = 5;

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
