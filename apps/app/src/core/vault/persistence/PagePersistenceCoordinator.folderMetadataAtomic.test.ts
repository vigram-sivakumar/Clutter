import { describe, expect, it, vi } from 'vitest';
import { PagePersistenceCoordinator } from './PagePersistenceCoordinator';
import { MoveService } from './MoveService';
import { Vault } from '../models/Vault';
import { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../models/graph/KnowledgeGraph';
import { FolderBuilder } from '../ingest/FolderBuilder';
import { FrontmatterParser } from '../ingest/FrontmatterParser';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { InMemoryVaultFileSystem } from '../testing/InMemoryVaultFileSystem';
import { InMemoryAtomicVaultWriter } from '../testing/InMemoryAtomicVaultWriter';
import { AtomicWriteFileSystem } from '../atomic-write/AtomicWriteFileSystem';
import { AtomicExternalChangeError } from '../atomic-write/atomicWriteErrors';
import { VaultSyncService } from '../sync/VaultSyncService';
import { FakeVaultFileSystemWatcher } from '../testing/FakeVaultFileSystemWatcher';
import { FakeIdGenerator } from '../testing/FakeIdGenerator';
import { DocumentRegistry } from '../../engine/DocumentRegistry';

const ROOT = '/vault';
const SOURCE = ROOT + '/Projects';
const ARCHIVE = ROOT + '/Archive';
const DEST = ARCHIVE + '/Projects';
const marker = (path: string) => path + '/.folder.md';
const builder = new FolderBuilder();
const serializer = new FrontmatterSerializer();

async function setup(firstWrite = false) {
  const folder = builder.build({
    parentId: null,
    directory: { path: SOURCE, parentPath: null, frontmatter: firstWrite ? null : { id: 'projects' } },
  });
  const archive = builder.build({
    parentId: null,
    directory: { path: ARCHIVE, parentPath: null, frontmatter: { id: 'archive' } },
  });
  const vault = new Vault(ROOT, [], [folder, archive], [], [], [], new KnowledgeGraph([]), new VaultProjectionBuilder());
  const disk = new InMemoryVaultFileSystem();
  await disk.createDirectory(SOURCE);
  await disk.createDirectory(ARCHIVE);
  const original = serializer.serializeFolderDocument(folder);
  if (!firstWrite) disk.seedFile(marker(SOURCE), original);
  const writer = new InMemoryAtomicVaultWriter(disk);
  const fs = new AtomicWriteFileSystem(disk, writer);
  const gate = new PagePersistenceCoordinator(fs, vault, serializer, new FrontmatterParser(), new PageRebuilder(), new MoveService(vault, fs));
  const id = folder.id;
  const update = (description: string) => gate.enqueue(id, { kind: 'update-folder-metadata', metadata: { description } });
  const external = (description: string) => serializer.serializeFolderDocument({ ...folder, metadata: { ...folder.metadata, description } });
  return { folder, id, vault, disk, writer, fs, gate, update, external, original };
}

describe('folder metadata expected-content protection', () => {
  it('refuses stale metadata, then uses the reconciled fields for a new queued patch', async () => {
    const { folder, id, vault, disk, fs, gate, update, external, writer } = await setup();
    const edited = external('outside description');
    await disk.writeFile(marker(SOURCE), edited);
    await expect(update('local description')).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(vault.getFolder(id)?.metadata.description).toBe(folder.metadata.description);
    expect(await disk.readFile(marker(SOURCE))).toBe(edited);
    expect(writer.calls.filter(call => call.startsWith('write:'))).toEqual([]);
    const sync = new VaultSyncService(vault, fs, new FakeVaultFileSystemWatcher(), new DocumentRegistry(), serializer, new FakeIdGenerator());
    try {
      await sync.reconcileKnownPath(marker(SOURCE));
      expect(vault.getFolder(id)?.metadata.description).toBe('outside description');
      expect((await gate.enqueue(id, { kind: 'update-folder-metadata', metadata: { favorite: true } })).status).toBe('folder-metadata-updated');
      expect(await disk.readFile(marker(SOURCE))).toContain('outside description');
      expect(vault.getFolder(id)?.metadata.favorite).toBe(true);
    } finally { sync.dispose(); }
  });

  it('rejects a marker with a different persisted identity', async () => {
    const { disk, update, original, writer } = await setup();
    const changed = original.replace('id: projects', 'id: someone-else');
    await disk.writeFile(marker(SOURCE), changed);
    await expect(update('mine')).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await disk.readFile(marker(SOURCE))).toBe(changed);
    expect(writer.calls.filter(call => call.startsWith('write:'))).toEqual([]);
  });

  it('creates first metadata without replacing anything and serializes later queued patches', async () => {
    const { id, vault, gate, update, writer, disk } = await setup(true);
    const first = update('first');
    const second = gate.enqueue(id, { kind: 'update-folder-metadata', metadata: { favorite: true } });
    expect((await first).status).toBe('folder-metadata-updated');
    expect((await second).status).toBe('folder-metadata-updated');
    expect(writer.calls.filter(call => call.startsWith('write:'))).toEqual([
      'write:create:' + marker(SOURCE), 'write:replaceIfContent:' + marker(SOURCE),
    ]);
    expect(vault.getFolder(id)?.metadata).toMatchObject({ description: 'first', favorite: true });
    expect(await disk.readFile(marker(SOURCE))).toContain('description: first');
  });

  it('refuses a marker that arrives after inspected absence', async () => {
    const { disk, writer, update, external, vault, id } = await setup(true);
    const edited = external('arrived externally');
    const write = writer.write.bind(writer);
    vi.spyOn(writer, 'write').mockImplementationOnce(async attempt => {
      await disk.writeFile(marker(SOURCE), edited);
      return write(attempt);
    });
    await expect(update('mine')).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await disk.readFile(marker(SOURCE))).toBe(edited);
    expect(vault.getFolder(id)?.metadata.description).toBeNull();
  });

  it('refuses a changed folder before moving it to Archive', async () => {
    const { id, vault, gate, disk, external } = await setup();
    const edited = external('changed');
    await disk.writeFile(marker(SOURCE), edited);
    await expect(gate.enqueue(id, { kind: 'archive-folder' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(vault.getFolder(id)?.path).toBe(SOURCE);
    expect(await disk.readFile(marker(SOURCE))).toBe(edited);
    expect(await disk.exists(DEST)).toBe(false);
  });

  it('preserves a change after archive relocation, including on same-id retry', async () => {
    const { id, vault, gate, disk, external } = await setup();
    const edited = external('changed during move');
    const move = disk.moveFile.bind(disk);
    vi.spyOn(disk, 'moveFile').mockImplementationOnce(async (from, to, options) => {
      await move(from, to, options);
      await disk.writeFile(marker(to), edited);
    });
    await expect(gate.enqueue(id, { kind: 'archive-folder' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await disk.readFile(marker(DEST))).toBe(edited);
    expect(vault.getFolder(id)?.path).toBe(SOURCE);
    await expect(gate.enqueue(id, { kind: 'archive-folder' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await disk.readFile(marker(DEST))).toBe(edited);
  });

  it('preserves an external change during restore instead of replacing the marker', async () => {
    const { id, vault, gate, disk } = await setup();
    expect((await gate.enqueue(id, { kind: 'archive-folder' })).status).toBe('folder-archived');
    const archived = vault.getFolder(id)!;
    const edited = serializer.serializeFolderDocument({ ...archived, metadata: { ...archived.metadata, description: 'external' } });
    const move = disk.moveFile.bind(disk);
    vi.spyOn(disk, 'moveFile').mockImplementationOnce(async (from, to, options) => {
      await move(from, to, options);
      await disk.writeFile(marker(to), edited);
    });
    await expect(gate.enqueue(id, { kind: 'restore-folder' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await disk.readFile(marker(SOURCE))).toBe(edited);
    expect(vault.getFolder(id)?.path).toBe(DEST);
    await expect(gate.enqueue(id, { kind: 'restore-folder' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
  });

  it('does not recreate an inspected marker deleted during a metadata write', async () => {
    const { disk, writer, update, vault, id } = await setup();
    const write = writer.write.bind(writer);
    vi.spyOn(writer, 'write').mockImplementationOnce(async attempt => {
      await disk.deleteFile(marker(SOURCE));
      return write(attempt);
    });
    await expect(update('mine')).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await disk.exists(marker(SOURCE))).toBe(false);
    expect(vault.getFolder(id)?.metadata.description).toBeNull();
  });

  it('recovers unchanged partial archive and queues a restore behind it', async () => {
    const { id, vault, gate, disk, writer } = await setup();
    await disk.moveFile(SOURCE, DEST);
    const archive = gate.enqueue(id, { kind: 'archive-folder' });
    const restore = gate.enqueue(id, { kind: 'restore-folder' });
    expect((await archive).status).toBe('folder-archived');
    expect((await restore).status).toBe('folder-restored');
    expect(vault.getFolder(id)?.path).toBe(SOURCE);
    expect(await disk.exists(DEST)).toBe(false);
    expect(writer.calls.filter(call => call.startsWith('write:'))).toEqual([
      'write:replaceIfContent:' + marker(DEST), 'write:replaceIfContent:' + marker(SOURCE),
    ]);
  });
});
