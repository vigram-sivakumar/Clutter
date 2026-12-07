import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FolderOperations } from './FolderOperations';
import { PageOperations } from '../page/PageOperations';
import { PagePathResolver } from '../page/PagePathResolver';
import { PageCreator } from '../page/PageCreator';
import { PageFactory } from '../page/PageFactory';
import { DailyNoteService } from '../daily-notes/DailyNoteService';
import { FolderPathResolver } from '../../vault/persistence/FolderPathResolver';
import { FolderCreator } from './FolderCreator';
import { Vault } from '../../vault/models/Vault';
import { VaultProjectionBuilder } from '../../vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../../vault/models/graph/KnowledgeGraph';
import { Workspace } from '../../workspace/Workspace';
import { PagePersistenceCoordinator, RestoreNeedsDestinationError } from '../../vault/persistence/PagePersistenceCoordinator';
import { MoveService } from '../../vault/persistence/MoveService';
import { FrontmatterSerializer } from '../../vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../../vault/ingest/FrontmatterParser';
import { PageRebuilder } from '../../vault/ingest/PageRebuilder';
import { InMemoryVaultFileSystem } from '../../vault/testing/InMemoryVaultFileSystem';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import { SaveCoordinator } from '../../engine/SaveCoordinator';
import { DocumentState } from '../../engine/DocumentState';
import { NameTakenError } from '../NameTakenError';
import type { Folder } from '../../vault/models/Folder';
import type { Page } from '../../vault/models/Page';
import type { IdGenerator } from '../../shared/identity/IdGenerator';

const ROOT = '/vault';

function makeFolder(id: string, path: string, parentId: string | null = null): Folder {
  return {
    id,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    parentId,
    metadata: {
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
    },
  };
}

function makePage(id: string, path: string, parentId: string | null): Page {
  return {
    id,
    type: 'note',
    name: path.slice(path.lastIndexOf('/') + 1).replace('.md', ''),
    path,
    parentId,
    metadata: {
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
    },
    source: { markdown: '' },
    analysis: {
      headings: [],
      aliases: [],
      blockReferences: [],
      tasks: [],
      tags: [],
      links: [],
      embeds: [],
    },
  };
}

function makeVault(folders: Folder[] = [], pages: Page[] = []): Vault {
  return new Vault(
    ROOT,
    pages,
    folders,
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder()
  );
}

function makeSequentialIdGenerator(ids: string[]): IdGenerator {
  let index = 0;
  return {
    generate: () => ids[index++] ?? `id-${index}`,
  };
}

function setup(
  folders: Folder[] = [],
  ids: string[] = ['folder-new'],
  prepareNavigation: () => void = () => {},
  pages: Page[] = [],
  openFallbackPage: () => void = () => {},
  flushPagesBeforeArchive?: (pageIds: readonly string[]) => Promise<void>,
  onPagesPermanentlyDeleted?: (pageIds: readonly string[]) => void,
  onFoldersPermanentlyDeleted?: (folderIds: readonly string[]) => void
) {
  const vault = makeVault(folders, pages);
  const workspace = new Workspace();
  const fileSystem = new InMemoryVaultFileSystem();
  const moveService = new MoveService(vault, fileSystem);
  const coordinator = new PagePersistenceCoordinator(
    fileSystem,
    vault,
    new FrontmatterSerializer(),
    new FrontmatterParser(),
    new PageRebuilder(),
    moveService
  );
  const documentRegistry = new DocumentRegistry();
  const saveCoordinator = new SaveCoordinator();
  const folderOperations: FolderOperations = new FolderOperations(
    vault,
    workspace,
    coordinator,
    new FolderPathResolver(vault),
    new FolderCreator(makeSequentialIdGenerator(ids)),
    prepareNavigation,
    documentRegistry,
    saveCoordinator,
    openFallbackPage,
    flushPagesBeforeArchive,
    onPagesPermanentlyDeleted,
    undefined,
    onFoldersPermanentlyDeleted,
    (pageId: string): Promise<void> => pageOperations.syncTemplateMarker(pageId),
    pageIds => pageOperations.assertPagesReadyForArchive(pageIds)
  );
  const pageOperations: PageOperations = new PageOperations(vault, workspace, documentRegistry, saveCoordinator,
    coordinator, new PagePathResolver(vault), new PageCreator(makeSequentialIdGenerator(['test-page']), new PageFactory()),
    folderOperations, new DailyNoteService(), () => {});

  return { vault, workspace, fileSystem, folderOperations, documentRegistry, saveCoordinator, coordinator };
}

describe('FolderOperations.open()', () => {
  it('opens the folder in the workspace', async () => {
    const { folderOperations, workspace } = setup([
      makeFolder('folder-1', `${ROOT}/Projects`),
    ]);

    await folderOperations.open('folder-1');

    expect(workspace.activeFolderId).toBe('folder-1');
  });

  it('throws for an unknown folder id', async () => {
    const { folderOperations } = setup();

    await expect(folderOperations.open('does-not-exist')).rejects.toThrow(
      /Folder not found/
    );
  });

  it('calls prepareNavigation before switching the workspace to the new folder', async () => {
    const prepareNavigation = vi.fn();
    const { folderOperations, workspace } = setup(
      [makeFolder('folder-1', `${ROOT}/Projects`)],
      undefined,
      prepareNavigation
    );

    await folderOperations.open('folder-1');

    expect(prepareNavigation).toHaveBeenCalledTimes(1);
    expect(prepareNavigation).toHaveBeenCalledWith();
    expect(workspace.activeFolderId).toBe('folder-1');
  });

  it('does not call prepareNavigation for a failed open (unknown folder id) — no navigation actually happens', async () => {
    const prepareNavigation = vi.fn();
    const { folderOperations } = setup([], undefined, prepareNavigation);

    await expect(folderOperations.open('does-not-exist')).rejects.toThrow();

    expect(prepareNavigation).not.toHaveBeenCalled();
  });

  it('is page-agnostic — FolderOperations never inspects what prepareNavigation does, only that it gets called', async () => {
    // The hook here does something FolderOperations has no concept of
    // (touching a page-shaped id) — proving this facade doesn't know or
    // care what the callback represents, only that it's invoked before
    // the workspace switch (docs/archive/legacy/autosave-ownership.md's page-agnostic
    // navigation hook design).
    const calls: string[] = [];
    const prepareNavigation = () => calls.push('flushed-something-page-shaped');
    const { folderOperations } = setup(
      [makeFolder('folder-1', `${ROOT}/Projects`)],
      undefined,
      prepareNavigation
    );

    await folderOperations.open('folder-1');

    expect(calls).toEqual(['flushed-something-page-shaped']);
  });
});

describe('FolderOperations.create()', () => {
  it('creates the folder at the vault root when parentId is null, and returns its persisted id', async () => {
    const { vault, fileSystem, folderOperations } = setup();

    const id = await folderOperations.create('Projects', null);

    expect(id).toBe('folder-new');
    expect(await fileSystem.exists(`${ROOT}/Projects`)).toBe(true);
    expect(fileSystem.hasFileSync(`${ROOT}/Projects/.folder.md`)).toBe(true);

    const created = vault.getFolder('folder-new');
    expect(created).toBeDefined();
    expect(created!.path).toBe(`${ROOT}/Projects`);
    expect(created!.parentId).toBeNull();
  });

  it('creates the folder nested under an existing parent', async () => {
    const parent = makeFolder('parent-folder', `${ROOT}/Projects`);
    const { vault, folderOperations } = setup([parent]);

    const id = await folderOperations.create('Q1', 'parent-folder');

    const created = vault.getFolder(id);
    expect(created!.parentId).toBe('parent-folder');
    expect(created!.path).toBe(`${ROOT}/Projects/Q1`);
  });

  it('is immediately visible in the vault after create() resolves', async () => {
    const { vault, folderOperations } = setup();

    await folderOperations.create('Projects', null);

    expect(vault.folderCount).toBe(1);
    expect(vault.getFolderByPath(`${ROOT}/Projects`)).toBeDefined();
  });

  it('picks a collision-free name when one already exists', async () => {
    const existing = makeFolder('folder-existing', `${ROOT}/Projects`);
    const { vault, folderOperations } = setup([existing]);

    const id = await folderOperations.create('Projects', null);

    const created = vault.getFolder(id);
    expect(created!.path).toBe(`${ROOT}/Projects 2`);
  });

  it('throws for an unknown parentId, without writing anything', async () => {
    const { fileSystem, folderOperations } = setup();

    await expect(
      folderOperations.create('Q1', 'does-not-exist')
    ).rejects.toThrow(/Folder not found: does-not-exist/);

    expect(await fileSystem.exists(`${ROOT}/Q1`)).toBe(false);
  });

  // Regression test for the "test" / "Test" / "Test 2" ghost-duplicate bug:
  // macOS (APFS) and Windows (NTFS) are case-insensitive-but-case-preserving
  // — `mkdir`/`writeFile` for a path differing only in case from an
  // existing one silently resolves to the *same* file/directory rather than
  // creating a second one (see VaultPath.equalsCaseInsensitive's doc
  // comment; empirically confirmed against a real disk during this
  // investigation). Before the fix, FolderPathResolver.createFolderPath's
  // isTaken callback did an exact (case-sensitive) vault.getFolderByPath
  // lookup, so creating "Test" while "test" already existed passed the
  // isTaken check, silently no-op'd the mkdir, and the create-folder Gate
  // write's own .folder.md write (with the new folder's freshly-minted id)
  // clobbered the *existing* test/.folder.md file — while Vault, keyed by
  // a case-sensitive Map, ended up with two separate in-memory Folder
  // records for what was physically one directory. InMemoryVaultFileSystem
  // now models the same case-collapsing mkdir/writeFile behavior a real
  // disk has (see its own doc comments), so this test can catch a
  // regression against the real corruption mechanism, not just Vault's own
  // in-memory bookkeeping.
  it('creating "Test" when "test" already exists on disk does not corrupt the existing folder or fork the Vault projection (case-insensitive filesystem)', async () => {
    const existing = makeFolder('folder-existing', `${ROOT}/test`);
    const { vault, fileSystem, folderOperations } = setup([existing]);
    await fileSystem.createDirectory(`${ROOT}/test`);
    await fileSystem.writeFile(`${ROOT}/test/.folder.md`, '---\nid: folder-existing\n---\n');

    const newId = await folderOperations.create('Test', null);

    // The auto-suffix resolver correctly recognized "Test" as colliding
    // with "test" (case-insensitively) and picked a genuinely free name —
    // it never attempted to create at the colliding path in the first
    // place, so no mkdir/writeFile ever touched the original folder.
    expect(newId).not.toBe('folder-existing');
    const created = vault.getFolder(newId)!;
    expect(created.path).toBe(`${ROOT}/Test 2`);

    // The pre-existing folder's own metadata file is untouched — not
    // overwritten with the new folder's id/frontmatter.
    expect(fileSystem.getFileSync(`${ROOT}/test/.folder.md`)).toBe(
      '---\nid: folder-existing\n---\n'
    );

    // Vault and the fake filesystem agree, with no refresh/rescan: exactly
    // two folders, at exactly the two paths that really exist on disk.
    expect(vault.folderCount).toBe(2);
    expect(vault.getFolder('folder-existing')!.path).toBe(`${ROOT}/test`);
    expect(await fileSystem.exists(`${ROOT}/test`)).toBe(true);
    expect(await fileSystem.exists(`${ROOT}/Test 2`)).toBe(true);
    // No ghost "Test" (unsuffixed) was ever created, in Vault or on disk.
    expect(vault.getFolderByPath(`${ROOT}/Test`)).toBeUndefined();
  });

  it('canCreate() rejects a case-variant of an existing sibling folder name', () => {
    const existing = makeFolder('folder-existing', `${ROOT}/test`);
    const { folderOperations } = setup([existing]);

    expect(folderOperations.canCreate('Test', null)).toBe(false);
  });
});

