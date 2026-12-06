import { describe, expect, it, vi } from 'vitest';
import { VaultSyncService, type ConfirmedRelocation } from './VaultSyncService';
import { Vault } from '../models/Vault';
import { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../models/graph/KnowledgeGraph';
import { PageBuilder } from '../ingest/PageBuilder';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import { DocumentTransaction } from '../../engine/DocumentTransaction';
import { InMemoryVaultFileSystem } from '../testing/InMemoryVaultFileSystem';
import { FakeVaultFileSystemWatcher } from '../testing/FakeVaultFileSystemWatcher';
import { FakeIdGenerator } from '../testing/FakeIdGenerator';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { VaultScanner } from '../ingest/VaultScanner';
import { VaultBuilder } from '../ingest/VaultBuilder';
import { VaultQuery } from '../queries/VaultQuery';
import type { Page } from '../models/Page';
import { resolveEffectivePageDates } from '../models/effectivePageDates';
import type { Folder } from '../models/Folder';
import type { VaultResource } from '../models/VaultResource';
import type { VaultFileSystem } from '../providers/VaultFileSystem';
import { InFlightPaths } from '../providers/InFlightPaths';

const ROOT = '/vault';

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function buildPage(path: string, content: string, frontmatterId: string): Page {
  const builder = new PageBuilder();
  return builder.build({
    parentId: null,
    page: {
      path: `${ROOT}/${path}`,
      directoryPath: ROOT,
      frontmatter: { id: frontmatterId },
      frontmatterAnalysis: { aliases: [] },
      content,
      analysis: {
        headings: [],
        blockReferences: [],
        tasks: [],
        tags: [],
        links: [],
        embeds: [],
      },
    },
  });
}

function makeVault(
  pages: Page[] = [],
  folders: Folder[] = [],
  resources: VaultResource[] = []
): Vault {
  return new Vault(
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
}

function makeResource(
  id: string,
  path: string,
  kind: VaultResource['kind'] = 'image',
  parentId: string | null = null
): VaultResource {
  return {
    id,
    kind,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    parentId,
  };
}

const defaultFolderMetadata = {
  defaultTemplateId: null,
  icon: null,
  favorite: false,
  description: '',
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  status: 'active' as const,
  archivedAt: null,
  originalPath: null,
  originalParentId: null,
};

function makeArchiveFolder(): Folder {
  return {
    id: 'folder-archive',
    name: 'Archive',
    path: `${ROOT}/Archive`,
    parentId: null,
    metadata: defaultFolderMetadata,
  };
}

function makeProjectsFolder(): Folder {
  return {
    id: 'folder-projects',
    name: 'Projects',
    path: `${ROOT}/Projects`,
    parentId: null,
    metadata: defaultFolderMetadata,
  };
}

function makeArchiveSubfolder(id: string, name: string): Folder {
  return {
    id,
    name,
    path: `${ROOT}/Archive/${name}`,
    parentId: 'folder-archive',
    metadata: defaultFolderMetadata,
  };
}

function buildArchivedPage(path: string, content: string, pageId: string): Page {
  const page = buildPage(path, content, pageId);

  return {
    ...page,
    parentId: 'folder-archive',
    metadata: {
      ...page.metadata,
      status: 'archived',
      archivedAt: '2024-01-01T00:00:00.000Z',
      originalPath: `${ROOT}/Inbox/Note.md`,
      originalParentId: 'folder-inbox',
    },
  };
}

function archivedDiskDocument(pageId: string, body: string): string {
  return [
    '---',
    `id: ${pageId}`,
    'status: archived',
    'archivedAt: 2024-01-01T00:00:00.000Z',
    `originalPath: ${ROOT}/Inbox/Note.md`,
    'originalParentId: folder-inbox',
    '---',
    body,
  ].join('\n');
}

function setup(pages: Page[] = [], folders: Folder[] = [], resources: VaultResource[] = [],
  onConfirmedRelocations?: (facts: readonly ConfirmedRelocation[]) => void) {
  const vault = makeVault(pages, folders, resources);
  const fileSystem = new InMemoryVaultFileSystem();
  const watcher = new FakeVaultFileSystemWatcher();
  const documentRegistry = new DocumentRegistry();
  const admission = new InFlightPaths();
  const service = new VaultSyncService(
    vault,
    fileSystem,
    watcher,
    documentRegistry,
    new FrontmatterSerializer(),
    new FakeIdGenerator(),
    undefined,
    admission,
    undefined,
    onConfirmedRelocations ? () => onConfirmedRelocations : undefined
  );

  return { vault, fileSystem, watcher, documentRegistry, service, admission };
}

describe('VaultSyncService', () => {
  it('created: a new markdown file appearing on disk adds a page to the vault', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/New.md`, '---\nid: new-page\n---\nHello');

    watcher.emit({ type: 'created', path: 'New.md', isDirectory: false });
    await flush();

    const page = vault.getPageByPath(`${ROOT}/New.md`);
    expect(page).toBeDefined();
    expect(page!.id).toBe('new-page');
    expect(page!.source.markdown).toBe('Hello');
  });

  it('created: a copied file carrying the original\'s frontmatter id is assigned a fresh id, and the original keeps its own', async () => {
    const original = buildPage('Note.md', 'Original content', 'note-1');
    const { vault, fileSystem, watcher } = setup([original]);

    // A copy leaves the original in place (a file that is gone from its old path would be a move instead).
    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nOriginal content');

    // A file copy (by any means — Finder, cp, a script) duplicates the
    // file's content byte-for-byte, including the frontmatter id.
    fileSystem.seedFile(
      `${ROOT}/Note copy.md`,
      '---\nid: note-1\n---\nOriginal content'
    );

    watcher.emit({ type: 'created', path: 'Note copy.md', isDirectory: false });
    await flush();

    const originalStill = vault.getPage('note-1');
    const copy = vault.getPageByPath(`${ROOT}/Note copy.md`);

    expect(originalStill).toBeDefined();
    expect(originalStill!.path).toBe(`${ROOT}/Note.md`);
    expect(copy).toBeDefined();
    expect(copy!.id).not.toBe('note-1');
    expect(vault.pageCount).toBe(2);

    // The duplicate's persisted frontmatter is repaired to match its new
    // id, so a later rescan derives the same id again (identity stays
    // deterministic — spec §2).
    const onDisk = await fileSystem.readFile(`${ROOT}/Note copy.md`);
    expect(onDisk).toContain(`id: ${copy!.id}`);
  });

  it('created: a new page inside an unknown/unresolvable parent folder is safely ignored', async () => {
    const { vault, fileSystem, watcher } = setup();

    fileSystem.seedFile(
      `${ROOT}/unknown-folder/New.md`,
      '---\nid: orphan\n---\nBody'
    );

    watcher.emit({ type: 'created', path: 'unknown-folder/New.md', isDirectory: false });
    await flush();

    expect(
      vault.getPageByPath(`${ROOT}/unknown-folder/New.md`)
    ).toBeUndefined();
    expect(vault.getPage('orphan')).toBeUndefined();
  });

  it('changed: an externally edited file is re-read, re-parsed, and rebuilt into the vault', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(
      `${ROOT}/Note.md`,
      '---\nid: note-1\nfavorite: true\n---\nUpdated body'
    );

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();

    const updated = vault.getPage('note-1');
    expect(updated).toBeDefined();
    expect(updated!.source.markdown).toBe('Updated body');
    expect(updated!.metadata.favorite).toBe(true);
  });

  it('deleted: a removed file removes its page from the vault', async () => {
    const existing = buildPage('Gone.md', 'content', 'gone-1');
    const { vault, watcher } = setup([existing]);

    expect(vault.getPage('gone-1')).toBeDefined();

    watcher.emit({ type: 'deleted', path: 'Gone.md' });
    await flush();

    expect(vault.getPage('gone-1')).toBeUndefined();
    expect(vault.getPageByPath(`${ROOT}/Gone.md`)).toBeUndefined();
  });

  it('moved: a renamed/moved file preserves page id and updates its path', async () => {
    const existing = buildPage('old/path.md', 'content', 'moved-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    // A real external move leaves the file present at its destination — the
    // "did the destination actually land" check handleMoved() now performs
    // before committing needs this to hold, the same as it would on a real
    // filesystem.
    await fileSystem.createDirectory(`${ROOT}/new`);
    fileSystem.seedFile(`${ROOT}/new/path.md`, '---\nid: moved-1\n---\ncontent');

    watcher.emit({
      type: 'moved',
      fromPath: 'old/path.md',
      toPath: 'new/path.md',
    });
    await flush();

    const moved = vault.getPage('moved-1');
    expect(moved).toBeDefined();
    expect(moved!.id).toBe('moved-1');
    expect(moved!.path).toBe(`${ROOT}/new/path.md`);
    expect(moved!.parentId).toBe(vault.getFolderByPath(`${ROOT}/new`)!.id);
    expect(vault.getPageByPath(`${ROOT}/old/path.md`)).toBeUndefined();
  });

  it('moved: content and metadata are left untouched by a pure location change', async () => {
    const existing = buildPage('old/path.md', 'Untouched content', 'moved-2');
    const existingWithMetadata: Page = {
      ...existing,
      metadata: { ...existing.metadata, favorite: true, icon: '📌' },
    };
    const { vault, fileSystem, watcher } = setup([existingWithMetadata]);

    await fileSystem.createDirectory(`${ROOT}/new`);
    fileSystem.seedFile(`${ROOT}/new/path.md`, '---\nid: moved-2\n---\nUntouched content');

    watcher.emit({
      type: 'moved',
      fromPath: 'old/path.md',
      toPath: 'new/path.md',
    });
    await flush();

    const moved = vault.getPage('moved-2')!;
    expect(moved.path).toBe(`${ROOT}/new/path.md`);
    expect(moved.parentId).toBe(vault.getFolderByPath(`${ROOT}/new`)!.id);
    expect(vault.getPageByPath(`${ROOT}/old/path.md`)).toBeUndefined();
    expect(moved.source.markdown).toBe('Untouched content');
    expect(moved.metadata.favorite).toBe(true);
    expect(moved.metadata.icon).toBe('📌');
  });

  // A page's Daily Note vs. Note role is derived from its current path,
  // never persisted frontmatter — an external move (e.g. dragging a file
  // in Finder) is the case that most needed this: handleMoved's common
  // (no-archive-repair) branch calls vault.updatePagePath() directly, with
  // no builder/rebuilder involved, so the reclassification has to happen
  // inside that one shared Vault primitive to cover this path at all.
  it('moved: a Daily Note dragged externally out of the Daily Notes folder is reclassified as a Note', async () => {
    const existing = buildPage('Daily Notes/2026/August/2026-08-12.md', 'content', 'daily-1');
    const dailyNote: Page = { ...existing, type: 'daily-note' };
    const { vault, fileSystem, watcher } = setup([dailyNote]);

    await fileSystem.createDirectory(`${ROOT}/Projects`);
    fileSystem.seedFile(`${ROOT}/Projects/2026-08-12.md`, '---\nid: daily-1\n---\ncontent');

    watcher.emit({
      type: 'moved',
      fromPath: 'Daily Notes/2026/August/2026-08-12.md',
      toPath: 'Projects/2026-08-12.md',
    });
    await flush();

    expect(vault.getPage('daily-1')!.type).toBe('note');
    expect(vault.getPage('daily-1')!.path).toBe(`${ROOT}/Projects/2026-08-12.md`);
    expect(vault.getPage('daily-1')!.parentId).toBe(vault.getFolderByPath(`${ROOT}/Projects`)!.id);
  });

  it('moved: an ordinary Note dragged externally into the Daily Notes folder is reclassified as a Daily Note', async () => {
    const existing = buildPage('Projects/Note.md', 'content', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    await fileSystem.createDirectory(`${ROOT}/Daily Notes/2026/August`);
    fileSystem.seedFile(
      `${ROOT}/Daily Notes/2026/August/2026-08-12.md`,
      '---\nid: note-1\n---\ncontent'
    );

    watcher.emit({
      type: 'moved',
      fromPath: 'Projects/Note.md',
      toPath: 'Daily Notes/2026/August/2026-08-12.md',
    });
    await flush();

    expect(vault.getPage('note-1')!.type).toBe('daily-note');
    expect(vault.getPage('note-1')!.path).toBe(`${ROOT}/Daily Notes/2026/August/2026-08-12.md`);
    expect(vault.getPage('note-1')!.parentId).toBe(vault.getFolderByPath(`${ROOT}/Daily Notes/2026/August`)!.id);
  });

  it('moved (atomic save, replace): a temp-file-renamed-over-the-original save is reconciled as a content change, not dropped', async () => {
    // An atomic save (write a fresh file, then rename it over the real
    // path — one common way to implement "save," regardless of which
    // application does it) produces a single 'moved' event via the
    // watcher's rename pairing, whose fromPath (the temporary file) was
    // never tracked as vault content.
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nEdited externally');

    watcher.emit({
      type: 'moved',
      fromPath: '.Note.md.tmp',
      toPath: 'Note.md',
    });
    await flush();

    const page = vault.getPage('note-1');
    expect(page).toBeDefined();
    expect(page!.path).toBe(`${ROOT}/Note.md`);
    expect(page!.source.markdown).toBe('Edited externally');
    expect(vault.pageCount).toBe(1);
  });

  it('moved (atomic save, new file): a temp-file-renamed-into-place file that was never tracked is discovered as a new page', async () => {
    const { vault, fileSystem, watcher } = setup();

    fileSystem.seedFile(`${ROOT}/New.md`, '---\nid: page-new\n---\nBrand new content');

    watcher.emit({
      type: 'moved',
      fromPath: '.New.md.tmp',
      toPath: 'New.md',
    });
    await flush();

    const page = vault.getPageByPath(`${ROOT}/New.md`);
    expect(page).toBeDefined();
    expect(page!.id).toBe('page-new');
    expect(page!.source.markdown).toBe('Brand new content');
  });

  it('delete-then-create (a separate save pattern equivalent to atomic rename-over): the resulting page keeps its original id regardless of how much of the delete has settled before create arrives', async () => {
    // Some editors/tools save by deleting the file and writing a fresh one
    // at the same path, rather than a rename. Two independent events, no
    // 'moved' pairing — the reconciliation must still converge on the same
    // page identity a rename-over or a plain 'changed' event would produce.
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    watcher.emit({ type: 'deleted', path: 'Note.md' });
    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nEdited body');
    watcher.emit({ type: 'created', path: 'Note.md', isDirectory: false });
    await flush();

    const page = vault.getPageByPath(`${ROOT}/Note.md`);
    expect(page).toBeDefined();
    expect(page!.id).toBe('note-1');
    expect(page!.source.markdown).toBe('Edited body');
    expect(vault.pageCount).toBe(1);
  });

  it('delete-then-create: still correct even when the delete fully settles before the create event is even received (a larger event-delivery gap)', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    watcher.emit({ type: 'deleted', path: 'Note.md' });
    await flush();
    expect(vault.getPageByPath(`${ROOT}/Note.md`)).toBeUndefined();

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nEdited body');
    watcher.emit({ type: 'created', path: 'Note.md', isDirectory: false });
    await flush();

    const page = vault.getPageByPath(`${ROOT}/Note.md`);
    expect(page).toBeDefined();
    expect(page!.id).toBe('note-1');
    expect(page!.source.markdown).toBe('Edited body');
    expect(vault.pageCount).toBe(1);
  });

  it('changed: page id is unchanged and analysis is recomputed (PageRebuilder actually ran)', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(
      `${ROOT}/Note.md`,
      '---\nid: note-1\n---\nNew body #project'
    );

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();

    const updated = vault.getPage('note-1')!;
    expect(updated.id).toBe('note-1');
    // Analysis is derived fresh from the new body, proving PageRebuilder
    // (not just a raw markdown string copy) ran on the external change.
    expect(updated.analysis.tags.map((t) => t.name)).toContain('project');
  });

  it('created: resolves the correct parent folder id when the file lands inside a known subfolder', async () => {
    const folder: Folder = {
      id: 'folder-1',
      name: 'notes',
      path: `${ROOT}/notes`,
      parentId: null,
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
    const { vault, fileSystem, watcher } = setup([], [folder]);

    fileSystem.seedFile(
      `${ROOT}/notes/New.md`,
      '---\nid: nested-page\n---\nBody'
    );

    watcher.emit({ type: 'created', path: 'notes/New.md', isDirectory: false });
    await flush();

    const page = vault.getPage('nested-page');
    expect(page).toBeDefined();
    expect(page!.parentId).toBe('folder-1');
  });
});

describe('VaultSyncService: page file times (ADR-057)', () => {
  it('refreshes fileTimes when a page is edited externally — Last edited follows the file, not its frontmatter', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\nmodified: true\n---\nEdited at 14:00');
    fileSystem.setFileTimes(`${ROOT}/Note.md`, {
      createdAt: new Date('2025-12-01T00:00:00.000Z'),
      modifiedAt: new Date('2026-01-01T14:00:00.000Z'),
    });

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();

    const page = vault.getPage('note-1')!;
    expect(page.fileTimes).toEqual({
      createdAt: '2025-12-01T00:00:00.000Z',
      modifiedAt: '2026-01-01T14:00:00.000Z',
    });
    expect(resolveEffectivePageDates(page).updatedAt).toBe('2026-01-01T14:00:00.000Z');
    expect(page.metadata.frontmatterEntryOrder).toContain('modified');
  });

  it('an externally edited note that was given no time by the file system has no Last edited — nothing is invented', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\nmodified: true\n---\nEdited');
    // Nothing is set for this file, and the stat of a vanished-and-recreated entry yields none we can use.
    vi.spyOn(fileSystem, 'stat').mockRejectedValue(new Error('no stat'));

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();

    expect(vault.getPage('note-1')!.fileTimes).toBeUndefined();
    expect(resolveEffectivePageDates(vault.getPage('note-1')!).updatedAt).toBeNull();
  });

  it('gives a newly discovered external note its file times (Created is no longer empty)', async () => {
    const { vault, fileSystem, watcher } = setup();

    fileSystem.seedFile(`${ROOT}/New.md`, '---\nid: new-page\n---\nHello');
    fileSystem.setFileTimes(`${ROOT}/New.md`, {
      createdAt: new Date('2026-04-01T08:00:00.000Z'),
      modifiedAt: new Date('2026-04-01T08:30:00.000Z'),
    });

    watcher.emit({ type: 'created', path: 'New.md', isDirectory: false });
    await flush();

    expect(resolveEffectivePageDates(vault.getPage('new-page')!).createdAt).toBe('2026-04-01T08:00:00.000Z');
  });
});

describe('VaultSyncService: resource lifecycle', () => {
  it('created: a new image file appearing on disk adds a resource to the vault', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    watcher.emit({ type: 'created', path: 'hero.png', isDirectory: false });
    await flush();

    const resource = vault.getResourceByPath(`${ROOT}/hero.png`);
    expect(resource).toBeDefined();
    expect(resource!.kind).toBe('image');
    expect(resource!.name).toBe('hero.png');
  });

  it('a resource added by another sync lane while this one reads file facts is refreshed, not re-added', async () => {
    const { vault, fileSystem, watcher } = setup();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    // Simulates the directory-level reconcile (its own lane) landing the same
    // file between this lane's "not tracked yet" check and its add.
    const stat = fileSystem.stat!.bind(fileSystem);
    vi.spyOn(fileSystem, 'stat').mockImplementation(async (path) => {
      if (!vault.getResourceByPath(path)) {
        vault.addResource(makeResource(path, path));
      }
      return stat(path);
    });

    watcher.emit({ type: 'created', path: 'hero.png', isDirectory: false });
    await flush();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeDefined();
    errorSpy.mockRestore();
  });

  it('reconcileKnownPath registers a file the app just wrote without any watcher event', async () => {
    const { vault, fileSystem, service } = setup();
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    await service.reconcileKnownPath(`${ROOT}/hero.png`);

    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeDefined();
  });

  it('reconcileKnownPath followed by the watcher\'s own created event adds the file once, without an error', async () => {
    const { vault, fileSystem, watcher, service } = setup();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    await service.reconcileKnownPath(`${ROOT}/hero.png`);
    watcher.emit({ type: 'created', path: 'hero.png', isDirectory: false });
    await flush();

    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeDefined();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('reconcileKnownPath racing the watcher event never double-adds (they share one lane)', async () => {
    const { vault, fileSystem, watcher, service } = setup();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    watcher.emit({ type: 'created', path: 'hero.png', isDirectory: false });
    await service.reconcileKnownPath(`${ROOT}/hero.png`);
    await flush();

    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeDefined();
    expect([...vault.resources()].filter((r) => r.path === `${ROOT}/hero.png`)).toHaveLength(1);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('reconcileKnownPath adds a file whose parent folder the Vault does not know yet (first upload into a new vault)', async () => {
    const { vault, fileSystem, service } = setup();
    await fileSystem.createDirectory(`${ROOT}/Assets`);
    fileSystem.seedFile(`${ROOT}/Assets/hero.png`, 'binary-content');
    expect(vault.getFolderByPath(`${ROOT}/Assets`)).toBeUndefined();

    await service.reconcileKnownPath(`${ROOT}/Assets/hero.png`);

    const folder = vault.getFolderByPath(`${ROOT}/Assets`);
    expect(folder).toBeDefined();
    expect(vault.getResourceByPath(`${ROOT}/Assets/hero.png`)!.parentId).toBe(folder!.id);
  });

  it('created: a new pdf file appearing on disk adds a resource to the vault', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/spec.pdf`, 'binary-content');

    watcher.emit({ type: 'created', path: 'spec.pdf', isDirectory: false });
    await flush();

    const resource = vault.getResourceByPath(`${ROOT}/spec.pdf`);
    expect(resource).toBeDefined();
    expect(resource!.kind).toBe('pdf');
  });

  it('created: an unsupported file extension never becomes a resource', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/notes.txt`, 'plain text');

    watcher.emit({ type: 'created', path: 'notes.txt', isDirectory: false });
    await flush();

    expect(vault.getResourceByPath(`${ROOT}/notes.txt`)).toBeUndefined();
    expect(vault.resourceCount).toBe(0);
  });

  it('created: a resource inside an unknown/unresolvable parent folder is safely ignored, mirroring page creation', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/unknown-folder/hero.png`, 'binary-content');

    watcher.emit({ type: 'created', path: 'unknown-folder/hero.png', isDirectory: false });
    await flush();

    expect(vault.getResourceByPath(`${ROOT}/unknown-folder/hero.png`)).toBeUndefined();
  });

  it('changed: an in-place content edit to an already-tracked resource keeps its identity and path', async () => {
    const resource = makeResource('resource-1', `${ROOT}/hero.png`);
    const { vault, fileSystem, watcher } = setup([], [], [resource]);
    fileSystem.seedFile(`${ROOT}/hero.png`, 'different-binary-content');

    watcher.emit({ type: 'changed', path: 'hero.png' });
    await flush();

    const stillTracked = vault.getResource('resource-1');
    expect(stillTracked).toBeDefined();
    expect(stillTracked!.path).toBe(`${ROOT}/hero.png`);
    expect(vault.resourceCount).toBe(1);
  });

  it('created: a new resource is built with its file metadata (size and timestamps) read from the filesystem', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/hero.png`, 'twelve bytes');
    fileSystem.setFileTimes(`${ROOT}/hero.png`, {
      createdAt: new Date('2026-01-02T03:04:05.000Z'),
      modifiedAt: new Date('2026-02-03T04:05:06.000Z'),
    });

    watcher.emit({ type: 'created', path: 'hero.png', isDirectory: false });
    await flush();

    expect(vault.getResourceByPath(`${ROOT}/hero.png`)!.metadata).toEqual({
      size: 12,
      createdAt: '2026-01-02T03:04:05.000Z',
      modifiedAt: '2026-02-03T04:05:06.000Z',
    });
  });

  it('changed: an in-place edit refreshes the tracked resource\'s metadata and emits resource-changed once', async () => {
    const resource = {
      ...makeResource('resource-1', `${ROOT}/hero.png`),
      metadata: { size: 3, createdAt: '2026-01-01T00:00:00.000Z', modifiedAt: '2026-01-01T00:00:00.000Z' },
    };
    const { vault, fileSystem, watcher } = setup([], [], [resource]);
    fileSystem.seedFile(`${ROOT}/hero.png`, 'much longer content');
    fileSystem.setFileTimes(`${ROOT}/hero.png`, {
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      modifiedAt: new Date('2026-05-05T00:00:00.000Z'),
    });
    const events: string[] = [];
    vault.subscribe((event) => events.push(event.type));

    watcher.emit({ type: 'changed', path: 'hero.png' });
    await flush();

    expect(vault.getResource('resource-1')!.metadata).toEqual({
      size: 19,
      createdAt: '2026-01-01T00:00:00.000Z',
      modifiedAt: '2026-05-05T00:00:00.000Z',
    });
    expect(vault.getResourceByPath(`${ROOT}/hero.png`)!.metadata?.size).toBe(19);
    expect(events).toEqual(['resource-changed']);

    // No metadata mutation on equal stat facts, but an observed file
    // change must invalidate byte-derived previews even if stat agrees.
    const installed = vault.getResource('resource-1');
    watcher.emit({ type: 'changed', path: 'hero.png' });
    await flush();
    expect(vault.getResource('resource-1')).toBe(installed);
    expect(events).toEqual(['resource-changed', 'resource-observed']);
  });

  it('changed: same-size replacement with restored file times publishes resource uncertainty without mutating metadata', async () => {
    const path = ROOT + '/hero.png';
    const time = '2026-01-01T00:00:00.000Z';
    const resource = {
      ...makeResource('resource-1', path),
      metadata: { size: 3, createdAt: time, modifiedAt: time },
    };
    const { vault, fileSystem, watcher } = setup([], [], [resource]);
    fileSystem.seedFile(path, 'old');
    fileSystem.setFileTimes(path, { createdAt: new Date(time), modifiedAt: new Date(time) });
    const before = vault.getResource('resource-1');
    const events: string[] = [];
    vault.subscribe(event => events.push(event.type));
    fileSystem.seedFile(path, 'new');
    fileSystem.setFileTimes(path, { createdAt: new Date(time), modifiedAt: new Date(time) });
    watcher.emit({ type: 'changed', path: 'hero.png' });
    await flush();
    expect(vault.getResource('resource-1')).toBe(before);
    expect(events).toEqual(['resource-observed']);
  });

  it('deleted: a removed resource file removes it from the vault', async () => {
    const resource = makeResource('resource-1', `${ROOT}/hero.png`);
    const { vault, watcher } = setup([], [], [resource]);

    watcher.emit({ type: 'deleted', path: 'hero.png' });
    await flush();

    expect(vault.getResource('resource-1')).toBeUndefined();
    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeUndefined();
  });

  it('moved: a renamed resource preserves its id and updates its path', async () => {
    const resource = makeResource('resource-1', `${ROOT}/hero.png`);
    const { vault, fileSystem, watcher } = setup([], [], [resource]);
    fileSystem.seedFile(`${ROOT}/hero-final.png`, 'binary-content');

    watcher.emit({ type: 'moved', fromPath: 'hero.png', toPath: 'hero-final.png' });
    await flush();

    const moved = vault.getResource('resource-1');
    expect(moved).toBeDefined();
    expect(moved!.id).toBe('resource-1');
    expect(moved!.path).toBe(`${ROOT}/hero-final.png`);
    expect(moved!.name).toBe('hero-final.png');
    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeUndefined();
  });

  it('moved: a resource dragged into a different folder updates its parentId', async () => {
    const folder: Folder = {
      id: 'folder-projects',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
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
    const resource = makeResource('resource-1', `${ROOT}/hero.png`);
    const { vault, fileSystem, watcher } = setup([], [folder], [resource]);
    fileSystem.seedFile(`${ROOT}/Projects/hero.png`, 'binary-content');

    watcher.emit({ type: 'moved', fromPath: 'hero.png', toPath: 'Projects/hero.png' });
    await flush();

    const moved = vault.getResource('resource-1')!;
    expect(moved.path).toBe(`${ROOT}/Projects/hero.png`);
    expect(moved.parentId).toBe('folder-projects');
  });

  it('moved (atomic save, new file): a resource file moved in from outside the watched root, never previously tracked, is discovered as new', async () => {
    const { vault, fileSystem, watcher } = setup();
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    watcher.emit({ type: 'moved', fromPath: '/outside/hero.png', toPath: 'hero.png' });
    await flush();

    const resource = vault.getResourceByPath(`${ROOT}/hero.png`);
    expect(resource).toBeDefined();
    expect(resource!.kind).toBe('image');
  });

  it('does not affect markdown reconciliation — a resource event and a page event are handled independently', async () => {
    const page = buildPage('Note.md', 'content', 'note-1');
    const { vault, fileSystem, watcher } = setup([page]);
    fileSystem.seedFile(`${ROOT}/hero.png`, 'binary-content');

    watcher.emit({ type: 'created', path: 'hero.png', isDirectory: false });
    await flush();

    expect(vault.getPage('note-1')).toBeDefined();
    expect(vault.getPage('note-1')!.source.markdown).toBe('content');
    expect(vault.getResourceByPath(`${ROOT}/hero.png`)).toBeDefined();
  });
});

describe('VaultSyncService: resource lifecycle via folder subtree (bulk/coalesced events)', () => {
  it('created: a directory moved into the vault with a resource inside is ingested alongside its pages', async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/Roadmap.md`,
      '---\nid: page-roadmap\n---\ncontent'
    );
    await fileSystem.writeFile(`${ROOT}/Projects/hero.png`, 'binary-content');

    watcher.emit({ type: 'created', path: 'Projects', isDirectory: true });
    await flush();

    const projects = vault.getFolderByPath(`${ROOT}/Projects`);
    const resource = vault.getResourceByPath(`${ROOT}/Projects/hero.png`);

    expect(projects).toBeDefined();
    expect(resource).toBeDefined();
    expect(resource!.parentId).toBe(projects!.id);
  });

  it('deleted (bulk): a directory deleted along with its contents removes its nested resource from the vault', async () => {
    const folder: Folder = {
      id: 'folder-projects',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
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
    const resource = makeResource('resource-1', `${ROOT}/Projects/hero.png`, 'image', 'folder-projects');
    const { vault, watcher } = setup([], [folder], [resource]);

    // A coalesced bulk deletion is reported as a single event on the
    // directory itself — nothing on disk for the whole subtree afterward.
    watcher.emit({ type: 'deleted', path: 'Projects' });
    await flush();

    expect(vault.getFolderByPath(`${ROOT}/Projects`)).toBeUndefined();
    expect(vault.getResource('resource-1')).toBeUndefined();
    expect(vault.resourceCount).toBe(0);
  });

  it('moved: a folder externally moved carries its nested resource along, updating the resource\'s path/parentId', async () => {
    const folder: Folder = {
      id: 'folder-projects',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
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
    const resource = makeResource('resource-1', `${ROOT}/Projects/hero.png`, 'image', 'folder-projects');
    const { vault, fileSystem, watcher } = setup([], [folder], [resource]);
    await fileSystem.createDirectory(`${ROOT}/Archive`);
    await fileSystem.createDirectory(`${ROOT}/Archive/Projects`);
    await fileSystem.writeFile(`${ROOT}/Archive/Projects/hero.png`, 'binary-content');

    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Archive/Projects' });
    await flush();

    const movedResource = vault.getResource('resource-1');
    expect(movedResource).toBeDefined();
    expect(movedResource!.path).toBe(`${ROOT}/Archive/Projects/hero.png`);
    expect(vault.getResourceByPath(`${ROOT}/Projects/hero.png`)).toBeUndefined();
  });
});

