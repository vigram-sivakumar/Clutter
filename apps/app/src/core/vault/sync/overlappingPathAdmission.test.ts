import { describe, expect, it, vi } from 'vitest';
import { PagePersistenceCoordinator, type PersistenceOperation, type ReferenceMutationGuard } from '../persistence/PagePersistenceCoordinator';
import { MoveService } from '../persistence/MoveService';
import { Vault } from '../models/Vault';
import { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../ingest/FrontmatterParser';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { PageBuilder } from '../ingest/PageBuilder';
import { InMemoryVaultFileSystem } from '../testing/InMemoryVaultFileSystem';
import { InMemoryAtomicVaultWriter } from '../testing/InMemoryAtomicVaultWriter';
import { AtomicWriteFileSystem } from '../atomic-write/AtomicWriteFileSystem';
import { AtomicNotCommittedError } from '../atomic-write/atomicWriteErrors';
import { InFlightPaths } from '../providers/InFlightPaths';
import { VaultSyncService } from './VaultSyncService';
import { FakeVaultFileSystemWatcher } from '../testing/FakeVaultFileSystemWatcher';
import { FakeIdGenerator } from '../testing/FakeIdGenerator';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import type { Folder } from '../models/Folder';
import type { Page } from '../models/Page';
import type { AssetMovePolicy } from '../persistence/AssetMovePolicy';

const ROOT = '/vault';
const SOURCE = ROOT + '/Projects';
const DESTINATION = ROOT + '/Renamed';
const NOTE = SOURCE + '/A.md';
const SIBLING = ROOT + '/Other.md';
const archivePath = ROOT + '/Archive';
const metadata: Folder['metadata'] = {
  defaultTemplateId: null, icon: null, favorite: false, description: '',
  cover: null, coverHidden: false, coverLayout: 'side',
  coverPositionAbove: 50, coverPositionSide: 50,
  status: 'active', archivedAt: null, originalPath: null, originalParentId: null,
};
const folder = (id: string, path: string, parentId: string | null = null): Folder =>
  ({ id, name: path.slice(path.lastIndexOf('/') + 1), path, parentId, metadata });
const page = (id: string, path: string, parentId: string | null): Page =>
  new PageBuilder(ROOT).build({
    parentId,
    page: {
      path, directoryPath: path.slice(0, path.lastIndexOf('/')),
      frontmatter: { id }, frontmatterAnalysis: { aliases: [] }, content: 'Original',
      analysis: { headings: [], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    },
  });
const document = (id: string, body: string) => `---\nid: ${id}\n---\n${body}`;
function latch() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}
async function setup() {
  const pages = [page('a', NOTE, 'projects'), page('other', SIBLING, null)];
  const folders = [folder('projects', SOURCE), folder('archive', archivePath)];
  const vault = new Vault(ROOT, pages, folders, [], [], [], new KnowledgeGraph([]), new VaultProjectionBuilder());
  const fileSystem = new InMemoryVaultFileSystem();
  const serializer = new FrontmatterSerializer();
  for (const entry of folders) {
    await fileSystem.createDirectory(entry.path);
    fileSystem.seedFile(entry.path + '/.folder.md', serializer.serializeFolderDocument(entry));
  }
  for (const entry of pages) fileSystem.seedFile(entry.path, serializer.serializeDocument(entry, entry.source.markdown));
  const inFlight = new InFlightPaths();
  const gate = new PagePersistenceCoordinator(fileSystem, vault, serializer, new FrontmatterParser(),
    new PageRebuilder(), new MoveService(vault, fileSystem), undefined, inFlight);
  const watcher = new FakeVaultFileSystemWatcher();
  const registry = new DocumentRegistry();
  const sync = new VaultSyncService(vault, fileSystem, watcher, registry, serializer, new FakeIdGenerator(), undefined, inFlight);
  gate.setPartialRelocationReconciler((id, from, to, scope) => sync.reconcileKnownRelocation(id, from, to, scope));
  return { vault, fileSystem, inFlight, gate, sync, watcher, registry };
}
const rename: PersistenceOperation = { kind: 'move-folder', destinationFolderId: null, name: 'Renamed' };

describe('ADR-083 live Gate/Sync scope admission', () => {
  it.each([
    ['move', rename, DESTINATION],
    ['archive', { kind: 'archive-folder' } as const, archivePath + '/Projects'],
    ['delete', { kind: 'delete-folder' } as const, null],
  ] as const)('waits for a descendant save before ancestor %s', async (_label, operation, finalFolder) => {
    const { vault, fileSystem, inFlight, gate, sync } = await setup();
    const started = latch(), resume = latch();
    const write = fileSystem.writeFile.bind(fileSystem);
    const writeSpy = vi.spyOn(fileSystem, 'writeFile').mockImplementation(async (path, content) => {
      if (path === NOTE) { started.release(); await resume.promise; }
      await write(path, content);
    });
    const move = vi.spyOn(fileSystem, 'moveFile');
    const trash = vi.spyOn(fileSystem, 'trashFile');
    const save = gate.enqueue('a', { kind: 'save', content: 'Latest body' });
    await started.promise;
    const structural = gate.enqueue('projects', operation);
    // Independent sibling must finish while the descendant write is held.
    await gate.enqueue('other', { kind: 'save', content: 'Unrelated' });
    expect(move).not.toHaveBeenCalled();
    expect(trash).not.toHaveBeenCalled();
    expect(vault.getFolder('projects')?.path).toBe(SOURCE);
    resume.release();
    await Promise.all([save, structural]);
    if (finalFolder === null) {
      expect(vault.getPage('a')).toBeUndefined();
      expect(fileSystem.hasFileSync(NOTE)).toBe(false);
    } else {
      const finalPath = finalFolder + '/A.md';
      expect(vault.getPage('a')?.path).toBe(finalPath);
      expect(vault.getPageByPath(finalPath)?.id).toBe('a');
      expect(await fileSystem.readFile(finalPath)).toContain('Latest body');
      expect(fileSystem.hasFileSync(NOTE)).toBe(false);
    }
    expect(writeSpy.mock.calls.some(([path, content]) => path === NOTE && content.includes('Latest body'))).toBe(true);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it.each([
    ['move', rename, DESTINATION],
    ['archive', { kind: 'archive-folder' } as const, archivePath + '/Projects'],
    ['delete', { kind: 'delete-folder' } as const, null],
  ] as const)('re-resolves a descendant save after ancestor %s', async (_label, operation, finalFolder) => {
    const { vault, fileSystem, inFlight, gate, sync } = await setup();
    const started = latch(), resume = latch();
    const move = fileSystem.moveFile.bind(fileSystem);
    const trash = fileSystem.trashFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'moveFile').mockImplementation(async (from, to, options) => {
      if (from === SOURCE) { started.release(); await resume.promise; }
      await move(from, to, options);
    });
    vi.spyOn(fileSystem, 'trashFile').mockImplementation(async path => {
      if (path === SOURCE) { started.release(); await resume.promise; }
      await trash(path);
    });
    const writes = vi.spyOn(fileSystem, 'writeFile');
    const structural = gate.enqueue('projects', operation);
    await started.promise;
    const saving = gate.enqueue('a', { kind: 'save', content: 'Queued body' });
    await gate.enqueue('other', { kind: 'save', content: 'Unrelated' });
    expect(writes.mock.calls.some(([path]) => path === NOTE)).toBe(false);
    resume.release();
    const [, result] = await Promise.all([structural, saving]);
    if (finalFolder === null) {
      expect(result.status).toBe('abandoned');
      expect(vault.getPage('a')).toBeUndefined();
    } else {
      expect(result.status).toBe('saved');
      expect(vault.getPage('a')?.path).toBe(finalFolder + '/A.md');
      expect(await fileSystem.readFile(finalFolder + '/A.md')).toContain('Queued body');
    }
    expect(fileSystem.hasFileSync(NOTE)).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it('resolves the create and move destinations again after the parent folder moves', async () => {
    const { vault, fileSystem, inFlight, gate, sync } = await setup();
    const started = latch(), resume = latch();
    const move = fileSystem.moveFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'moveFile').mockImplementation(async (from, to, options) => {
      if (from === SOURCE) { started.release(); await resume.promise; }
      await move(from, to, options);
    });
    const structural = gate.enqueue('projects', rename);
    await started.promise;
    const create = gate.enqueue('b', { kind: 'create', parentId: 'projects', path: SOURCE + '/B.md', content: document('b', 'New') });
    const into = gate.enqueue('other', { kind: 'move', destinationFolderId: 'projects' });
    // Let both requests reach the conflicting destination scope.
    await vi.waitFor(() => expect(inFlight.pendingScopeCount).toBe(3));
    resume.release();
    await Promise.all([structural, create, into]);
    expect(vault.getPage('b')?.path).toBe(DESTINATION + '/B.md');
    expect(vault.getPage('other')?.path).toBe(DESTINATION + '/Other.md');
    expect(await fileSystem.exists(SOURCE)).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it('waits to scan an ancestor through known-path reconciliation until the Gate has installed a descendant save', async () => {
    const { vault, fileSystem, inFlight, gate, sync } = await setup();
    const started = latch(), resume = latch();
    const write = fileSystem.writeFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'writeFile').mockImplementation(async (path, content) => {
      if (path === NOTE) { started.release(); await resume.promise; }
      await write(path, content);
    });
    const listing = vi.spyOn(fileSystem, 'readDirectory');
    const save = gate.enqueue('a', { kind: 'save', content: 'Gate body' });
    await started.promise;
    const scan = sync.reconcileKnownPath(SOURCE);
    await vi.waitFor(() => expect(inFlight.pendingScopeCount).toBe(2));
    expect(listing.mock.calls.some(([path]) => path === SOURCE)).toBe(false);
    resume.release();
    await Promise.all([save, scan]);
    expect(vault.getPage('a')?.source.markdown).toBe('Gate body');
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it('waits for a Sync read/install before saving the same page and transforms the reconciled body', async () => {
    const { vault, fileSystem, inFlight, gate, sync } = await setup();
    fileSystem.seedFile(NOTE, document('a', 'External body'));
    const started = latch(), resume = latch();
    const read = fileSystem.readFile.bind(fileSystem);
    let first = true;
    vi.spyOn(fileSystem, 'readFile').mockImplementation(async path => {
      if (path === NOTE && first) { first = false; started.release(); await resume.promise; }
      return read(path);
    });
    const write = vi.spyOn(fileSystem, 'writeFile');
    const reconcile = sync.reconcileKnownPath(NOTE);
    await started.promise;
    const save = gate.enqueue('a', { kind: 'save', content: '', transform: body => body + ' + local' });
    await vi.waitFor(() => expect(inFlight.pendingScopeCount).toBe(2));
    expect(write).not.toHaveBeenCalled();
    resume.release();
    await Promise.all([reconcile, save]);
    expect(vault.getPage('a')?.source.markdown).toBe('External body + local');
    expect(await read(NOTE)).toContain('External body + local');
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it('releases an asset folder physical tail before committing a reference to its own marker', async () => {
    const assets = folder('assets', ROOT + '/Assets');
    const sub = folder('sub', ROOT + '/Assets/Sub', assets.id);
    const resource = { id: 'logo', kind: 'image' as const, name: 'logo.png', path: sub.path + '/logo.png', parentId: sub.id };
    const vault = new Vault(ROOT, [], [assets, sub], [], [], [], new KnowledgeGraph([]), new VaultProjectionBuilder(), new Map(), [resource]);
    const disk = new InMemoryVaultFileSystem();
    await disk.createDirectory(sub.path);
    disk.seedFile(resource.path, 'bytes');
    const serializer = new FrontmatterSerializer();
    const inFlight = new InFlightPaths();
    let gate!: PagePersistenceCoordinator;
    const policy: AssetMovePolicy = {
      allowOutsideAssets: () => true,
      prepareReferenceUpdates: async steps => ({
        referenceCount: 1,
        commit: async assertCurrent => {
          assertCurrent?.();
          // This is a real nested same-identity durable mutation, not a
          // simulated completion. Holding the physical tail deadlocks it.
          const result = await gate.enqueue(sub.id, { kind: 'update-folder-metadata', metadata: { description: 'Reference updated' } });
          expect(result.status).toBe('folder-metadata-updated');
          assertCurrent?.();
          return { moves: steps.map(step => ({ from: step.resource.path, to: step.newPath })), updated: 1, failed: [], complete: true };
        },
      }),
    };
    gate = new PagePersistenceCoordinator(disk, vault, serializer, new FrontmatterParser(),
      new PageRebuilder(), new MoveService(vault, disk, policy), undefined, inFlight);
    const result = await gate.enqueue(sub.id, { kind: 'move-folder', destinationFolderId: null });
    expect(result.status).toBe('folder-renamed');
    if (result.status === 'folder-renamed') expect(result.referenceUpdate?.complete).toBe(true);
    expect(vault.getFolder(sub.id)?.metadata.description).toBe('Reference updated');
    expect(vault.getResource(resource.id)?.path).toBe(ROOT + '/Sub/logo.png');
    await gate.whenIdle();
    expect(gate.hasPendingOperations()).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
  });
});

describe('ADR-083 recovery and observed disk identity', () => {
  it('an internal save followed by a coalesced external change cannot swallow the external bytes', async () => {
    const { vault, fileSystem, gate, sync, watcher } = await setup();
    let changes = 0;
    const unsubscribe = vault.subscribe(() => { changes++; });
    await gate.enqueue('a', { kind: 'save', content: 'Our save' });
    expect(changes).toBe(1);
    watcher.emit({ type: 'changed', path: 'Projects/A.md' });
    await sync.whenIdle();
    expect(changes).toBe(1);
    // No echo is owed for the next save. A real external change at the
    // same path must not be consumed by an old path-only counter.
    await gate.enqueue('a', { kind: 'save', content: 'Second save' });
    fileSystem.seedFile(NOTE, document('a', 'External edit after missing echo'));
    watcher.emit({ type: 'changed', path: 'Projects/A.md' });
    await sync.whenIdle();
    expect(vault.getPage('a')?.source.markdown).toBe('External edit after missing echo');
    expect(changes).toBe(3);
    unsubscribe();
    sync.dispose();
  });

  it('a delayed move echo reconciles the reoccupied old path, preserving both identities', async () => {
    const { vault, fileSystem, gate, sync, watcher } = await setup();
    await gate.enqueue('a', { kind: 'rename', title: 'Renamed note' });
    const destination = SOURCE + '/Renamed note.md';
    fileSystem.seedFile(NOTE, document('replacement', 'New note at old path'));
    watcher.emit({ type: 'moved', fromPath: 'Projects/A.md', toPath: 'Projects/Renamed note.md' });
    await sync.whenIdle();
    expect(vault.getPage('a')?.path).toBe(destination);
    expect(vault.getPage('replacement')?.path).toBe(NOTE);
    expect(vault.getPageByPath(NOTE)?.source.markdown).toBe('New note at old path');
    expect(vault.getPageByPath(destination)?.id).toBe('a');
    sync.dispose();
  });

  it.each(['page', 'folder'] as const)('reconciles an acknowledged partial %s archive without a watcher echo', async kind => {
    const { vault, fileSystem, gate, sync, registry, inFlight } = await setup();
    const session = registry.open('a', 'Original');
    const destination = kind === 'page' ? archivePath + '/A.md' : archivePath + '/Projects';
    const writePath = kind === 'page' ? destination : destination + '/.folder.md';
    const write = fileSystem.writeFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'writeFile').mockImplementation(async (path, content) => {
      if (path === writePath) throw new Error('Metadata write refused');
      return write(path, content);
    });
    const archive = gate.enqueue(kind === 'page' ? 'a' : 'projects',
      kind === 'page' ? { kind: 'archive' } : { kind: 'archive-folder' });
    await expect(archive).rejects.toThrow('Metadata write refused');
    const finalPagePath = kind === 'page' ? destination : destination + '/A.md';
    expect(vault.getPage('a')?.path).toBe(finalPagePath);
    expect(vault.getPageByPath(NOTE)).toBeUndefined();
    expect(vault.getPageByPath(finalPagePath)?.id).toBe('a');
    expect(fileSystem.hasFileSync(NOTE)).toBe(false);
    expect(await fileSystem.readFile(finalPagePath)).toContain('Original');
    expect(registry.get('a')).toBe(session);
    expect(vault.isPageEffectivelyArchived(vault.getPage('a')!)).toBe(true);
    // Location alone is not evidence that the requested archive metadata
    // was saved. No invented provenance on an acknowledged partial move.
    const archivedEntity = kind === 'page' ? vault.getPage('a')! : vault.getFolder('projects')!;
    expect(archivedEntity.metadata.originalPath).toBeNull();
    expect(archivedEntity.metadata.archivedAt).toBeNull();
    const onDisk = new FrontmatterParser().parse(await fileSystem.readFile(writePath)).frontmatter;
    expect(onDisk.originalPath ?? null).toBeNull();
    expect(onDisk.archivedAt ?? null).toBeNull();
    if (kind === 'folder') expect(vault.getFolder('projects')?.path).toBe(destination);
    expect(inFlight.pendingScopeCount).toBe(0);
    expect(gate.hasPendingOperations()).toBe(false);
    sync.dispose();
  });

  it('a refused physical move does not schedule partial-relocation recovery', async () => {
    const { vault, fileSystem, gate, sync, inFlight } = await setup();
    const reconcile = vi.spyOn(sync, 'reconcileKnownRelocation');
    vi.spyOn(fileSystem, 'moveFile').mockRejectedValueOnce(new Error('Move refused'));
    await expect(gate.enqueue('projects', rename)).rejects.toThrow('Move refused');
    expect(reconcile).not.toHaveBeenCalled();
    expect(vault.getPage('a')?.path).toBe(NOTE);
    expect(fileSystem.hasFileSync(NOTE)).toBe(true);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it('disposal stops a queued Sync operation before it starts after admission', async () => {
    const { vault, fileSystem, sync, inFlight, watcher } = await setup();
    const release = await inFlight.acquire([NOTE]);
    const read = vi.spyOn(fileSystem, 'readFile');
    fileSystem.seedFile(NOTE, document('a', 'External'));
    watcher.emit({ type: 'changed', path: 'Projects/A.md' });
    await vi.waitFor(() => expect(inFlight.pendingScopeCount).toBe(2));
    expect(sync.hasPendingOperations()).toBe(true);
    sync.dispose();
    release();
    await sync.whenIdle();
    expect(read).not.toHaveBeenCalled();
    expect(vault.getPage('a')?.source.markdown).toBe('Original');
    expect(sync.hasPendingOperations()).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
  });
});

describe('ADR-083 partial recovery and competing descendants', () => {
  it('reconciles the physical folder location before releasing a waiting descendant save', async () => {
    const { vault, fileSystem, gate, inFlight, sync } = await setup();
    const entered = latch(), finish = latch();
    const destination = archivePath + '/Projects';
    const write = fileSystem.writeFile.bind(fileSystem);
    vi.spyOn(fileSystem, 'writeFile').mockImplementation(async (path, content) => {
      if (path === destination + '/.folder.md') {
        entered.release();
        await finish.promise;
        throw new Error('Marker refused after move');
      }
      return write(path, content);
    });
    const archive = gate.enqueue('projects', { kind: 'archive-folder' });
    const failure = expect(archive).rejects.toThrow('Marker refused after move');
    await entered.promise;
    const save = gate.enqueue('a', { kind: 'save', content: 'New body after partial move' });
    await vi.waitFor(() => expect(inFlight.pendingScopeCount).toBe(2));
    finish.release();
    await failure;
    expect((await save).status).toBe('saved');
    expect(vault.getPage('a')?.path).toBe(destination + '/A.md');
    expect(await fileSystem.readFile(destination + '/A.md')).toContain('New body after partial move');
    expect(fileSystem.hasFileSync(NOTE)).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });
});

describe('ADR-083 unacknowledged physical relocation', () => {
  it.each(['page', 'folder'] as const)('reconciles a uniquely identified %s moved before IPC failed, without replay', async kind => {
    const { vault, fileSystem, gate, sync, registry, inFlight } = await setup();
    const session = registry.open('a', 'Original');
    const realMove = fileSystem.moveFile.bind(fileSystem);
    const move = vi.spyOn(fileSystem, 'moveFile').mockImplementationOnce(async (from, to, options) => {
      await realMove(from, to, options);
      throw new Error('Native acknowledgement lost');
    });
    const operation = kind === 'page'
      ? gate.enqueue('a', { kind: 'rename', title: 'Renamed note' })
      : gate.enqueue('projects', rename);
    await expect(operation).rejects.toThrow('Native acknowledgement lost');
    const final = kind === 'page' ? SOURCE + '/Renamed note.md' : DESTINATION + '/A.md';
    expect(move).toHaveBeenCalledOnce();
    expect(vault.getPage('a')?.path).toBe(final);
    expect(vault.getPageByPath(NOTE)).toBeUndefined();
    expect(vault.getPageByPath(final)?.id).toBe('a');
    expect(registry.get('a')).toBe(session);
    expect(await fileSystem.readFile(final)).toContain('Original');
    expect(await fileSystem.exists(NOTE)).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it('does not mistake an unrelated destination occupant for an unacknowledged page move', async () => {
    const { vault, fileSystem, gate, sync } = await setup();
    const destination = SOURCE + '/Renamed note.md';
    const reconcile = vi.spyOn(sync, 'reconcileKnownRelocation');
    vi.spyOn(fileSystem, 'moveFile').mockImplementationOnce(async () => {
      await fileSystem.deleteFile(NOTE);
      fileSystem.seedFile(destination, document('other-identity', 'Unrelated'));
      throw new Error('Native acknowledgement lost');
    });
    await expect(gate.enqueue('a', { kind: 'rename', title: 'Renamed note' })).rejects.toThrow('Native acknowledgement lost');
    expect(reconcile).not.toHaveBeenCalled();
    expect(vault.getPage('a')?.path).toBe(NOTE);
    expect(await fileSystem.readFile(destination)).toBe(document('other-identity', 'Unrelated'));
    sync.dispose();
  });
});


describe('ADR-083 captured archive metadata recovery', () => {
  it.each(['page', 'folder'] as const)('completes a transient atomic refusal for an acknowledged %s archive without replaying the move', async kind => {
    const { vault, fileSystem: disk, sync: originalSync, registry, watcher, inFlight } = await setup();
    originalSync.dispose();
    const writer = new InMemoryAtomicVaultWriter(disk);
    const fs = new AtomicWriteFileSystem(disk, writer);
    const serializer = new FrontmatterSerializer();
    const gate = new PagePersistenceCoordinator(fs, vault, serializer, new FrontmatterParser(), new PageRebuilder(),
      new MoveService(vault, fs), undefined, inFlight);
    const sync = new VaultSyncService(vault, fs, watcher, registry, serializer, new FakeIdGenerator(), undefined, inFlight);
    gate.setPartialRelocationReconciler((id, from, to, scope) => sync.reconcileKnownRelocation(id, from, to, scope));
    const session = registry.open('a', 'Original');
    const move = vi.spyOn(fs, 'moveFile');
    writer.inject({ kind: 'not-committed', reason: 'io' });
    const destination = kind === 'page' ? archivePath + '/A.md' : archivePath + '/Projects';
    const target = kind === 'page' ? destination : destination + '/.folder.md';
    const originalPath = kind === 'page' ? NOTE : SOURCE;
    const id = kind === 'page' ? 'a' : 'projects';
    await expect(gate.enqueue(id, kind === 'page' ? { kind: 'archive' } : { kind: 'archive-folder' }))
      .rejects.toBeInstanceOf(AtomicNotCommittedError);
    expect(move).toHaveBeenCalledOnce();
    expect(writer.calls.filter(call => call.startsWith('write:') && call.endsWith(':' + target))).toHaveLength(2);
    const parsed = new FrontmatterParser().parse(await disk.readFile(target)).frontmatter;
    expect(parsed.id).toBe(id);
    expect(parsed.originalPath).toBe(originalPath);
    expect(parsed.originalParentId ?? null).toBe(kind === 'page' ? 'projects' : null);
    expect(parsed.archivedAt).toBeTruthy();
    const entity = kind === 'page' ? vault.getPage(id) : vault.getFolder(id);
    expect(entity?.path).toBe(destination);
    expect(entity?.metadata.originalPath).toBe(originalPath);
    expect(entity?.metadata.archivedAt).toBe(parsed.archivedAt);
    expect(registry.get('a')).toBe(session);
    expect(await disk.readFile(kind === 'page' ? destination : destination + '/A.md')).toContain('Original');
    expect(await disk.exists(originalPath)).toBe(false);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it.each(['page', 'folder'] as const)('does not complete captured %s provenance after external content changes', async kind => {
    const { vault, fileSystem: disk, sync: originalSync, registry, watcher, inFlight } = await setup();
    originalSync.dispose();
    const writer = new InMemoryAtomicVaultWriter(disk);
    const fs = new AtomicWriteFileSystem(disk, writer);
    const serializer = new FrontmatterSerializer();
    const gate = new PagePersistenceCoordinator(fs, vault, serializer, new FrontmatterParser(), new PageRebuilder(),
      new MoveService(vault, fs), undefined, inFlight);
    const sync = new VaultSyncService(vault, fs, watcher, registry, serializer, new FakeIdGenerator(), undefined, inFlight);
    gate.setPartialRelocationReconciler((id, from, to, scope) => sync.reconcileKnownRelocation(id, from, to, scope));
    const destination = kind === 'page' ? archivePath + '/A.md' : archivePath + '/Projects';
    const target = kind === 'page' ? destination : destination + '/.folder.md';
    const id = kind === 'page' ? 'a' : 'projects';
    const external = kind === 'page' ? document('a', 'External edit') :
      serializer.serializeFolderDocument({ ...vault.getFolder('projects')!, metadata: { ...vault.getFolder('projects')!.metadata, description: 'External edit' } });
    const write = writer.write.bind(writer);
    writer.inject({ kind: 'not-committed', reason: 'io' });
    vi.spyOn(writer, 'write').mockImplementationOnce(async attempt => {
      const result = await write(attempt);
      await disk.writeFile(target, external);
      return result;
    });
    const move = vi.spyOn(fs, 'moveFile');
    await expect(gate.enqueue(id, kind === 'page' ? { kind: 'archive' } : { kind: 'archive-folder' }))
      .rejects.toBeInstanceOf(AtomicNotCommittedError);
    expect(move).toHaveBeenCalledOnce();
    expect(writer.calls.filter(call => call.startsWith('write:') && call.endsWith(':' + target))).toHaveLength(1);
    expect(await disk.readFile(target)).toBe(external);
    const entity = kind === 'page' ? vault.getPage(id) : vault.getFolder(id);
    expect(entity?.path).toBe(destination);
    expect(entity?.metadata.originalPath).toBeNull();
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });
});


describe('ADR-084 admitted relocation disk proof', () => {
  function guardFor(gate: PagePersistenceCoordinator): ReferenceMutationGuard {
    const destination = DESTINATION + '/A.md';
    return {
      // Positive absence may require listing the old folder's parent.
      paths: [ROOT],
      assertCurrent: () => gate.assertRelocationCurrent('page', 'a', NOTE, destination),
      validateAdmitted: () => gate.assertConfirmedRelocationOnDisk('page', 'a', NOTE, destination),
    };
  }

  it('validates a moved descendant under the actual scope before writing its referencing source', async () => {
    const { vault, fileSystem, inFlight, gate, sync } = await setup();
    await fileSystem.createDirectory(ROOT);
    await gate.enqueue('projects', rename);
    const guard = guardFor(gate);
    const validate = vi.fn(async () => {
      expect(inFlight.covers(NOTE)).toBe(true);
      expect(inFlight.covers(DESTINATION + '/A.md')).toBe(true);
      await guard.validateAdmitted!();
    });
    const result = await gate.enqueue('other', {
      kind: 'save', content: '[[Renamed/A]]',
      referenceGuard: { ...guard, validateAdmitted: validate },
    });
    expect(result.status).toBe('saved');
    expect(validate).toHaveBeenCalledOnce();
    expect(vault.getPage('a')?.path).toBe(DESTINATION + '/A.md');
    expect(vault.getPage('other')?.source.markdown).toBe('[[Renamed/A]]');
    expect(await fileSystem.readFile(SIBLING)).toContain('[[Renamed/A]]');
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });

  it.each(['old-reoccupied', 'destination-replaced', 'absence-unreadable'] as const)(
    'refuses %s on disk even while the Vault still agrees with the relocation', async mode => {
      const { vault, fileSystem, inFlight, gate, sync } = await setup();
      await fileSystem.createDirectory(ROOT);
      await gate.enqueue('projects', rename);
      if (mode === 'old-reoccupied') {
        await fileSystem.createDirectory(SOURCE);
        fileSystem.seedFile(NOTE, document('different', 'Reused old path'));
      } else if (mode === 'destination-replaced') {
        fileSystem.seedFile(DESTINATION + '/A.md', document('different', 'Replacement'));
      } else {
        const list = fileSystem.readDirectory.bind(fileSystem);
        vi.spyOn(fileSystem, 'readDirectory').mockImplementation(async path => {
          if (path === ROOT) throw new Error('Cannot list Space');
          return list(path);
        });
      }
      const bytes = await fileSystem.readFile(SIBLING);
      const writes = vi.spyOn(fileSystem, 'writeFile');
      const transform = vi.fn(() => '[[Renamed/A]]');
      expect(() => gate.assertRelocationCurrent('page', 'a', NOTE, DESTINATION + '/A.md')).not.toThrow();
      await expect(gate.enqueue('other', {
        kind: 'save', content: 'Original', transform, referenceGuard: guardFor(gate),
      })).rejects.toThrow(mode === 'destination-replaced' ? 'destination identity' : 'source absence');
      expect(transform).not.toHaveBeenCalled();
      expect(writes).not.toHaveBeenCalled();
      expect(await fileSystem.readFile(SIBLING)).toBe(bytes);
      expect(vault.getPage('other')?.source.markdown).toBe('Original');
      expect(inFlight.pendingScopeCount).toBe(0);
      sync.dispose();
    }
  );

  it('holds the admitted scope during asynchronous validation and refuses an open-session commit without changing text', async () => {
    const { vault, fileSystem, inFlight, gate, sync, registry } = await setup();
    await fileSystem.createDirectory(ROOT);
    await gate.enqueue('projects', rename);
    const session = registry.open('other', vault.getPage('other')!.source.markdown);
    const revision = session.currentRevision;
    const entered = latch(), resume = latch();
    const guard = guardFor(gate);
    const commit = vi.fn(() => { throw new Error('Must not commit'); });
    const attempt = gate.commitReferenceEdit('other', {
      ...guard,
      validateAdmitted: async () => {
        entered.release();
        await resume.promise;
        await guard.validateAdmitted!();
      },
    }, commit);
    const refused = expect(attempt).rejects.toThrow('destination identity');
    await entered.promise;
    expect(inFlight.covers(SIBLING)).toBe(true);
    expect(inFlight.covers(DESTINATION + '/A.md')).toBe(true);
    // An external process bypasses in-process admission.
    fileSystem.seedFile(DESTINATION + '/A.md', document('different', 'Replacement'));
    resume.release();
    await refused;
    expect(commit).not.toHaveBeenCalled();
    expect(session.currentRevision).toBe(revision);
    expect(inFlight.pendingScopeCount).toBe(0);
    sync.dispose();
  });
});
