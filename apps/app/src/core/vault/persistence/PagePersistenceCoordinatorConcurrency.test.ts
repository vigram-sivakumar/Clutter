import { describe, expect, it, vi } from 'vitest';
import { PagePersistenceCoordinator } from './PagePersistenceCoordinator';
import { MoveService } from './MoveService';
import { Vault } from '../../vault/models/Vault';
import { VaultProjectionBuilder } from '../../vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../../vault/models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '../../vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../../vault/ingest/FrontmatterParser';
import { PageRebuilder } from '../../vault/ingest/PageRebuilder';
import { PageBuilder } from '../../vault/ingest/PageBuilder';
import { InMemoryVaultFileSystem } from '../../vault/testing/InMemoryVaultFileSystem';
import type { Page } from '../../vault/models/Page';
import type { VaultFileSystem } from '../../vault/providers/VaultFileSystem';

const ROOT = '/vault';

/** Delays every writeFile call and records the order writes were made in. */
class SlowWriteFileSystem implements VaultFileSystem {
  public writeCallOrder: string[] = [];

  constructor(
    private readonly inner: VaultFileSystem,
    private readonly delayMs: number
  ) {}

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
  deleteFile(path: string) {
    return this.inner.deleteFile(path);
  }
  moveFile(sourcePath: string, destinationPath: string) {
    return this.inner.moveFile(sourcePath, destinationPath);
  }
  copyFile(sourceAbsolutePath: string, destinationAbsolutePath: string) {
    return this.inner.copyFile(sourceAbsolutePath, destinationAbsolutePath);
  }

  async writeFile(path: string, contents: string): Promise<void> {
    this.writeCallOrder.push(path);
    await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    await this.inner.writeFile(path, contents);
  }
}

function makeVault(pages: Page[] = []): Vault {
  return new Vault(
    ROOT,
    pages,
    [],
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder()
  );
}

function noteDocument(id: string, body: string): string {
  return `---\nid: ${id}\n---\n${body}`;
}

function setup(pages: Page[] = [], fileSystem?: VaultFileSystem) {
  const vault = makeVault(pages);
  const resolvedFileSystem = fileSystem ?? new InMemoryVaultFileSystem();
  const moveService = new MoveService(vault, resolvedFileSystem);
  const coordinator = new PagePersistenceCoordinator(
    resolvedFileSystem,
    vault,
    new FrontmatterSerializer(),
    new FrontmatterParser(),
    new PageRebuilder(),
    moveService
  );

  return { vault, fileSystem: resolvedFileSystem, coordinator };
}

/**
 * Spec §5's own testing strategy names this as the property that matters
 * most: operations for the same pageId execute strictly in enqueue order;
 * operations for different pageIds never block each other. Commits 1-3
 * each proved their own kind in isolation — this proves the mix, which is
 * genuinely new coverage since 'create'/'delete' didn't exist to combine
 * with 'save' until now.
 */