describe('FolderOperations.canCreate() (interactive "New folder" row pre-check)', () => {
  it('shares case-insensitive sibling lookup with rename while excluding only the renamed folder', () => {
    const parent = makeFolder('parent', `${ROOT}/Parent`);
    const first = makeFolder('first', `${ROOT}/Parent/First`, 'parent');
    const second = makeFolder('second', `${ROOT}/Parent/Second`, 'parent');
    const { folderOperations } = setup([parent, first, second]);

    expect(folderOperations.canCreate('  FIRST  ', 'parent')).toBe(false);
    expect(folderOperations.canRename('first', '  FIRST  ')).toBe(true);
    expect(folderOperations.canRename('second', '  FIRST  ')).toBe(false);
    expect(folderOperations.canCreate('  FIRST  ', null)).toBe(true);
  });

  it('returns false for a name that already exists at the vault root', () => {
    const existing = makeFolder('folder-existing', `${ROOT}/Projects`);
    const { folderOperations } = setup([existing]);

    expect(folderOperations.canCreate('Projects', null)).toBe(false);
  });

  it('returns true for a free name at the vault root', () => {
    const existing = makeFolder('folder-existing', `${ROOT}/Projects`);
    const { folderOperations } = setup([existing]);

    expect(folderOperations.canCreate('Roadmap', null)).toBe(true);
  });

  it('returns false for a name that already exists under the same parent', () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const existing = makeFolder('folder-existing', `${ROOT}/Parent/Q1`, 'folder-parent');
    const { folderOperations } = setup([parent, existing]);

    expect(folderOperations.canCreate('Q1', 'folder-parent')).toBe(false);
  });

  it('does not reject a same name under a different parent', () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const existingAtRoot = makeFolder('folder-existing', `${ROOT}/Q1`);
    const { folderOperations } = setup([parent, existingAtRoot]);

    expect(folderOperations.canCreate('Q1', 'folder-parent')).toBe(true);
  });

  it('returns true for an empty/whitespace name (falls through to auto-generated naming on actual create, unchanged)', () => {
    const { folderOperations } = setup();

    expect(folderOperations.canCreate('', null)).toBe(true);
    expect(folderOperations.canCreate('   ', null)).toBe(true);
  });

  it('does not itself call create() or write anything', async () => {
    const existing = makeFolder('folder-existing', `${ROOT}/Projects`);
    const { fileSystem, folderOperations } = setup([existing]);

    folderOperations.canCreate('Roadmap', null);

    expect(await fileSystem.exists(`${ROOT}/Roadmap`)).toBe(false);
  });
});

describe('FolderOperations.ensureReservedFolder()', () => {
  it('recreates a missing reserved folder on disk and in the vault, with no .folder.md', async () => {
    const { vault, fileSystem, folderOperations } = setup();
    expect(vault.getReservedFolder('daily-notes')).toBeUndefined();

    const folder = await folderOperations.ensureReservedFolder('daily-notes');

    expect(folder.path).toBe(`${ROOT}/Daily Notes`);
    expect(folder.parentId).toBeNull();
    expect(await fileSystem.exists(`${ROOT}/Daily Notes`)).toBe(true);
    expect(await fileSystem.exists(`${ROOT}/Daily Notes/.folder.md`)).toBe(false);
    expect(vault.getReservedFolder('daily-notes')).toBeDefined();
  });

  it('returns the existing folder unchanged when already present — no duplicate', async () => {
    const existing = makeFolder('folder-daily-notes', `${ROOT}/Daily Notes`);
    const { vault, folderOperations } = setup([existing]);

    const folder = await folderOperations.ensureReservedFolder('daily-notes');

    expect(folder.id).toBe('folder-daily-notes');
    expect(
      Array.from(vault.folders()).filter((f) => f.path === `${ROOT}/Daily Notes`)
    ).toHaveLength(1);
  });
});

describe('FolderOperations.delete() (ADR-024)', () => {
  it('deletes the folder from the vault and disk', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(vault.getFolder('folder-1')).toBeUndefined();
    expect(await fileSystem.exists(folder.path)).toBe(false);
  });

  it('closes every descendant page\'s open session after successful cascade delete (ADR-083 supersedes ADR-024 ordering)', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = makePage('page-1', `${ROOT}/Projects/Notes.md`, 'folder-1');
    const { fileSystem, folderOperations, documentRegistry } = setup([folder], undefined, undefined, [
      page,
    ]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(page.path, '# Notes');

    documentRegistry.open('page-1', '# Notes');
    expect(documentRegistry.get('page-1')).toBeDefined();

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(documentRegistry.get('page-1')).toBeUndefined();
  });

  it('cancels a descendant page\'s pending autosave timer after successful cascade delete', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = makePage('page-1', `${ROOT}/Projects/Notes.md`, 'folder-1');
    const { fileSystem, folderOperations, saveCoordinator } = setup([folder], undefined, undefined, [
      page,
    ]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(page.path, '# Notes');

    const cancelSpy = vi.spyOn(saveCoordinator, 'cancelTimers');

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(cancelSpy).toHaveBeenCalledWith('page-1');
  });

  it('does nothing (no throw) for an unknown folder id — the Gate abandons harmlessly', async () => {
    const { folderOperations } = setup();

    await expect(folderOperations.delete('does-not-exist', { allowActive: true })).resolves.toBeUndefined();
  });

  it('cascades to descendant pages and folders', async () => {
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    const design = makeFolder('folder-design', `${ROOT}/Projects/Design`, 'folder-projects');
    const notes = makePage('page-notes', `${ROOT}/Projects/Design/Notes.md`, 'folder-design');
    const { vault, fileSystem, folderOperations } = setup(
      [projects, design],
      undefined,
      undefined,
      [notes]
    );
    await fileSystem.createDirectory(design.path);
    await fileSystem.writeFile(notes.path, '# Notes');

    await folderOperations.delete('folder-projects', { allowActive: true });

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getFolder('folder-design')).toBeUndefined();
    expect(vault.getPage('page-notes')).toBeUndefined();
  });
});