describe('VaultSyncService: folder lifecycle (ADR-024)', () => {
  it('created: a new directory with no .folder.md becomes a Folder (identity is path-derived, matching VaultScanner)', async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/Projects`);

    watcher.emit({ type: 'created', path: 'Projects', isDirectory: true });
    await flush();

    const folder = vault.getFolderByPath(`${ROOT}/Projects`);
    expect(folder).toBeDefined();
    expect(folder!.parentId).toBeNull();
  });

  it('created: a new directory with a .folder.md picks up its frontmatter (icon, favorite, etc.)', async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      '---\nid: folder-imported\nicon: 📁\nfavorite: true\n---\n'
    );

    watcher.emit({ type: 'created', path: 'Projects', isDirectory: true });
    await flush();

    const folder = vault.getFolder('folder-imported');
    expect(folder).toBeDefined();
    expect(folder!.metadata.icon).toBe('📁');
    expect(folder!.metadata.favorite).toBe(true);
  });

  it("created: a .folder.md file's own 'created' event (arriving as a separate filesystem event) is not built as a page", async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      '---\nid: folder-1\n---\n'
    );

    watcher.emit({ type: 'created', path: 'Projects', isDirectory: true });
    await flush();
    watcher.emit({ type: 'created', path: 'Projects/.folder.md', isDirectory: false });
    await flush();

    expect(vault.getFolder('folder-1')).toBeDefined();
    expect(vault.getPageByPath(`${ROOT}/Projects/.folder.md`)).toBeUndefined();
  });

  it('created: a directory moved into the vault with existing notes and subfolders is ingested as a full subtree, not just the empty directory', async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.createDirectory(`${ROOT}/Projects/Design`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/Roadmap.md`,
      '---\nid: page-roadmap\n---\ncontent'
    );
    await fileSystem.writeFile(
      `${ROOT}/Projects/Design/Mockup.md`,
      '---\nid: page-mockup\n---\ncontent'
    );

    // A single 'created' event for the top-level directory is all the OS
    // guarantees when a folder is dragged/moved in from outside the vault
    // — events for its pre-existing descendants may or may not fire.
    watcher.emit({ type: 'created', path: 'Projects', isDirectory: true });
    await flush();

    const projects = vault.getFolderByPath(`${ROOT}/Projects`);
    const design = vault.getFolderByPath(`${ROOT}/Projects/Design`);
    const roadmap = vault.getPageByPath(`${ROOT}/Projects/Roadmap.md`);
    const mockup = vault.getPageByPath(`${ROOT}/Projects/Design/Mockup.md`);

    expect(projects).toBeDefined();
    expect(projects!.parentId).toBeNull();
    expect(design).toBeDefined();
    expect(design!.parentId).toBe(projects!.id);
    expect(roadmap).toBeDefined();
    expect(roadmap!.parentId).toBe(projects!.id);
    expect(mockup).toBeDefined();
    expect(mockup!.parentId).toBe(design!.id);
  });

  it('created: a note added inside a directory right after that directory was itself just moved in is still discovered', async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/First.md`,
      '---\nid: page-first\n---\ncontent'
    );

    watcher.emit({ type: 'created', path: 'Projects', isDirectory: true });
    await flush();

    // A file created inside the folder arrives as its own event; even if
    // it raced ahead of (or was already covered by) the subtree scan, the
    // page must end up known exactly once.
    await fileSystem.writeFile(
      `${ROOT}/Projects/Second.md`,
      '---\nid: page-second\n---\ncontent'
    );
    watcher.emit({ type: 'created', path: 'Projects/Second.md', isDirectory: false });
    await flush();

    const projects = vault.getFolderByPath(`${ROOT}/Projects`);
    expect(vault.getPageByPath(`${ROOT}/Projects/First.md`)!.parentId).toBe(projects!.id);
    expect(vault.getPageByPath(`${ROOT}/Projects/Second.md`)!.parentId).toBe(projects!.id);
    expect(vault.pageCount).toBe(2);
  });

  it('created: a duplicated folder subtree (every note carrying its original\'s frontmatter id) gets fresh ids for the copies, leaving originals untouched', async () => {
    const projects = makeProjectsFolder();
    const original = { ...buildPage('Projects/Roadmap.md', 'Roadmap content', 'page-roadmap'), parentId: projects.id };
    const { vault, fileSystem, watcher } = setup([original], [projects]);
    // A copy leaves the original directory AND its files on disk.
    const originalBytes = '---\nid: page-roadmap\n---\nRoadmap content';
    await fileSystem.createDirectory(projects.path);
    fileSystem.seedFile(original.path, originalBytes);

    // Copying the whole subtree duplicates every note's frontmatter,
    // including its id.
    await fileSystem.createDirectory(`${ROOT}/Projects copy`);
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/Roadmap.md`,
      '---\nid: page-roadmap\n---\nRoadmap content'
    );

    watcher.emit({ type: 'created', path: 'Projects copy', isDirectory: true });
    await flush();

    const originalStill = vault.getPage('page-roadmap');
    const copy = vault.getPageByPath(`${ROOT}/Projects copy/Roadmap.md`);

    expect(originalStill).toBeDefined();
    expect(originalStill!.path).toBe(`${ROOT}/Projects/Roadmap.md`);
    expect(copy).toBeDefined();
    expect(copy!.id).not.toBe('page-roadmap');
    expect(copy!.parentId).toBe(vault.getFolderByPath(`${ROOT}/Projects copy`)!.id);
    expect(originalStill!.parentId).toBe(projects.id);
    expect(vault.pageCount).toBe(2);
    expect(await fileSystem.readFile(original.path)).toBe(originalBytes);

    const onDisk = await fileSystem.readFile(`${ROOT}/Projects copy/Roadmap.md`);
    expect(onDisk).toContain(`id: ${copy!.id}`);
  });

  it('created: a duplicated folder (its own .folder.md carrying the original\'s frontmatter id) is assigned a fresh id, persisted to its own .folder.md, and the original is untouched', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);
    // A copy leaves the original directory in place.
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      '---\nid: folder-projects\nicon: 📁\nfavorite: true\n---\n'
    );

    // "Projects copy" duplicates the folder's own .folder.md verbatim,
    // including its id.
    await fileSystem.createDirectory(`${ROOT}/Projects copy`);
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/.folder.md`,
      '---\nid: folder-projects\nicon: 📁\nfavorite: true\n---\n'
    );

    watcher.emit({ type: 'created', path: 'Projects copy', isDirectory: true });
    await flush();

    const originalStill = vault.getFolder('folder-projects');
    const copy = vault.getFolderByPath(`${ROOT}/Projects copy`);

    expect(originalStill).toBeDefined();
    expect(originalStill!.path).toBe(`${ROOT}/Projects`);
    expect(copy).toBeDefined();
    expect(copy!.id).not.toBe('folder-projects');
    // Metadata besides the id survives the repair, not just the id itself.
    expect(copy!.metadata.icon).toBe('📁');
    expect(copy!.metadata.favorite).toBe(true);

    // The new id is written back to the duplicate's own .folder.md — a
    // future rescan must not encounter the same collision again.
    const onDisk = await fileSystem.readFile(`${ROOT}/Projects copy/.folder.md`);
    expect(onDisk).toContain(`id: ${copy!.id}`);

    // The original's own .folder.md is never touched.
    const originalOnDisk = await fileSystem.readFile(`${ROOT}/Projects/.folder.md`);
    expect(originalOnDisk).toContain('id: folder-projects');
  });

  it('created: a duplicated folder subtree with BOTH the folder\'s own id and its notes\' ids colliding gets every collision resolved and persisted independently', async () => {
    const projects = makeProjectsFolder();
    const original = { ...buildPage('Projects/Roadmap.md', 'Roadmap content', 'page-roadmap'), parentId: projects.id };
    const originalBytes = '---\nid: page-roadmap\n---\nRoadmap content';
    const { vault, fileSystem, watcher } = setup([original], [projects]);
    // A copy leaves the original directory in place.
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      '---\nid: folder-projects\n---\n'
    );

    fileSystem.seedFile(original.path, originalBytes);
    await fileSystem.createDirectory(`${ROOT}/Projects copy`);
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/.folder.md`,
      '---\nid: folder-projects\n---\n'
    );
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/Roadmap.md`,
      '---\nid: page-roadmap\n---\nRoadmap content'
    );

    watcher.emit({ type: 'created', path: 'Projects copy', isDirectory: true });
    await flush();

    const originalFolder = vault.getFolder('folder-projects')!;
    const copyFolder = vault.getFolderByPath(`${ROOT}/Projects copy`)!;
    const originalPage = vault.getPage('page-roadmap')!;
    const copyPage = vault.getPageByPath(`${ROOT}/Projects copy/Roadmap.md`)!;

    expect(originalFolder.path).toBe(`${ROOT}/Projects`);
    expect(copyFolder.id).not.toBe('folder-projects');
    expect(originalPage.path).toBe(`${ROOT}/Projects/Roadmap.md`);
    expect(copyPage.id).not.toBe('page-roadmap');
    expect(originalPage.parentId).toBe(projects.id);
    expect(copyPage.parentId).toBe(copyFolder.id);
    expect(await fileSystem.readFile(original.path)).toBe(originalBytes);
    expect(await fileSystem.readFile(`${ROOT}/Projects/.folder.md`)).toBe('---\nid: folder-projects\n---\n');
    // The two independent collisions must not be resolved to the same id.
    expect(copyFolder.id).not.toBe(copyPage.id);
    expect(vault.folderCount).toBe(2);
    expect(vault.pageCount).toBe(2);

    const folderOnDisk = await fileSystem.readFile(`${ROOT}/Projects copy/.folder.md`);
    expect(folderOnDisk).toContain(`id: ${copyFolder.id}`);
    const pageOnDisk = await fileSystem.readFile(`${ROOT}/Projects copy/Roadmap.md`);
    expect(pageOnDisk).toContain(`id: ${copyPage.id}`);
  });

  it('created: a duplicate folder id resolved by sync survives a fresh full scan/reload — the repaired id is stable, not re-collided', async () => {
    const projects = makeProjectsFolder();
    const original = buildPage('Projects/Roadmap.md', 'Roadmap content', 'page-roadmap');
    const { vault, fileSystem, watcher } = setup([original], [projects]);
    // The original folder must also exist on disk (not just in the
    // pre-seeded Vault) so the later rescan can discover it too.
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      '---\nid: folder-projects\n---\n'
    );
    await fileSystem.writeFile(
      `${ROOT}/Projects/Roadmap.md`,
      '---\nid: page-roadmap\n---\nRoadmap content'
    );

    await fileSystem.createDirectory(`${ROOT}/Projects copy`);
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/.folder.md`,
      '---\nid: folder-projects\n---\n'
    );
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/Roadmap.md`,
      '---\nid: page-roadmap\n---\nRoadmap content'
    );

    watcher.emit({ type: 'created', path: 'Projects copy', isDirectory: true });
    await flush();

    const repairedFolderId = vault.getFolderByPath(`${ROOT}/Projects copy`)!.id;
    const repairedPageId = vault.getPageByPath(`${ROOT}/Projects copy/Roadmap.md`)!.id;

    // Simulate an app restart: scan the same on-disk state from scratch and
    // rebuild a brand-new Vault, exactly like VaultBuilder does at startup.
    const scanner = new VaultScanner(fileSystem);
    const scanResult = await scanner.scan(ROOT);
    const builder = new VaultBuilder(new FakeIdGenerator());
    const { vault: reloadedVault, reassignedFolderPaths, reassignedPagePaths } =
      builder.build(scanResult);

    // No collision is rediscovered — the repaired ids round-trip exactly.
    expect(reassignedFolderPaths.size).toBe(0);
    expect(reassignedPagePaths.size).toBe(0);
    expect(reloadedVault.getFolderByPath(`${ROOT}/Projects`)!.id).toBe('folder-projects');
    expect(reloadedVault.getFolderByPath(`${ROOT}/Projects copy`)!.id).toBe(repairedFolderId);
    expect(reloadedVault.getPageByPath(`${ROOT}/Projects/Roadmap.md`)!.id).toBe('page-roadmap');
    expect(reloadedVault.getPageByPath(`${ROOT}/Projects copy/Roadmap.md`)!.id).toBe(repairedPageId);
  });

  it('created: a folder with no .folder.md at all never gets one manufactured by duplicate-id repair', async () => {
    // A path-derived (frontmatter-less) folder id can never collide with
    // anything (see resolveDuplicateId) — this proves the repair pass
    // still never writes a .folder.md for a folder that never had one,
    // even when the subtree also contains an unrelated real collision.
    const original = buildPage('Projects/Roadmap.md', 'Roadmap content', 'page-roadmap');
    const { vault, fileSystem, watcher } = setup([original]);

    await fileSystem.createDirectory(`${ROOT}/Projects copy`);
    await fileSystem.writeFile(
      `${ROOT}/Projects copy/Roadmap.md`,
      '---\nid: page-roadmap\n---\nRoadmap content'
    );

    watcher.emit({ type: 'created', path: 'Projects copy', isDirectory: true });
    await flush();

    expect(vault.getFolderByPath(`${ROOT}/Projects copy`)).toBeDefined();
    expect(await fileSystem.exists(`${ROOT}/Projects copy/.folder.md`)).toBe(false);
  });

  it("created: Clutter's own reserved .clutter directory at the vault root is never treated as a folder to build, duplicate-check, or repair", async () => {
    const { vault, fileSystem, watcher } = setup();
    // Simulate .clutter already existing (e.g. lazily materialized by an
    // earlier tag-metadata write, or created by an external tool) — must
    // still never surface as vault content regardless of how it got there.
    await fileSystem.createDirectory(`${ROOT}/.clutter`);
    await fileSystem.writeFile(`${ROOT}/.clutter/workspace.json`, '{}');

    watcher.emit({ type: 'created', path: '.clutter', isDirectory: true });
    await flush();

    expect(vault.getFolderByPath(`${ROOT}/.clutter`)).toBeUndefined();
    expect(await fileSystem.exists(`${ROOT}/.clutter/.folder.md`)).toBe(false);
  });

  it('created: a nested directory inside an unresolvable parent is safely ignored, same as a page would be', async () => {
    const { vault, fileSystem, watcher } = setup();
    await fileSystem.createDirectory(`${ROOT}/unknown-parent/Nested`);

    watcher.emit({ type: 'created', path: 'unknown-parent/Nested', isDirectory: true });
    await flush();

    expect(vault.getFolderByPath(`${ROOT}/unknown-parent/Nested`)).toBeUndefined();
  });

  it('deleted: an externally removed folder disappears from the vault, cascading to its descendants', async () => {
    const projects = makeProjectsFolder();
    const design = { ...makeArchiveSubfolder('folder-design', 'Design'), parentId: 'folder-projects', path: `${ROOT}/Projects/Design` };
    const notes = buildPage('Projects/Design/Notes.md', 'content', 'page-notes');
    const notesInDesign: Page = { ...notes, parentId: 'folder-design' };
    const { vault, watcher } = setup([notesInDesign], [projects, design]);

    watcher.emit({ type: 'deleted', path: 'Projects' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getFolder('folder-design')).toBeUndefined();
    expect(vault.getPage('page-notes')).toBeUndefined();
  });

  it('deleted: an unrelated sibling folder is untouched', async () => {
    const projects = makeProjectsFolder();
    const archive = makeArchiveFolder();
    const { vault, watcher } = setup([], [projects, archive]);

    watcher.emit({ type: 'deleted', path: 'Projects' });
    await flush();

    expect(vault.getFolder('folder-archive')).toBeDefined();
  });

  it('moved: an externally renamed folder keeps its id and updates its path — the folder-rename case', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);

    // A real external rename leaves the directory present at its new
    // location — the destination-exists check handleMoved() now performs
    // before committing a folder move needs this to hold.
    await fileSystem.createDirectory(`${ROOT}/Work`);

    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Work' });
    await flush();

    const renamed = vault.getFolder('folder-projects');
    expect(renamed).toBeDefined();
    expect(renamed!.path).toBe(`${ROOT}/Work`);
    expect(renamed!.name).toBe('Work');
    expect(renamed!.parentId).toBeNull();
  });

  it('moved: an externally moved folder (reparented) updates path and parentId — the folder-move case, same event shape as rename', async () => {
    const projects = makeProjectsFolder();
    const archive = makeArchiveFolder();
    const { vault, fileSystem, watcher } = setup([], [projects, archive]);

    await fileSystem.createDirectory(`${ROOT}/Archive/Projects`);

    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Archive/Projects' });
    await flush();

    const moved = vault.getFolder('folder-projects');
    expect(moved).toBeDefined();
    expect(moved!.path).toBe(`${ROOT}/Archive/Projects`);
    expect(moved!.parentId).toBe('folder-archive');
  });

  it('moved: cascades to descendant folders and pages', async () => {
    const projects = makeProjectsFolder();
    const design = { ...makeArchiveSubfolder('folder-design', 'Design'), parentId: 'folder-projects', path: `${ROOT}/Projects/Design` };
    const notes = buildPage('Projects/Design/Notes.md', 'content', 'page-notes');
    const notesInDesign: Page = { ...notes, parentId: 'folder-design' };
    const { vault, fileSystem, watcher } = setup([notesInDesign], [projects, design]);

    await fileSystem.createDirectory(`${ROOT}/Work`);

    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Work' });
    await flush();

    expect(vault.getFolder('folder-design')!.path).toBe(`${ROOT}/Work/Design`);
    expect(vault.getPage('page-notes')!.path).toBe(`${ROOT}/Work/Design/Notes.md`);
  });
});

describe('VaultSyncService: sync correctness', () => {
  it('dirty session protection: an external change replaces the Vault page but does not overwrite unsaved local edits', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher, documentRegistry } = setup([existing]);

    // The user opens the page and makes an unsaved local edit.
    const session = documentRegistry.open(existing.id, existing.source.markdown);
    session.commit(new DocumentTransaction('My unsaved local edit'));
    expect(session.isDirty).toBe(true);

    // Meanwhile the file changes externally (e.g. edited in another app).
    fileSystem.seedFile(
      `${ROOT}/Note.md`,
      '---\nid: note-1\n---\nExternally changed body'
    );

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();

    // Documented current behavior:
    // - The Vault's domain snapshot (Vault.getPage) is unconditionally
    //   replaced with the external content, regardless of session dirtiness.
    const vaultPage = vault.getPage('note-1')!;
    expect(vaultPage.source.markdown).toBe('Externally changed body');

    // - The open DocumentSession's live revision is left untouched because
    //   VaultSyncService checks `!session.isDirty` before committing the
    //   external content into the session, specifically to avoid clobbering
    //   unsaved user work.
    expect(session.currentRevision.markdown).toBe('My unsaved local edit');
    expect(session.isDirty).toBe(true);

    // Net effect (reported, not fixed): the Vault and the open session now
    // disagree about this page's content. If the user later saves,
    // PersistenceService/PagePersistenceCoordinator will serialize the
    // session's markdown ("My unsaved local edit") together with whatever
    // metadata the Vault currently holds (which includes the externally
    // changed page's metadata) — silently discarding the external edit's
    // body content without ever telling the user it existed.
  });

  it('repeated external changes to the same open page: every one of several consecutive external edits updates the open session, not just the first', async () => {
    // Regression test: DocumentSession.isDirty is `currentRevision !==
    // savedRevision`. Committing an externally-synced revision without
    // also marking it saved left isDirty permanently true after the very
    // first external change, which made every handler's `!session.isDirty`
    // guard block every subsequent external change to that same open page
    // — the note effectively stopped syncing after one update.
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { fileSystem, watcher, documentRegistry } = setup([existing]);

    const session = documentRegistry.open(existing.id, existing.source.markdown);
    expect(session.isDirty).toBe(false);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nExternal edit 1');
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();
    expect(session.currentRevision.markdown).toBe('External edit 1');
    expect(session.isDirty).toBe(false);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nExternal edit 2');
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();
    expect(session.currentRevision.markdown).toBe('External edit 2');
    expect(session.isDirty).toBe(false);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nExternal edit 3');
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();
    expect(session.currentRevision.markdown).toBe('External edit 3');
    expect(session.isDirty).toBe(false);
  });

  it('duplicate events: three identical observations publish only the first changed revision', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher, documentRegistry, service } = setup([existing]);
    const session = documentRegistry.open(existing.id, existing.source.markdown);
    const read = vi.spyOn(fileSystem, 'readFile');

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nStable body');

    let notificationCount = 0;
    vault.subscribe(() => {
      notificationCount += 1;
    });

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await service.whenIdle();
    const installed = vault.getPage('note-1')!;
    const revision = session.currentRevision;
    expect(installed.source.markdown).toBe('Stable body');
    expect(revision.markdown).toBe('Stable body');
    expect(session.isDirty).toBe(false);
    expect(notificationCount).toBe(1);

    watcher.emit({ type: 'changed', path: 'Note.md' });
    await service.whenIdle();
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await service.whenIdle();

    // Every signal is inspected. Only the installed content identity and
    // unchanged file facts, not a path counter or timing window, allow a no-op.
    expect(read.mock.calls.filter(([path]) => path === `${ROOT}/Note.md`).length).toBeGreaterThanOrEqual(3);
    const final = vault.getPage('note-1')!;
    expect(final).toBe(installed);
    expect(vault.getPageByPath(`${ROOT}/Note.md`)).toBe(final);
    expect(final.source.markdown).toBe('Stable body');
    expect(vault.pageCount).toBe(1);
    expect(session.currentRevision).toBe(revision);
    expect(session.savedRevision).toBe(revision);
    expect(session.isDirty).toBe(false);
    expect(notificationCount).toBe(1);
    service.dispose();
  });

  it('FIXED (was a race): a slow read for an earlier change no longer resolves after a fast read for a later change', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const vault = makeVault([existing]);
    const inner = new InMemoryVaultFileSystem();

    // Snapshots whatever content is on disk at the moment readFile is
    // called, then resolves after an artificial delay — modeling a slow
    // disk read for an event that fired earlier in wall-clock time.
    class SnapshotThenDelayFileSystem implements VaultFileSystem {
      private readonly delays: number[];
      constructor(
        private readonly innerFs: VaultFileSystem,
        delays: number[]
      ) {
        this.delays = [...delays];
      }
      exists(path: string) {
        return this.innerFs.exists(path);
      }
      createDirectory(path: string) {
        return this.innerFs.createDirectory(path);
      }
      readDirectory(path: string) {
        return this.innerFs.readDirectory(path);
      }
      writeFile(path: string, contents: string) {
        return this.innerFs.writeFile(path, contents);
      }
      deleteFile(path: string) {
        return this.innerFs.deleteFile(path);
      }
      moveFile(sourcePath: string, destinationPath: string) {
        return this.innerFs.moveFile(sourcePath, destinationPath);
      }
      copyFile(sourceAbsolutePath: string, destinationAbsolutePath: string) {
        return this.innerFs.copyFile(sourceAbsolutePath, destinationAbsolutePath);
      }
      async readFile(path: string): Promise<string> {
        const snapshot = await this.innerFs.readFile(path);
        const delay = this.delays.shift() ?? 0;
        await new Promise((resolve) => setTimeout(resolve, delay));
        return snapshot;
      }
    }

    inner.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nFirst update');
    // First readFile call (for the first 'changed' event) is slow; the
    // second (for the second 'changed' event) would have resolved
    // immediately if it were allowed to start before the first settled.
    const fileSystem = new SnapshotThenDelayFileSystem(inner, [30, 0]);
    const watcher = new FakeVaultFileSystemWatcher();
    const documentRegistry = new DocumentRegistry();
    new VaultSyncService(
      vault,
      fileSystem,
      watcher,
      documentRegistry,
      new FrontmatterSerializer(),
      new FakeIdGenerator()
    );

    // Event 1: file changes to "First update".
    watcher.emit({ type: 'changed', path: 'Note.md' });

    // Before event 1's slow read resolves, the file changes again and a
    // second event fires.
    inner.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nSecond update');
    watcher.emit({ type: 'changed', path: 'Note.md' });

    // Let both async handlers fully settle.
    await new Promise((resolve) => setTimeout(resolve, 50));

    const final = vault.getPage('note-1')!;

    // FIXED: both events resolve to the same SyncKey (the page already
    // exists, so both use { type: 'page', id: 'note-1' }), so
    // VaultSyncCoordinator forces the second event's entire operation —
    // including its readFile call — to wait until the first has fully
    // settled. Its readFile then snapshots whatever is on disk at that
    // later point, which by then is "Second update". The Vault correctly
    // ends up with the most recent content instead of regressing.
    expect(final.source.markdown).toBe('Second update');
  });

  it('duplicate changed events with different content still converge to the last-emitted content, in order', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nUpdate 1');
    watcher.emit({ type: 'changed', path: 'Note.md' });

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nUpdate 2');
    watcher.emit({ type: 'changed', path: 'Note.md' });

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nUpdate 3');
    watcher.emit({ type: 'changed', path: 'Note.md' });

    await flush();
    await flush();
    await flush();

    const final = vault.getPage('note-1')!;
    expect(final.source.markdown).toBe('Update 3');
  });

  it('created event immediately followed by a changed event for the same new file does not race', async () => {
    const vault = makeVault();
    const inner = new InMemoryVaultFileSystem();

    class DelayedReadOnceFileSystem implements VaultFileSystem {
      private usedDelay = false;
      constructor(
        private readonly innerFs: VaultFileSystem,
        private readonly delayMs: number
      ) {}
      exists(path: string) {
        return this.innerFs.exists(path);
      }
      createDirectory(path: string) {
        return this.innerFs.createDirectory(path);
      }
      readDirectory(path: string) {
        return this.innerFs.readDirectory(path);
      }
      writeFile(path: string, contents: string) {
        return this.innerFs.writeFile(path, contents);
      }
      deleteFile(path: string) {
        return this.innerFs.deleteFile(path);
      }
      moveFile(sourcePath: string, destinationPath: string) {
        return this.innerFs.moveFile(sourcePath, destinationPath);
      }
      copyFile(sourceAbsolutePath: string, destinationAbsolutePath: string) {
        return this.innerFs.copyFile(sourceAbsolutePath, destinationAbsolutePath);
      }
      async readFile(path: string): Promise<string> {
        if (!this.usedDelay) {
          this.usedDelay = true;
          await new Promise((resolve) => setTimeout(resolve, this.delayMs));
        }
        return this.innerFs.readFile(path);
      }
    }

    // The 'created' handler's read is slow (models a large initial write
    // still being flushed to disk); the file already holds its final
    // content by the time 'changed' fires moments later.
    inner.seedFile(`${ROOT}/New.md`, '---\nid: new-page\n---\nInitial content');
    const fileSystem = new DelayedReadOnceFileSystem(inner, 20);
    const watcher = new FakeVaultFileSystemWatcher();
    const documentRegistry = new DocumentRegistry();
    new VaultSyncService(
      vault,
      fileSystem,
      watcher,
      documentRegistry,
      new FrontmatterSerializer(),
      new FakeIdGenerator()
    );

    watcher.emit({ type: 'created', path: 'New.md', isDirectory: false });

    // Fires before 'created' has resolved. Before VaultSyncCoordinator
    // existed, handleChanged() would run concurrently, find no page yet
    // (addPage() hadn't happened), and silently no-op — discarding this
    // event's content forever, even though the file already had it.
    inner.seedFile(
      `${ROOT}/New.md`,
      '---\nid: new-page\n---\nEdited before create finished'
    );
    watcher.emit({ type: 'changed', path: 'New.md' });

    await new Promise((resolve) => setTimeout(resolve, 40));

    const page = vault.getPage('new-page');
    expect(page).toBeDefined();
    // FIXED: both events fall back to the same { type: 'path', ... } key
    // while the page doesn't exist yet, so 'changed' is forced to wait
    // until 'created' has added the page before it even attempts its own
    // read — at which point the page exists and the edit applies.
    expect(page!.source.markdown).toBe('Edited before create finished');
  });

  it('moved event followed by a changed event for the new path keeps the same page id and correct path', async () => {
    const existing = buildPage('old/Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    await fileSystem.createDirectory(`${ROOT}/new`);
    fileSystem.seedFile(`${ROOT}/new/Note.md`, '---\nid: note-1\n---\nOriginal body');

    watcher.emit({
      type: 'moved',
      fromPath: 'old/Note.md',
      toPath: 'new/Note.md',
    });
    await flush();

    fileSystem.seedFile(
      `${ROOT}/new/Note.md`,
      '---\nid: note-1\n---\nEdited after move'
    );
    watcher.emit({ type: 'changed', path: 'new/Note.md' });
    await flush();

    const final = vault.getPage('note-1')!;
    expect(final.id).toBe('note-1');
    expect(final.path).toBe(`${ROOT}/new/Note.md`);
    expect(final.parentId).toBe(vault.getFolderByPath(`${ROOT}/new`)!.id);
    expect(final.source.markdown).toBe('Edited after move');
    expect(vault.getPageByPath(`${ROOT}/old/Note.md`)).toBeUndefined();
  });
});

