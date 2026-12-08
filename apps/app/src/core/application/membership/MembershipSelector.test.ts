import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { featureFlags } from '../../featureFlags';
import { MembershipSelector } from './MembershipSelector';
import { EffectivePageState } from '../page/EffectivePageState';
import { PageOperations } from '../page/PageOperations';
import { PagePersistenceCoordinator } from '../../vault/persistence/PagePersistenceCoordinator';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import { SaveCoordinator } from '../../engine/SaveCoordinator';
import { FrontmatterSerializer } from '../../vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../../vault/ingest/FrontmatterParser';
import { PageRebuilder } from '../../vault/ingest/PageRebuilder';
import { MoveService } from '../../vault/persistence/MoveService';
import { PagePathResolver } from '../page/PagePathResolver';
import { PageCreator } from '../page/PageCreator';
import { PageFactory } from '../page/PageFactory';
import { UuidGenerator } from '../../shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '../../vault/testing/InMemoryVaultFileSystem';
import { FolderOperations } from '../folder/FolderOperations';
import { FolderPathResolver } from '../../vault/persistence/FolderPathResolver';
import { FolderCreator } from '../folder/FolderCreator';
import { DailyNoteService } from '../daily-notes/DailyNoteService';
import { Vault } from '../../vault/models/Vault';
import { VaultQuery } from '../../vault/queries/VaultQuery';
import { VaultProjectionBuilder } from '../../vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../../vault/models/graph/KnowledgeGraph';
import { Workspace } from '../../workspace/Workspace';
import type { Folder } from '../../vault/models/Folder';
import type { Page } from '../../vault/models/Page';
import type { VaultResource } from '../../vault/models/VaultResource';

const ROOT = '/vault';

const defaultFolderMetadata: Folder['metadata'] = {
  defaultTemplateId: null,
  icon: null,
  favorite: false,
  description: '',
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  status: 'active',
  archivedAt: null,
  originalPath: null,
  originalParentId: null,
};

const defaultPageMetadata: Page['metadata'] = {
  icon: null,
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  description: null,
  favorite: false,
  status: 'active',
  archivedAt: null,
  originalParentId: null,
  originalPath: null,
};

const defaultAnalysis: Page['analysis'] = {
  headings: [],
  aliases: [],
  blockReferences: [],
  tasks: [],
  tags: [],
  links: [],
  embeds: [],
};

function makeFolder(overrides: Partial<Folder> = {}): Folder {
  return {
    id: 'folder-1',
    name: 'Root',
    path: `${ROOT}/Root`,
    parentId: null,
    metadata: defaultFolderMetadata,
    ...overrides,
  };
}

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: 'page-1',
    type: 'note',
    name: 'Untitled',
    path: `${ROOT}/Untitled.md`,
    parentId: null,
    metadata: defaultPageMetadata,
    source: { markdown: '' },
    analysis: defaultAnalysis,
    ...overrides,
  };
}

function makeFolderOperations(
  vault: Vault,
  workspace: Workspace,
  coordinator: PagePersistenceCoordinator
): FolderOperations {
  return new FolderOperations(
    vault,
    workspace,
    coordinator,
    new FolderPathResolver(vault),
    new FolderCreator(new UuidGenerator()),
    () => {},
    new DocumentRegistry(),
    new SaveCoordinator(),
    () => {}
  );
}

function makeResource(overrides: Partial<VaultResource> = {}): VaultResource {
  return {
    id: 'resource-1',
    kind: 'image',
    name: 'Cover.png',
    path: `${ROOT}/Cover.png`,
    parentId: null,
    ...overrides,
  };
}

function setup(
  folders: Folder[] = [],
  pages: Page[] = [],
  resources: VaultResource[] = []
) {
  const vault = new Vault(
    ROOT,
    pages,
    folders,
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder(),
    new Map(),
    resources
  );
  const query = new VaultQuery(vault);
  const workspace = new Workspace();
  const fileSystem = new InMemoryVaultFileSystem();
  const documentRegistry = new DocumentRegistry();
  const saveCoordinator = new SaveCoordinator();
  const moveService = new MoveService(vault, fileSystem);
  const coordinator = new PagePersistenceCoordinator(
    fileSystem,
    vault,
    new FrontmatterSerializer(),
    new FrontmatterParser(),
    new PageRebuilder(),
    moveService
  );
  const pageOperations = new PageOperations(
    vault,
    workspace,
    documentRegistry,
    saveCoordinator,
    coordinator,
    new PagePathResolver(vault),
    new PageCreator(new UuidGenerator(), new PageFactory()),
    makeFolderOperations(vault, workspace, coordinator),
    new DailyNoteService(),
    () => {}
  );
  const effectivePageState = new EffectivePageState(
    vault,
    query,
    pageOperations,
    workspace,
    documentRegistry
  );
  const membershipSelector = new MembershipSelector(
    vault,
    query,
    effectivePageState
  );

  return {
    vault,
    query,
    workspace,
    pageOperations,
    effectivePageState,
    membershipSelector,
  };
}

describe('MembershipSelector.vaultRoot', () => {
  it("passes through the vault's own root path unchanged", () => {
    const { membershipSelector } = setup();

    expect(membershipSelector.vaultRoot).toBe(ROOT);
  });
});

describe('MembershipSelector.getWorkspaceFolders (ADR-023)', () => {
  it('excludes every reserved folder, migrated from the retired VaultQuery.getVisibleRootFolders coverage', () => {
    const folders = [
      makeFolder({ id: 'folder-z', name: 'Zebra', path: `${ROOT}/Zebra` }),
      makeFolder({ id: 'folder-a', name: 'Apple', path: `${ROOT}/Apple` }),
      makeFolder({
        id: 'folder-archive',
        name: 'Archive',
        path: `${ROOT}/Archive`,
      }),
    ];
    const { membershipSelector } = setup(folders);

    expect(membershipSelector.getWorkspaceFolders().map((f) => f.name)).toEqual(
      ['Apple', 'Zebra']
    );
  });

  it('excludes a nested folder that merely shares a reserved name (isReservedFolder is path/parentId-aware, not name-only)', () => {
    const parent = makeFolder({
      id: 'parent',
      name: 'Projects',
      path: `${ROOT}/Projects`,
    });
    const nestedNamedArchive = makeFolder({
      id: 'nested-archive',
      name: 'Archive',
      path: `${ROOT}/Projects/Archive`,
      parentId: 'parent',
    });
    const { membershipSelector } = setup([parent, nestedNamedArchive]);

    // Only true top-level folders are eligible for Workspace membership at
    // all — this asserts the nested one isn't excluded as "reserved" by a
    // weaker, name-only check the way VaultQuery.getVisibleRootFolders()
    // (the implementation this replaced) never actually risked, but which
    // isWorkspaceFolder's own isSystemFolder delegation must still get
    // right for any future root-scoped consumer.
    expect(membershipSelector.isWorkspaceFolder(nestedNamedArchive)).toBe(
      false
    );
    expect(membershipSelector.getWorkspaceFolders().map((f) => f.id)).toEqual([
      'parent',
    ]);
  });
});