describe('FolderOperations.delete() post-delete navigation (consistency fix)', () => {
  it('clears the active view when the deleted folder was active, and does not ask for a fallback if another view is already active', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const openFallbackPage = vi.fn();
    const { vault, fileSystem, folderOperations, workspace } = setup(
      [folder],
      undefined,
      undefined,
      [],
      openFallbackPage
    );
    await fileSystem.createDirectory(folder.path);
    workspace.openFolder('folder-1');

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(vault.getFolder('folder-1')).toBeUndefined();
    expect(workspace.activeFolderId).toBeNull();
  });

  it('closes every descendant page\'s workspace tab, not just its DocumentRegistry session', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = makePage('page-1', `${ROOT}/Projects/Notes.md`, 'folder-1');
    const { fileSystem, folderOperations, workspace } = setup(
      [folder],
      undefined,
      undefined,
      [page]
    );
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(page.path, '# Notes');
    workspace.openPage('page-1');
    expect(workspace.isPageOpen('page-1')).toBe(true);

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(workspace.isPageOpen('page-1')).toBe(false);
  });

  it('asks for a fallback page when deleting the active folder leaves the workspace with nothing active — same hook PageOperations.delete() uses (ADR-025)', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace } = setup(
      [folder],
      undefined,
      undefined,
      [],
      openFallbackPage
    );
    await fileSystem.createDirectory(folder.path);
    workspace.openFolder('folder-1');

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(openFallbackPage).toHaveBeenCalledTimes(1);
  });

  it('asks for a fallback page when deleting a folder leaves no active page after its active descendant page is closed', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = makePage('page-1', `${ROOT}/Projects/Notes.md`, 'folder-1');
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace } = setup(
      [folder],
      undefined,
      undefined,
      [page],
      openFallbackPage
    );
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(page.path, '# Notes');
    workspace.openPage('page-1');

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(workspace.activeView).toBeNull();
    expect(openFallbackPage).toHaveBeenCalledTimes(1);
  });

  it('does not ask for a fallback page when deleting a folder that is not the active view and has no active descendant', async () => {
    const active = makeFolder('folder-active', `${ROOT}/Active`);
    const toDelete = makeFolder('folder-1', `${ROOT}/Projects`);
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace } = setup(
      [active, toDelete],
      undefined,
      undefined,
      [],
      openFallbackPage
    );
    await fileSystem.createDirectory(active.path);
    await fileSystem.createDirectory(toDelete.path);
    workspace.openFolder('folder-active');

    await folderOperations.delete('folder-1', { allowActive: true });

    expect(workspace.activeFolderId).toBe('folder-active');
    expect(openFallbackPage).not.toHaveBeenCalled();
  });
});

describe('FolderOperations.rename() (ADR-024, unified move-folder kind)', () => {
  it('renames the folder in place', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.rename('folder-1', 'Work');

    const renamed = vault.getFolder('folder-1');
    expect(renamed!.path).toBe(`${ROOT}/Work`);
    expect(renamed!.name).toBe('Work');
  });

  it('never reparents — a rename under a non-root parent keeps its current parentId', async () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const child = makeFolder('folder-child', `${ROOT}/Parent/Child`, 'folder-parent');
    const { vault, fileSystem, folderOperations } = setup([parent, child]);
    await fileSystem.createDirectory(child.path);

    await folderOperations.rename('folder-child', 'Renamed');

    const renamed = vault.getFolder('folder-child');
    expect(renamed!.parentId).toBe('folder-parent');
    expect(renamed!.path).toBe(`${ROOT}/Parent/Renamed`);
  });

  it('does nothing (no throw) for an unknown folder id — the Gate abandons harmlessly', async () => {
    const { folderOperations } = setup();

    await expect(folderOperations.rename('does-not-exist', 'Anything')).resolves.toBeUndefined();
  });

  it('rejects a rename to an existing sibling name instead of auto-suffixing', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const sibling = makeFolder('folder-2', `${ROOT}/Existing`);
    const { vault, fileSystem, folderOperations } = setup([folder, sibling]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.createDirectory(sibling.path);

    await expect(folderOperations.rename('folder-1', 'Existing')).rejects.toThrow(
      /already exists/
    );

    expect(vault.getFolder('folder-1')!.path).toBe(`${ROOT}/Projects`);
  });

  it('rejects with a NameTakenError that names the refused name', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const sibling = makeFolder('folder-2', `${ROOT}/Existing`);
    const { fileSystem, folderOperations } = setup([folder, sibling]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.createDirectory(sibling.path);

    const refusal = await folderOperations.rename('folder-1', '  Existing ').catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(NameTakenError);
    expect((refusal as NameTakenError).refusedName).toBe('Existing');
    expect((refusal as Error).message).toBe('A folder named "Existing" already exists here.');
  });

  it('a name channel refused for a taken name is not a failed save, and a free name still saves afterwards', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const sibling = makeFolder('folder-2', `${ROOT}/Existing`);
    const { vault, fileSystem, folderOperations } = setup([folder, sibling]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.createDirectory(sibling.path);
    // The channel's own state, which the save-failure notice reads from: nothing public exposes it for a folder.
    const stateOf = () =>
      (folderOperations as unknown as { nameStates: Map<string, { state: DocumentState }> }).nameStates.get('folder-1')!.state;

    folderOperations.commitName('folder-1', 'Existing');
    await folderOperations.requestNameSave('folder-1');

    expect(stateOf()).toBe(DocumentState.Clean);
    expect(vault.getFolder('folder-1')!.path).toBe(`${ROOT}/Projects`);

    folderOperations.commitName('folder-1', 'Fresh');
    await folderOperations.requestNameSave('folder-1');

    expect(vault.getFolder('folder-1')!.path).toBe(`${ROOT}/Fresh`);
    expect(stateOf()).toBe(DocumentState.Clean);
  });

  it('does not reject a rename that collides only with itself (a no-op name)', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.rename('folder-1', 'Projects');

    expect(vault.getFolder('folder-1')!.path).toBe(`${ROOT}/Projects`);
  });

  it('does not reject a same-name collision against a sibling under a different parent', async () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const child = makeFolder('folder-child', `${ROOT}/Parent/Child`, 'folder-parent');
    const existingAtRoot = makeFolder('folder-existing', `${ROOT}/Existing`);
    const { vault, fileSystem, folderOperations } = setup([parent, child, existingAtRoot]);
    await fileSystem.createDirectory(child.path);

    await folderOperations.rename('folder-child', 'Existing');

    expect(vault.getFolder('folder-child')!.path).toBe(`${ROOT}/Parent/Existing`);
  });
});

describe('FolderOperations.canRename()', () => {
  it('returns false for an existing sibling name', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const sibling = makeFolder('folder-2', `${ROOT}/Existing`);
    const { folderOperations } = setup([folder, sibling]);

    expect(folderOperations.canRename('folder-1', 'Existing')).toBe(false);
  });

  it('returns true for a free name', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { folderOperations } = setup([folder]);

    expect(folderOperations.canRename('folder-1', 'Free Name')).toBe(true);
  });

  it('returns true for a no-op (same-name) rename', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { folderOperations } = setup([folder]);

    expect(folderOperations.canRename('folder-1', 'Projects')).toBe(true);
  });

  it('returns true for an empty name (falls through to auto-generated naming, unchanged)', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { folderOperations } = setup([folder]);

    expect(folderOperations.canRename('folder-1', '')).toBe(true);
    expect(folderOperations.canRename('folder-1', '   ')).toBe(true);
  });

  it('returns false for an unknown folder id', () => {
    const { folderOperations } = setup();

    expect(folderOperations.canRename('does-not-exist', 'Anything')).toBe(false);
  });

  it('returns false for a case-variant of an existing sibling name (macOS/Windows are case-insensitive on disk)', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const sibling = makeFolder('folder-2', `${ROOT}/Existing`);
    const { folderOperations } = setup([folder, sibling]);

    expect(folderOperations.canRename('folder-1', 'EXISTING')).toBe(false);
    expect(folderOperations.canRename('folder-1', 'existing')).toBe(false);
  });
});

describe('FolderOperations.move()', () => {
  it('reparents the folder into an arbitrary destination, preserving its name', async () => {
    const source = makeFolder('folder-1', `${ROOT}/Projects`);
    const destination = makeFolder('folder-2', `${ROOT}/Elsewhere`);
    const { vault, fileSystem, folderOperations } = setup([source, destination]);
    await fileSystem.createDirectory(source.path);
    await fileSystem.createDirectory(destination.path);

    await folderOperations.move('folder-1', 'folder-2');

    const moved = vault.getFolder('folder-1');
    expect(moved!.path).toBe(`${ROOT}/Elsewhere/Projects`);
    expect(moved!.parentId).toBe('folder-2');
  });

  it('moves a folder to the vault root when destinationFolderId is null', async () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const source = makeFolder('folder-1', `${ROOT}/Parent/Projects`, 'folder-parent');
    const { vault, fileSystem, folderOperations } = setup([parent, source]);
    await fileSystem.createDirectory(source.path);

    await folderOperations.move('folder-1', null);

    const moved = vault.getFolder('folder-1');
    expect(moved!.path).toBe(`${ROOT}/Projects`);
    expect(moved!.parentId).toBeNull();
  });

  it('rejects moving a folder into itself or a descendant', async () => {
    const parent = makeFolder('folder-1', `${ROOT}/Projects`);
    const child = makeFolder('folder-2', `${ROOT}/Projects/Sub`, 'folder-1');
    const { fileSystem, folderOperations } = setup([parent, child]);
    await fileSystem.createDirectory(child.path);

    await expect(folderOperations.move('folder-1', 'folder-2')).rejects.toThrow(
      /Cannot move folder into itself or a descendant/
    );
  });

  it('rejects moving into the reserved Daily Notes folder', async () => {
    const dailyNotes = makeFolder('folder-daily-notes', `${ROOT}/Daily Notes`);
    const source = makeFolder('folder-1', `${ROOT}/Projects`);
    const { fileSystem, folderOperations } = setup([dailyNotes, source]);
    await fileSystem.createDirectory(source.path);

    await expect(folderOperations.move('folder-1', 'folder-daily-notes')).rejects.toThrow(
      /Cannot move into Daily Notes/
    );
  });

  it('does nothing (no throw) for an unknown folder id — the Gate abandons harmlessly', async () => {
    const { folderOperations } = setup();

    await expect(folderOperations.move('does-not-exist', null)).resolves.toBeUndefined();
  });
});

