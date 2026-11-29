import { describe, expect, it, vi } from 'vitest';
import { InFlightPaths } from './InFlightPaths';
import { InMemoryVaultFileSystem } from '../testing/InMemoryVaultFileSystem';
import { FakeVaultFileSystemWatcher } from '../testing/FakeVaultFileSystemWatcher';
import { FakeIdGenerator } from '../testing/FakeIdGenerator';
import { VaultScanner } from '../ingest/VaultScanner';
import { VaultBuilder } from '../ingest/VaultBuilder';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../ingest/FrontmatterParser';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { PagePersistenceCoordinator } from '../persistence/PagePersistenceCoordinator';
import { MoveService } from '../persistence/MoveService';
import { VaultSyncService } from '../sync/VaultSyncService';
import { DocumentRegistry } from '../../engine/DocumentRegistry';

const ROOT = '/vault';
const document = (id: string, body: string) => `---\nid: ${id}\n---\n${body}`;

/** Real live composition (ADR-083): raw watcher, shared scope, actual disk identity. */
async function setup() {
  const fileSystem = new InMemoryVaultFileSystem();
  await fileSystem.createDirectory(ROOT);
  await fileSystem.createDirectory(ROOT + '/Dest');
  fileSystem.seedFile(ROOT + '/Note.md', document('page-1', 'Original body'));
  fileSystem.seedFile(ROOT + '/B.md', document('page-b', 'Page B'));
  fileSystem.seedFile(ROOT + '/Dest/.folder.md', document('folder-dest', ''));
  const { vault } = new VaultBuilder(new FakeIdGenerator()).build(await new VaultScanner(fileSystem).scan(ROOT));
  const admission = new InFlightPaths();
  const serializer = new FrontmatterSerializer();
  const coordinator = new PagePersistenceCoordinator(fileSystem, vault, serializer,
    new FrontmatterParser(), new PageRebuilder(), new MoveService(vault, fileSystem), undefined, admission);
  const watcher = new FakeVaultFileSystemWatcher();
  const sync = new VaultSyncService(vault, fileSystem, watcher, new DocumentRegistry(),
    serializer, new FakeIdGenerator(), undefined, admission);
  coordinator.setPartialRelocationReconciler((id, from, to, scope) => sync.reconcileKnownRelocation(id, from, to, scope));
  let notifications = 0;
  vault.subscribe(() => { notifications++; });
  return { fileSystem, vault, watcher, coordinator, sync, count: () => notifications };
}