describe('MembershipSelector.isSystemFolder', () => {
  it('delegates to Vault.isReservedFolder rather than re-deriving reserved-ness', () => {
    const reserved = makeFolder({
      id: 'archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
    });
    const ordinary = makeFolder({
      id: 'projects',
      name: 'Projects',
      path: `${ROOT}/Projects`,
    });
    const { membershipSelector } = setup([reserved, ordinary]);

    expect(membershipSelector.isSystemFolder(reserved)).toBe(true);
    expect(membershipSelector.isSystemFolder(ordinary)).toBe(false);
  });
});

describe('MembershipSelector dot-prefixed name hiding (UI presentation only, not sync)', () => {
  it('keeps saved visibility based on the durable filename rather than a pending display title', () => {
    const visible = makePage({ id: 'page-visible', name: 'Note', path: `${ROOT}/Note.md`, parentId: null });
    const hidden = makePage({ id: 'page-hidden', name: '.Hidden', path: `${ROOT}/.Hidden.md`, parentId: null });
    const { membershipSelector, effectivePageState } = setup([], [visible, hidden]);
    const visibleRead = effectivePageState.getPage(visible.id)!;
    const hiddenRead = effectivePageState.getPage(hidden.id)!;
    expect(membershipSelector.isVisiblePage({ ...visibleRead, name: '.Pending' })).toBe(true);
    expect(membershipSelector.isVisiblePage({ ...hiddenRead, name: 'Pending' })).toBe(false);
  });

  it('a dot-prefixed root folder (.Project) is discoverable via VaultQuery but hidden from getWorkspaceFolders', () => {
    const visible = makeFolder({ id: 'folder-visible', name: 'Project', path: `${ROOT}/Project` });
    const hidden = makeFolder({ id: 'folder-hidden', name: '.Project', path: `${ROOT}/.Project` });
    const { membershipSelector, query } = setup([visible, hidden]);

    // The underlying vault/query layer still knows about it — nothing
    // about scanning/sync is affected by this UI-only rule.
    expect(query.getRootFolders().map((f) => f.id)).toEqual(
      expect.arrayContaining(['folder-visible', 'folder-hidden'])
    );

    // Only the presentation layer hides it.
    expect(membershipSelector.isWorkspaceFolder(hidden)).toBe(false);
    expect(membershipSelector.isWorkspaceFolder(visible)).toBe(true);
    expect(membershipSelector.getWorkspaceFolders().map((f) => f.id)).toEqual([
      'folder-visible',
    ]);
  });

  it('a well-known dotfolder from another application (.obsidian) is hidden the same way an ordinary dot-prefixed folder is — no app-specific handling', () => {
    const obsidian = makeFolder({ id: 'folder-obsidian', name: '.obsidian', path: `${ROOT}/.obsidian` });
    const { membershipSelector } = setup([obsidian]);

    expect(membershipSelector.isVisibleFolder(obsidian)).toBe(false);
    expect(membershipSelector.getWorkspaceFolders()).toHaveLength(0);
  });

  it('a nested dot-prefixed folder (Project/.Untitled) is hidden one layer below the root, where isWorkspaceFolder does not even apply', () => {
    const parent = makeFolder({ id: 'folder-parent', name: 'Project', path: `${ROOT}/Project` });
    const visibleChild = makeFolder({
      id: 'folder-child-visible',
      name: 'Notes',
      path: `${ROOT}/Project/Notes`,
      parentId: 'folder-parent',
    });
    const hiddenChild = makeFolder({
      id: 'folder-child-hidden',
      name: '.Untitled',
      path: `${ROOT}/Project/.Untitled`,
      parentId: 'folder-parent',
    });
    const { membershipSelector, query } = setup([parent, visibleChild, hiddenChild]);

    // Still fully present structurally.
    expect(query.getChildFolders('folder-parent').map((f) => f.id)).toEqual(
      expect.arrayContaining(['folder-child-visible', 'folder-child-hidden'])
    );

    expect(membershipSelector.getVisibleChildFolders('folder-parent').map((f) => f.id)).toEqual([
      'folder-child-visible',
    ]);
  });

  it('a dot-prefixed page (.Untitled.md) is discoverable via EffectivePageState but hidden from getNotesChildPages/getVisibleChildPages', () => {
    const visible = makePage({ id: 'page-visible', name: 'Note', path: `${ROOT}/Note.md`, parentId: null });
    const hidden = makePage({ id: 'page-hidden', name: '.Untitled', path: `${ROOT}/.Untitled.md`, parentId: null });
    const { membershipSelector, effectivePageState } = setup([], [visible, hidden]);

    expect(effectivePageState.getChildPages(null).map((p) => p.id)).toEqual(
      expect.arrayContaining(['page-visible', 'page-hidden'])
    );

    expect(membershipSelector.getNotesChildPages(null).map((p) => p.id)).toEqual([
      'page-visible',
    ]);
    expect(membershipSelector.getVisibleChildPages(null).map((p) => p.id)).toEqual([
      'page-visible',
    ]);
  });

  it('renaming Project -> .Project flips visibility immediately (the reconciled Vault state is the only input; no separate hidden flag to fall out of sync)', () => {
    const folder = makeFolder({ id: 'folder-1', name: 'Project', path: `${ROOT}/Project` });
    const { membershipSelector, vault } = setup([folder]);

    expect(membershipSelector.getWorkspaceFolders().map((f) => f.id)).toEqual(['folder-1']);

    // Simulates what VaultSyncService.handleMoved does on an external
    // rename: it mutates the Vault directly, never touches this
    // presentation layer.
    vault.moveFolder('folder-1', `${ROOT}/.Project`, null);

    expect(membershipSelector.getWorkspaceFolders()).toHaveLength(0);

    // And back again — visibility recovers immediately, no stale state.
    vault.moveFolder('folder-1', `${ROOT}/Project`, null);
    expect(membershipSelector.getWorkspaceFolders().map((f) => f.id)).toEqual(['folder-1']);
  });
});

describe('MembershipSelector Notes/Daily Notes classification (ADR-023 §4)', () => {
  it('isNotesPage/isDailyNotePage are identity-driven (page.type), independent of folderId', () => {
    const { membershipSelector, effectivePageState } = setup(
      [],
      [
        makePage({ id: 'note-1', type: 'note', parentId: null }),
        makePage({
          id: 'daily-1',
          type: 'daily-note',
          name: '2026-08-05',
          parentId: null,
        }),
      ]
    );

    const note = effectivePageState.getPage('note-1')!;
    const dailyNote = effectivePageState.getPage('daily-1')!;

    expect(membershipSelector.isNotesPage(note)).toBe(true);
    expect(membershipSelector.isDailyNotePage(note)).toBe(false);
    expect(membershipSelector.isNotesPage(dailyNote)).toBe(false);
    expect(membershipSelector.isDailyNotePage(dailyNote)).toBe(true);
  });

  it('getNotesChildPages/getDailyNoteChildPages split a shared folderId by type, both with folderId: null', () => {
    const { membershipSelector } = setup(
      [],
      [
        makePage({ id: 'note-1', type: 'note', parentId: null }),
        makePage({
          id: 'daily-1',
          type: 'daily-note',
          name: '2026-08-05',
          parentId: null,
        }),
      ]
    );

    expect(
      membershipSelector.getNotesChildPages(null).map((p) => p.id)
    ).toEqual(['note-1']);
    expect(
      membershipSelector.getDailyNoteChildPages(null).map((p) => p.id)
    ).toEqual(['daily-1']);
  });
});