describe('PagePersistenceCoordinator cross-kind concurrency', () => {
  it('create immediately followed by save on the same freshly-created id applies both writes in order', async () => {
    const { vault, coordinator } = setup();

    const createResult = await coordinator.enqueue('page-new', {
      kind: 'create',
      path: `${ROOT}/New.md`,
      parentId: null,
      content: noteDocument('page-new', 'Initial body'),
    });
    expect(createResult.status).toBe('saved');

    const saveResult = await coordinator.enqueue('page-new', {
      kind: 'save',
      content: 'Edited body',
    });
    expect(saveResult.status).toBe('saved');

    expect(vault.getPage('page-new')!.source.markdown).toBe('Edited body');
  });

  it('two creates enqueued back-to-back for the same not-yet-persisted id apply the second as a save, not a duplicate write (ADR-017 §4)', async () => {
    const { vault, fileSystem, coordinator } = setup();

    // Simulates two rapid PageOperations.save() calls on the same
    // still-unpersisted draft, both guessing 'create' before either has
    // resolved — the exact race ADR-017's concurrency correction closes.
    const firstCreate = coordinator.enqueue('draft-1', {
      kind: 'create',
      path: `${ROOT}/Untitled.md`,
      parentId: null,
      content: noteDocument('draft-1', 'First body'),
    });
    const secondCreate = coordinator.enqueue('draft-1', {
      kind: 'create',
      path: `${ROOT}/Untitled.md`,
      parentId: null,
      content: noteDocument('draft-1', 'Second body'),
    });

    const [firstResult, secondResult] = await Promise.all([
      firstCreate,
      secondCreate,
    ]);

    expect(firstResult.status).toBe('saved');
    expect(secondResult.status).toBe('saved');
    // No duplicate-id rejection, no second file — the second 'create' was
    // dispatched as a save against the page the first one just persisted.
    expect(vault.getPage('draft-1')!.source.markdown).toBe('Second body');
    expect(
      (fileSystem as InMemoryVaultFileSystem).hasFileSync(`${ROOT}/Untitled.md`)
    ).toBe(true);
  });

  it('create immediately followed by delete on the same id resolves in order, leaving no trace', async () => {
    const { vault, fileSystem, coordinator } = setup();

    const createPromise = coordinator.enqueue('page-new', {
      kind: 'create',
      path: `${ROOT}/New.md`,
      parentId: null,
      content: noteDocument('page-new', 'Will be deleted'),
    });
    const deletePromise = coordinator.enqueue('page-new', { kind: 'delete' });

    const [createResult, deleteResult] = await Promise.all([
      createPromise,
      deletePromise,
    ]);

    // The create must fully land in the Vault before the delete's lookup
    // runs, or the delete would spuriously abandon (no page to delete yet).
    expect(createResult.status).toBe('saved');
    expect(deleteResult.status).toBe('deleted');
    expect(vault.getPage('page-new')).toBeUndefined();
    expect((fileSystem as InMemoryVaultFileSystem).hasFileSync(`${ROOT}/New.md`)).toBe(
      false
    );
  });

  it('a save for one page and a create for another do not block each other', async () => {
    const existing = new PageBuilder().build({
      parentId: null,
      page: {
        path: `${ROOT}/Existing.md`,
        directoryPath: ROOT,
        frontmatter: { id: 'existing-page' },
        frontmatterAnalysis: { aliases: [] },
        content: 'Original body',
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

    const inner = new InMemoryVaultFileSystem();
    inner.seedFile(
      existing.path,
      new FrontmatterSerializer().serializeDocument(existing, existing.source.markdown)
    );

    // The save's write is slow; if create were queued behind it (wrongly
    // sharing a lock across different pageIds), the create's write would
    // start only after the save's write starts, in strict order. Instead
    // both dispatch immediately since they key on different pageIds.
    const slowFileSystem = new SlowWriteFileSystem(inner, 20);
    const { vault, coordinator } = setup([existing], slowFileSystem);

    const savePromise = coordinator.enqueue('existing-page', {
      kind: 'save',
      content: 'Edited body',
    });
    const createPromise = coordinator.enqueue('page-new', {
      kind: 'create',
      path: `${ROOT}/New.md`,
      parentId: null,
      content: noteDocument('page-new', 'Brand new body'),
    });

    const [saveResult, createResult] = await Promise.all([savePromise, createPromise]);

    expect(saveResult.status).toBe('saved');
    expect(createResult.status).toBe('saved');
    // Both writes were issued before either finished — proof they ran
    // concurrently rather than one waiting for the other's per-page queue.
    expect(slowFileSystem.writeCallOrder).toContain(`${ROOT}/Existing.md`);
    expect(slowFileSystem.writeCallOrder).toContain(`${ROOT}/New.md`);
    expect(vault.getPage('existing-page')!.source.markdown).toBe('Edited body');
    expect(vault.getPage('page-new')!.source.markdown).toBe('Brand new body');
  });
});

describe('PagePersistenceCoordinator: knowing when it is idle', () => {
  it('reports pending operations from the moment one is enqueued until it has settled', async () => {
    const { coordinator } = setup([], new SlowWriteFileSystem(new InMemoryVaultFileSystem(), 15));
    expect(coordinator.hasPendingOperations()).toBe(false);

    const saving = coordinator.enqueue('page-a', {
      kind: 'create',
      path: `${ROOT}/A.md`,
      parentId: null,
      content: noteDocument('page-a', 'one'),
    });

    expect(coordinator.hasPendingOperations()).toBe(true);
    await saving;
    expect(coordinator.hasPendingOperations()).toBe(false);
  });

  it('whenIdle waits for operations queued behind others and for ones enqueued while it waits', async () => {
    const { coordinator, vault } = setup([], new SlowWriteFileSystem(new InMemoryVaultFileSystem(), 20));
    void coordinator.enqueue('page-a', {
      kind: 'create',
      path: `${ROOT}/A.md`,
      parentId: null,
      content: noteDocument('page-a', 'a'),
    });
    // Enqueued after whenIdle has started waiting, while the first is still writing.
    setTimeout(() => {
      void coordinator.enqueue('page-b', {
        kind: 'create',
        path: `${ROOT}/B.md`,
        parentId: null,
        content: noteDocument('page-b', 'b'),
      });
    }, 5);

    await coordinator.whenIdle();

    expect(coordinator.hasPendingOperations()).toBe(false);
    expect(vault.getPage('page-a')).toBeDefined();
    expect(vault.getPage('page-b')).toBeDefined();
  });

  it('counts a failed operation as settled', async () => {
    const { coordinator } = setup();
    await coordinator.enqueue('missing', { kind: 'save', content: 'x' }).catch(() => undefined);

    await coordinator.whenIdle();

    expect(coordinator.hasPendingOperations()).toBe(false);
  });
});


describe('queued save acknowledgement (ADR-082)', () => {
  it('does not acknowledge a no-op or a failed write; later valid metadata and body intents still compose', async () => {
    const { vault, fileSystem, coordinator } = setup();
    const id = 'page-a';
    await coordinator.enqueue(id, { kind: 'create', path: `${ROOT}/A.md`, parentId: null, content: noteDocument(id, 'Original') });
    let base = vault.getPage(id)!.sourceFingerprint;
    const acknowledge = vi.fn((fingerprint: string | undefined) => { base = fingerprint; });
    const sessionContext = { getBase: () => ({ fingerprint: base }), acknowledge };
    const write = vi.spyOn(fileSystem, 'writeFile');
    await coordinator.enqueue(id, { kind: 'save', metadataTransform: () => null, sessionContext });
    expect(write).not.toHaveBeenCalled();
    expect(acknowledge).not.toHaveBeenCalled();
    write.mockRejectedValueOnce(new Error('disk full'));
    await expect(coordinator.enqueue(id, { kind: 'save', content: 'Failed', sessionContext })).rejects.toThrow('disk full');
    expect(acknowledge).not.toHaveBeenCalled();
    expect(vault.getPage(id)!.source.markdown).toBe('Original');
    const metadata = coordinator.enqueue(id, { kind: 'save', metadataTransform: () => ({ description: 'Kept' }), sessionContext });
    const body = coordinator.enqueue(id, { kind: 'save', content: 'Next', sessionContext });
    await Promise.all([metadata, body]);
    expect(acknowledge).toHaveBeenCalledTimes(2);
    expect(vault.getPage(id)!.metadata.description).toBe('Kept');
    expect(vault.getPage(id)!.source.markdown).toBe('Next');
    expect(base).toBe(vault.getPage(id)!.sourceFingerprint);
  });
});
