import { describe, expect, it } from 'vitest';

import { PagePersistenceCoordinator } from './PagePersistenceCoordinator';
import { MoveService } from './MoveService';
import { Vault } from '../models/Vault';
import { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../ingest/FrontmatterParser';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { PageBuilder } from '../ingest/PageBuilder';
import { InMemoryVaultFileSystem } from '../testing/InMemoryVaultFileSystem';
import { AtomicExternalChangeError, AtomicNotCommittedError } from '../atomic-write/atomicWriteErrors';
import { contentIdentity } from '../../shared/identity/textFingerprint';
import type { Page } from '../models/Page';
import type { Folder } from '../models/Folder';
import type { MoveFileOptions, VaultFileSystem, VaultWriteIntent } from '../providers/VaultFileSystem';

/**
 * Archive and restore preflight the source, move the file and then rewrite metadata through the guarded replace. Another
 * reconciliation (Sync's archive-metadata repair, in this or another instance) can apply that very rewrite in
 * between. The guarded write must then count as already done — and still refuse any other change on disk.
 */

const ROOT = '/vault';
const ARCHIVE = `${ROOT}/Archive`;

const folderMetadata = {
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

const folders: Folder[] = [
  { id: 'folder-archive', name: 'Archive', path: ARCHIVE, parentId: null, metadata: folderMetadata },
  { id: 'folder-One', name: 'One', path: `${ROOT}/One`, parentId: null, metadata: folderMetadata },
];

function notePage(): Page {
  return new PageBuilder().build({
    parentId: 'folder-One',
    page: {
      path: `${ROOT}/One/Note.md`,
      directoryPath: `${ROOT}/One`,
      frontmatter: { id: 'p1' },
      frontmatterAnalysis: { aliases: [] },
      content: 'body',
      analysis: { headings: [], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    },
  });
}

/** An atomic-style provider over the in-memory one: honours `replaceIf`, and lets a test act right after a move. */
class GuardedFileSystem implements VaultFileSystem {
  readonly writesAreAtomic = true;
  readonly replaceWrites: string[] = [];
  afterNextMove: ((destination: string) => Promise<void>) | null = null;
  beforeNextReplace: ((path: string) => Promise<void>) | null = null;

  constructor(readonly inner: InMemoryVaultFileSystem) {}

  exists(path: string) {
    return this.inner.exists(path);
  }
  createDirectory(path: string) {
    return this.inner.createDirectory(path);
  }
  readDirectory(path: string) {
    return this.inner.readDirectory(path);
  }
  readFile(path: string) {
    return this.inner.readFile(path);
  }
  async writeFile(path: string, contents: string, intent?: VaultWriteIntent) {
    if (typeof intent === 'object') {
      const hook = this.beforeNextReplace;
      this.beforeNextReplace = null;
      await hook?.(path);
      if ((await this.inner.readFile(path)) !== intent.replaceIf) {
        throw new AtomicNotCommittedError('staleExpected', path);
      }
      this.replaceWrites.push(path);
    }
    return this.inner.writeFile(path, contents);
  }
  deleteFile(path: string, options?: { recursive?: boolean }) {
    return this.inner.deleteFile(path, options);
  }
  copyFile(source: string, destination: string) {
    return this.inner.copyFile(source, destination);
  }
  async moveFile(source: string, destination: string, options?: MoveFileOptions) {
    const result = await this.inner.moveFile(source, destination, options);
    const hook = this.afterNextMove;
    this.afterNextMove = null;
    await hook?.(destination);
    return result;
  }
}

function setup(withFingerprint = false) {
  const seed = notePage();
  const serializer = new FrontmatterSerializer();
  const text = serializer.serializeDocument(seed, seed.source.markdown);
  const original = withFingerprint ? { ...seed, sourceFingerprint: contentIdentity(text) } : seed;
  const vault = new Vault(ROOT, [original], folders, [], [], [], new KnowledgeGraph([]), new VaultProjectionBuilder());
  const inner = new InMemoryVaultFileSystem();
  inner.seedFile(original.path, text);
  const fileSystem = new GuardedFileSystem(inner);
  const coordinator = new PagePersistenceCoordinator(
    fileSystem,
    vault,
    serializer,
    new FrontmatterParser(),
    new PageRebuilder(),
    new MoveService(vault, fileSystem)
  );

  return { vault, inner, fileSystem, coordinator, original };
}

/** What a restore leaves on disk when nothing interferes: the document the guarded write intends. */
async function intendedRestoredDocument(): Promise<string> {
  const { coordinator, inner, original } = setup();
  await coordinator.enqueue('p1', { kind: 'archive' });
  await coordinator.enqueue('p1', { kind: 'restore' });
  return inner.readFile(original.path);
}

describe('restore: the guarded metadata write is idempotent', () => {
  it('normal restore without an intervening write still writes and succeeds', async () => {
    const { coordinator, vault, inner, fileSystem, original } = setup();
    await coordinator.enqueue('p1', { kind: 'archive' });
    fileSystem.replaceWrites.length = 0;

    const result = await coordinator.enqueue('p1', { kind: 'restore' });

    expect(result.status).toBe('saved');
    expect(vault.getPage('p1')!.path).toBe(original.path);
    expect(fileSystem.replaceWrites).toEqual([original.path]);
    expect(await inner.readFile(original.path)).not.toContain('archived');
  });

  it('another reconciliation wrote the exact intended document first: restore succeeds without another write', async () => {
    const intended = await intendedRestoredDocument();
    const { coordinator, vault, inner, fileSystem, original } = setup();
    await coordinator.enqueue('p1', { kind: 'archive' });
    fileSystem.replaceWrites.length = 0;
    fileSystem.afterNextMove = (destination) => inner.writeFile(destination, intended);

    const result = await coordinator.enqueue('p1', { kind: 'restore' });

    expect(result.status).toBe('saved');
    expect(fileSystem.replaceWrites).toEqual([]);
    expect(await inner.readFile(original.path)).toBe(intended);
    expect(vault.getPage('p1')!.path).toBe(original.path);
    expect(vault.getPage('p1')!.source.markdown).toBe('body');
  });

  it('an external body edit changes the document: restore still throws AtomicExternalChangeError and writes nothing', async () => {
    const intended = await intendedRestoredDocument();
    const edited = intended.replace('body', 'edited elsewhere');
    expect(edited).not.toBe(intended);
    const { coordinator, inner, fileSystem, original } = setup();
    await coordinator.enqueue('p1', { kind: 'archive' });
    fileSystem.replaceWrites.length = 0;
    fileSystem.afterNextMove = (destination) => inner.writeFile(destination, edited);

    await expect(coordinator.enqueue('p1', { kind: 'restore' })).rejects.toBeInstanceOf(AtomicExternalChangeError);

    expect(fileSystem.replaceWrites).toEqual([]);
    expect(await inner.readFile(original.path)).toBe(edited);
  });
});


describe('structural page writes retain the inspected source identity', () => {
  it('refuses a changed source before archive moves it, then allows archive of the unchanged source', async () => {
    const { coordinator, vault, inner, original } = setup();
    const before = await inner.readFile(original.path);
    const edited = before.replace('body', 'outside edit');
    await inner.writeFile(original.path, edited);
    await expect(coordinator.enqueue('p1', { kind: 'archive' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(vault.getPage('p1')!.path).toBe(original.path);
    expect(await inner.readFile(original.path)).toBe(edited);
    expect(await inner.exists(`${ARCHIVE}/Note.md`)).toBe(false);
    await inner.writeFile(original.path, before);
    expect((await coordinator.enqueue('p1', { kind: 'archive' })).status).toBe('saved');
  });

  it('refuses a changed archived source before restore moves it', async () => {
    const { coordinator, vault, inner, original } = setup();
    await coordinator.enqueue('p1', { kind: 'archive' });
    const path = vault.getPage('p1')!.path;
    const edited = (await inner.readFile(path)).replace('body', 'outside edit');
    await inner.writeFile(path, edited);
    await expect(coordinator.enqueue('p1', { kind: 'restore' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(vault.getPage('p1')!.path).toBe(path);
    expect(await inner.readFile(path)).toBe(edited);
    expect(await inner.exists(original.path)).toBe(false);
  });

  it('preserves a concurrent edit after archive relocation and refuses a same-id retry over those bytes', async () => {
    const { coordinator, vault, inner, fileSystem, original } = setup(true);
    const edited = (await inner.readFile(original.path)).replace('body', 'outside edit');
    const path = `${ARCHIVE}/Note.md`;
    fileSystem.afterNextMove = destination => inner.writeFile(destination, edited);
    await expect(coordinator.enqueue('p1', { kind: 'archive' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await inner.exists(original.path)).toBe(false);
    expect(await inner.readFile(path)).toBe(edited);
    expect(vault.getPage('p1')!.path).toBe(original.path);
    await expect(coordinator.enqueue('p1', { kind: 'archive' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await inner.readFile(path)).toBe(edited);
    expect(fileSystem.replaceWrites).toEqual([]);
  });

  it('uses conditional replacement at archive destination even if an edit lands after the guard reads it', async () => {
    const { coordinator, inner, fileSystem, original } = setup();
    const edited = (await inner.readFile(original.path)).replace('body', 'outside edit');
    fileSystem.beforeNextReplace = path => inner.writeFile(path, edited);
    await expect(coordinator.enqueue('p1', { kind: 'archive' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await inner.readFile(`${ARCHIVE}/Note.md`)).toBe(edited);
    expect(fileSystem.replaceWrites).toEqual([]);
  });

  it('never unconditionally replaces a file that reappears after the destination was missing', async () => {
    const { coordinator, inner, fileSystem, original } = setup(true);
    const edited = (await inner.readFile(original.path)).replace('body', 'outside edit');
    fileSystem.afterNextMove = destination => inner.deleteFile(destination);
    fileSystem.beforeNextReplace = path => inner.writeFile(path, edited);
    await expect(coordinator.enqueue('p1', { kind: 'archive' })).rejects.toBeInstanceOf(AtomicExternalChangeError);
    expect(await inner.readFile(`${ARCHIVE}/Note.md`)).toBe(edited);
    expect(fileSystem.replaceWrites).toEqual([]);
  });

  it('recovers a partial archive with unchanged bytes and then restores through the same per-id queue', async () => {
    const { coordinator, vault, inner, original, fileSystem } = setup();
    const path = `${ARCHIVE}/Note.md`;
    await inner.moveFile(original.path, path);
    const archive = coordinator.enqueue('p1', { kind: 'archive' });
    const restore = coordinator.enqueue('p1', { kind: 'restore' });
    expect((await archive).status).toBe('saved');
    expect((await restore).status).toBe('saved');
    expect(fileSystem.replaceWrites).toEqual([path, original.path]);
    expect(vault.getPage('p1')!.path).toBe(original.path);
    expect(vault.getPageByPath(path)).toBeUndefined();
    expect(vault.getPageByPath(original.path)?.source.markdown).toBe('body');
  });
});