describe('VaultSyncService: external archive reconciliation', () => {
  it('archived page moved Archive → Projects clears archive metadata, persists frontmatter, and appears in normal queries', async () => {
    const archivedPage = buildArchivedPage(
      'Archive/Clutter.md',
      'Archived body',
      'page-archived-1'
    );
    const { vault, fileSystem, watcher } = setup(
      [archivedPage],
      [makeArchiveFolder(), makeProjectsFolder()]
    );

    fileSystem.seedFile(
      `${ROOT}/Projects/Clutter.md`,
      archivedDiskDocument('page-archived-1', 'Archived body')
    );

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Clutter.md',
      toPath: 'Projects/Clutter.md',
    });
    await flush();

    const restored = vault.getPage('page-archived-1')!;
    expect(restored.path).toBe(`${ROOT}/Projects/Clutter.md`);
    expect(restored.parentId).toBe('folder-projects');
    expect(restored.metadata.status).toBe('active');
    expect(restored.metadata.archivedAt).toBeNull();
    expect(restored.metadata.originalPath).toBeNull();
    expect(restored.metadata.originalParentId).toBeNull();
    expect(restored.source.markdown).toBe('Archived body');

    const disk = fileSystem.getFileSync(`${ROOT}/Projects/Clutter.md`)!;
    expect(disk).toMatch(/status:\s*active/);
    expect(disk).not.toMatch(/status:\s*archived/);
    // FrontmatterSerializer omits null-valued fields entirely rather than
    // writing them out literally (e.g. `archivedAt: null`) — a cleared
    // field disappears from the frontmatter, it doesn't get echoed back.
    expect(disk).not.toMatch(/archivedAt:/);
    expect(disk).not.toMatch(/originalPath:/);
    expect(disk).not.toMatch(/originalParentId:/);

    const query = new VaultQuery(vault);
    expect(query.getChildPages('folder-projects').map((page) => page.id)).toContain(
      'page-archived-1'
    );
    expect(query.getArchivedPages().map((page) => page.id)).not.toContain(
      'page-archived-1'
    );
  });

  it('archived page moved Archive → Projects publishes exactly one consistent notification (no intermediate archived-at-new-path state)', async () => {
    const archivedPage = buildArchivedPage(
      'Archive/Clutter.md',
      'Archived body',
      'page-archived-consistency'
    );
    const { vault, fileSystem, watcher } = setup(
      [archivedPage],
      [makeArchiveFolder(), makeProjectsFolder()]
    );

    fileSystem.seedFile(
      `${ROOT}/Projects/Clutter.md`,
      archivedDiskDocument('page-archived-consistency', 'Archived body')
    );

    const observedStates: Array<{ path: string; status: string }> = [];
    vault.subscribe(() => {
      const page = vault.getPage('page-archived-consistency')!;
      observedStates.push({ path: page.path, status: page.metadata.status });
    });

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Clutter.md',
      toPath: 'Projects/Clutter.md',
    });
    await flush();

    // Exactly one notification is published for this move, and it already
    // carries the fully-corrected final state — never an intermediate
    // snapshot with the new path but still-archived status.
    expect(observedStates).toHaveLength(1);
    expect(observedStates[0]).toEqual({
      path: `${ROOT}/Projects/Clutter.md`,
      status: 'active',
    });
  });

  it('active page moved Projects → Projects leaves metadata untouched', async () => {
    const activePage = buildPage('Projects/Note.md', 'Active body', 'page-active-1');
    const activeWithMetadata: Page = {
      ...activePage,
      parentId: 'folder-projects',
      metadata: {
        ...activePage.metadata,
        favorite: true,
        icon: '📌',
      },
    };
    const { vault, fileSystem, watcher } = setup(
      [activeWithMetadata],
      [makeProjectsFolder()]
    );

    fileSystem.seedFile(
      `${ROOT}/Projects/Renamed.md`,
      '---\nid: page-active-1\nfavorite: true\nicon: 📌\n---\nActive body'
    );

    watcher.emit({
      type: 'moved',
      fromPath: 'Projects/Note.md',
      toPath: 'Projects/Renamed.md',
    });
    await flush();

    const moved = vault.getPage('page-active-1')!;
    expect(moved.path).toBe(`${ROOT}/Projects/Renamed.md`);
    expect(moved.metadata.status).toBe('active');
    expect(moved.metadata.favorite).toBe(true);
    expect(moved.metadata.icon).toBe('📌');
    expect(moved.metadata.archivedAt).toBeNull();

    expect(fileSystem.getFileSync(`${ROOT}/Projects/Renamed.md`)).toBe(
      '---\nid: page-active-1\nfavorite: true\nicon: 📌\n---\nActive body'
    );
  });

  it('normal move (no archive repair needed) still publishes exactly one notification with no extra read/write', async () => {
    const activePage = buildPage('Projects/Plain.md', 'Plain body', 'page-plain-1');
    const activeWithParent: Page = {
      ...activePage,
      parentId: 'folder-projects',
    };
    const { vault, fileSystem, watcher } = setup(
      [activeWithParent],
      [makeProjectsFolder()]
    );

    // The destination the real external move already produced on disk —
    // handleMoved()'s destination-exists check needs this to hold before
    // it will commit the move at all.
    const destinationContent = '---\nid: page-plain-1\n---\nPlain body';
    fileSystem.seedFile(`${ROOT}/Projects/Renamed-Plain.md`, destinationContent);

    let notificationCount = 0;
    vault.subscribe(() => {
      notificationCount += 1;
    });

    watcher.emit({
      type: 'moved',
      fromPath: 'Projects/Plain.md',
      toPath: 'Projects/Renamed-Plain.md',
    });
    await flush();

    expect(notificationCount).toBe(1);

    const moved = vault.getPage('page-plain-1')!;
    expect(moved.path).toBe(`${ROOT}/Projects/Renamed-Plain.md`);
    expect(moved.metadata.status).toBe('active');

    // No reconciliation write occurred: the destination content is exactly
    // what the external move already produced, untouched by sync (there's
    // nothing to read/rewrite for a page that doesn't need archive-metadata
    // repair).
    expect(fileSystem.getFileSync(`${ROOT}/Projects/Renamed-Plain.md`)).toBe(destinationContent);
  });

  it('archived page moved within Archive leaves metadata untouched', async () => {
    const archivedPage = buildArchivedPage(
      'Archive/Old/Note.md',
      'Still archived',
      'page-archived-2'
    );
    const archivedInSubfolder: Page = {
      ...archivedPage,
      parentId: 'folder-archive-old',
    };
    const { vault, fileSystem, watcher } = setup(
      [archivedInSubfolder],
      [makeArchiveFolder(), makeArchiveSubfolder('folder-archive-old', 'Old')]
    );

    await fileSystem.createDirectory(`${ROOT}/Archive/New`);
    fileSystem.seedFile(
      `${ROOT}/Archive/New/Note.md`,
      archivedDiskDocument('page-archived-2', 'Still archived')
    );

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Old/Note.md',
      toPath: 'Archive/New/Note.md',
    });
    await flush();

    const moved = vault.getPage('page-archived-2')!;
    expect(moved.path).toBe(`${ROOT}/Archive/New/Note.md`);
    expect(moved.parentId).toBe(vault.getFolderByPath(`${ROOT}/Archive/New`)!.id);
    expect(moved.metadata.status).toBe('archived');
    expect(moved.metadata.archivedAt).toBe('2024-01-01T00:00:00.000Z');
    expect(moved.metadata.originalPath).toBe(`${ROOT}/Inbox/Note.md`);
    expect(moved.metadata.originalParentId).toBe('folder-inbox');

    expect(fileSystem.getFileSync(`${ROOT}/Archive/New/Note.md`)).toBe(
      archivedDiskDocument('page-archived-2', 'Still archived')
    );

    const query = new VaultQuery(vault);
    expect(query.getArchivedPages().map((page) => page.id)).toContain(
      'page-archived-2'
    );
  });

  it('active page moved into Archive externally is archived by location — and nothing is written', async () => {
    const activePage = buildPage('Projects/Note.md', 'Active body', 'page-active-2');
    const activeWithParent: Page = {
      ...activePage,
      parentId: 'folder-projects',
    };
    const { vault, fileSystem, watcher } = setup(
      [activeWithParent],
      [makeArchiveFolder(), makeProjectsFolder()]
    );

    fileSystem.seedFile(
      `${ROOT}/Archive/Note.md`,
      '---\nid: page-active-2\nstatus: active\n---\nActive body'
    );

    watcher.emit({
      type: 'moved',
      fromPath: 'Projects/Note.md',
      toPath: 'Archive/Note.md',
    });
    await flush();

    const moved = vault.getPage('page-active-2')!;
    expect(moved.path).toBe(`${ROOT}/Archive/Note.md`);
    expect(moved.metadata.status).toBe('active');
    expect(moved.metadata.archivedAt).toBeNull();
    expect(moved.metadata.originalPath).toBeNull();

    expect(fileSystem.getFileSync(`${ROOT}/Archive/Note.md`)).toBe(
      '---\nid: page-active-2\nstatus: active\n---\nActive body'
    );

    // Location is the archived state: archived without Clutter writing status: archived or provenance.
    expect(vault.isPageEffectivelyArchived(moved)).toBe(true);
    const query = new VaultQuery(vault);
    expect(query.getArchivedPages().map((page) => page.id)).toContain('page-active-2');
  });

  it('archived page moved OUT of Archive externally becomes active and its stale archive metadata is cleared', async () => {
    const archivedPage = buildArchivedPage('Archive/Note.md', 'Body', 'page-archived-out');
    const { vault, fileSystem, watcher } = setup(
      [{ ...archivedPage, parentId: 'folder-archive' }],
      [makeArchiveFolder(), makeProjectsFolder()]
    );

    fileSystem.seedFile(`${ROOT}/Projects/Note.md`, archivedDiskDocument('page-archived-out', 'Body'));

    watcher.emit({ type: 'moved', fromPath: 'Archive/Note.md', toPath: 'Projects/Note.md' });
    await flush();

    const moved = vault.getPage('page-archived-out')!;
    expect(moved.path).toBe(`${ROOT}/Projects/Note.md`);
    expect(vault.isPageEffectivelyArchived(moved)).toBe(false);
    expect(moved.metadata.status).toBe('active');
    expect(moved.metadata.archivedAt).toBeNull();
    expect(moved.metadata.originalPath).toBeNull();
    expect(new VaultQuery(vault).getArchivedPages().map((page) => page.id)).not.toContain('page-archived-out');
  });

  it('stale archive metadata is repaired via changed event without a moved event', async () => {
    const stalePage = buildArchivedPage(
      'Projects/Note.md',
      'Externally restored body',
      'page-stale-1'
    );
    const staleWithParent: Page = {
      ...stalePage,
      parentId: 'folder-projects',
    };
    const { vault, fileSystem, watcher } = setup(
      [staleWithParent],
      [makeProjectsFolder()]
    );

    fileSystem.seedFile(
      `${ROOT}/Projects/Note.md`,
      archivedDiskDocument('page-stale-1', 'Externally restored body')
    );

    watcher.emit({ type: 'changed', path: 'Projects/Note.md' });
    await flush();

    const repaired = vault.getPage('page-stale-1')!;
    expect(repaired.metadata.status).toBe('active');
    expect(repaired.metadata.archivedAt).toBeNull();
    expect(repaired.source.markdown).toBe('Externally restored body');

    const disk = fileSystem.getFileSync(`${ROOT}/Projects/Note.md`)!;
    expect(disk).toMatch(/status:\s*active/);
  });

  it('created event with stale archive metadata outside Archive is repaired', async () => {
    const { vault, fileSystem, watcher } = setup(
      [],
      [makeProjectsFolder()]
    );

    fileSystem.seedFile(
      `${ROOT}/Projects/Imported.md`,
      archivedDiskDocument('page-imported-1', 'Imported while closed')
    );

    watcher.emit({ type: 'created', path: 'Projects/Imported.md', isDirectory: false });
    await flush();

    const page = vault.getPage('page-imported-1')!;
    expect(page.path).toBe(`${ROOT}/Projects/Imported.md`);
    expect(page.metadata.status).toBe('active');
    expect(page.metadata.archivedAt).toBeNull();

    const disk = fileSystem.getFileSync(`${ROOT}/Projects/Imported.md`)!;
    expect(disk).toMatch(/status:\s*active/);
  });
});