describe('FolderOperations.move() — across the Templates boundary (ADR-049, amended)', () => {
  const build = () => {
    const templates = makeFolder('templates', `${ROOT}/Templates`);
    const projects = makeFolder('projects', `${ROOT}/Projects`);
    const sub = makeFolder('sub', `${ROOT}/Projects/Sub`, 'projects');
    const note = makePage('note-1', `${ROOT}/Projects/Sub/Plan.md`, 'sub');
    const context = setup([templates, projects, sub], ['x'], () => {}, [note]);
    return { ...context, note };
  };
  const seed = async (fileSystem: InMemoryVaultFileSystem) => {
    await fileSystem.createDirectory(`${ROOT}/Templates`);
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.createDirectory(`${ROOT}/Projects/Sub`);
    await fileSystem.writeFile(`${ROOT}/Projects/Sub/Plan.md`, 'plan');
  };

  it('an ordinary folder moves into Templates with its whole subtree, keeping every id — all of it is then template content', async () => {
    const { vault, fileSystem, folderOperations } = build();
    await seed(fileSystem);
    expect(vault.isFolderWithinReservedFolder('sub', 'templates')).toBe(false);

    await folderOperations.move('projects', 'templates');

    expect(vault.getFolder('projects')!.path).toBe(`${ROOT}/Templates/Projects`);
    expect(vault.getFolder('sub')!.path).toBe(`${ROOT}/Templates/Projects/Sub`);
    expect(vault.getPage('note-1')!.path).toBe(`${ROOT}/Templates/Projects/Sub/Plan.md`);
    expect(vault.isFolderWithinReservedFolder('projects', 'templates')).toBe(true);
    expect(vault.isFolderWithinReservedFolder(vault.getPage('note-1')!.parentId, 'templates')).toBe(true);
    // On disk (what a reload reads), not just in memory.
    expect(await fileSystem.exists(`${ROOT}/Templates/Projects/Sub/Plan.md`)).toBe(true);
    expect(await fileSystem.exists(`${ROOT}/Projects/Sub/Plan.md`)).toBe(false);
  });

  it('a template folder moves back out to an ordinary folder or the root: the subtree is ordinary again, ids and metadata intact', async () => {
    const { vault, fileSystem, folderOperations } = build();
    await seed(fileSystem);
    const before = vault.getFolder('sub')!.metadata;
    await folderOperations.move('projects', 'templates');

    await folderOperations.move('projects', null);

    expect(vault.getFolder('projects')!.path).toBe(`${ROOT}/Projects`);
    expect(vault.getFolder('sub')!.path).toBe(`${ROOT}/Projects/Sub`);
    expect(vault.getPage('note-1')!.path).toBe(`${ROOT}/Projects/Sub/Plan.md`);
    expect(vault.isFolderWithinReservedFolder('sub', 'templates')).toBe(false);
    expect(vault.getFolder('sub')!.metadata).toEqual(before);
    expect(await fileSystem.exists(`${ROOT}/Projects/Sub/Plan.md`)).toBe(true);
  });

  describe('descendant `kind: template` frontmatter follows the subtree (ADR-041)', () => {
    const withLines = (page: Page, lines: string[], markdown = 'Body text'): Page => ({
      ...page,
      metadata: { ...page.metadata, unownedFrontmatter: lines },
      source: { markdown },
    });
    const tree = async (lines: string[]) => {
      const templates = makeFolder('templates', `${ROOT}/Templates`);
      const projects = makeFolder('projects', `${ROOT}/Projects`);
      const sub = makeFolder('sub', `${ROOT}/Projects/Sub`, 'projects');
      const deep = makeFolder('deep', `${ROOT}/Projects/Sub/Deep`, 'sub');
      const pages = [
        withLines(makePage('n1', `${ROOT}/Projects/One.md`, 'projects'), [...lines, 'author: Ada']),
        withLines(makePage('n2', `${ROOT}/Projects/Sub/Two.md`, 'sub'), [...lines]),
        withLines(makePage('n3', `${ROOT}/Projects/Sub/Deep/Three.md`, 'deep'), [...lines, 'kind-note: keep']),
      ];
      const context = setup([templates, projects, sub, deep], ['x'], () => {}, pages);
      for (const path of [templates.path, projects.path, sub.path, deep.path]) {
        await context.fileSystem.createDirectory(path);
      }
      for (const page of pages) await context.fileSystem.writeFile(page.path, page.source.markdown);
      return context;
    };
    const markerOf = (vault: Vault, id: string) => vault.getPage(id)!.metadata.unownedFrontmatter ?? [];
    const saveCount = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls.filter(([, operation]) => (operation as { kind: string }).kind === 'save').length;

    it('moving a folder into Templates marks every descendant note at every depth, persisted, keeping other frontmatter and content', async () => {
      const context = await tree([]);

      await context.folderOperations.move('projects', 'templates');

      for (const id of ['n1', 'n2', 'n3']) {
        expect(markerOf(context.vault, id), id).toContain('kind: template');
        const onDisk = await context.fileSystem.readFile(context.vault.getPage(id)!.path);
        expect(onDisk, id).toContain('kind: template');
        expect(onDisk, id).toContain('Body text');
      }
      expect(markerOf(context.vault, 'n1')).toContain('author: Ada');
      expect(markerOf(context.vault, 'n3')).toContain('kind-note: keep');
      expect(context.vault.getPage('n2')!.id).toBe('n2');
    });

    it('moving a template folder out removes the template marker from every descendant, persisted, keeping other frontmatter', async () => {
      const context = await tree(['kind: template']);
      await context.folderOperations.move('projects', 'templates');

      await context.folderOperations.move('projects', null);

      for (const id of ['n1', 'n3']) {
        expect(markerOf(context.vault, id), id).not.toContain('kind: template');
        expect(await context.fileSystem.readFile(context.vault.getPage(id)!.path), id).not.toContain('kind: template');
      }
      expect(markerOf(context.vault, 'n1')).toContain('author: Ada');
      expect(markerOf(context.vault, 'n3')).toContain('kind-note: keep');
      expect(markerOf(context.vault, 'n2').some((l) => l.startsWith('kind'))).toBe(false);
    });

    it('rewrites nothing when the classification does not change: within Templates, or between ordinary folders', async () => {
      const context = await tree([]);
      const spy = vi.spyOn(context.coordinator, 'enqueue');

      await context.folderOperations.move('deep', 'projects'); // ordinary → ordinary
      expect(saveCount(spy)).toBe(0);

      await context.folderOperations.move('projects', 'templates'); // crosses: marks the notes
      spy.mockClear();
      await context.folderOperations.move('sub', 'templates'); // within Templates
      expect(saveCount(spy)).toBe(0);
    });

    it('does not report success when a descendant marker cannot be written', async () => {
      const context = await tree([]);
      const original = context.coordinator.enqueue.bind(context.coordinator);
      vi.spyOn(context.coordinator, 'enqueue').mockImplementation((id, operation) =>
        operation.kind === 'save' && id === 'n2' ? Promise.reject(new Error('disk full')) : original(id, operation)
      );

      await expect(context.folderOperations.move('projects', 'templates')).rejects.toThrow(
        /template marker could not be updated.*Two\.md/
      );
    });
  });

  it('canMove accepts Templates as a destination and still rejects a folder into its own descendant', async () => {
    const { folderOperations } = build();
    expect(folderOperations.canMove('projects', 'templates')).toBe(true);
    expect(folderOperations.canMove('projects', 'sub')).toBe(false);
  });
});