describe('Internal writes and raw watcher observations (ADR-083)', () => {
  it('an internal save produces one notification even after its exact echo is inspected', async () => {
    const { fileSystem, vault, watcher, coordinator, sync, count } = await setup();
    const result = await coordinator.enqueue('page-1', { kind: 'save', content: 'Saved from inside Clutter' });
    expect(result.status).toBe('saved');
    expect(count()).toBe(1);
    const read = vi.spyOn(fileSystem, 'readFile');
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await sync.whenIdle();
    expect(read).toHaveBeenCalledWith(ROOT + '/Note.md');
    expect(count()).toBe(1);
    expect(vault.getPage('page-1')?.source.markdown).toBe('Saved from inside Clutter');
    sync.dispose();
  });

  it('a genuine external edit still syncs normally', async () => {
    const { fileSystem, vault, watcher, sync, count } = await setup();
    fileSystem.seedFile(ROOT + '/Note.md', document('page-1', 'Edited by another app'));
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await sync.whenIdle();
    expect(count()).toBe(1);
    expect(vault.getPage('page-1')?.source.markdown).toBe('Edited by another app');
    sync.dispose();
  });

  it('an internal save followed by a real external edit never swallows the external bytes', async () => {
    const { fileSystem, vault, watcher, coordinator, sync, count } = await setup();
    await coordinator.enqueue('page-1', { kind: 'save', content: 'Saved from inside Clutter' });
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await sync.whenIdle();
    expect(count()).toBe(1);
    fileSystem.seedFile(ROOT + '/Note.md', document('page-1', 'Edited externally after our save'));
    watcher.emit({ type: 'changed', path: 'Note.md' });
    await sync.whenIdle();
    expect(count()).toBe(2);
    expect(vault.getPage('page-1')?.source.markdown).toBe('Edited externally after our save');
    sync.dispose();
  });

  it('an internal move produces one notification even after the watcher echoes it', async () => {
    const { vault, watcher, coordinator, sync, count } = await setup();
    await coordinator.enqueue('page-1', { kind: 'move', destinationFolderId: 'folder-dest' });
    expect(count()).toBe(1);
    watcher.emit({ type: 'moved', fromPath: 'Note.md', toPath: 'Dest/Note.md' });
    await sync.whenIdle();
    expect(count()).toBe(1);
    expect(vault.getPage('page-1')?.path).toBe(ROOT + '/Dest/Note.md');
    expect(vault.getPage('page-1')?.parentId).toBe('folder-dest');
    sync.dispose();
  });

  it('a genuine external move still syncs with actual destination membership', async () => {
    const { fileSystem, vault, watcher, sync, count } = await setup();
    await fileSystem.moveFile(ROOT + '/Note.md', ROOT + '/Dest/Note.md');
    watcher.emit({ type: 'moved', fromPath: 'Note.md', toPath: 'Dest/Note.md' });
    await sync.whenIdle();
    expect(count()).toBe(1);
    expect(vault.getPage('page-1')?.path).toBe(ROOT + '/Dest/Note.md');
    expect(vault.getPage('page-1')?.parentId).toBe('folder-dest');
    sync.dispose();
  });

  it('a delayed internal move echo cannot consume a different identity arriving at the same destination', async () => {
    const { fileSystem, vault, watcher, coordinator, sync } = await setup();
    await coordinator.enqueue('page-1', { kind: 'rename', title: 'Destination' });
    await fileSystem.moveFile(ROOT + '/Destination.md', ROOT + '/Away.md');
    watcher.emit({ type: 'moved', fromPath: 'Destination.md', toPath: 'Away.md' });
    await sync.whenIdle();
    await fileSystem.moveFile(ROOT + '/B.md', ROOT + '/Destination.md');
    watcher.emit({ type: 'moved', fromPath: 'B.md', toPath: 'Destination.md' });
    await sync.whenIdle();
    watcher.emit({ type: 'moved', fromPath: 'Note.md', toPath: 'Destination.md' });
    await sync.whenIdle();
    expect(vault.getPage('page-1')?.path).toBe(ROOT + '/Away.md');
    expect(vault.getPage('page-b')?.path).toBe(ROOT + '/Destination.md');
    expect(vault.getPageByPath(ROOT + '/Destination.md')?.id).toBe('page-b');
    expect(await fileSystem.readFile(ROOT + '/Destination.md')).toContain('Page B');
    sync.dispose();
  });

  it('a refused physical move followed by a spurious event reconciles actual source bytes', async () => {
    const { fileSystem, vault, watcher, coordinator, sync, count } = await setup();
    vi.spyOn(fileSystem, 'moveFile').mockRejectedValueOnce(new Error('move failed'));
    await expect(coordinator.enqueue('page-1', { kind: 'move', destinationFolderId: 'folder-dest' })).rejects.toThrow(/move failed/);
    const read = vi.spyOn(fileSystem, 'readFile');
    watcher.emit({ type: 'moved', fromPath: 'Note.md', toPath: 'Dest/Note.md' });
    await sync.whenIdle();
    expect(read).toHaveBeenCalledWith(ROOT + '/Note.md');
    expect(count()).toBe(0); // exact existing bytes and file facts, not a dropped signal
    expect(vault.getPage('page-1')?.path).toBe(ROOT + '/Note.md');
    expect(await fileSystem.exists(ROOT + '/Dest/Note.md')).toBe(false);
    sync.dispose();
  });
});