// ADR-026's Sync amendment: an archived folder moved out of Archive/
// externally must be unarchived immediately, live — mirroring the page
// coverage above one aggregate over.
function makeArchivedProjectsFolder(): Folder {
  return {
    ...makeProjectsFolder(),
    id: 'folder-archived-projects',
    metadata: {
      ...defaultFolderMetadata,
      status: 'archived',
      archivedAt: '2024-01-01T00:00:00.000Z',
      originalPath: `${ROOT}/Inbox`,
      originalParentId: null,
    },
  };
}

describe('VaultSyncService: external folder archive reconciliation (ADR-026 Sync amendment)', () => {
  it('archived folder moved Archive → Projects clears archive metadata, persists .folder.md, and appears in normal queries', async () => {
    const archivedFolder: Folder = {
      ...makeArchivedProjectsFolder(),
      path: `${ROOT}/Archive/Projects`,
      parentId: 'folder-archive',
    };
    const { vault, fileSystem, watcher } = setup([], [makeArchiveFolder(), archivedFolder]);

    await fileSystem.createDirectory(`${ROOT}/Projects`);

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Projects',
      toPath: 'Projects',
    });
    await flush();

    const restored = vault.getFolder('folder-archived-projects')!;
    expect(restored.path).toBe(`${ROOT}/Projects`);
    expect(restored.parentId).toBeNull();
    expect(restored.metadata.status).toBe('active');
    expect(restored.metadata.archivedAt).toBeNull();
    expect(restored.metadata.originalPath).toBeNull();
    expect(restored.metadata.originalParentId).toBeNull();

    const disk = fileSystem.getFileSync(`${ROOT}/Projects/.folder.md`)!;
    expect(disk).toMatch(/status:\s*active/);
    expect(disk).not.toMatch(/status:\s*archived/);

    const query = new VaultQuery(vault);
    expect(query.getRootFolders().map((folder) => folder.id)).toContain(
      'folder-archived-projects'
    );
  });

  it('archived folder moved out of Archive publishes exactly one consistent notification (no intermediate archived-at-new-path state)', async () => {
    const archivedFolder: Folder = {
      ...makeArchivedProjectsFolder(),
      path: `${ROOT}/Archive/Projects`,
      parentId: 'folder-archive',
    };
    const { vault, fileSystem, watcher } = setup([], [makeArchiveFolder(), archivedFolder]);

    await fileSystem.createDirectory(`${ROOT}/Projects`);

    const observedStates: Array<{ path: string; status: string }> = [];
    vault.subscribe(() => {
      const folder = vault.getFolder('folder-archived-projects')!;
      observedStates.push({ path: folder.path, status: folder.metadata.status });
    });

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Projects',
      toPath: 'Projects',
    });
    await flush();

    expect(observedStates).toHaveLength(1);
    expect(observedStates[0]).toEqual({ path: `${ROOT}/Projects`, status: 'active' });
  });

  it('active folder moved into Archive externally stays active and is not auto-archived', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [makeArchiveFolder(), projects]);

    await fileSystem.createDirectory(`${ROOT}/Archive/Projects`);

    watcher.emit({
      type: 'moved',
      fromPath: 'Projects',
      toPath: 'Archive/Projects',
    });
    await flush();

    const moved = vault.getFolder('folder-projects')!;
    expect(moved.path).toBe(`${ROOT}/Archive/Projects`);
    expect(moved.parentId).toBe('folder-archive');
    expect(moved.metadata.status).toBe('active');
    expect(moved.metadata.archivedAt).toBeNull();

    // No reconciliation write occurred — an active folder moving into
    // Archive/ needs no repair, so nothing is written to its .folder.md.
    expect(fileSystem.getFileSync(`${ROOT}/Archive/Projects/.folder.md`)).toBeUndefined();

    const query = new VaultQuery(vault);
    expect(query.getChildFolders('folder-archive').map((f) => f.id)).toContain(
      'folder-projects'
    );
  });

  it('archived folder moved within Archive leaves metadata untouched', async () => {
    const archivedSubfolder: Folder = {
      ...makeArchiveSubfolder('folder-archived-old', 'Old'),
      metadata: {
        ...defaultFolderMetadata,
        status: 'archived',
        archivedAt: '2024-01-01T00:00:00.000Z',
        originalPath: `${ROOT}/Inbox`,
        originalParentId: null,
      },
    };
    const { vault, fileSystem, watcher } = setup([], [makeArchiveFolder(), archivedSubfolder]);

    await fileSystem.createDirectory(`${ROOT}/Archive/New`);

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Old',
      toPath: 'Archive/New',
    });
    await flush();

    const moved = vault.getFolder('folder-archived-old')!;
    expect(moved.path).toBe(`${ROOT}/Archive/New`);
    expect(moved.metadata.status).toBe('archived');
    expect(moved.metadata.archivedAt).toBe('2024-01-01T00:00:00.000Z');
    expect(moved.metadata.originalPath).toBe(`${ROOT}/Inbox`);
  });

  it('unarchiving a folder never touches descendant folders/pages — only the moved folder\'s own metadata is repaired', async () => {
    const archivedFolder: Folder = {
      ...makeArchivedProjectsFolder(),
      path: `${ROOT}/Archive/Projects`,
      parentId: 'folder-archive',
    };
    const nestedFolder: Folder = {
      id: 'folder-design',
      name: 'Design',
      path: `${ROOT}/Archive/Projects/Design`,
      parentId: 'folder-archived-projects',
      metadata: defaultFolderMetadata,
    };
    const nestedPage = buildPage('Archive/Projects/Design/Notes.md', 'content', 'page-notes');
    const nestedPageInDesign: Page = { ...nestedPage, parentId: 'folder-design' };
    const { vault, fileSystem, watcher } = setup(
      [nestedPageInDesign],
      [makeArchiveFolder(), archivedFolder, nestedFolder]
    );

    await fileSystem.createDirectory(`${ROOT}/Projects`);

    watcher.emit({
      type: 'moved',
      fromPath: 'Archive/Projects',
      toPath: 'Projects',
    });
    await flush();

    expect(vault.getFolder('folder-archived-projects')!.metadata.status).toBe('active');

    // Descendants relocate (path/parentId cascade) but their own metadata
    // — never individually archived by the parent's archival — is
    // byte-for-byte unchanged.
    const design = vault.getFolder('folder-design')!;
    expect(design.path).toBe(`${ROOT}/Projects/Design`);
    expect(design.parentId).toBe('folder-archived-projects');
    expect(design.metadata).toEqual(defaultFolderMetadata);

    const notes = vault.getPage('page-notes')!;
    expect(notes.path).toBe(`${ROOT}/Projects/Design/Notes.md`);
    expect(notes.parentId).toBe('folder-design');
    expect(notes.metadata.status).toBe('active');
  });

  it('normal folder move (no archive repair needed) still publishes exactly one notification with no extra read/write', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);

    await fileSystem.createDirectory(`${ROOT}/Work`);

    let notificationCount = 0;
    vault.subscribe(() => {
      notificationCount += 1;
    });

    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Work' });
    await flush();

    expect(notificationCount).toBe(1);
    expect(vault.getFolder('folder-projects')!.path).toBe(`${ROOT}/Work`);
    expect(fileSystem.getFileSync(`${ROOT}/Work/.folder.md`)).toBeUndefined();
  });
});