describe('FolderOperations.archive() (ADR-026)', () => {
  it('archives an empty folder into the reserved Archive folder', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([archiveFolder, folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.archive('folder-1');

    const archived = vault.getFolder('folder-1')!;
    expect(archived.path).toBe(`${ROOT}/Archive/Projects`);
    expect(archived.parentId).toBe('folder-archive');
    expect(archived.metadata.status).toBe('archived');
  });

  it('archives a folder with nested folders and pages as one operation, preserving every id', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    const design = makeFolder('folder-design', `${ROOT}/Projects/Design`, 'folder-projects');
    const notes = makePage('page-notes', `${ROOT}/Projects/Design/Notes.md`, 'folder-design');
    const { vault, fileSystem, folderOperations } = setup(
      [archiveFolder, projects, design],
      undefined,
      undefined,
      [notes]
    );
    await fileSystem.createDirectory(design.path);
    await fileSystem.writeFile(notes.path, '# Notes');

    await folderOperations.archive('folder-projects');

    expect(vault.getFolder('folder-projects')!.metadata.status).toBe('archived');
    expect(vault.getFolder('folder-design')!.id).toBe('folder-design');
    expect(vault.getFolder('folder-design')!.path).toBe(`${ROOT}/Archive/Projects/Design`);
    expect(vault.getFolder('folder-design')!.parentId).toBe('folder-projects');
    expect(vault.getPage('page-notes')!.id).toBe('page-notes');
    expect(vault.getPage('page-notes')!.path).toBe(
      `${ROOT}/Archive/Projects/Design/Notes.md`
    );
  });

  it('does nothing (no throw) for an unknown folder id — the Gate abandons harmlessly', async () => {
    const { folderOperations } = setup();

    await expect(folderOperations.archive('does-not-exist')).resolves.toBeUndefined();
  });

  it('rejects archiving an already-archived folder', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const folder: Folder = {
      ...makeFolder('folder-1', `${ROOT}/Archive/Projects`, 'folder-archive'),
      metadata: {
        defaultTemplateId: null,
        icon: null,
        favorite: false,
        description: '',
        cover: null,
        coverHidden: false,
        coverLayout: 'side' as const,
        coverPositionAbove: 50,
        coverPositionSide: 50,
        status: 'archived',
        archivedAt: '2026-01-01T00:00:00.000Z',
        originalPath: `${ROOT}/Projects`,
        originalParentId: null,
      },
    };
    const { fileSystem, folderOperations } = setup([archiveFolder, folder]);
    await fileSystem.createDirectory(folder.path);

    await expect(folderOperations.archive('folder-1')).rejects.toThrow(
      /Folder is already archived/
    );
  });

  // Collision handling (same agreed design as MoveService.resolveArchiveDestination
  // for pages — see MoveService.test.ts and PageOperations.archiveRestore.test.ts):
  // flattening every archived folder into Archive/<name> means two
  // same-named folders from different locations (e.g. `Project/` and
  // `OldProject/Project/`) collide once both are archived. Falls back to a
  // local-time timestamp suffix instead of throwing — the exact folder-shaped
  // instance of the page-side fix, going through the same
  // resolveArchiveCollisionFreeName helper via FolderPathResolver.
  describe('collision at the Archive destination', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 7, 12, 16, 43, 1)); // local time, 2026-08-12 16:43:01
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('falls back to a timestamp suffix instead of colliding when Archive/<name> already exists', async () => {
      const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
      // Already occupies the flattened destination — an earlier archive of
      // a different, same-named folder.
      const alreadyArchived = makeFolder(
        'folder-archived',
        `${ROOT}/Archive/Project`,
        'folder-archive'
      );
      const folder = makeFolder('folder-1', `${ROOT}/OldProject/Project`);
      const { vault, fileSystem, folderOperations } = setup([
        archiveFolder,
        alreadyArchived,
        folder,
      ]);
      await fileSystem.createDirectory(folder.path);
      await fileSystem.createDirectory(alreadyArchived.path);

      await folderOperations.archive('folder-1');

      const archived = vault.getFolder('folder-1')!;
      expect(archived.path).toBe(`${ROOT}/Archive/Project 2026-08-12 16.43.01`);
      expect(archived.metadata.status).toBe('archived');
      // The logical name is unaffected — only the filesystem path carries
      // the disambiguating timestamp.
      expect(archived.name).toBe('Project 2026-08-12 16.43.01');
      // The occupant that caused the collision is untouched.
      expect(vault.getFolder('folder-archived')!.path).toBe(`${ROOT}/Archive/Project`);
    });

    it('archives to Archive/Project unchanged when the destination is free', async () => {
      const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
      const folder = makeFolder('folder-1', `${ROOT}/Project`);
      const { vault, fileSystem, folderOperations } = setup([archiveFolder, folder]);
      await fileSystem.createDirectory(folder.path);

      await folderOperations.archive('folder-1');

      expect(vault.getFolder('folder-1')!.path).toBe(`${ROOT}/Archive/Project`);
    });
  });
});

// Consistency fix: archive() previously performed no navigation at all —
// any fallback was ad hoc, duplicated glue in the UI layer (PageHost.tsx/
// Archive ≠ Delete: archive is a soft-delete — the folder and its subtree
// still exist, only relocated into Archive/ and restatused. It must never
// touch Workspace, whether or not the archived folder is the active view.
// Workspace tracks the active view by folder id, and the Gate's
// 'archive-folder' dispatch updates that same folder in Vault in place, so
// an open active folder simply keeps rendering itself at its new Archive/
// location — no close, no fallback.
describe('FolderOperations.archive() navigation (Archive ≠ Delete)', () => {
  it('keeps the active folder open after archiving it', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace, vault } = setup(
      [archiveFolder, folder],
      undefined,
      undefined,
      [],
      openFallbackPage
    );
    await fileSystem.createDirectory(folder.path);
    workspace.openFolder('folder-1');

    await folderOperations.archive('folder-1');

    expect(workspace.activeFolderId).toBe('folder-1');
    expect(openFallbackPage).not.toHaveBeenCalled();
    expect(vault.getFolder('folder-1')!.metadata.status).toBe('archived');
  });

  it('does not ask for a fallback, and does not touch the active view, when archiving a folder that is not active', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const active = makeFolder('folder-active', `${ROOT}/Active`);
    const toArchive = makeFolder('folder-1', `${ROOT}/Projects`);
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace } = setup(
      [archiveFolder, active, toArchive],
      undefined,
      undefined,
      [],
      openFallbackPage
    );
    await fileSystem.createDirectory(active.path);
    await fileSystem.createDirectory(toArchive.path);
    workspace.openFolder('folder-active');

    await folderOperations.archive('folder-1');

    expect(workspace.activeFolderId).toBe('folder-active');
    expect(openFallbackPage).not.toHaveBeenCalled();
  });

  it('does not touch an open descendant page\'s tab — archive is soft, unlike delete', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = makePage('page-1', `${ROOT}/Projects/Notes.md`, 'folder-1');
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace } = setup(
      [archiveFolder, folder],
      undefined,
      undefined,
      [page],
      openFallbackPage
    );
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(page.path, '# Notes');
    workspace.openPage('page-1');

    await folderOperations.archive('folder-1');

    expect(workspace.isPageOpen('page-1')).toBe(true);
    expect(openFallbackPage).not.toHaveBeenCalled();
  });
});

function makeArchivedFolder(options: {
  id: string;
  archivePath: string;
  originalPath: string;
  originalParentId: string | null;
}): Folder {
  return {
    id: options.id,
    name: options.archivePath.slice(options.archivePath.lastIndexOf('/') + 1),
    path: options.archivePath,
    parentId: 'folder-archive',
    metadata: {
      defaultTemplateId: null,
      icon: null,
      favorite: false,
      description: '',
      cover: null,
      coverHidden: false,
      coverLayout: 'side' as const,
      coverPositionAbove: 50,
      coverPositionSide: 50,
      status: 'archived',
      archivedAt: '2026-07-29T00:00:00.000Z',
      originalPath: options.originalPath,
      originalParentId: options.originalParentId,
    },
  };
}

describe('FolderOperations.restore() (ADR-026 follow-up)', () => {
  it('restores the folder to its exact original path and reactivates it', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    const archived = makeArchivedFolder({
      id: 'folder-design',
      archivePath: `${ROOT}/Archive/Design`,
      originalPath: `${ROOT}/Projects/Design`,
      originalParentId: 'folder-projects',
    });
    const { vault, fileSystem, folderOperations } = setup([
      archiveFolder,
      projects,
      archived,
    ]);
    await fileSystem.createDirectory(archived.path);

    await folderOperations.restore('folder-design');

    const restored = vault.getFolder('folder-design')!;
    expect(restored.path).toBe(`${ROOT}/Projects/Design`);
    expect(restored.parentId).toBe('folder-projects');
    expect(restored.metadata.status).toBe('active');
    expect(restored.metadata.archivedAt).toBeNull();
    expect(restored.metadata.originalPath).toBeNull();
    expect(restored.metadata.originalParentId).toBeNull();
  });

  it('original parent folder no longer exists: restores at vault root, never Inbox', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const archived = makeArchivedFolder({
      id: 'folder-design',
      archivePath: `${ROOT}/Archive/Design`,
      originalPath: `${ROOT}/Projects/Design`,
      originalParentId: 'folder-projects',
    });
    const { vault, fileSystem, folderOperations } = setup([archiveFolder, archived]);
    await fileSystem.createDirectory(archived.path);

    await folderOperations.restore('folder-design');

    const restored = vault.getFolder('folder-design')!;
    expect(restored.path).toBe(`${ROOT}/Design`);
    expect(restored.parentId).toBeNull();
  });

  it('restores nested descendants along with the folder, preserving every id', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const archived = makeArchivedFolder({
      id: 'folder-projects',
      archivePath: `${ROOT}/Archive/Projects`,
      originalPath: `${ROOT}/Projects`,
      originalParentId: null,
    });
    const design = makeFolder(
      'folder-design',
      `${ROOT}/Archive/Projects/Design`,
      'folder-projects'
    );
    const notes = makePage(
      'page-notes',
      `${ROOT}/Archive/Projects/Design/Notes.md`,
      'folder-design'
    );
    const { vault, fileSystem, folderOperations } = setup(
      [archiveFolder, archived, design],
      undefined,
      undefined,
      [notes]
    );
    await fileSystem.createDirectory(design.path);
    await fileSystem.writeFile(notes.path, '# Notes');

    await folderOperations.restore('folder-projects');

    expect(vault.getFolder('folder-projects')!.path).toBe(`${ROOT}/Projects`);
    expect(vault.getFolder('folder-design')!.id).toBe('folder-design');
    expect(vault.getFolder('folder-design')!.path).toBe(`${ROOT}/Projects/Design`);
    expect(vault.getPage('page-notes')!.id).toBe('page-notes');
    expect(vault.getPage('page-notes')!.path).toBe(`${ROOT}/Projects/Design/Notes.md`);
  });

  it('throws when the restore destination is already occupied', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const occupant = makeFolder('folder-occupant', `${ROOT}/Design`);
    const archived = makeArchivedFolder({
      id: 'folder-design',
      archivePath: `${ROOT}/Archive/Design`,
      originalPath: `${ROOT}/Design`,
      originalParentId: null,
    });
    const { fileSystem, folderOperations, vault } = setup([
      archiveFolder,
      occupant,
      archived,
    ]);
    await fileSystem.createDirectory(occupant.path);
    await fileSystem.createDirectory(archived.path);

    await expect(folderOperations.restore('folder-design')).rejects.toThrow(
      /Folder path already in use/
    );
    expect(vault.getFolder('folder-design')!.metadata.status).toBe('archived');
  });

  it('throws when the folder is not archived', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { folderOperations } = setup([folder]);

    await expect(folderOperations.restore('folder-1')).rejects.toThrow(
      /Folder is not archived/
    );
  });

  it('does nothing (no throw) for an unknown folder id — the Gate abandons harmlessly', async () => {
    const { folderOperations } = setup();

    await expect(folderOperations.restore('does-not-exist')).resolves.toBeUndefined();
  });

  it('never touches Workspace — restore is soft, same as archive', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const archived = makeArchivedFolder({
      id: 'folder-design',
      archivePath: `${ROOT}/Archive/Design`,
      originalPath: `${ROOT}/Design`,
      originalParentId: null,
    });
    const openFallbackPage = vi.fn();
    const { fileSystem, folderOperations, workspace } = setup(
      [archiveFolder, archived],
      undefined,
      undefined,
      [],
      openFallbackPage
    );
    await fileSystem.createDirectory(archived.path);
    workspace.openFolder('folder-design');

    await folderOperations.restore('folder-design');

    expect(workspace.activeFolderId).toBe('folder-design');
    expect(openFallbackPage).not.toHaveBeenCalled();
  });
});