describe('MembershipSelector.isArchivedPage', () => {
  it('is location: archived exactly when the page sits inside Archive/, whatever its status says', () => {
    const archived = makePage({
      id: 'archived-1',
      path: `${ROOT}/Archive/archived-1.md`,
      metadata: { ...defaultPageMetadata, status: 'archived' },
    });
    const active = makePage({ id: 'active-1' });
    const { membershipSelector } = setup([], [archived, active]);

    expect(membershipSelector.isArchivedPage(archived)).toBe(true);
    expect(membershipSelector.isArchivedPage(active)).toBe(false);
  });
});

describe('MembershipSelector.isInTemplatesFolder', () => {
  const templates = makeFolder({ id: 'templates', name: 'Templates', path: `${ROOT}/Templates` });
  const nested = makeFolder({
    id: 'nested',
    name: 'Meetings',
    path: `${ROOT}/Templates/Meetings`,
    parentId: 'templates',
  });
  const projects = makeFolder({ id: 'projects', name: 'Projects', path: `${ROOT}/Projects` });

  it('is true for the Templates folder itself and any folder beneath it', () => {
    const { membershipSelector } = setup([templates, nested, projects]);

    expect(membershipSelector.isInTemplatesFolder('templates')).toBe(true);
    expect(membershipSelector.isInTemplatesFolder('nested')).toBe(true);
  });

  it('is false for the vault root, an ordinary folder, and an unknown folder', () => {
    const { membershipSelector } = setup([templates, nested, projects]);

    expect(membershipSelector.isInTemplatesFolder(null)).toBe(false);
    expect(membershipSelector.isInTemplatesFolder('projects')).toBe(false);
    expect(membershipSelector.isInTemplatesFolder('missing')).toBe(false);
  });

  it('is false when the vault has no Templates folder', () => {
    const { membershipSelector } = setup([projects]);

    expect(membershipSelector.isInTemplatesFolder('projects')).toBe(false);
  });
});