describe('VaultSyncService: external .folder.md edit reconciliation', () => {
  it('status hand-edited to archived in place clears the stray status without moving the folder', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);

    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      ['---', 'id: folder-projects', 'status: archived', '---', ''].join('\n')
    );

    watcher.emit({ type: 'changed', path: 'Projects/.folder.md' });
    await flush();

    const reconciled = vault.getFolder('folder-projects')!;
    expect(reconciled.path).toBe(`${ROOT}/Projects`);
    expect(reconciled.metadata.status).toBe('active');
    expect(reconciled.metadata.archivedAt).toBeNull();

    const disk = fileSystem.getFileSync(`${ROOT}/Projects/.folder.md`)!;
    expect(disk).toMatch(/status:\s*active/);
    expect(disk).not.toMatch(/status:\s*archived/);
  });

  it('adopts an unrelated field edit once with no reconciliation write', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);

    await fileSystem.writeFile(
      `${ROOT}/Projects/.folder.md`,
      ['---', 'id: folder-projects', 'status: active', 'icon: 📁', '---', ''].join('\n')
    );

    const path = `${ROOT}/Projects/.folder.md`;
    const inspected = await fileSystem.readFile(path);
    const write = vi.spyOn(fileSystem, 'writeFile');
    let notificationCount = 0;
    vault.subscribe(() => { notificationCount += 1; });

    watcher.emit({ type: 'changed', path: 'Projects/.folder.md' });
    await flush();

    expect(notificationCount).toBe(1);
    expect(vault.getFolder('folder-projects')!.metadata).toMatchObject({ status: 'active', icon: '📁' });
    watcher.emit({ type: 'changed', path: 'Projects/.folder.md' });
    await flush();
    expect(notificationCount).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(await fileSystem.readFile(path)).toBe(inspected);

  });

  it('archived folder edited in place while still inside Archive/ is left untouched (repair is one-directional)', async () => {
    const archivedFolder: Folder = {
      ...makeArchivedProjectsFolder(),
      path: `${ROOT}/Archive/Projects`,
      parentId: 'folder-archive',
    };
    const { vault, fileSystem, watcher } = setup([], [makeArchiveFolder(), archivedFolder]);

    await fileSystem.writeFile(
      `${ROOT}/Archive/Projects/.folder.md`,
      [
        '---',
        'id: folder-archived-projects',
        'status: archived',
        'archivedAt: 2024-01-01T00:00:00.000Z',
        '---',
        '',
      ].join('\n')
    );

    watcher.emit({ type: 'changed', path: 'Archive/Projects/.folder.md' });
    await flush();

    expect(vault.getFolder('folder-archived-projects')!.metadata.status).toBe('archived');
  });

  it('changed event for a .folder.md whose folder is not yet tracked is a no-op', async () => {
    const { vault, watcher } = setup([], []);

    watcher.emit({ type: 'changed', path: 'Unknown/.folder.md' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
  });

  it('changed event for a .folder.md that no longer exists on disk (raced by a delete) does not throw ENOENT', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // .folder.md was already removed (e.g. by a folder-delete cascade)
    // by the time this watcher event is handled — never written/seeded.
    expect(await fileSystem.exists(`${ROOT}/Projects/.folder.md`)).toBe(false);

    watcher.emit({ type: 'changed', path: 'Projects/.folder.md' });
    await flush();

    // dispatch()'s catch-all would have logged the ENOENT here pre-fix —
    // its absence is the actual proof the read never threw.
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(vault.getFolder('folder-projects')).toBeDefined();
    expect(vault.getFolder('folder-projects')!.metadata.status).toBe(
      projects.metadata.status
    );

    consoleErrorSpy.mockRestore();
  });
});