describe('FolderOperations: a folder archived only by location (placed in Archive/ from outside Clutter)', () => {
  const build = async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    // Active status, no provenance: only its path says it is archived.
    const external = makeFolder('folder-external', `${ROOT}/Archive/External`, 'folder-archive');
    const context = setup([archiveFolder, projects, external]);
    await context.fileSystem.createDirectory(external.path);

    return context;
  };

  it('is archived, and restoring it asks where to go — nothing is moved or invented', async () => {
    const { folderOperations, vault } = await build();

    expect(vault.isFolderEffectivelyArchived('folder-external')).toBe(true);
    await expect(folderOperations.restore('folder-external')).rejects.toBeInstanceOf(RestoreNeedsDestinationError);

    expect(vault.getFolder('folder-external')!.path).toBe(`${ROOT}/Archive/External`);
    expect(vault.getFolder('folder-external')!.metadata.originalPath).toBeNull();
  });

  it('restores to a chosen folder, and to the vault root with null', async () => {
    const first = await build();
    await first.folderOperations.restore('folder-external', { destinationFolderId: 'folder-projects' });
    expect(first.vault.getFolder('folder-external')!.path).toBe(`${ROOT}/Projects/External`);
    expect(first.vault.isFolderEffectivelyArchived('folder-external')).toBe(false);

    const second = await build();
    await second.folderOperations.restore('folder-external', { destinationFolderId: null });
    expect(second.vault.getFolder('folder-external')!.path).toBe(`${ROOT}/External`);
  });

  it('can be permanently deleted (Delete All) without ever having been archived by Clutter', async () => {
    const { folderOperations, vault } = await build();

    await folderOperations.delete('folder-external');

    expect(vault.getFolder('folder-external')).toBeUndefined();
  });
});

describe('FolderOperations.updateMetadata() (favorite)', () => {
  it('sets favorite=true in the vault and persists it to the .folder.md on disk', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { favorite: true });

    expect(vault.getFolder('folder-1')!.metadata.favorite).toBe(true);
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).toContain('favorite: true');
  });

  it('toggles favorite back to false', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, folderOperations } = setup([folder]);

    await folderOperations.updateMetadata('folder-1', { favorite: true });
    await folderOperations.updateMetadata('folder-1', { favorite: false });

    expect(vault.getFolder('folder-1')!.metadata.favorite).toBe(false);
  });

  it('does not change path/parentId — a pure metadata patch, not a move', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, folderOperations } = setup([folder]);

    await folderOperations.updateMetadata('folder-1', { favorite: true });

    const updated = vault.getFolder('folder-1')!;
    expect(updated.path).toBe(folder.path);
    expect(updated.parentId).toBe(folder.parentId);
  });

  it('does nothing (no throw) for an unknown folder id — the Gate abandons harmlessly', async () => {
    const { folderOperations } = setup();

    await expect(
      folderOperations.updateMetadata('does-not-exist', { favorite: true })
    ).resolves.toBeUndefined();
  });
});

describe('FolderOperations.updateMetadata() (description)', () => {
  it('sets description in the vault and persists it to the .folder.md on disk', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { description: 'Project files' });

    expect(vault.getFolder('folder-1')!.metadata.description).toBe('Project files');
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).toContain('description: Project files');
  });

  it('omits the description key entirely when null, rather than persisting a literal empty value', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { description: 'Project files' });
    await folderOperations.updateMetadata('folder-1', { description: null });

    expect(vault.getFolder('folder-1')!.metadata.description).toBeNull();
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).not.toContain('description:');
  });
});

describe('FolderOperations.updateMetadata() (cover)', () => {
  it('sets cover in the vault and persists it to the .folder.md on disk', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', {
      cover: 'https://example.com/cover.png',
    });

    expect(vault.getFolder('folder-1')!.metadata.cover).toBe(
      'https://example.com/cover.png'
    );
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).toContain('https://example.com/cover.png');
  });
});

describe('FolderOperations.updateMetadata() (coverLayout)', () => {
  it('defaults to "side" and omits coverLayout from .folder.md when absent', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      ['---', 'id: folder-1', '---', ''].join('\n')
    );

    expect(vault.getFolder('folder-1')!.metadata.coverLayout).toBe('side');

    await folderOperations.updateMetadata('folder-1', { cover: 'x.png' });

    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).not.toContain('coverLayout');
  });

  it('sets coverLayout in the vault and persists it to the .folder.md on disk, independent of coverHidden', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', {
      cover: 'https://example.com/cover.png',
      coverHidden: true,
    });
    await folderOperations.updateMetadata('folder-1', { coverLayout: 'above' });

    const updated = vault.getFolder('folder-1')!;
    expect(updated.metadata.coverLayout).toBe('above');
    expect(updated.metadata.coverHidden).toBe(true);
    expect(updated.metadata.cover).toBe('https://example.com/cover.png');
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).toContain('coverLayout: above');
  });
});

describe('FolderOperations.updateMetadata() (icon)', () => {
  it('sets icon in the vault and persists it to the .folder.md on disk', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { icon: '📁' });

    expect(vault.getFolder('folder-1')!.metadata.icon).toBe('📁');
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).toContain('icon: 📁');
  });

  it('clears icon from the vault and omits it from .folder.md on disk', async () => {
    const folder: Folder = {
      ...makeFolder('folder-1', `${ROOT}/Projects`),
      metadata: { ...makeFolder('folder-1', `${ROOT}/Projects`).metadata, icon: '📁' },
    };
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      ['---', 'id: folder-1', 'icon: 📁', '---', ''].join('\n')
    );

    await folderOperations.updateMetadata('folder-1', { icon: null });

    expect(vault.getFolder('folder-1')!.metadata.icon).toBeNull();
    const content = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(content).not.toContain('icon:');
  });
});

describe('FolderOperations.archive() saves open pages beneath the folder first', () => {
  const build = (flush: (pageIds: readonly string[]) => Promise<void>) => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    const design = makeFolder('folder-design', `${ROOT}/Projects/Design`, 'folder-projects');
    const open = makePage('page-open', `${ROOT}/Projects/Design/Open.md`, 'folder-design');
    const closed = makePage('page-closed', `${ROOT}/Projects/Closed.md`, 'folder-projects');
    const elsewhere = makePage('page-elsewhere', `${ROOT}/Elsewhere.md`, null);
    const context = setup([archiveFolder, projects, design], undefined, undefined, [open, closed, elsewhere], undefined, flush);

    return { ...context, open, closed, elsewhere };
  };

  it('hands the hook every descendant page, including closed field channels — before anything moves', async () => {
    const seen: string[][] = [];
    const flush = vi.fn(async (pageIds: readonly string[]) => {
      seen.push([...pageIds]);
      expect(context.vault.getFolder('folder-projects')!.metadata.status).toBe('active');
    });
    const context = build(flush);
    await context.fileSystem.createDirectory(`${ROOT}/Projects/Design`);
    await context.fileSystem.writeFile(context.open.path, '# Open');
    await context.fileSystem.writeFile(context.closed.path, '# Closed');
    context.documentRegistry.open(context.open.id, context.open.source.markdown);
    context.documentRegistry.open(context.elsewhere.id, context.elsewhere.source.markdown);

    await context.folderOperations.archive('folder-projects');

    expect(seen).toHaveLength(1);
    expect(seen[0]).toHaveLength(2);
    expect(seen[0]).toEqual(expect.arrayContaining(['page-open', 'page-closed']));
    expect(context.vault.getFolder('folder-projects')!.metadata.status).toBe('archived');
  });

  it('aborts the archive, leaving the folder where it was, when a page cannot be saved', async () => {
    const context = build(() => Promise.reject(new Error('Cannot archive: unsaved changes')));
    await context.fileSystem.createDirectory(`${ROOT}/Projects/Design`);
    context.documentRegistry.open(context.open.id, context.open.source.markdown);

    await expect(context.folderOperations.archive('folder-projects')).rejects.toThrow(/unsaved/);

    expect(context.vault.getFolder('folder-projects')!.metadata.status).toBe('active');
    expect(context.vault.getFolder('folder-projects')!.path).toBe(`${ROOT}/Projects`);
  });
});