describe('MembershipSelector.isEffectivelyArchived (ADR-026 §5)', () => {
  it('is false for the vault root (null)', () => {
    const { membershipSelector } = setup();

    expect(membershipSelector.isEffectivelyArchived(null)).toBe(false);
  });

  it('is true for a folder inside Archive/ itself', () => {
    const archived = makeFolder({
      id: 'folder-1',
      path: `${ROOT}/Archive/Folder`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const { membershipSelector } = setup([archived]);

    expect(membershipSelector.isEffectivelyArchived('folder-1')).toBe(true);
  });

  it('is true for a folder nested under an archived ancestor, even though its own status is untouched', () => {
    const archivedParent = makeFolder({
      id: 'folder-parent',
      path: `${ROOT}/Archive/Parent`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const activeChild = makeFolder({
      id: 'folder-child',
      path: `${ROOT}/Archive/Parent/Child`,
      parentId: 'folder-parent',
    });
    const { membershipSelector } = setup([archivedParent, activeChild]);

    expect(membershipSelector.isEffectivelyArchived('folder-child')).toBe(true);
  });

  it('is false for an active folder with no archived ancestor', () => {
    const folder = makeFolder({ id: 'folder-1' });
    const { membershipSelector } = setup([folder]);

    expect(membershipSelector.isEffectivelyArchived('folder-1')).toBe(false);
  });
});

describe('MembershipSelector normal-view filtering after folder archive (ADR-026 §5)', () => {
  it('getVisibleChildFolders/getNotesChildPages return nothing for a folder nested inside an archived ancestor, even though their own status is untouched', () => {
    const archivedParent = makeFolder({
      id: 'folder-parent',
      path: `${ROOT}/Archive/Parent`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const activeChild = makeFolder({
      id: 'folder-child',
      path: `${ROOT}/Archive/Parent/Child`,
      parentId: 'folder-parent',
    });
    const nestedPage = makePage({
      id: 'page-1',
      path: `${ROOT}/Archive/Parent/Note.md`,
      parentId: 'folder-parent',
    });
    const { membershipSelector } = setup([archivedParent, activeChild], [nestedPage]);

    expect(membershipSelector.getVisibleChildFolders('folder-parent')).toEqual([]);
    expect(membershipSelector.getNotesChildPages('folder-parent')).toEqual([]);
    expect(membershipSelector.getVisibleChildPages('folder-parent')).toEqual([]);
  });

  it('an archived folder itself no longer appears as a child of its former parent — structural exclusion, no predicate needed', () => {
    const root = makeFolder({ id: 'folder-root', path: `${ROOT}/Root` });
    // Simulates the post-archive state: parentId now points at Archive,
    // not folder-root, exactly what Vault.archiveFolder() produces.
    const archived = makeFolder({
      id: 'folder-child',
      path: `${ROOT}/Archive/Child`,
      parentId: 'folder-archive',
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const { membershipSelector } = setup([root, archived]);

    expect(
      membershipSelector.getVisibleChildFolders('folder-root').map((f) => f.id)
    ).toEqual([]);
  });

  it('a sibling folder unaffected by the archived ancestor still renders normally', () => {
    const archivedParent = makeFolder({
      id: 'folder-parent',
      path: `${ROOT}/Archive/Parent`,
      // Mirrors what Vault.archiveFolder() actually produces — the
      // archived folder's own parentId moves to Archive/, it never stays
      // at the root with only its status flipped.
      parentId: 'folder-archive',
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const unrelated = makeFolder({
      id: 'folder-unrelated',
      path: `${ROOT}/Unrelated`,
    });
    const { membershipSelector } = setup([archivedParent, unrelated]);

    expect(
      membershipSelector.getWorkspaceFolders().map((f) => f.id)
    ).toEqual(['folder-unrelated']);
  });
});

describe('MembershipSelector resources', () => {
  it('a normal visible resource is returned as a child of its folder', () => {
    const folder = makeFolder({ id: 'folder-1', path: `${ROOT}/Assets` });
    const resource = makeResource({ id: 'resource-1', parentId: 'folder-1' });
    const { membershipSelector } = setup([folder], [], [resource]);

    expect(
      membershipSelector.getVisibleChildResources('folder-1').map((r) => r.id)
    ).toEqual(['resource-1']);
  });

  it('hides a resource whose name starts with a dot', () => {
    const folder = makeFolder({ id: 'folder-1', path: `${ROOT}/Assets` });
    const visible = makeResource({ id: 'resource-visible', name: 'Cover.png', parentId: 'folder-1' });
    const hidden = makeResource({ id: 'resource-hidden', name: '.Cover.png', parentId: 'folder-1' });
    const { membershipSelector, query } = setup([folder], [], [visible, hidden]);

    // Still fully present structurally — only the presentation layer hides it.
    expect(query.getChildResources('folder-1').map((r) => r.id)).toEqual(
      expect.arrayContaining(['resource-visible', 'resource-hidden'])
    );

    expect(
      membershipSelector.getVisibleChildResources('folder-1').map((r) => r.id)
    ).toEqual(['resource-visible']);
  });

  it('hides a resource that belongs to an archived folder', () => {
    const archived = makeFolder({
      id: 'folder-1',
      path: `${ROOT}/Archive/Assets`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const resource = makeResource({ id: 'resource-1', parentId: 'folder-1' });
    const { membershipSelector } = setup([archived], [], [resource]);

    expect(membershipSelector.getVisibleChildResources('folder-1')).toEqual([]);
  });

  it('hides a resource that belongs to a folder nested under an archived ancestor', () => {
    const archivedParent = makeFolder({
      id: 'folder-parent',
      path: `${ROOT}/Archive/Parent`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const activeChild = makeFolder({
      id: 'folder-child',
      path: `${ROOT}/Archive/Parent/Child`,
      parentId: 'folder-parent',
    });
    const resource = makeResource({ id: 'resource-1', parentId: 'folder-child' });
    const { membershipSelector } = setup([archivedParent, activeChild], [], [resource]);

    expect(membershipSelector.getVisibleChildResources('folder-child')).toEqual([]);
  });

  it('a sibling resource unaffected by the archived ancestor still renders normally', () => {
    const archivedParent = makeFolder({
      id: 'folder-parent',
      path: `${ROOT}/Archive/Parent`,
      parentId: 'folder-archive',
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const unrelated = makeFolder({ id: 'folder-unrelated', path: `${ROOT}/Unrelated` });
    const resource = makeResource({ id: 'resource-1', parentId: 'folder-unrelated' });
    const { membershipSelector } = setup([archivedParent, unrelated], [], [resource]);

    expect(
      membershipSelector.getVisibleChildResources('folder-unrelated').map((r) => r.id)
    ).toEqual(['resource-1']);
  });

  it('returns a visible root resource (parentId: null)', () => {
    const resource = makeResource({ id: 'resource-1', parentId: null });
    const { membershipSelector } = setup([], [], [resource]);

    expect(membershipSelector.getRootResources().map((r) => r.id)).toEqual([
      'resource-1',
    ]);
  });

  it('hides a dot-prefixed root resource', () => {
    const visible = makeResource({ id: 'resource-visible', name: 'Cover.png', parentId: null });
    const hidden = makeResource({ id: 'resource-hidden', name: '.Cover.png', parentId: null });
    const { membershipSelector } = setup([], [], [visible, hidden]);

    expect(membershipSelector.getRootResources().map((r) => r.id)).toEqual([
      'resource-visible',
    ]);
  });

  it('excludes a resource belonging to a different folder', () => {
    const folderA = makeFolder({ id: 'folder-a', path: `${ROOT}/A` });
    const folderB = makeFolder({ id: 'folder-b', path: `${ROOT}/B` });
    const resource = makeResource({ id: 'resource-1', parentId: 'folder-a' });
    const { membershipSelector } = setup([folderA, folderB], [], [resource]);

    expect(membershipSelector.getVisibleChildResources('folder-b')).toEqual([]);
    expect(
      membershipSelector.getVisibleChildResources('folder-a').map((r) => r.id)
    ).toEqual(['resource-1']);
  });
});

describe('MembershipSelector.isAssetsStorageFolder', () => {
  it('is true for the physical, root-level Assets folder', () => {
    const assets = makeFolder({ id: 'assets-folder', name: 'Assets', path: `${ROOT}/Assets`, parentId: null });
    const { membershipSelector } = setup([assets]);

    expect(membershipSelector.isAssetsStorageFolder(assets)).toBe(true);
  });

  it('is false for a nested folder that merely happens to be named Assets', () => {
    const parent = makeFolder({ id: 'parent', name: 'Projects', path: `${ROOT}/Projects`, parentId: null });
    const nestedAssets = makeFolder({
      id: 'nested-assets',
      name: 'Assets',
      path: `${ROOT}/Projects/Assets`,
      parentId: 'parent',
    });
    const { membershipSelector } = setup([parent, nestedAssets]);

    expect(membershipSelector.isAssetsStorageFolder(nestedAssets)).toBe(false);
  });

  it('is false for an ordinary root folder', () => {
    const projects = makeFolder({ id: 'projects', name: 'Projects', path: `${ROOT}/Projects`, parentId: null });
    const { membershipSelector } = setup([projects]);

    expect(membershipSelector.isAssetsStorageFolder(projects)).toBe(false);
  });

  it('is not a reserved/system folder — Vault.isReservedFolder is untouched', () => {
    const assets = makeFolder({ id: 'assets-folder', name: 'Assets', path: `${ROOT}/Assets`, parentId: null });
    const { membershipSelector } = setup([assets]);

    expect(membershipSelector.isSystemFolder(assets)).toBe(false);
  });
});

describe('MembershipSelector — folders inside Assets/ belong to the Assets collection', () => {
  const assets = makeFolder({ id: 'assets-folder', name: 'Assets', path: `${ROOT}/Assets`, parentId: null });
  const trips = makeFolder({ id: 'trips', name: 'Trips', path: `${ROOT}/Assets/Trips`, parentId: 'assets-folder' });
  const paris = makeFolder({ id: 'paris', name: 'Paris', path: `${ROOT}/Assets/Trips/Paris`, parentId: 'trips' });
  const projects = makeFolder({ id: 'projects', name: 'Projects', path: `${ROOT}/Projects`, parentId: null });
  const nestedAssets = makeFolder({ id: 'nested', name: 'Assets', path: `${ROOT}/Projects/Assets`, parentId: 'projects' });

  it('getAssetsStorageFolder finds the root-level Assets folder, or nothing when the vault has none yet', () => {
    expect(setup([assets, trips]).membershipSelector.getAssetsStorageFolder()?.id).toBe('assets-folder');
    expect(setup([projects, nestedAssets]).membershipSelector.getAssetsStorageFolder()).toBeUndefined();
    expect(setup([]).membershipSelector.getAssetsStorageFolder()).toBeUndefined();
  });

  it('isAssetsFolder is true for Assets/ itself and for a folder at any depth inside it — and for nothing else', () => {
    const { membershipSelector } = setup([assets, trips, paris, projects, nestedAssets]);

    expect([assets, trips, paris].map((f) => membershipSelector.isAssetsFolder(f))).toEqual([true, true, true]);
    expect([projects, nestedAssets].map((f) => membershipSelector.isAssetsFolder(f))).toEqual([false, false]);
  });

  it('isInAssetsSubfolder: a file in a folder INSIDE Assets/ — not in Assets/ itself, not elsewhere in the vault', () => {
    const { membershipSelector } = setup(
      [assets, trips, paris, projects],
      [],
      []
    );

    const file = (parentId: string | null) => makeResource({ parentId });
    expect(membershipSelector.isInAssetsSubfolder(file('trips'))).toBe(true);
    expect(membershipSelector.isInAssetsSubfolder(file('paris'))).toBe(true);
    expect(membershipSelector.isInAssetsSubfolder(file('assets-folder'))).toBe(false);
    expect(membershipSelector.isInAssetsSubfolder(file('projects'))).toBe(false);
    expect(membershipSelector.isInAssetsSubfolder(file(null))).toBe(false);
  });
});

describe('MembershipSelector.getWorkspaceFolders excludes the physical Assets folder', () => {
  it('the Assets folder does not appear among workspace folders, even though it is fully present in VaultQuery', () => {
    const assets = makeFolder({ id: 'assets-folder', name: 'Assets', path: `${ROOT}/Assets`, parentId: null });
    const projects = makeFolder({ id: 'projects', name: 'Projects', path: `${ROOT}/Projects`, parentId: null });
    const { membershipSelector, query } = setup([assets, projects]);

    expect(query.getRootFolders().map((f) => f.id)).toEqual(
      expect.arrayContaining(['assets-folder', 'projects'])
    );
    expect(membershipSelector.getWorkspaceFolders().map((f) => f.id)).toEqual([
      'projects',
    ]);
  });

  it('a nested folder named Assets is unaffected — only the root-level physical folder is hidden', () => {
    const parent = makeFolder({ id: 'parent', name: 'Projects', path: `${ROOT}/Projects`, parentId: null });
    const nestedAssets = makeFolder({
      id: 'nested-assets',
      name: 'Assets',
      path: `${ROOT}/Projects/Assets`,
      parentId: 'parent',
    });
    const { membershipSelector } = setup([parent, nestedAssets]);

    expect(
      membershipSelector.getVisibleChildFolders('parent').map((f) => f.id)
    ).toEqual(['nested-assets']);
  });
});

describe('MembershipSelector.getAllVisibleResources (the Assets logical collection)', () => {
  it('includes a resource physically inside the Assets/ folder', () => {
    const assets = makeFolder({ id: 'assets-folder', name: 'Assets', path: `${ROOT}/Assets`, parentId: null });
    const resource = makeResource({ id: 'resource-1', name: 'house.png', parentId: 'assets-folder' });
    const { membershipSelector } = setup([assets], [], [resource]);

    expect(membershipSelector.getAllVisibleResources().map((r) => r.id)).toEqual([
      'resource-1',
    ]);
  });

  it('includes a resource physically outside the Assets/ folder', () => {
    const research = makeFolder({ id: 'research', name: 'Research', path: `${ROOT}/Research`, parentId: null });
    const resource = makeResource({ id: 'resource-1', name: 'paper.pdf', kind: 'pdf', parentId: 'research' });
    const { membershipSelector } = setup([research], [], [resource]);

    expect(membershipSelector.getAllVisibleResources().map((r) => r.id)).toEqual([
      'resource-1',
    ]);
  });

  it('combines resources from multiple folders and the root into one collection', () => {
    const assets = makeFolder({ id: 'assets-folder', name: 'Assets', path: `${ROOT}/Assets`, parentId: null });
    const research = makeFolder({ id: 'research', name: 'Research', path: `${ROOT}/Research`, parentId: null });
    const resources = [
      makeResource({ id: 'house', name: 'house.png', parentId: 'assets-folder' }),
      makeResource({ id: 'manual', name: 'manual.pdf', kind: 'pdf', parentId: 'assets-folder' }),
      makeResource({ id: 'floorplan', name: 'floorplan.png', parentId: null }),
      makeResource({ id: 'paper', name: 'paper.pdf', kind: 'pdf', parentId: 'research' }),
    ];
    const { membershipSelector } = setup([assets, research], [], resources);

    expect(membershipSelector.getAllVisibleResources().map((r) => r.id)).toEqual(
      expect.arrayContaining(['house', 'manual', 'floorplan', 'paper'])
    );
    expect(membershipSelector.getAllVisibleResources()).toHaveLength(4);
  });

  it('hides a dot-prefixed resource regardless of where it physically lives', () => {
    const visible = makeResource({ id: 'resource-visible', name: 'Cover.png', parentId: null });
    const hidden = makeResource({ id: 'resource-hidden', name: '.Cover.png', parentId: null });
    const { membershipSelector } = setup([], [], [visible, hidden]);

    expect(membershipSelector.getAllVisibleResources().map((r) => r.id)).toEqual([
      'resource-visible',
    ]);
  });

  it('hides a resource that belongs to an archived folder', () => {
    const archived = makeFolder({
      id: 'archived-folder',
      path: `${ROOT}/Archive/Old`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const resource = makeResource({ id: 'resource-1', parentId: 'archived-folder' });
    const { membershipSelector } = setup([archived], [], [resource]);

    expect(membershipSelector.getAllVisibleResources()).toEqual([]);
  });

  it('hides a resource that belongs to a folder nested under an archived ancestor', () => {
    const archivedParent = makeFolder({
      id: 'folder-parent',
      path: `${ROOT}/Archive/Parent`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const activeChild = makeFolder({
      id: 'folder-child',
      path: `${ROOT}/Archive/Parent/Child`,
      parentId: 'folder-parent',
    });
    const resource = makeResource({ id: 'resource-1', parentId: 'folder-child' });
    const { membershipSelector } = setup([archivedParent, activeChild], [], [resource]);

    expect(membershipSelector.getAllVisibleResources()).toEqual([]);
  });

  it('returns an empty list when there are no resources in the vault', () => {
    const { membershipSelector } = setup();

    expect(membershipSelector.getAllVisibleResources()).toEqual([]);
  });

  // A Page and a VaultResource are disjoint Vault collections by
  // construction (ResourceBuilder never routes a .md file through
  // DocumentLoader — see VaultResource's own doc comment) — this documents
  // that a Markdown page can never leak into the Assets logical collection,
  // even when a page and a resource coexist in the same vault.
  it('never includes a Page — Assets is a resources-only collection', () => {
    const page = makePage({ id: 'page-1', path: `${ROOT}/Note.md` });
    const resource = makeResource({ id: 'resource-1', name: 'house.png', parentId: null });
    const { membershipSelector } = setup([], [page], [resource]);

    const visible = membershipSelector.getAllVisibleResources();

    expect(visible.map((r) => r.id)).toEqual(['resource-1']);
  });

  // Regression: a resource individually archived via ResourceOperations.
  // archiveResource() relocates it directly into the reserved Archive/
  // folder — that folder's own metadata.status is 'active' (it's a
  // container, never itself an archived entity), so isEffectivelyArchived
  // alone does not catch this case. isResourceArchived (structural,
  // path-based) is what must.
  it('excludes a resource archived directly into the reserved Archive/ folder', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const archivedResource = makeResource({
      id: 'resource-archived',
      name: 'hero.png',
      path: `${ROOT}/Archive/hero.png`,
      parentId: 'folder-archive',
    });
    const { membershipSelector } = setup([archiveFolder], [], [archivedResource]);

    expect(membershipSelector.getAllVisibleResources()).toEqual([]);
  });

  it('excludes an archived resource while still including an unrelated visible one', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const archivedResource = makeResource({
      id: 'resource-archived',
      name: 'hero.png',
      path: `${ROOT}/Archive/hero.png`,
      parentId: 'folder-archive',
    });
    const visibleResource = makeResource({
      id: 'resource-visible',
      name: 'floorplan.png',
      path: `${ROOT}/floorplan.png`,
      parentId: null,
    });
    const { membershipSelector } = setup(
      [archiveFolder],
      [],
      [archivedResource, visibleResource]
    );

    expect(membershipSelector.getAllVisibleResources().map((r) => r.id)).toEqual([
      'resource-visible',
    ]);
  });
});

describe('MembershipSelector.isResourceArchived', () => {
  it('returns true for a resource sitting directly inside the reserved Archive/ folder', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const resource = makeResource({
      id: 'resource-1',
      path: `${ROOT}/Archive/hero.png`,
      parentId: 'folder-archive',
    });
    const { membershipSelector } = setup([archiveFolder], [], [resource]);

    expect(membershipSelector.isResourceArchived(resource)).toBe(true);
  });

  it('returns false for a resource outside Archive/', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const resource = makeResource({
      id: 'resource-1',
      path: `${ROOT}/Projects/hero.png`,
      parentId: null,
    });
    const { membershipSelector } = setup([archiveFolder], [], [resource]);

    expect(membershipSelector.isResourceArchived(resource)).toBe(false);
  });

  it('returns false when the vault has no reserved Archive folder at all', () => {
    const resource = makeResource({ id: 'resource-1', path: `${ROOT}/hero.png` });
    const { membershipSelector } = setup([], [], [resource]);

    expect(membershipSelector.isResourceArchived(resource)).toBe(false);
  });

  it('does not false-positive on a folder that merely starts with "Archive" as a prefix (e.g. "ArchiveNotes")', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const similarlyNamedFolder = makeFolder({
      id: 'folder-archivenotes',
      name: 'ArchiveNotes',
      path: `${ROOT}/ArchiveNotes`,
      parentId: null,
    });
    const resource = makeResource({
      id: 'resource-1',
      path: `${ROOT}/ArchiveNotes/hero.png`,
      parentId: 'folder-archivenotes',
    });
    const { membershipSelector } = setup(
      [archiveFolder, similarlyNamedFolder],
      [],
      [resource]
    );

    expect(membershipSelector.isResourceArchived(resource)).toBe(false);
  });
});

describe('MembershipSelector.getArchivedResources', () => {
  it('returns a resource archived directly into the reserved Archive/ folder', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const resource = makeResource({
      id: 'resource-archived',
      path: `${ROOT}/Archive/hero.png`,
      parentId: 'folder-archive',
    });
    const { membershipSelector } = setup([archiveFolder], [], [resource]);

    expect(membershipSelector.getArchivedResources().map((r) => r.id)).toEqual([
      'resource-archived',
    ]);
  });

  it('excludes a resource that is not archived', () => {
    const resource = makeResource({ id: 'resource-1', path: `${ROOT}/hero.png`, parentId: null });
    const { membershipSelector } = setup([], [], [resource]);

    expect(membershipSelector.getArchivedResources()).toEqual([]);
  });

  it('returns both an archived image and an archived pdf', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const image = makeResource({
      id: 'resource-image',
      name: 'hero.png',
      kind: 'image',
      path: `${ROOT}/Archive/hero.png`,
      parentId: 'folder-archive',
    });
    const pdf = makeResource({
      id: 'resource-pdf',
      name: 'spec.pdf',
      kind: 'pdf',
      path: `${ROOT}/Archive/spec.pdf`,
      parentId: 'folder-archive',
    });
    const { membershipSelector } = setup([archiveFolder], [], [image, pdf]);

    expect(membershipSelector.getArchivedResources().map((r) => r.id)).toEqual(
      expect.arrayContaining(['resource-image', 'resource-pdf'])
    );
    expect(membershipSelector.getArchivedResources()).toHaveLength(2);
  });

  it('hides a dot-prefixed archived resource', () => {
    const archiveFolder = makeFolder({
      id: 'folder-archive',
      name: 'Archive',
      path: `${ROOT}/Archive`,
      parentId: null,
    });
    const hidden = makeResource({
      id: 'resource-hidden',
      name: '.hero.png',
      path: `${ROOT}/Archive/.hero.png`,
      parentId: 'folder-archive',
    });
    const { membershipSelector } = setup([archiveFolder], [], [hidden]);

    expect(membershipSelector.getArchivedResources()).toEqual([]);
  });

  it('returns an empty list when nothing is archived', () => {
    const { membershipSelector } = setup();

    expect(membershipSelector.getArchivedResources()).toEqual([]);
  });
});

describe('MembershipSelector.getAllAssets (ADR-039)', () => {
  // These cases cover the URL assets the catalog builds; the flag that hides them from the listing is tested below.
  beforeEach(() => {
    featureFlags.remoteAssetsInCatalog = true;
  });
  afterEach(() => {
    featureFlags.remoteAssetsInCatalog = false;
  });

  const remote = 'https://example.com/mountain.jpg';
  const pageWith = (overrides: Partial<Page>): Page =>
    makePage({ id: 'page-1', name: 'Trip', ...overrides });

  it('lists the vault files and the remote images notes use, one entry each, with every use', () => {
    const hero = makeResource({ id: 'hero', name: 'hero.jpg', path: `${ROOT}/Assets/hero.jpg` });
    const trip = pageWith({
      source: { markdown: `![](Assets/hero.jpg)\n\n![](${remote})` },
      metadata: { ...defaultPageMetadata, cover: 'Assets/hero.jpg' },
    });
    const { membershipSelector } = setup([], [trip], [hero]);

    const assets = membershipSelector.getAllAssets();

    expect(assets.map((asset) => [asset.id, asset.source])).toEqual([
      ['hero', 'local'],
      [`remote:${remote}`, 'remote'],
    ]);
    expect(assets[0]!.references.map((reference) => reference.usage)).toEqual(['embed', 'cover']);
  });

  it('lists only the vault files while remoteAssetsInCatalog is off', () => {
    featureFlags.remoteAssetsInCatalog = false;
    const hero = makeResource({ id: 'hero', name: 'hero.jpg', path: `${ROOT}/Assets/hero.jpg` });
    const trip = pageWith({ source: { markdown: `![](Assets/hero.jpg)\n\n![](${remote})` } });
    const { membershipSelector } = setup([], [trip], [hero]);

    expect(membershipSelector.getAllAssets().map((asset) => asset.id)).toEqual(['hero']);
  });

  it('keeps listing a local file nothing references', () => {
    const { membershipSelector } = setup([], [], [makeResource({ id: 'lonely' })]);

    expect(membershipSelector.getAllAssets().map((asset) => asset.id)).toEqual(['lonely']);
  });

  it('does not count a use from an archived note, a dot-hidden note, or a note in an archived folder', () => {
    const archivedFolder = makeFolder({
      id: 'old',
      path: `${ROOT}/Archive/Old`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const pages = [
      pageWith({ id: 'archived', path: `${ROOT}/Archive/archived.md`, metadata: { ...defaultPageMetadata, status: 'archived' }, source: { markdown: `![](${remote})` } }),
      pageWith({ id: 'hidden', name: '.Secret', source: { markdown: '![](https://example.com/hidden.png)' } }),
      pageWith({ id: 'nested', path: `${ROOT}/Archive/Old/nested.md`, parentId: 'old', source: { markdown: '![](https://example.com/nested.png)' } }),
    ];
    const { membershipSelector } = setup([archivedFolder], pages);

    expect(membershipSelector.getAllAssets()).toEqual([]);
  });

  it('includes a folder cover, local or remote', () => {
    const folder = makeFolder({ id: 'trips', metadata: { ...defaultFolderMetadata, cover: remote } });
    const { membershipSelector } = setup([folder]);

    const [asset] = membershipSelector.getAllAssets();

    expect(asset).toMatchObject({ source: 'remote' });
    expect(asset!.references).toEqual([{ usage: 'cover', referrer: { kind: 'folder', id: 'trips' } }]);
  });

  it('does not list an archived or hidden local file', () => {
    const archived = makeResource({ id: 'archived', path: `${ROOT}/Archive/a.png`, parentId: null });
    const hidden = makeResource({ id: 'hidden', name: '.hidden.png', path: `${ROOT}/.hidden.png` });
    const { membershipSelector } = setup([makeFolder({ id: 'archive', name: 'Archive', path: `${ROOT}/Archive` })], [], [archived, hidden]);

    expect(membershipSelector.getAllAssets()).toEqual([]);
  });
});

describe('MembershipSelector.getAllVisiblePages (what the note picker and other page pickers offer)', () => {
  it('leaves out an archived page, a page inside an archived folder, and a dot-hidden page', () => {
    const archivedFolder = makeFolder({
      id: 'old',
      name: 'Old',
      path: `${ROOT}/Archive/Old`,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const pages = [
      makePage({ id: 'live', name: 'Live', path: `${ROOT}/Live.md` }),
      makePage({
        id: 'archived',
        name: 'Archived',
        path: `${ROOT}/Archive/Archived.md`,
        metadata: { ...defaultPageMetadata, status: 'archived' },
      }),
      makePage({ id: 'in-archived-folder', name: 'Inside', path: `${ROOT}/Archive/Old/Inside.md`, parentId: 'old' }),
      makePage({ id: 'hidden', name: '.hidden', path: `${ROOT}/.hidden.md` }),
    ];
    const { membershipSelector } = setup([archivedFolder], pages);

    expect(membershipSelector.getAllVisiblePages().map((page) => page.id)).toEqual(['live']);
  });
});

describe('MembershipSelector.isEntityEffectivelyArchived — archived state is physical location', () => {
  const archiveFolder = makeFolder({ id: 'folder-archive', name: 'Archive', path: `${ROOT}/Archive`, parentId: null });
  const archivedFolder = makeFolder({
    id: 'folder-archived',
    name: 'Old',
    path: `${ROOT}/Archive/Old`,
    parentId: 'folder-archive',
    metadata: { ...defaultFolderMetadata, status: 'archived' },
  });
  const activeFolder = makeFolder({ id: 'folder-active', name: 'Projects', path: `${ROOT}/Projects` });
  const folders = [archiveFolder, archivedFolder, activeFolder];
  const archivedMeta = { ...defaultPageMetadata, status: 'archived' as const };

  it('FOUR STATES — a Note: status archived or active INSIDE Archive/ is archived; either status OUTSIDE it is active', () => {
    const inArchiveArchivedStatus = makePage({ id: 'a', path: `${ROOT}/Archive/a.md`, parentId: 'folder-archive', metadata: archivedMeta });
    const inArchiveActiveStatus = makePage({ id: 'b', path: `${ROOT}/Archive/b.md`, parentId: 'folder-archive' });
    const outsideArchivedStatus = makePage({ id: 'c', path: `${ROOT}/c.md`, metadata: archivedMeta });
    const outsideActiveStatus = makePage({ id: 'd', path: `${ROOT}/d.md` });
    const { membershipSelector } = setup(folders, [inArchiveArchivedStatus, inArchiveActiveStatus, outsideArchivedStatus, outsideActiveStatus]);

    expect(membershipSelector.isEntityEffectivelyArchived(inArchiveArchivedStatus)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(inArchiveActiveStatus)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(outsideArchivedStatus)).toBe(false);
    expect(membershipSelector.isEntityEffectivelyArchived(outsideActiveStatus)).toBe(false);
  });

  it('a Note inside an archived folder is archived (it is inside Archive/ too); one in an active folder is not', () => {
    const inside = makePage({ id: 'n', path: `${ROOT}/Archive/Old/n.md`, parentId: 'folder-archived' });
    const outside = makePage({ id: 'm', path: `${ROOT}/Projects/m.md`, parentId: 'folder-active' });
    const { membershipSelector } = setup(folders, [inside, outside]);

    expect(membershipSelector.isEntityEffectivelyArchived(inside)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(outside)).toBe(false);
  });

  it('a Folder is archived exactly when it is inside Archive/ — the Archive itself is not', () => {
    const stale = makeFolder({ id: 'stale', path: `${ROOT}/Projects/Stale`, metadata: { ...defaultFolderMetadata, status: 'archived' } });
    const dropped = makeFolder({ id: 'dropped', path: `${ROOT}/Archive/Dropped`, parentId: 'folder-archive' });
    const { membershipSelector } = setup([...folders, stale, dropped]);

    expect(membershipSelector.isEntityEffectivelyArchived(archivedFolder)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(dropped)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(stale)).toBe(false);
    expect(membershipSelector.isEntityEffectivelyArchived(activeFolder)).toBe(false);
    expect(membershipSelector.isEntityEffectivelyArchived(archiveFolder)).toBe(false);
  });

  it('an Asset: inside Archive/ (directly, or in an archived folder) is archived; elsewhere is not', () => {
    const direct = makeResource({ id: 'r1', path: `${ROOT}/Archive/hero.png`, parentId: 'folder-archive' });
    const nested = makeResource({ id: 'r2', path: `${ROOT}/Archive/Old/hero.png`, parentId: 'folder-archived' });
    const active = makeResource({ id: 'r3', path: `${ROOT}/Projects/hero.png`, parentId: 'folder-active' });
    const { membershipSelector } = setup(folders, [], [direct, nested, active]);

    expect(membershipSelector.isEntityEffectivelyArchived(direct)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(nested)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(active)).toBe(false);
  });

  it('a Daily Note inside Archive/ is archived whatever its status; an active one outside is not', () => {
    const archived = makePage({ id: 'd1', type: 'daily-note', path: `${ROOT}/Archive/d1.md`, parentId: 'folder-archive' });
    const active = makePage({ id: 'd2', type: 'daily-note', path: `${ROOT}/d2.md` });
    const { membershipSelector } = setup(folders, [archived, active]);

    expect(membershipSelector.isEntityEffectivelyArchived(archived)).toBe(true);
    expect(membershipSelector.isEntityEffectivelyArchived(active)).toBe(false);
  });

  it('only what sits DIRECTLY in Archive/ is restorable on its own', () => {
    const direct = makePage({ id: 'a', path: `${ROOT}/Archive/a.md`, parentId: 'folder-archive' });
    const deep = makePage({ id: 'b', path: `${ROOT}/Archive/Old/b.md`, parentId: 'folder-archived' });
    const active = makePage({ id: 'c', path: `${ROOT}/c.md` });
    const { membershipSelector } = setup(folders, [direct, deep, active]);

    expect(membershipSelector.isRestorable(direct)).toBe(true);
    expect(membershipSelector.isRestorable(deep)).toBe(false);
    expect(membershipSelector.isRestorable(active)).toBe(false);
  });
});

describe('MembershipSelector.isNoteDestinationFolder (the Default note location)', () => {
  const folder = (id: string, name: string, path: string, parentId: string | null = null, status: 'active' | 'archived' = 'active') =>
    makeFolder({ id, name, path, parentId, metadata: { ...defaultFolderMetadata, status } });

  it('accepts an ordinary folder and a nested one, however deep', () => {
    const { membershipSelector } = setup([
      folder('a', 'Projects', `${ROOT}/Projects`),
      folder('b', 'Alpha', `${ROOT}/Projects/Alpha`, 'a'),
      folder('c', 'Notes', `${ROOT}/Projects/Alpha/Notes`, 'b'),
    ]);

    expect(['a', 'b', 'c'].map((id) => membershipSelector.isNoteDestinationFolder(id))).toEqual([true, true, true]);
  });

  it('rejects the reserved folders and what is inside them, and the Assets storage folder', () => {
    const { membershipSelector } = setup([
      folder('inbox', 'Inbox', `${ROOT}/Inbox`),
      folder('templates', 'Templates', `${ROOT}/Templates`),
      folder('inside-templates', 'Weekly', `${ROOT}/Templates/Weekly`, 'templates'),
      folder('daily', 'Daily Notes', `${ROOT}/Daily Notes`),
      folder('archive', 'Archive', `${ROOT}/Archive`),
      folder('assets', 'Assets', `${ROOT}/Assets`),
      folder('inside-assets', 'Images', `${ROOT}/Assets/Images`, 'assets'),
    ]);

    for (const id of ['inbox', 'templates', 'inside-templates', 'daily', 'archive', 'assets', 'inside-assets']) {
      expect(membershipSelector.isNoteDestinationFolder(id), id).toBe(false);
    }
  });

  it('rejects an archived folder, one inside Archive, a hidden one and one inside a hidden one', () => {
    const { membershipSelector } = setup([
      folder('archive', 'Archive', `${ROOT}/Archive`),
      folder('archived', 'Old', `${ROOT}/Archive/Old`, 'archive', 'archived'),
      folder('hidden', '.Secret', `${ROOT}/.Secret`),
      folder('inside-hidden', 'Child', `${ROOT}/.Secret/Child`, 'hidden'),
    ]);

    for (const id of ['archived', 'hidden', 'inside-hidden']) {
      expect(membershipSelector.isNoteDestinationFolder(id), id).toBe(false);
    }
  });

  it('rejects an id that is not in the vault', () => {
    const { membershipSelector } = setup([folder('a', 'Projects', `${ROOT}/Projects`)]);
    expect(membershipSelector.isNoteDestinationFolder('gone')).toBe(false);
  });
});


describe('Assets misplaced note count', () => {
  it('counts durable notes in the selected subtree, not ordinary folders or media', () => {
    const folders = [
      makeFolder({ id: 'assets', name: 'Assets', path: ROOT + '/Assets' }),
      makeFolder({ id: 'images', name: 'Images', path: ROOT + '/Assets/Images', parentId: 'assets' }),
      makeFolder({ id: 'nested', name: 'Icons', path: ROOT + '/Assets/Images/Icons', parentId: 'images' }),
      makeFolder({ id: 'documents', name: 'Documents', path: ROOT + '/Assets/Documents', parentId: 'assets' }),
      makeFolder({ id: 'empty', name: 'Empty', path: ROOT + '/Assets/Empty', parentId: 'assets' }),
      makeFolder({ id: 'projects', name: 'Projects', path: ROOT + '/Projects' }),
      makeFolder({ id: 'ordinary-assets', name: 'Assets', path: ROOT + '/Projects/Assets', parentId: 'projects' }),
    ];
    const note = (id: string, folder: Folder) => makePage({ id, name: id, path: folder.path + '/' + id + '.md', parentId: folder.id });
    const { membershipSelector } = setup(folders, [
      note('root-note', folders[0]!),
      note('image-note', folders[1]!),
      note('nested-note', folders[2]!),
      note('document-note', folders[3]!),
      note('ordinary-note', folders[6]!),
    ], [makeResource({ parentId: 'images', path: ROOT + '/Assets/Images/Cover.png' })]);
    expect(new Set(membershipSelector.getMisplacedAssetNoteIds('assets'))).toEqual(new Set(['root-note', 'image-note', 'nested-note', 'document-note']));
    expect(new Set(membershipSelector.getMisplacedAssetNoteIds('images'))).toEqual(new Set(['image-note', 'nested-note']));
    expect(membershipSelector.getMisplacedAssetNoteIds('ordinary-assets')).toEqual([]);
    expect(membershipSelector.isMisplacedAssetNote('images', 'nested-note')).toBe(true);
    expect(membershipSelector.isMisplacedAssetNote('images', 'document-note')).toBe(false);
    expect(membershipSelector.isMisplacedAssetNote('ordinary-assets', 'ordinary-note')).toBe(false);
    expect(membershipSelector.countMisplacedAssetNotes('assets')).toBe(4);
    expect(membershipSelector.countMisplacedAssetNotes('images')).toBe(2);
    expect(membershipSelector.countMisplacedAssetNotes('nested')).toBe(1);
    expect(membershipSelector.countMisplacedAssetNotes('documents')).toBe(1);
    expect(membershipSelector.countMisplacedAssetNotes('empty')).toBe(0);
    expect(membershipSelector.countMisplacedAssetNotes('ordinary-assets')).toBe(0);
    expect(membershipSelector.countMisplacedAssetNotes('missing')).toBe(0);
  });
});


describe('Misplaced workspace assets', () => {
  it('selects indexed local assets only in the requested ordinary subtree, independently of the sidebar preference', () => {
    const folders = [
      makeFolder({ id: 'docs', name: 'Docs', path: ROOT + '/Docs' }),
      makeFolder({ id: 'nested', name: 'Nested', path: ROOT + '/Docs/Nested', parentId: 'docs' }),
      makeFolder({ id: 'other', name: 'Other', path: ROOT + '/Other' }),
      makeFolder({ id: 'assets', name: 'Assets', path: ROOT + '/Assets' }),
      makeFolder({ id: 'attachments', name: 'Attachments', path: ROOT + '/Attachments' }),
      makeFolder({ id: 'archive', name: 'Archive', path: ROOT + '/Archive' }),
    ];
    const resources = folders.map(folder => makeResource({ id: folder.id + '-file', path: folder.path + '/Cover.png', parentId: folder.id }));
    const { membershipSelector } = setup(folders, [], resources);
    expect(new Set(membershipSelector.getMisplacedWorkspaceAssetIds('docs'))).toEqual(new Set(['docs-file', 'nested-file']));
    expect(membershipSelector.getMisplacedWorkspaceAssetIds('nested')).toEqual(['nested-file']);
    for (const id of ['assets', 'attachments', 'archive', 'missing']) {
      expect(membershipSelector.countMisplacedWorkspaceAssets(id)).toBe(0);
    }
    expect(membershipSelector.isMisplacedWorkspaceAsset('docs', 'other-file')).toBe(false);
    expect(membershipSelector.isMisplacedWorkspaceAsset('docs', 'nested-file')).toBe(true);
  });
});