describe('VaultSyncService: Sync reconciliation model', () => {
  // These tests prove the shared reconcilePath() mechanism, not individual
  // event handlers: every assertion is about final Vault/DocumentSession
  // state, never about which internal method ran.

  it('external edit while the note is open (A: changed) — Vault and DocumentSession both converge to the new disk content', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher, documentRegistry } = setup([existing]);
    const session = documentRegistry.open(existing.id, existing.source.markdown);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nNew disk content');
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await flush();

    expect(vault.getPage('note-1')!.source.markdown).toBe('New disk content');
    expect(session.currentRevision.markdown).toBe('New disk content');
    expect(session.isDirty).toBe(false);
  });

  it('external edit while the note is open (B: deleted -> created at the same path) — Vault AND the open DocumentSession both converge; proves the fix, not just the Vault-state half of it', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher, documentRegistry } = setup([existing]);
    const session = documentRegistry.open(existing.id, existing.source.markdown);

    watcher.emit({ type: 'deleted', path: 'Note.md' });
    await flush();

    // Confirms the intermediate state actually happened: this is a genuine
    // delete-then-create save pattern, not a plain in-place edit.
    expect(vault.getPageByPath(`${ROOT}/Note.md`)).toBeUndefined();

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nNew disk content');
    watcher.emit({ type: 'created', path: 'Note.md', isDirectory: false });
    await flush();

    expect(vault.getPage('note-1')).toBeDefined();
    expect(vault.getPage('note-1')!.source.markdown).toBe('New disk content');

    // This is the assertion that failed before this change: Vault was
    // already correct, but nothing ever told the open session.
    expect(session.currentRevision.markdown).toBe('New disk content');
    expect(session.isDirty).toBe(false);
  });

  it('dirty-session protection still holds under the new reconciliation model: an unsaved local edit survives a delete -> create sequence', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher, documentRegistry } = setup([existing]);
    const session = documentRegistry.open(existing.id, existing.source.markdown);
    session.commit(new DocumentTransaction('My unsaved local edit'));
    expect(session.isDirty).toBe(true);

    watcher.emit({ type: 'deleted', path: 'Note.md' });
    await flush();
    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nExternal content');
    watcher.emit({ type: 'created', path: 'Note.md', isDirectory: false });
    await flush();

    expect(vault.getPage('note-1')!.source.markdown).toBe('External content');
    expect(session.currentRevision.markdown).toBe('My unsaved local edit');
    expect(session.isDirty).toBe(true);
  });

  it('relative watcher path resolves through resolvePath() to the correct absolute Vault path', async () => {
    const notesFolder: Folder = {
      id: 'folder-notes',
      name: 'Notes',
      path: `${ROOT}/Notes`,
      parentId: null,
      metadata: defaultFolderMetadata,
    };
    const deepFolder: Folder = {
      id: 'folder-deep',
      name: 'Deep',
      path: `${ROOT}/Notes/Deep`,
      parentId: 'folder-notes',
      metadata: defaultFolderMetadata,
    };
    const nested = buildPage('Notes/Deep/Nested.md', 'Original body', 'note-nested');
    const nestedInDeep: Page = { ...nested, parentId: 'folder-deep' };
    const { vault, fileSystem, watcher } = setup([nestedInDeep], [notesFolder, deepFolder]);

    fileSystem.seedFile(
      `${ROOT}/Notes/Deep/Nested.md`,
      '---\nid: note-nested\n---\nUpdated via relative path'
    );

    // Emitted exactly as the Rust layer sends it: bare, vault-relative, no
    // absolute prefix anywhere in this event.
    watcher.emit({ type: 'changed', path: 'Notes/Deep/Nested.md' });
    await flush();

    const page = vault.getPageByPath(`${ROOT}/Notes/Deep/Nested.md`);
    expect(page).toBeDefined();
    expect(page!.source.markdown).toBe('Updated via relative path');
  });

  it('a directory-level changed event representing a full subtree deletion removes the folder and every descendant', async () => {
    const projects = makeProjectsFolder();
    const design = {
      ...makeArchiveSubfolder('folder-design', 'Design'),
      parentId: 'folder-projects',
      path: `${ROOT}/Projects/Design`,
    };
    const notes = buildPage('Projects/Design/Notes.md', 'content', 'page-notes');
    const notesInDesign: Page = { ...notes, parentId: 'folder-design' };
    const { vault, fileSystem, watcher } = setup([notesInDesign], [projects, design]);

    // Simulate the actual disk state after an external bulk delete, rather
    // than relying on the watcher having reported individual deletions.
    fileSystem.removeRecursively(`${ROOT}/Projects`);

    // Reported as a single directory-level `changed` event — the
    // coalesced/ambiguous shape FSEvents can produce for a bulk delete —
    // not as a `deleted`.
    watcher.emit({ type: 'changed', path: 'Projects' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getFolder('folder-design')).toBeUndefined();
    expect(vault.getPage('page-notes')).toBeUndefined();
  });

  it('a directory-level changed event where the folder still exists but only some descendants were deleted removes just the missing ones', async () => {
    const projects = makeProjectsFolder();
    const keep = buildPage('Projects/Keep.md', 'kept', 'page-keep');
    const gone = buildPage('Projects/Gone.md', 'gone', 'page-gone');
    const keepInProjects: Page = { ...keep, parentId: 'folder-projects' };
    const goneInProjects: Page = { ...gone, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([keepInProjects, goneInProjects], [projects]);

    await fileSystem.createDirectory(`${ROOT}/Projects`);
    fileSystem.seedFile(`${ROOT}/Projects/Keep.md`, '---\nid: page-keep\n---\nkept');
    // Gone.md is deliberately never seeded — it exists in Vault only,
    // matching a file that was externally deleted.

    watcher.emit({ type: 'changed', path: 'Projects' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeDefined();
    expect(vault.getPage('page-keep')).toBeDefined();
    expect(vault.getPage('page-gone')).toBeUndefined();
  });

  it('bulk deletion of multiple folders/pages: Vault becomes empty once the filesystem is empty', async () => {
    const projects = makeProjectsFolder();
    const archive = makeArchiveFolder();
    const projectsNote = buildPage('Projects/Note.md', 'a', 'page-a');
    const archiveNote = buildPage('Archive/Note.md', 'b', 'page-b');
    const projectsNoteInProjects: Page = { ...projectsNote, parentId: 'folder-projects' };
    const archiveNoteInArchive: Page = { ...archiveNote, parentId: 'folder-archive' };
    const { vault, fileSystem, watcher } = setup(
      [projectsNoteInProjects, archiveNoteInArchive],
      [projects, archive]
    );

    fileSystem.removeRecursively(`${ROOT}/Projects`);
    fileSystem.removeRecursively(`${ROOT}/Archive`);

    watcher.emit({ type: 'deleted', path: 'Projects' });
    watcher.emit({ type: 'deleted', path: 'Archive' });
    await flush();

    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);
  });

  it('parent-before-child and child-before-parent deletion events converge to the same final state', async () => {
    const buildScenario = () => {
      const projects = makeProjectsFolder();
      const design = {
        ...makeArchiveSubfolder('folder-design', 'Design'),
        parentId: 'folder-projects',
        path: `${ROOT}/Projects/Design`,
      };
      const notes = buildPage('Projects/Design/Notes.md', 'content', 'page-notes');
      const notesInDesign: Page = { ...notes, parentId: 'folder-design' };
      return setup([notesInDesign], [projects, design]);
    };

    const parentFirst = buildScenario();
    parentFirst.watcher.emit({ type: 'deleted', path: 'Projects' });
    await flush();
    parentFirst.watcher.emit({ type: 'deleted', path: 'Projects/Design/Notes.md' });
    await flush();

    const childFirst = buildScenario();
    childFirst.watcher.emit({ type: 'deleted', path: 'Projects/Design/Notes.md' });
    await flush();
    childFirst.watcher.emit({ type: 'deleted', path: 'Projects' });
    await flush();

    for (const { vault } of [parentFirst, childFirst]) {
      expect(vault.getFolder('folder-projects')).toBeUndefined();
      expect(vault.getFolder('folder-design')).toBeUndefined();
      expect(vault.getPage('page-notes')).toBeUndefined();
    }
  });

  it('duplicate deleted events for the same path are idempotent', async () => {
    const existing = buildPage('Gone.md', 'content', 'gone-1');
    const { vault, watcher } = setup([existing]);

    watcher.emit({ type: 'deleted', path: 'Gone.md' });
    await flush();
    expect(vault.getPage('gone-1')).toBeUndefined();

    watcher.emit({ type: 'deleted', path: 'Gone.md' });
    await flush();

    expect(vault.getPage('gone-1')).toBeUndefined();
    expect(vault.pageCount).toBe(0);
  });

  it('duplicate directory-level changed events after a bulk delete are idempotent', async () => {
    const projects = makeProjectsFolder();
    const notes = buildPage('Projects/Note.md', 'content', 'page-note');
    const notesInProjects: Page = { ...notes, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([notesInProjects], [projects]);

    fileSystem.removeRecursively(`${ROOT}/Projects`);

    watcher.emit({ type: 'changed', path: 'Projects' });
    await flush();
    expect(vault.getFolder('folder-projects')).toBeUndefined();

    watcher.emit({ type: 'changed', path: 'Projects' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getPage('page-note')).toBeUndefined();
    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);
  });

  it('a created event for an already-tracked path reconciles content instead of throwing or duplicating', async () => {
    const existing = buildPage('Note.md', 'Original body', 'note-1');
    const { vault, fileSystem, watcher } = setup([existing]);

    fileSystem.seedFile(`${ROOT}/Note.md`, '---\nid: note-1\n---\nOriginal body');
    watcher.emit({ type: 'created', path: 'Note.md', isDirectory: false });
    await flush();

    expect(vault.pageCount).toBe(1);
    expect(vault.getPage('note-1')!.source.markdown).toBe('Original body');
  });

  it('an empty relative watcher path (the vault root) resolves to the root itself, not a trailing-slash path', async () => {
    const projects = makeProjectsFolder();
    const note = buildPage('Projects/Note.md', 'content', 'page-note');
    const noteInProjects: Page = { ...note, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([noteInProjects], [projects]);

    // The vault root itself still exists on disk (just empty) — the shape
    // a coalesced watcher event for a bulk external delete arrives as:
    // Rust's relative_path() strips the root prefix, leaving ''.
    fileSystem.removeRecursively(`${ROOT}/Projects`);
    await fileSystem.createDirectory(ROOT);

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    // Reaching reconcileDirectorySubtree() at all (rather than silently
    // no-opping as a misclassified file) is what this test proves.
    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getPage('page-note')).toBeUndefined();
  });

  it('deleting everything under the vault (root-level coalesced event) removes every Vault page and folder', async () => {
    const projects = makeProjectsFolder();
    const archive = makeArchiveFolder();
    const design = {
      ...makeArchiveSubfolder('folder-design', 'Design'),
      parentId: 'folder-projects',
      path: `${ROOT}/Projects/Design`,
    };
    const projectsNote = buildPage('Projects/Note.md', 'a', 'page-a');
    const designNote = buildPage('Projects/Design/Nested.md', 'b', 'page-b');
    const archiveNote = buildPage('Archive/Note.md', 'c', 'page-c');
    const projectsNoteInProjects: Page = { ...projectsNote, parentId: 'folder-projects' };
    const designNoteInDesign: Page = { ...designNote, parentId: 'folder-design' };
    const archiveNoteInArchive: Page = { ...archiveNote, parentId: 'folder-archive' };
    const { vault, fileSystem, watcher, documentRegistry } = setup(
      [projectsNoteInProjects, designNoteInDesign, archiveNoteInArchive],
      [projects, archive, design]
    );

    const session = documentRegistry.open('page-a', projectsNote.source.markdown);

    let notificationCount = 0;
    vault.subscribe(() => {
      notificationCount += 1;
    });

    fileSystem.removeRecursively(`${ROOT}/Projects`);
    fileSystem.removeRecursively(`${ROOT}/Archive`);
    await fileSystem.createDirectory(ROOT);

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);

    // The Vault notified (this is the "application state converges" half —
    // Application's own workspace-reconciliation subscriber, covered in
    // Application.test.ts, reacts to exactly this notification; Sync's own
    // contract ends at "Vault matches disk and announces it").
    expect(notificationCount).toBeGreaterThan(0);

    // A page whose backing Vault entry disappeared is untouched by Sync
    // (closing/reassigning open sessions is Application's job, not
    // Sync's) — asserting this here pins that boundary rather than
    // assuming it.
    expect(session.currentRevision.markdown).toBe(projectsNote.source.markdown);
  });

  it('a concrete top-level directory deletion (non-empty relative path) still works exactly as before', async () => {
    const projects = makeProjectsFolder();
    const notes = buildPage('Projects/Note.md', 'content', 'page-note');
    const notesInProjects: Page = { ...notes, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([notesInProjects], [projects]);

    fileSystem.removeRecursively(`${ROOT}/Projects`);

    watcher.emit({ type: 'changed', path: 'Projects' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getPage('page-note')).toBeUndefined();
  });

  it('a root-level coalesced event on an empty vault does not create or track reserved resources — they stay lazy', async () => {
    // No reserved folders (Archive, Inbox, Templates, Daily Notes,
    // .clutter) have ever been materialized — the lazy-ensure default
    // (ReservedResources.ts) both on disk and in Vault.
    const { vault, fileSystem, watcher } = setup([], []);
    await fileSystem.createDirectory(ROOT);

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);
    expect(await fileSystem.exists(`${ROOT}/Archive`)).toBe(false);
    expect(await fileSystem.exists(`${ROOT}/Daily Notes`)).toBe(false);
    expect(await fileSystem.exists(`${ROOT}/.clutter`)).toBe(false);
  });

  it('a root-level coalesced event on a vault with an existing (already-created) reserved folder reconciles it like any other folder, without recreating it if genuinely deleted', async () => {
    const archive = makeArchiveFolder();
    const { vault, fileSystem, watcher } = setup([], [archive]);

    // Archive/ was created at some point (fileSystem has it) and survives
    // this bulk delete untouched.
    await fileSystem.createDirectory(`${ROOT}/Archive`);
    await fileSystem.createDirectory(ROOT);

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vault.getFolder('folder-archive')).toBeDefined();
    expect(vault.folderCount).toBe(1);
  });

  it('deleted: the entire vault root disappearing (not just emptying) removes every tracked folder and page', async () => {
    const projects = makeProjectsFolder();
    const archive = makeArchiveFolder();
    const design = {
      ...makeArchiveSubfolder('folder-design', 'Design'),
      parentId: 'folder-projects',
      path: `${ROOT}/Projects/Design`,
    };
    const projectsNote = buildPage('Projects/Note.md', 'a', 'page-a');
    const designNote = buildPage('Projects/Design/Nested.md', 'b', 'page-b');
    const archiveNote = buildPage('Archive/Note.md', 'c', 'page-c');
    const projectsNoteInProjects: Page = { ...projectsNote, parentId: 'folder-projects' };
    const designNoteInDesign: Page = { ...designNote, parentId: 'folder-design' };
    const archiveNoteInArchive: Page = { ...archiveNote, parentId: 'folder-archive' };
    const { vault, fileSystem, watcher } = setup(
      [projectsNoteInProjects, designNoteInDesign, archiveNoteInArchive],
      [projects, archive, design]
    );

    // Unlike the "coalesced changed, root still exists but empty" tests
    // above, the root itself is never (re)created here — this is the shape
    // Finder's "delete the whole vault folder" produces: the watched
    // directory itself is gone, not merely emptied.
    fileSystem.removeRecursively(ROOT);
    expect(await fileSystem.exists(ROOT)).toBe(false);

    watcher.emit({ type: 'deleted', path: '' });
    await flush();

    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);
  });

  it('changed: a coalesced event on a permanently-gone vault root also removes every tracked folder and page', async () => {
    const projects = makeProjectsFolder();
    const notes = buildPage('Projects/Note.md', 'content', 'page-note');
    const notesInProjects: Page = { ...notes, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([notesInProjects], [projects]);

    fileSystem.removeRecursively(ROOT);
    expect(await fileSystem.exists(ROOT)).toBe(false);

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getPage('page-note')).toBeUndefined();
    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);
  });

  it('a descendant delete queued alongside the root-level delete still converges to an empty vault', async () => {
    const projects = makeProjectsFolder();
    const archive = makeArchiveFolder();
    const projectsNote = buildPage('Projects/Note.md', 'a', 'page-a');
    const archiveNote = buildPage('Archive/Note.md', 'b', 'page-b');
    const projectsNoteInProjects: Page = { ...projectsNote, parentId: 'folder-projects' };
    const archiveNoteInArchive: Page = { ...archiveNote, parentId: 'folder-archive' };
    const { vault, fileSystem, watcher } = setup(
      [projectsNoteInProjects, archiveNoteInArchive],
      [projects, archive]
    );

    fileSystem.removeRecursively(ROOT);
    expect(await fileSystem.exists(ROOT)).toBe(false);

    // A bulk external delete can surface as several events landing close
    // together: a per-descendant event (its own SyncKey, so it runs
    // independently of the root-level one — VaultSyncCoordinator only
    // serializes same-key events) alongside the root-level coalesced
    // event. Neither ordering nor the extra descendant event should stop
    // the Vault from converging to empty.
    watcher.emit({ type: 'deleted', path: 'Projects/Note.md' });
    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vault.folderCount).toBe(0);
    expect(vault.pageCount).toBe(0);
  });
});

// This describe block exercises the structural invariant behind
// reconcileDirectorySubtree()'s existence-tolerance (VaultSyncService.ts):
// after any filesystem event settles, Vault's tracked folders/pages must
// match whatever the filesystem actually holds — never a hand-rolled
// approximation of "what mutation must have happened." Every test below
// asserts against a fresh scan of the fake filesystem, not against
// hard-coded expectations, so a new edge case that breaks convergence fails
// here rather than needing its own bespoke repro next time.
describe('VaultSyncService: filesystem convergence invariant', () => {
  async function scanVaultShape(
    fileSystem: InMemoryVaultFileSystem,
    root: string
  ): Promise<{ folderPaths: string[]; pagePaths: string[] }> {
    const scanner = new VaultScanner(fileSystem);
    const result = await scanner.scan(root);

    return {
      folderPaths: result.directories
        .map((directory) => directory.path)
        .filter((path) => path !== root)
        .sort(),
      pagePaths: result.pages.map((page) => page.path).sort(),
    };
  }

  function vaultShape(vault: Vault): { folderPaths: string[]; pagePaths: string[] } {
    return {
      folderPaths: [...vault.folders()].map((folder) => folder.path).sort(),
      pagePaths: [...vault.pages()].map((page) => page.path).sort(),
    };
  }

  it('invariant: root exists — reconciling the root against an arbitrary disk tree converges Vault to exactly that tree', async () => {
    // Vault starts with content unrelated to what's actually on disk (as if
    // it had drifted, or was never told about several external changes).
    const stalePage = buildPage('Ghost/Old.md', 'stale', 'ghost-page');
    const staleFolder: Folder = {
      id: 'ghost-folder',
      name: 'Ghost',
      path: `${ROOT}/Ghost`,
      parentId: null,
      metadata: defaultFolderMetadata,
    };
    const { vault, fileSystem, watcher } = setup([stalePage], [staleFolder]);

    // The actual, arbitrary current disk state — none of this overlaps
    // with what Vault currently tracks. createDirectory() must run before
    // seedFile() for nested paths: InMemoryVaultFileSystem only discovers a
    // file during a scan if every ancestor directory was itself registered
    // (mirrors readDirectory() needing a real parent to list from).
    await fileSystem.createDirectory(`${ROOT}/Projects/Nested`);
    await fileSystem.createDirectory(`${ROOT}/Empty`);
    fileSystem.seedFile(`${ROOT}/Root.md`, '---\nid: root-page\n---\nRoot content');
    fileSystem.seedFile(
      `${ROOT}/Projects/Note.md`,
      '---\nid: projects-note\n---\nProjects content'
    );
    fileSystem.seedFile(
      `${ROOT}/Projects/Nested/Deep.md`,
      '---\nid: deep-note\n---\nDeep content'
    );

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    const onDisk = await scanVaultShape(fileSystem, ROOT);
    const inVault = vaultShape(vault);

    expect(inVault.folderPaths).toEqual(onDisk.folderPaths);
    expect(inVault.pagePaths).toEqual(onDisk.pagePaths);
    expect(vault.getPage('ghost-page')).toBeUndefined();
    expect(vault.getFolder('ghost-folder')).toBeUndefined();
    expect(vault.getPage('root-page')).toBeDefined();
    expect(vault.getPage('projects-note')).toBeDefined();
    expect(vault.getPage('deep-note')).toBeDefined();
  });

  it('invariant: root deleted — Vault converges to empty, matching an empty disk', async () => {
    const projects = makeProjectsFolder();
    const note = buildPage('Projects/Note.md', 'content', 'page-note');
    const noteInProjects: Page = { ...note, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([noteInProjects], [projects]);

    fileSystem.removeRecursively(ROOT);

    watcher.emit({ type: 'deleted', path: '' });
    await flush();

    expect(vaultShape(vault)).toEqual({ folderPaths: [], pagePaths: [] });
  });

  it('invariant: root deleted then recreated with different contents — Vault converges to the recreated tree, not the old one and not empty', async () => {
    const projects = makeProjectsFolder();
    const note = buildPage('Projects/Note.md', 'content', 'page-note');
    const noteInProjects: Page = { ...note, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([noteInProjects], [projects]);

    // The whole vault folder is deleted...
    fileSystem.removeRecursively(ROOT);
    watcher.emit({ type: 'deleted', path: '' });
    await flush();

    expect(vaultShape(vault)).toEqual({ folderPaths: [], pagePaths: [] });

    // ...and a different folder is dragged back into the same location —
    // same root path, unrelated contents.
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(`${ROOT}/Fresh.md`, '---\nid: fresh-page\n---\nFresh content');
    await fileSystem.createDirectory(`${ROOT}/NewFolder`);

    watcher.emit({ type: 'created', path: '', isDirectory: true });
    await flush();

    const onDisk = await scanVaultShape(fileSystem, ROOT);
    expect(vaultShape(vault)).toEqual(onDisk);
    expect(vault.getPage('page-note')).toBeUndefined();
    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getPage('fresh-page')).toBeDefined();
    expect(vault.getFolderByPath(`${ROOT}/NewFolder`)).toBeDefined();
  });

  it('invariant: multiple files deleted directly at the root level (siblings of root-level folders) — only the deleted ones disappear', async () => {
    const projects = makeProjectsFolder();
    const rootNoteA = buildPage('A.md', 'a', 'root-a');
    const rootNoteB = buildPage('B.md', 'b', 'root-b');
    const rootNoteC = buildPage('C.md', 'c', 'root-c');
    const { vault, fileSystem, watcher } = setup(
      [rootNoteA, rootNoteB, rootNoteC],
      [projects]
    );

    // "Projects" itself must be a real, registered directory on disk (not
    // just a Vault-tracked Folder) for the scan below to rediscover it and
    // leave it alone — mirrors an actual folder that's untouched by this
    // particular external change. A.md/C.md are deliberately never seeded —
    // they exist in Vault only, matching files deleted externally; B.md is
    // seeded to prove it survives.
    await fileSystem.createDirectory(`${ROOT}/Projects`);
    fileSystem.seedFile(`${ROOT}/B.md`, '---\nid: root-b\n---\nb');

    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vault.getPage('root-a')).toBeUndefined();
    expect(vault.getPage('root-c')).toBeUndefined();
    expect(vault.getPage('root-b')).toBeDefined();
    expect(vault.getFolder('folder-projects')).toBeDefined();
  });

  it('created event where the file disappears before reconciliation converges to "not tracked", not a thrown error', async () => {
    const { vault, fileSystem, watcher } = setup();

    fileSystem.seedFile(`${ROOT}/Fleeting.md`, '---\nid: fleeting-page\n---\nHere then gone');

    // The event fires, but the file is deleted again before the handler
    // gets to read it — the same race a created-then-immediately-deleted
    // file produces in practice.
    watcher.emit({ type: 'created', path: 'Fleeting.md', isDirectory: false });
    fileSystem.deleteFile(`${ROOT}/Fleeting.md`);
    await flush();

    expect(vault.getPage('fleeting-page')).toBeUndefined();
    expect(vault.getPageByPath(`${ROOT}/Fleeting.md`)).toBeUndefined();
  });

  it('changed event for a directory whose contents have already moved on by the time it is handled still converges to current disk', async () => {
    const projects = makeProjectsFolder();
    const note = buildPage('Projects/Note.md', 'content', 'page-note');
    const noteInProjects: Page = { ...note, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([noteInProjects], [projects]);

    // The event describes "something changed in Projects/" at the moment
    // it fired, but by the time this handler actually runs, the folder has
    // been deleted entirely and a new one exists in its place.
    // Not awaited: createDirectory()'s own body runs synchronously (only
    // its returned Promise resolves on a later microtask), and the handler
    // itself is scheduled via VaultSyncCoordinator as a `.then()` callback
    // — deferred until this synchronous block finishes. Awaiting here would
    // yield to that already-queued handler before these mutations land,
    // defeating the "changed again before we got to it" scenario.
    watcher.emit({ type: 'changed', path: 'Projects' });
    fileSystem.removeRecursively(`${ROOT}/Projects`);
    fileSystem.seedFile(`${ROOT}/Projects/Later.md`, '---\nid: later-page\n---\nLater content');
    void fileSystem.createDirectory(`${ROOT}/Projects`);
    await flush();

    const onDisk = await scanVaultShape(fileSystem, ROOT);
    expect(vaultShape(vault)).toEqual(onDisk);
    expect(vault.getPage('page-note')).toBeUndefined();
    expect(vault.getPage('later-page')).toBeDefined();
  });

  it('moved event whose destination no longer exists by the time it is handled falls back to reconciling both endpoints instead of committing a stale move', async () => {
    const existing = buildPage('old/Note.md', 'Original body', 'note-1');
    const { vault, watcher } = setup([existing]);

    // The watcher paired a rename, but the destination is gone again by the
    // time handleMoved() actually runs (a further rapid move, or a delete,
    // landed first) — the 'from' path is also already gone, since that's
    // what made this look like a move in the first place.
    watcher.emit({ type: 'moved', fromPath: 'old/Note.md', toPath: 'new/Note.md' });
    await flush();

    // Neither endpoint holds real content: the page must not survive at
    // either the stale source or the stale destination, and Vault must not
    // have committed a move to a path that was never actually real.
    expect(vault.getPage('note-1')).toBeUndefined();
    expect(vault.getPageByPath(`${ROOT}/old/Note.md`)).toBeUndefined();
    expect(vault.getPageByPath(`${ROOT}/new/Note.md`)).toBeUndefined();
  });

  it('moved event for a folder whose destination no longer exists falls back to reconciliation instead of moveFolder()', async () => {
    const projects = makeProjectsFolder();
    const { vault, watcher } = setup([], [projects]);

    // No directory was ever created at 'Work' — the destination the
    // watcher's rename pairing reported isn't actually there.
    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Work' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getFolderByPath(`${ROOT}/Work`)).toBeUndefined();
  });

  it('duplicate/coalesced events for the same converged state are idempotent under the invariant', async () => {
    const projects = makeProjectsFolder();
    const note = buildPage('Projects/Note.md', 'content', 'page-note');
    const noteInProjects: Page = { ...note, parentId: 'folder-projects' };
    const { vault, fileSystem, watcher } = setup([noteInProjects], [projects]);

    fileSystem.removeRecursively(ROOT);

    watcher.emit({ type: 'deleted', path: '' });
    watcher.emit({ type: 'deleted', path: '' });
    watcher.emit({ type: 'changed', path: '' });
    await flush();

    expect(vaultShape(vault)).toEqual({ folderPaths: [], pagePaths: [] });
  });
});

/**
 * The Rust watcher pairs any "path appeared" rename half with any pending
 * "path vanished" half (no correlation cookie on macOS), so an unrelated
 * rename landing within the pairing window — Finder rewriting `.DS_Store`
 * while it moves a note to the Archive is the common one — turns a delete
 * into `moved(deleted -> unrelated)`. Sync must converge on disk truth
 * instead of committing a move to a destination that isn't the same kind
 * of vault entity.
 */
describe('VaultSyncService: mis-paired rename halves converge on disk truth', () => {
  it('a note deleted via Finder, paired with a .DS_Store rewrite, is removed — never moved onto .DS_Store', async () => {
    const note = buildPage('Daily Notes/2026-10-06.md', 'content', 'daily-1');
    const { vault, fileSystem, watcher } = setup([note]);

    fileSystem.seedFile(`${ROOT}/Daily Notes/.DS_Store`, 'binary');

    watcher.emit({
      type: 'moved',
      fromPath: 'Daily Notes/2026-10-06.md',
      toPath: 'Daily Notes/.DS_Store',
    });
    await flush();

    expect(vault.getPage('daily-1')).toBeUndefined();
    expect(vault.getPageByPath(`${ROOT}/Daily Notes/.DS_Store`)).toBeUndefined();
  });

  it('a note whose rename was mis-paired with another tracked note is not moved onto it; both converge to disk', async () => {
    const deleted = buildPage('A.md', 'a', 'page-a');
    const other = buildPage('B.md', 'b', 'page-b');
    const { vault, fileSystem, watcher } = setup([deleted, other]);

    fileSystem.seedFile(`${ROOT}/B.md`, '---\nid: page-b\n---\nb');

    watcher.emit({ type: 'moved', fromPath: 'A.md', toPath: 'B.md' });
    await flush();

    expect(vault.getPage('page-a')).toBeUndefined();
    expect(vault.getPage('page-b')?.path).toBe(`${ROOT}/B.md`);
  });

  it('a folder deleted, paired with a stray file appearing, is removed — never moved onto the file', async () => {
    const projects = makeProjectsFolder();
    const { vault, fileSystem, watcher } = setup([], [projects]);

    fileSystem.seedFile(`${ROOT}/.DS_Store`, 'binary');

    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: '.DS_Store' });
    await flush();

    expect(vault.getFolder('folder-projects')).toBeUndefined();
  });

  it('a resource deleted, paired with an unrelated file, is removed — never moved onto it', async () => {
    const resource = makeResource('res-1', `${ROOT}/hero.png`);
    const { vault, fileSystem, watcher } = setup([], [], [resource]);

    fileSystem.seedFile(`${ROOT}/.DS_Store`, 'binary');

    watcher.emit({ type: 'moved', fromPath: 'hero.png', toPath: '.DS_Store' });
    await flush();

    expect(vault.getResource('res-1')).toBeUndefined();
  });
});