describe('FolderOperations: an archived folder is frozen until it is restored', () => {
  const build = async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    const inner = makeFolder('folder-inner', `${ROOT}/Projects/Inner`, 'folder-projects');
    const context = setup([archiveFolder, projects, inner]);
    await context.fileSystem.createDirectory(inner.path);
    await context.folderOperations.archive('folder-projects');

    return context;
  };

  it('refuses rename, move, metadata changes and name or description edits — for the folder and for one inside it', async () => {
    const { folderOperations } = await build();

    for (const id of ['folder-projects', 'folder-inner']) {
      await expect(folderOperations.rename(id, 'Other')).rejects.toThrow(/archived/);
      await expect(folderOperations.move(id, null)).rejects.toThrow(/archived/);
      await expect(folderOperations.updateMetadata(id, { favorite: true })).rejects.toThrow(/archived/);
      expect(() => folderOperations.commitName(id, 'Other')).toThrow(/archived/);
      expect(() => folderOperations.commitDescription(id, 'About')).toThrow(/archived/);
    }
  });

  it('refuses a new folder inside it, and moving another folder into it', async () => {
    const { folderOperations, vault } = await build();
    const free = makeFolder('folder-free', `${ROOT}/Free`);
    vault.addFolder(free);

    await expect(folderOperations.create('New', 'folder-projects')).rejects.toThrow(/archived/);
    await expect(folderOperations.create('New', 'folder-inner')).rejects.toThrow(/archived/);
    await expect(folderOperations.move('folder-free', 'folder-projects')).rejects.toThrow(/archived/);
  });

  it('can still be restored and deleted — those are its own actions', async () => {
    const { folderOperations, vault } = await build();

    await folderOperations.restore('folder-projects');

    expect(vault.getFolder('folder-projects')!.metadata.status).toBe('active');
  });

  it('after restore it behaves as an ordinary folder again, and so does everything inside it', async () => {
    const { folderOperations, vault } = await build();
    await folderOperations.restore('folder-projects');

    expect(vault.isFolderEffectivelyArchived('folder-inner')).toBe(false);
    await expect(folderOperations.updateMetadata('folder-projects', { favorite: true })).resolves.toBeUndefined();
    await expect(folderOperations.create('Fresh', 'folder-inner')).resolves.toEqual(expect.any(String));
    expect(vault.getFolder('folder-projects')!.metadata.favorite).toBe(true);
  });
});

describe('FolderOperations: archive integrity at the domain (Phase 10)', () => {
  const build = async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
    const inner = makeFolder('folder-inner', `${ROOT}/Projects/Inner`, 'folder-projects');
    const context = setup([archiveFolder, projects, inner]);
    await context.fileSystem.createDirectory(inner.path);

    return context;
  };

  it('an active folder cannot be permanently deleted — it is archived first', async () => {
    const { folderOperations, vault } = await build();

    await expect(folderOperations.delete('folder-projects')).rejects.toThrow(/not archived/);

    expect(vault.getFolder('folder-projects')).toBeDefined();
  });

  it('an archived folder, and one only inside an archived folder, can be deleted', async () => {
    const { folderOperations, vault } = await build();
    await folderOperations.archive('folder-projects');

    await folderOperations.delete('folder-inner');
    expect(vault.getFolder('folder-inner')).toBeUndefined();

    await folderOperations.delete('folder-projects');
    expect(vault.getFolder('folder-projects')).toBeUndefined();
  });

  it('an archived folder cannot be archived again, and neither can one inside it', async () => {
    const { folderOperations, coordinator } = await build();
    await folderOperations.archive('folder-projects');

    await expect(folderOperations.archive('folder-projects')).rejects.toThrow(/already archived/);
    await expect(folderOperations.archive('folder-inner')).rejects.toThrow(/already archived/);
    await expect(coordinator.enqueue('folder-inner', { kind: 'archive-folder' })).rejects.toThrow(/already archived/);
  });

  it('the Gate refuses to move or rename a folder that is only inside an archived folder', async () => {
    const { folderOperations, coordinator } = await build();
    await folderOperations.archive('folder-projects');

    await expect(coordinator.enqueue('folder-inner', { kind: 'move-folder', destinationFolderId: null })).rejects.toThrow(/archived/);
    await expect(coordinator.enqueue('folder-inner', { kind: 'move-folder', destinationFolderId: 'folder-archive', name: 'Renamed' })).rejects.toThrow(/archived/);
  });

  it('restore is only for an archived folder', async () => {
    const { folderOperations } = await build();

    await expect(folderOperations.restore('folder-projects')).rejects.toThrow(/not archived/);

    await folderOperations.archive('folder-projects');
    await expect(folderOperations.restore('folder-inner')).rejects.toThrow(/not archived/);
    await expect(folderOperations.restore('folder-projects')).resolves.toBeUndefined();
  });
});

describe('FolderOperations — defaultTemplateId (folder default template)', () => {
  const diskFrontmatter = async (
    fileSystem: { readFile(path: string): Promise<string> },
    path: string
  ) => new FrontmatterParser().parse(await fileSystem.readFile(`${path}/.folder.md`)).frontmatter;

  it('an existing folder without the field reads as null, and no .folder.md is created for it', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    expect(vault.getFolder('folder-1')!.metadata.defaultTemplateId).toBeNull();
    expect(await fileSystem.exists(`${folder.path}/.folder.md`)).toBe(false);
  });

  it('sets the template page id in the vault and in the .folder.md frontmatter', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: 'template-meeting-note' });

    expect(vault.getFolder('folder-1')!.metadata.defaultTemplateId).toBe('template-meeting-note');
    expect(await fileSystem.readFile(`${folder.path}/.folder.md`)).toContain(
      'defaultTemplateId: template-meeting-note'
    );
    expect((await diskFrontmatter(fileSystem, folder.path)).defaultTemplateId).toBe('template-meeting-note');
  });

  it('changes the value, then clears it by removing the key — never an empty or invalid id', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: 'template-a' });
    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: 'template-b' });
    expect((await diskFrontmatter(fileSystem, folder.path)).defaultTemplateId).toBe('template-b');

    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: null });

    expect(vault.getFolder('folder-1')!.metadata.defaultTemplateId).toBeNull();
    expect(await fileSystem.readFile(`${folder.path}/.folder.md`)).not.toContain('defaultTemplateId');
  });

  it('survives other metadata updates, and those survive it', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);

    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: 'template-a', icon: '🚀' });
    await folderOperations.updateMetadata('folder-1', { favorite: true });
    await folderOperations.updateMetadata('folder-1', { description: 'Hello' });

    const metadata = vault.getFolder('folder-1')!.metadata;
    expect(metadata).toMatchObject({ defaultTemplateId: 'template-a', icon: '🚀', favorite: true, description: 'Hello' });
    expect(await diskFrontmatter(fileSystem, folder.path)).toMatchObject({
      defaultTemplateId: 'template-a',
      icon: '🚀',
      favorite: true,
      description: 'Hello',
    });
  });

  it('survives a move', async () => {
    const source = makeFolder('folder-1', `${ROOT}/Projects`);
    const destination = makeFolder('folder-2', `${ROOT}/Elsewhere`);
    const { vault, fileSystem, folderOperations } = setup([source, destination]);
    await fileSystem.createDirectory(source.path);
    await fileSystem.createDirectory(destination.path);
    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: 'template-a' });

    await folderOperations.move('folder-1', 'folder-2');

    const moved = vault.getFolder('folder-1')!;
    expect(moved.metadata.defaultTemplateId).toBe('template-a');
    expect((await diskFrontmatter(fileSystem, moved.path)).defaultTemplateId).toBe('template-a');
  });

  it('survives archive and restore', async () => {
    const archiveFolder = makeFolder('folder-archive', `${ROOT}/Archive`);
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([archiveFolder, folder]);
    await fileSystem.createDirectory(folder.path);
    await folderOperations.updateMetadata('folder-1', { defaultTemplateId: 'template-a' });

    await folderOperations.archive('folder-1');
    const archived = vault.getFolder('folder-1')!;
    expect(archived.metadata.defaultTemplateId).toBe('template-a');
    expect((await diskFrontmatter(fileSystem, archived.path)).defaultTemplateId).toBe('template-a');

    await folderOperations.restore('folder-1');
    const restored = vault.getFolder('folder-1')!;
    expect(restored.metadata.status).toBe('active');
    expect(restored.metadata.defaultTemplateId).toBe('template-a');
    expect((await diskFrontmatter(fileSystem, restored.path)).defaultTemplateId).toBe('template-a');
  });
});

