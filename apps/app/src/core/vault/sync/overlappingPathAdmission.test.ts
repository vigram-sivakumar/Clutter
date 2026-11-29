import { describe, expect, it, vi } from 'vitest';
import { PagePersistenceCoordinator, type PersistenceOperation } from '../persistence/PagePersistenceCoordinator';
import { MoveService } from '../persistence/MoveService';
import { Vault } from '../models/Vault';
import { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../ingest/FrontmatterParser';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { PageBuilder } from '../ingest/PageBuilder';
import { InMemoryVaultFileSystem } from '../testing/InMemoryVaultFileSystem';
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
  const sync = new VaultSyncService(vault, fileSystem, watcher, new DocumentRegistry(), serializer, new FakeIdGenerator(), undefined, inFlight);
  return { vault, fileSystem, inFlight, gate, sync, watcher };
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