describe('Task Inbox filesystem reconciliation', () => {
  it('loads, updates and removes the internal source without a navigable .clutter folder', async () => {
    const { vault, fileSystem, watcher, service } = setup();
    fileSystem.seedFile(`${ROOT}/.clutter/inbox.md`, '---\nid: inbox-id\n---\n- [ ] Captured');
    watcher.emit({ type: 'created', path: '.clutter/inbox.md', isDirectory: false });
    await flush();
    expect([...vault.tasks()].map((task) => task.text)).toEqual(['Captured']);
    fileSystem.seedFile(`${ROOT}/.clutter/inbox.md`, '---\nid: inbox-id\n---\n- [x] Captured @completed:2026-11-14');
    watcher.emit({ type: 'changed', path: '.clutter' });
    await flush();
    expect([...vault.tasks()][0]?.completed).toBe(true);
    expect([...vault.folders()]).toHaveLength(0);
    await fileSystem.deleteFile(`${ROOT}/.clutter/inbox.md`);
    watcher.emit({ type: 'deleted', path: '.clutter/inbox.md' });
    await flush();
    expect([...vault.tasks()]).toHaveLength(0);
    service.dispose();
  });
});

describe('ADR-083 coalesced page identities', () => {
  it.each(['Projects', 'Archive', ''] as const)('preserves a moved note when only ancestor "%s" is signalled', async path => {
    const original = { ...buildPage('Projects/Note.md', 'Original', 'note-1'), parentId: 'folder-projects' };
    const { vault, fileSystem, watcher, documentRegistry, service } = setup([original], [makeProjectsFolder(), makeArchiveFolder()]);
    await fileSystem.createDirectory(ROOT + '/Projects');
    await fileSystem.createDirectory(ROOT + '/Archive');
    const bytes = '---\nid: note-1\n---\nOriginal';
    fileSystem.seedFile(ROOT + '/Archive/Note.md', bytes);
    const session = documentRegistry.open(original.id, original.source.markdown);
    const missing: string[] = [];
    vault.subscribe(() => { if (!vault.getPage(original.id)) missing.push(original.id); });
    watcher.emit({ type: 'changed', path });
    await service.whenIdle();
    expect(vault.getPage(original.id)?.path).toBe(ROOT + '/Archive/Note.md');
    expect(vault.getPage(original.id)?.parentId).toBe('folder-archive');
    expect(vault.getPageByPath(original.path)).toBeUndefined();
    expect(vault.pageCount).toBe(1);
    expect(documentRegistry.get(original.id)).toBe(session);
    expect(missing).toEqual([]);
    expect(await fileSystem.readFile(ROOT + '/Archive/Note.md')).toBe(bytes);
    service.dispose();
  });

  it('reserves an installed identity before assigning ids to earlier-enumerated copies in a root scan', async () => {
    const original = buildPage('Z Original.md', 'Original', 'note-1');
    const { vault, fileSystem, watcher, service } = setup([original]);
    const bytes = '---\nid: note-1\n---\nOriginal';
    // seedFile does not register directories. A root scan must see a real
    // root, otherwise this exercises root deletion instead of duplicates.
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(ROOT + '/A Copy.md', bytes);
    fileSystem.seedFile(original.path, bytes);
    expect(await fileSystem.exists(ROOT)).toBe(true);
    const entries = await fileSystem.readDirectory(ROOT);
    expect(entries.map(entry => entry.path)).toEqual([ROOT + '/A Copy.md', original.path]);
    watcher.emit({ type: 'changed', path: '' });
    await service.whenIdle();
    expect(vault.getPage(original.id)?.path).toBe(original.path);
    const copy = vault.getPageByPath(ROOT + '/A Copy.md');
    expect(copy).toBeDefined();
    expect(copy?.id).not.toBe(original.id);
    expect(vault.pageCount).toBe(2);
    expect(await fileSystem.readFile(original.path)).toBe(bytes);
    expect(await fileSystem.readFile(ROOT + '/A Copy.md')).toContain('id: ' + copy!.id);
    service.dispose();
  });
});

describe('ADR-083 relocation into a newly discovered parent', () => {
  it.each(['paired', 'deleted', 'created', 'source-scan', 'root-scan', 'known-path'] as const)(
    'keeps page identity and installs actual parent chain on %s trigger', async trigger => {
      const projects = makeProjectsFolder();
      const original = { ...buildPage('Projects/Note.md', 'Original', 'note-1'), parentId: projects.id };
      const { vault, fileSystem, watcher, documentRegistry, service } = setup([original], [projects]);
      await fileSystem.createDirectory(projects.path);
      await fileSystem.createDirectory(ROOT + '/New/Nested');
      const destination = ROOT + '/New/Nested/Note.md';
      const bytes = '---\nid: note-1\n---\nOriginal';
      fileSystem.seedFile(destination, bytes);
      fileSystem.seedFile(ROOT + '/New/.folder.md', '---\nid: new-parent\n---\n');
      const session = documentRegistry.open(original.id, original.source.markdown);
      const missing: string[] = [];
      vault.subscribe(() => { if (!vault.getPage(original.id)) missing.push(original.id); });
      if (trigger === 'paired') watcher.emit({ type: 'moved', fromPath: 'Projects/Note.md', toPath: 'New/Nested/Note.md' });
      if (trigger === 'deleted') watcher.emit({ type: 'deleted', path: 'Projects/Note.md' });
      if (trigger === 'created') watcher.emit({ type: 'created', path: 'New/Nested/Note.md', isDirectory: false });
      if (trigger === 'source-scan') watcher.emit({ type: 'changed', path: 'Projects' });
      if (trigger === 'root-scan') watcher.emit({ type: 'changed', path: '' });
      if (trigger === 'known-path') await service.reconcileKnownPath(destination);
      await service.whenIdle();
      const nested = vault.getFolderByPath(ROOT + '/New/Nested');
      expect(nested?.parentId).toBe('new-parent');
      expect(vault.getFolder('new-parent')?.path).toBe(ROOT + '/New');
      expect(vault.getPage(original.id)?.path).toBe(destination);
      expect(vault.getPage(original.id)?.parentId).toBe(nested?.id);
      expect(vault.getPageByPath(original.path)).toBeUndefined();
      expect(vault.pageCount).toBe(1);
      expect(documentRegistry.get(original.id)).toBe(session);
      expect(missing).toEqual([]);
      expect(await fileSystem.readFile(destination)).toBe(bytes);
      service.dispose();
    }
  );

  it('a paired resource move registers its actual newly discovered parent', async () => {
    const original = makeResource('resource-1', ROOT + '/hero.png');
    const { vault, fileSystem, watcher, service } = setup([], [], [original]);
    await fileSystem.createDirectory(ROOT + '/New/Nested');
    fileSystem.seedFile(ROOT + '/New/Nested/hero.png', 'binary-content');
    watcher.emit({ type: 'moved', fromPath: 'hero.png', toPath: 'New/Nested/hero.png' });
    await service.whenIdle();
    const parent = vault.getFolderByPath(ROOT + '/New/Nested');
    expect(parent).toBeDefined();
    expect(vault.getResource(original.id)?.path).toBe(ROOT + '/New/Nested/hero.png');
    expect(vault.getResource(original.id)?.parentId).toBe(parent?.id);
    expect(vault.getResourceByPath(original.path)).toBeUndefined();
    service.dispose();
  });

  it.each(['known-path', 'paired', 'root-scan'] as const)('installs a copied parent with a fresh persisted id on %s', async trigger => {
    const projects = makeProjectsFolder();
    const original = { ...buildPage('Projects/Note.md', 'Original', 'note-1'), parentId: projects.id };
    const { vault, fileSystem, service, documentRegistry, watcher } = setup([original], [projects]);
    await fileSystem.createDirectory(projects.path);
    await fileSystem.createDirectory(ROOT + '/New');
    const destination = ROOT + '/New/Note.md';
    const marker = '---\nid: folder-projects\n---\n';
    const bytes = '---\nid: note-1\n---\nOriginal';
    fileSystem.seedFile(projects.path + '/.folder.md', marker);
    fileSystem.seedFile(ROOT + '/New/.folder.md', marker);
    fileSystem.seedFile(destination, bytes);
    const session = documentRegistry.open(original.id, original.source.markdown);
    const missing: string[] = [];
    vault.subscribe(() => { if (!vault.getPage(original.id)) missing.push(original.id); });
    if (trigger === 'known-path') await service.reconcileKnownPath(destination);
    if (trigger === 'paired') watcher.emit({ type: 'moved', fromPath: 'Projects/Note.md', toPath: 'New/Note.md' });
    if (trigger === 'root-scan') watcher.emit({ type: 'changed', path: '' });
    await service.whenIdle();
    const parent = vault.getFolderByPath(ROOT + '/New');
    expect(parent).toBeDefined();
    expect(parent?.id).not.toBe(projects.id);
    expect(vault.getFolder(projects.id)?.path).toBe(projects.path);
    expect(vault.getPage(original.id)?.path).toBe(destination);
    expect(vault.getPage(original.id)?.parentId).toBe(parent?.id);
    expect(vault.getPageByPath(original.path)).toBeUndefined();
    expect(documentRegistry.get(original.id)).toBe(session);
    expect(missing).toEqual([]);
    expect(await fileSystem.readFile(destination)).toBe(bytes);
    expect(await fileSystem.readFile(projects.path + '/.folder.md')).toBe(marker);
    expect(await fileSystem.readFile(ROOT + '/New/.folder.md')).toContain('id: ' + parent!.id);
    await service.reconcileKnownPath(destination);
    expect(vault.getFolderByPath(ROOT + '/New')?.id).toBe(parent?.id);
    expect(vault.pageCount).toBe(1);
    service.dispose();
  });

  it.each(['known-path', 'paired', 'root-scan'] as const)('relocates the claimed parent and an independently arriving note on %s', async trigger => {
    const projects = makeProjectsFolder();
    const retained = { ...buildPage('Projects/Keep.md', 'Keep', 'keep'), parentId: projects.id };
    const incoming = buildPage('Incoming.md', 'Incoming', 'incoming');
    const { vault, fileSystem, watcher, documentRegistry, service } = setup([retained, incoming], [projects]);
    await fileSystem.createDirectory(ROOT + '/New');
    const marker = '---\nid: folder-projects\n---\n';
    const keepBytes = '---\nid: keep\n---\nKeep';
    const incomingBytes = '---\nid: incoming\n---\nIncoming';
    fileSystem.seedFile(ROOT + '/New/.folder.md', marker);
    fileSystem.seedFile(ROOT + '/New/Keep.md', keepBytes);
    fileSystem.seedFile(ROOT + '/New/Incoming.md', incomingBytes);
    const keptSession = documentRegistry.open(retained.id, retained.source.markdown);
    const incomingSession = documentRegistry.open(incoming.id, incoming.source.markdown);
    const missing: string[] = [];
    vault.subscribe(() => {
      for (const id of [retained.id, incoming.id]) if (!vault.getPage(id)) missing.push(id);
    });
    if (trigger === 'known-path') await service.reconcileKnownPath(ROOT + '/New/Incoming.md');
    if (trigger === 'paired') watcher.emit({ type: 'moved', fromPath: 'Incoming.md', toPath: 'New/Incoming.md' });
    if (trigger === 'root-scan') watcher.emit({ type: 'changed', path: '' });
    await service.whenIdle();
    expect(vault.getFolder(projects.id)?.path).toBe(ROOT + '/New');
    expect(vault.getPage(retained.id)?.path).toBe(ROOT + '/New/Keep.md');
    expect(vault.getPage(incoming.id)?.path).toBe(ROOT + '/New/Incoming.md');
    expect(vault.getPage(incoming.id)?.parentId).toBe(projects.id);
    expect(vault.getPageByPath(incoming.path)).toBeUndefined();
    expect(vault.pageCount).toBe(2);
    expect(documentRegistry.get(retained.id)).toBe(keptSession);
    expect(documentRegistry.get(incoming.id)).toBe(incomingSession);
    expect(missing).toEqual([]);
    expect(await fileSystem.readFile(ROOT + '/New/.folder.md')).toBe(marker);
    expect(await fileSystem.readFile(ROOT + '/New/Keep.md')).toBe(keepBytes);
    expect(await fileSystem.readFile(ROOT + '/New/Incoming.md')).toBe(incomingBytes);
    service.dispose();
  });

  it.each(['ambiguous', 'unreadable'] as const)('refuses %s parent relocation evidence without removing the original note or repairing bytes', async mode => {
    const projects = makeProjectsFolder();
    const original = { ...buildPage('Projects/Note.md', 'Original', 'note-1'), parentId: projects.id };
    const { vault, fileSystem, service, documentRegistry } = setup([original], [projects]);
    await fileSystem.createDirectory(ROOT + '/New');
    await fileSystem.createDirectory(ROOT + '/Other');
    const destination = ROOT + '/New/Note.md';
    const marker = '---\nid: folder-projects\n---\n';
    const bytes = '---\nid: note-1\n---\nOriginal';
    fileSystem.seedFile(ROOT + '/New/.folder.md', marker);
    fileSystem.seedFile(ROOT + '/Other/.folder.md', marker);
    fileSystem.seedFile(destination, bytes);
    const read = fileSystem.readFile.bind(fileSystem);
    if (mode === 'unreadable') vi.spyOn(fileSystem, 'readFile').mockImplementation(async path => {
      if (path === ROOT + '/Other/.folder.md') throw new Error('Injected unreadable marker');
      return read(path);
    });
    const session = documentRegistry.open(original.id, original.source.markdown);
    await expect(service.reconcileKnownPath(destination)).rejects.toThrow(/Unresolved relocation parent identity|Injected unreadable marker/);
    await expect(service.reconcileKnownPath(ROOT)).rejects.toThrow(/Unresolved relocation parent identity|Injected unreadable marker/);
    expect(vault.getFolder(projects.id)?.path).toBe(projects.path);
    expect(vault.getPage(original.id)?.path).toBe(original.path);
    expect(documentRegistry.get(original.id)).toBe(session);
    expect(vault.getFolderByPath(ROOT + '/New')).toBeUndefined();
    expect(await read(destination)).toBe(bytes);
    expect(await read(ROOT + '/New/.folder.md')).toBe(marker);
    expect(await read(ROOT + '/Other/.folder.md')).toBe(marker);
    service.dispose();
  });

  it('expands the copied parent scope before repair and waits for a descendant writer', async () => {
    const projects = makeProjectsFolder();
    const original = { ...buildPage('Projects/Note.md', 'Original', 'note-1'), parentId: projects.id };
    const { vault, fileSystem, service, admission } = setup([original], [projects]);
    await fileSystem.createDirectory(projects.path);
    await fileSystem.createDirectory(ROOT + '/New');
    const marker = '---\nid: folder-projects\n---\n';
    const bytes = '---\nid: note-1\n---\nOriginal';
    fileSystem.seedFile(projects.path + '/.folder.md', marker);
    fileSystem.seedFile(ROOT + '/New/.folder.md', marker);
    fileSystem.seedFile(ROOT + '/New/Note.md', bytes);

    const lease = await admission.acquireScope([projects.path + '/Sibling.md']);
    let requested!: () => void;
    const expanded = new Promise<void>(resolve => { requested = resolve; });
    const acquire = admission.acquireScope.bind(admission);
    vi.spyOn(admission, 'acquireScope').mockImplementation(paths => {
      const pending = acquire(paths);
      if (paths.some(path => path.toLowerCase() === projects.path.toLowerCase())) requested();
      return pending;
    });
    const operation = service.reconcileKnownPath(ROOT + '/New/Note.md');
    try {
      await Promise.race([expanded, operation.then(() => { throw new Error('Reconciliation completed without expanded admission'); })]);
      expect(vault.getFolderByPath(ROOT + '/New')).toBeUndefined();
      expect(vault.getPage(original.id)?.path).toBe(original.path);
      expect(await fileSystem.readFile(ROOT + '/New/.folder.md')).toBe(marker);
      fileSystem.seedFile(projects.path + '/Sibling.md', '---\nid: sibling\n---\nDurable edit');
    } finally {
      lease.release();
      await operation;
    }
    expect(vault.getPage(original.id)?.path).toBe(ROOT + '/New/Note.md');
    expect(vault.getFolderByPath(ROOT + '/New')?.id).not.toBe(projects.id);
    expect(await fileSystem.readFile(projects.path + '/Sibling.md')).toContain('Durable edit');
    expect(await fileSystem.readFile(projects.path + '/.folder.md')).toBe(marker);
    expect(admission.pendingScopeCount).toBe(0);
    service.dispose();
  });

});