describe('FolderOperations.canMove() — the read-only twin of move()', () => {
  it('accepts what move() accepts, including the vault root', () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const child = makeFolder('folder-1', `${ROOT}/Parent/Projects`, 'folder-parent');
    const other = makeFolder('folder-2', `${ROOT}/Elsewhere`);
    const { folderOperations } = setup([parent, child, other]);

    expect(folderOperations.canMove('folder-1', 'folder-2')).toBe(true);
    expect(folderOperations.canMove('folder-1', null)).toBe(true);
  });

  it('rejects itself, its descendants and an unknown folder', () => {
    const parent = makeFolder('folder-parent', `${ROOT}/Parent`);
    const child = makeFolder('folder-child', `${ROOT}/Parent/Child`, 'folder-parent');
    const grandchild = makeFolder('folder-grand', `${ROOT}/Parent/Child/Grand`, 'folder-child');
    const { folderOperations } = setup([parent, child, grandchild]);

    expect(folderOperations.canMove('folder-parent', 'folder-parent')).toBe(false);
    expect(folderOperations.canMove('folder-parent', 'folder-child')).toBe(false);
    expect(folderOperations.canMove('folder-parent', 'folder-grand')).toBe(false);
    expect(folderOperations.canMove('missing', null)).toBe(false);
  });

  it('rejects Daily Notes, as a destination and as a source', () => {
    const daily = makeFolder('folder-daily', `${ROOT}/Daily Notes`);
    const month = makeFolder('folder-month', `${ROOT}/Daily Notes/2026`, 'folder-daily');
    const plain = makeFolder('folder-1', `${ROOT}/Projects`);
    const { folderOperations } = setup([daily, month, plain]);

    expect(folderOperations.canMove('folder-1', 'folder-daily')).toBe(false);
    expect(folderOperations.canMove('folder-month', null)).toBe(false);
  });

  it('enqueues nothing and changes nothing', () => {
    const source = makeFolder('folder-1', `${ROOT}/Projects`);
    const destination = makeFolder('folder-2', `${ROOT}/Elsewhere`);
    const { vault, folderOperations } = setup([source, destination]);

    folderOperations.canMove('folder-1', 'folder-2');

    expect(vault.getFolder('folder-1')!.path).toBe(`${ROOT}/Projects`);
    expect(vault.getFolder('folder-1')!.parentId).toBeNull();
  });
});

describe('FolderOperations.delete() closes the whole subtree in the workspace', () => {
  const projects = makeFolder('folder-projects', `${ROOT}/Projects`);
  const design = makeFolder('folder-design', `${ROOT}/Projects/Design`, 'folder-projects');
  const deep = makeFolder('folder-deep', `${ROOT}/Projects/Design/Deep`, 'folder-design');
  const notes = makePage('page-notes', `${ROOT}/Projects/Design/Deep/Notes.md`, 'folder-deep');

  async function boot(openFallbackPage: () => void, onDeleted?: (ids: readonly string[]) => void) {
    const harness = setup([projects, design, deep], undefined, undefined, [notes], openFallbackPage, undefined, onDeleted);
    await harness.fileSystem.createDirectory(deep.path);
    await harness.fileSystem.writeFile(notes.path, '# Notes');
    return harness;
  }

  it('an active DESCENDANT folder is closed, and the fallback is requested once', async () => {
    const openFallbackPage = vi.fn();
    const { vault, workspace, folderOperations } = await boot(openFallbackPage);
    workspace.openFolder('folder-deep');

    await folderOperations.delete('folder-projects', { allowActive: true });

    expect(vault.getFolder('folder-deep')).toBeUndefined();
    expect(workspace.activeView).toBeNull();
    expect(openFallbackPage).toHaveBeenCalledTimes(1);
  });

  it('no workspace notification ever shows a folder that the Vault no longer has as the active view', async () => {
    const { vault, workspace, folderOperations } = await boot(() => {});
    workspace.openFolder('folder-design');
    const seen: Array<string | null> = [];
    workspace.subscribe(() => {
      const id = workspace.activeFolderId;
      seen.push(id !== null && !vault.getFolder(id) ? id : null);
    });

    await folderOperations.delete('folder-projects', { allowActive: true });

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((id) => id === null)).toBe(true);
  });

  it('an unrelated active folder or page is preserved, with no fallback', async () => {
    const elsewhere = makeFolder('folder-elsewhere', `${ROOT}/Elsewhere`);
    const keep = makePage('page-keep', `${ROOT}/Elsewhere/Keep.md`, 'folder-elsewhere');
    const openFallbackPage = vi.fn();
    const harness = setup(
      [projects, design, deep, elsewhere],
      undefined,
      undefined,
      [notes, keep],
      openFallbackPage
    );
    await harness.fileSystem.createDirectory(deep.path);
    await harness.fileSystem.createDirectory(elsewhere.path);
    await harness.fileSystem.writeFile(notes.path, '# Notes');
    await harness.fileSystem.writeFile(keep.path, '# Keep');

    harness.workspace.openFolder('folder-elsewhere');
    await harness.folderOperations.delete('folder-projects', { allowActive: true });
    expect(harness.workspace.activeFolderId).toBe('folder-elsewhere');

    harness.workspace.openPage('page-keep');
    await harness.folderOperations.delete('folder-elsewhere', { allowActive: true });
    expect(harness.workspace.activeView).toBeNull();
    expect(openFallbackPage).toHaveBeenCalledTimes(1);
  });

  it('an unrelated active view is untouched by a subtree delete (no fallback, nothing closed)', async () => {
    const elsewhere = makeFolder('folder-elsewhere', `${ROOT}/Elsewhere`);
    const openFallbackPage = vi.fn();
    const harness = setup([projects, design, deep, elsewhere], undefined, undefined, [notes], openFallbackPage);
    await harness.fileSystem.createDirectory(deep.path);
    await harness.fileSystem.createDirectory(elsewhere.path);
    await harness.fileSystem.writeFile(notes.path, '# Notes');
    harness.workspace.openFolder('folder-elsewhere');

    await harness.folderOperations.delete('folder-design', { allowActive: true });

    expect(harness.workspace.activeFolderId).toBe('folder-elsewhere');
    expect(openFallbackPage).not.toHaveBeenCalled();
  });

  it('reports exactly the deleted pages, once, only after the Gate deleted the folder', async () => {
    const onDeleted = vi.fn();
    const { folderOperations } = await boot(() => {}, onDeleted);

    await folderOperations.delete('folder-projects', { allowActive: true });

    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledWith(['page-notes']);
  });

  it('an abandoned delete reports nothing and closes nothing that still exists', async () => {
    const onDeleted = vi.fn();
    const openFallbackPage = vi.fn();
    const { vault, workspace, folderOperations, coordinator } = await boot(openFallbackPage, onDeleted);
    vi.spyOn(coordinator, 'enqueue').mockResolvedValue({ status: 'abandoned', reason: 'restored meanwhile' });
    workspace.openPage('page-notes');

    await folderOperations.delete('folder-projects', { allowActive: true });

    expect(vault.getPage('page-notes')).toBeDefined();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(workspace.isPageOpen('page-notes')).toBe(true);
    expect(workspace.activePageId).toBe('page-notes');
    expect(openFallbackPage).not.toHaveBeenCalled();
  });

  it('reports the folder and every nested folder to the folder hook, once, only after the Gate deleted it', async () => {
    const onFolders = vi.fn();
    const harness = setup([projects, design, deep], undefined, undefined, [notes], () => {}, undefined, undefined, onFolders);
    await harness.fileSystem.createDirectory(deep.path);
    await harness.fileSystem.writeFile(notes.path, '# Notes');

    await harness.folderOperations.delete('folder-projects', { allowActive: true });

    expect(onFolders).toHaveBeenCalledTimes(1);
    expect([...onFolders.mock.calls[0]![0]].sort()).toEqual(['folder-deep', 'folder-design', 'folder-projects']);
  });

  it('an abandoned or failed delete never reaches the folder hook', async () => {
    const onFolders = vi.fn();
    const harness = setup([projects, design, deep], undefined, undefined, [notes], () => {}, undefined, undefined, onFolders);
    const spy = vi.spyOn(harness.coordinator, 'enqueue').mockResolvedValue({ status: 'abandoned', reason: 'restored meanwhile' });

    await harness.folderOperations.delete('folder-projects', { allowActive: true });
    spy.mockRejectedValue(new Error('disk error'));
    await expect(harness.folderOperations.delete('folder-projects', { allowActive: true })).rejects.toThrow('disk error');

    expect(onFolders).not.toHaveBeenCalled();
  });

  it('a delete that throws reports nothing', async () => {
    const onDeleted = vi.fn();
    const { folderOperations, coordinator } = await boot(() => {}, onDeleted);
    vi.spyOn(coordinator, 'enqueue').mockRejectedValue(new Error('disk error'));

    await expect(folderOperations.delete('folder-projects', { allowActive: true })).rejects.toThrow('disk error');

    expect(onDeleted).not.toHaveBeenCalled();
  });
});


describe('FolderOperations image identity', () => {
  it('replaces emoji with image, image with emoji, and removes both through the existing metadata writer', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, fileSystem, folderOperations } = setup([folder]);
    await fileSystem.createDirectory(folder.path);
    const path = folder.path + '/.folder.md';
    await folderOperations.updateMetadata(folder.id, { icon: '📁' });
    await folderOperations.updateMetadata(folder.id, { iconImage: 'Assets/logo.png' });
    expect(vault.getFolder(folder.id)?.metadata.icon).toBeNull();
    expect(await fileSystem.readFile(path)).toContain('iconImage: Assets/logo.png');
    expect(await fileSystem.readFile(path)).not.toContain('icon:');
    await folderOperations.updateMetadata(folder.id, { icon: '🚀' });
    expect(await fileSystem.readFile(path)).not.toContain('iconImage:');
    expect(await fileSystem.readFile(path)).toContain('icon: 🚀');
    await folderOperations.updateMetadata(folder.id, { icon: null });
    expect(await fileSystem.readFile(path)).not.toMatch(/icon(?:Image)?:/);
  });
});