describe('ADR-083 compound coalesced folder relocation', () => {
  it.each(['', 'Projects', 'New', 'paired'] as const)('preserves carried and independently moved descendants when observing "%s"', async observed => {
    const projects = makeProjectsFolder();
    const sub = {
      ...makeArchiveSubfolder('folder-sub', 'Sub'),
      path: ROOT + '/Projects/Sub',
      parentId: projects.id,
      metadata: { ...defaultFolderMetadata },
    };
    const keep = { ...buildPage('Projects/Keep.md', 'Keep', 'keep'), parentId: projects.id };
    const independent = { ...buildPage('Projects/Note.md', 'Independent', 'independent'), parentId: projects.id };
    const nested = { ...buildPage('Projects/Sub/Nested.md', 'Nested', 'nested'), parentId: sub.id };
    const { vault, fileSystem, documentRegistry, service, admission, watcher } = setup([keep, independent, nested], [projects, sub]);
    await fileSystem.createDirectory(ROOT + '/New');
    await fileSystem.createDirectory(ROOT + '/MovedSub');
    const marker = '---\nid: folder-projects\n---\n';
    const subMarker = '---\nid: folder-sub\n---\n';
    const keepBytes = '---\nid: keep\n---\nKeep';
    const independentBytes = '---\nid: independent\n---\nIndependent';
    const nestedBytes = '---\nid: nested\n---\nNested';
    fileSystem.seedFile(ROOT + '/New/.folder.md', marker);
    fileSystem.seedFile(ROOT + '/MovedSub/.folder.md', subMarker);
    fileSystem.seedFile(ROOT + '/New/Keep.md', keepBytes);
    fileSystem.seedFile(ROOT + '/Other.md', independentBytes);
    fileSystem.seedFile(ROOT + '/MovedSub/Nested.md', nestedBytes);
    const notes = [keep, independent, nested];
    const sessions = notes.map(note => documentRegistry.open(note.id, note.source.markdown));
    const missing: string[] = [];
    vault.subscribe(() => {
      for (const note of notes) if (!vault.getPage(note.id)) missing.push(note.id);
      for (const folder of [projects, sub]) if (!vault.getFolder(folder.id)) missing.push(folder.id);
    });
    const write = vi.spyOn(fileSystem, 'writeFile');
    if (observed === 'paired') {
      watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'New' });
      await service.whenIdle();
    } else await service.reconcileKnownPath(observed ? ROOT + '/' + observed : ROOT);
    expect(vault.getFolder(projects.id)?.path).toBe(ROOT + '/New');
    expect(vault.getFolder(sub.id)?.path).toBe(ROOT + '/MovedSub');
    expect(vault.getFolder(sub.id)?.parentId).toBeNull();
    expect(vault.getPage(keep.id)?.path).toBe(ROOT + '/New/Keep.md');
    expect(vault.getPage(keep.id)?.parentId).toBe(projects.id);
    expect(vault.getPage(independent.id)?.path).toBe(ROOT + '/Other.md');
    expect(vault.getPage(independent.id)?.parentId).toBeNull();
    expect(vault.getPage(nested.id)?.path).toBe(ROOT + '/MovedSub/Nested.md');
    expect(vault.getPage(nested.id)?.parentId).toBe(sub.id);
    expect(vault.pageCount).toBe(3);
    expect([...vault.folders()]).toHaveLength(2);
    for (const [i, note] of notes.entries()) {
      expect(documentRegistry.get(note.id)).toBe(sessions[i]);
      expect(vault.getPageByPath(note.path)).toBeUndefined();
    }
    expect(missing).toEqual([]);
    expect(await fileSystem.readFile(ROOT + '/New/.folder.md')).toBe(marker);
    expect(await fileSystem.readFile(ROOT + '/MovedSub/.folder.md')).toBe(subMarker);
    expect(await fileSystem.readFile(ROOT + '/New/Keep.md')).toBe(keepBytes);
    expect(await fileSystem.readFile(ROOT + '/Other.md')).toBe(independentBytes);
    expect(await fileSystem.readFile(ROOT + '/MovedSub/Nested.md')).toBe(nestedBytes);
    await service.reconcileKnownPath(ROOT);
    expect(write).not.toHaveBeenCalled();
    expect(missing).toEqual([]);
    expect(admission.pendingScopeCount).toBe(0);
    service.dispose();
  });
});


describe('ADR-083 relocation discovery work', () => {
  it.each([2, 40] as const)('uses bounded root discovery for %s carried notes', async count => {
    const projects = makeProjectsFolder();
    const notes = Array.from({ length: count }, (_, i) => ({
      ...buildPage('Projects/Note ' + i + '.md', 'Body ' + i, 'note-' + i), parentId: projects.id,
    }));
    const { vault, fileSystem, service, admission, documentRegistry } = setup(notes, [projects]);
    await fileSystem.createDirectory(ROOT + '/New');
    fileSystem.seedFile(ROOT + '/New/.folder.md', '---\nid: folder-projects\n---\n');
    for (const [i, note] of notes.entries()) {
      fileSystem.seedFile(ROOT + '/New/Note ' + i + '.md', '---\nid: ' + note.id + '\n---\nBody ' + i);
    }
    const sessions = notes.map(note => documentRegistry.open(note.id, note.source.markdown));
    const list = vi.spyOn(fileSystem, 'readDirectory');
    const read = vi.spyOn(fileSystem, 'readFile');
    const write = vi.spyOn(fileSystem, 'writeFile');
    const missing: string[] = [];
    vault.subscribe(() => { for (const note of notes) if (!vault.getPage(note.id)) missing.push(note.id); });
    await service.reconcileKnownPath(projects.path);
    // One identity walk, one complete scan, and a small constant number
    // of endpoint/absence listings. Never one Space scan per descendant.
    expect(list.mock.calls.filter(([path]) => path === ROOT).length).toBeLessThanOrEqual(6);
    expect(list.mock.calls.length).toBeLessThanOrEqual(12);
    for (const [i, note] of notes.entries()) {
      const destination = ROOT + '/New/Note ' + i + '.md';
      expect(vault.getPage(note.id)?.path).toBe(destination);
      expect(vault.getPageByPath(destination)?.id).toBe(note.id);
      expect(documentRegistry.get(note.id)).toBe(sessions[i]);
      expect(read.mock.calls.filter(([path]) => path === destination).length).toBeLessThanOrEqual(2);
    }
    expect(vault.getFolder(projects.id)?.path).toBe(ROOT + '/New');
    expect(vault.pageCount).toBe(count);
    expect(missing).toEqual([]);
    expect(write).not.toHaveBeenCalled();
    expect(admission.pendingScopeCount).toBe(0);
    service.dispose();
  });
});

describe('ADR-084 confirmed relocation receipts', () => {
  it.each(['paired', 'source-only', 'destination-first'] as const)('reports a proven %s page relocation after admission and lane release', async origin => {
    const reports: ConfirmedRelocation[][] = [];
    const original = buildPage('Old.md', 'Body', 'note-1');
    const { vault, fileSystem, watcher, service, admission } = setup([original], [], [], facts => {
      expect(admission.covers(ROOT)).toBe(false);
      expect(service.hasPendingOperations()).toBe(false);
      reports.push([...facts]);
    });
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(ROOT + '/New.md', '---\nid: note-1\n---\nBody');
    if (origin === 'paired') watcher.emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
    else if (origin === 'source-only') watcher.emit({ type: 'deleted', path: 'Old.md' });
    else watcher.emit({ type: 'created', path: 'New.md', isDirectory: false });
    await service.whenIdle();
    await flush();
    expect(vault.getPage('note-1')?.path).toBe(ROOT + '/New.md');
    expect(reports).toEqual([[{ kind: 'page', id: 'note-1', oldPath: ROOT + '/Old.md', newPath: ROOT + '/New.md' }]]);
    watcher.emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
    await service.whenIdle();
    await flush();
    expect(reports).toHaveLength(1);
  });

  it('does not report known-path or partial Gate recovery as watcher intent', async () => {
    const report = vi.fn();
    const original = buildPage('Old.md', 'Body', 'note-1');
    const { vault, fileSystem, watcher, service } = setup([original], [], [], report);
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(ROOT + '/New.md', '---\nid: note-1\n---\nBody');
    await service.reconcileKnownRelocation('note-1', ROOT + '/Old.md', ROOT + '/New.md');
    expect(vault.getPage('note-1')?.path).toBe(ROOT + '/New.md');
    watcher.emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
    await service.whenIdle();
    await flush();
    expect(report).not.toHaveBeenCalled();
  });

  it('does not turn duplicate persisted identities into a rewrite receipt', async () => {
    const report = vi.fn();
    const original = buildPage('Old.md', 'Body', 'note-1');
    const { fileSystem, watcher, service } = setup([original], [], [], report);
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(ROOT + '/New.md', '---\nid: note-1\n---\nBody');
    fileSystem.seedFile(ROOT + '/Copy.md', '---\nid: note-1\n---\nBody');
    watcher.emit({ type: 'moved', fromPath: 'Old.md', toPath: 'New.md' });
    await service.whenIdle();
    await flush();
    expect(report).not.toHaveBeenCalled();
  });

  it('does not treat a copy while the old source exists as relocation', async () => {
    const report = vi.fn();
    const original = buildPage('Old.md', 'Body', 'note-1');
    const { fileSystem, watcher, service } = setup([original], [], [], report);
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(ROOT + '/Old.md', '---\nid: note-1\n---\nBody');
    fileSystem.seedFile(ROOT + '/Copy.md', '---\nid: note-1\n---\nBody');
    watcher.emit({ type: 'created', path: 'Copy.md', isDirectory: false });
    await service.whenIdle();
    await flush();
    expect(report).not.toHaveBeenCalled();
  });

  it('reports a compound folder and independently relocated descendant at their actual final paths', async () => {
    const reports: ConfirmedRelocation[][] = [];
    const folder = makeProjectsFolder();
    const carried = { ...buildPage('Projects/Carried.md', 'Body', 'carried'), parentId: folder.id };
    const divergent = { ...buildPage('Projects/Divergent.md', 'Body', 'divergent'), parentId: folder.id };
    const { vault, fileSystem, watcher, service } = setup([carried, divergent], [folder], [], facts => reports.push([...facts]));
    await fileSystem.createDirectory(ROOT + '/Renamed');
    fileSystem.seedFile(ROOT + '/Renamed/.folder.md', '---\nid: folder-projects\n---\n');
    fileSystem.seedFile(ROOT + '/Renamed/Carried.md', '---\nid: carried\n---\nBody');
    fileSystem.seedFile(ROOT + '/Elsewhere.md', '---\nid: divergent\n---\nBody');
    watcher.emit({ type: 'changed', path: '' });
    await service.whenIdle();
    await flush();
    expect(vault.getPage('divergent')?.path).toBe(ROOT + '/Elsewhere.md');
    expect(reports.flat()).toEqual(expect.arrayContaining([
      { kind: 'folder', id: folder.id, oldPath: ROOT + '/Projects', newPath: ROOT + '/Renamed' },
      { kind: 'page', id: 'carried', oldPath: ROOT + '/Projects/Carried.md', newPath: ROOT + '/Renamed/Carried.md' },
      { kind: 'page', id: 'divergent', oldPath: ROOT + '/Projects/Divergent.md', newPath: ROOT + '/Elsewhere.md' },
    ]));
    expect(reports.flat()).toHaveLength(3);
  });

  it('does not report a known-path destination-first handoff as watcher intent', async () => {
    const report = vi.fn();
    const original = buildPage('Old.md', 'Body', 'note-1');
    const { vault, fileSystem, service } = setup([original], [], [], report);
    await fileSystem.createDirectory(ROOT);
    fileSystem.seedFile(ROOT + '/New.md', '---\nid: note-1\n---\nBody');
    await service.reconcileKnownPath(ROOT + '/New.md');
    await service.whenIdle();
    await flush();
    expect(vault.getPage('note-1')?.path).toBe(ROOT + '/New.md');
    expect(report).not.toHaveBeenCalled();
  });

  it.each(['missing-id', 'reoccupied', 'case-only', 'unreadable', 'archive'] as const)(
    'refuses receipt for %s evidence without inventing a rewrite', async reason => {
      const report = vi.fn();
      const original = buildPage('Old.md', 'Body', 'note-1');
      const { fileSystem, watcher, service } = setup([original], [makeArchiveFolder()], [], report);
      await fileSystem.createDirectory(ROOT + '/Archive');
      const target = reason === 'case-only' ? 'old.md' : reason === 'archive' ? 'Archive/New.md' : 'New.md';
      fileSystem.seedFile(ROOT + '/' + target, reason === 'missing-id' ? 'Body' : '---\nid: note-1\n---\nBody');
      if (reason === 'reoccupied') fileSystem.seedFile(ROOT + '/Old.md', '---\nid: other\n---\nOther');
      if (reason === 'unreadable') {
        fileSystem.seedFile(ROOT + '/Unrelated.md', '---\nid: unknown\n---\nOther');
        const read = fileSystem.readFile.bind(fileSystem);
        vi.spyOn(fileSystem, 'readFile').mockImplementation(async path => {
          if (path === ROOT + '/Unrelated.md') throw new Error('Unreadable identity');
          return read(path);
        });
      }
      watcher.emit({ type: 'moved', fromPath: 'Old.md', toPath: target });
      await service.whenIdle();
      await flush();
      expect(report).not.toHaveBeenCalled();
    }
  );

  it('does not issue a folder receipt from markerless relative-layout evidence alone', async () => {
    const reports: ConfirmedRelocation[][] = [];
    const folder = makeProjectsFolder();
    const child = { ...buildPage('Projects/Child.md', 'Body', 'child'), parentId: folder.id };
    const { fileSystem, watcher, service } = setup([child], [folder], [], facts => reports.push([...facts]));
    await fileSystem.createDirectory(ROOT + '/Renamed');
    fileSystem.seedFile(ROOT + '/Renamed/Child.md', '---\nid: child\n---\nBody');
    watcher.emit({ type: 'moved', fromPath: 'Projects', toPath: 'Renamed' });
    await service.whenIdle();
    await flush();
    expect(reports.flat().some(fact => fact.kind === 'folder')).toBe(false);
  });

  it('shares one actual listing and identity observation for source-only discovery and receipt proof', async () => {
    const original = buildPage('Old.md', 'Body', 'note-1');
    const unrelated = makeProjectsFolder();
    const notes = Array.from({ length: 200 }, (_, i) => ({
      ...buildPage('Projects/Note ' + i + '.md', 'Body', 'unrelated-' + i), parentId: unrelated.id,
    }));
    const report = vi.fn();
    const { fileSystem, watcher, service } = setup([original, ...notes], [unrelated], [], report);
    await fileSystem.createDirectory(ROOT + '/Projects');
    fileSystem.seedFile(ROOT + '/Projects/.folder.md', '---\nid: folder-projects\n---\n');
    fileSystem.seedFile(ROOT + '/New.md', '---\nid: note-1\n---\nBody');
    for (const note of notes) fileSystem.seedFile(note.path, '---\nid: ' + note.id + '\n---\nBody');
    const list = vi.spyOn(fileSystem, 'readDirectory');
    const read = vi.spyOn(fileSystem, 'readFile');
    watcher.emit({ type: 'deleted', path: 'Old.md' });
    await service.whenIdle();
    await flush();
    expect(report).toHaveBeenCalledOnce();
    expect(list.mock.calls.filter(([path]) => path === unrelated.path)).toHaveLength(1);
    for (const note of notes) expect(read.mock.calls.filter(([path]) => path === note.path)).toHaveLength(1);
  });

});
