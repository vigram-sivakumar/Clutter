import { describe, expect, it, vi } from 'vitest';
import { EffectivePageState } from './EffectivePageState';
import { TaskExtractor } from '../../vault/ingest/extractors/TaskExtractor';
import { TagExtractor } from '../../vault/ingest/extractors/TagExtractor';
import { HeadingExtractor } from '../../vault/ingest/extractors/HeadingExtractor';
import { PageOperations } from './PageOperations';
import { PagePersistenceCoordinator } from '../../vault/persistence/PagePersistenceCoordinator';
import { Workspace } from '../../workspace/Workspace';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import { DocumentTransaction } from '../../engine/DocumentTransaction';
import { SaveCoordinator } from '../../engine/SaveCoordinator';
import { Vault } from '../../vault/models/Vault';
import { VaultQuery } from '../../vault/queries/VaultQuery';
import { VaultProjectionBuilder } from '../../vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../../vault/models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '../../vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../../vault/ingest/FrontmatterParser';
import { PageRebuilder } from '../../vault/ingest/PageRebuilder';
import { MoveService } from '../../vault/persistence/MoveService';
import { PagePathResolver } from './PagePathResolver';
import { PageCreator } from './PageCreator';
import { PageFactory } from './PageFactory';
import { UuidGenerator } from '../../shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '../../vault/testing/InMemoryVaultFileSystem';
import { FolderOperations } from '../folder/FolderOperations';
import { FolderPathResolver } from '../../vault/persistence/FolderPathResolver';
import { FolderCreator } from '../folder/FolderCreator';
import { DailyNoteService } from '../daily-notes/DailyNoteService';

const ROOT = '/vault';

function makeVault(): Vault {
  return new Vault(
    ROOT,
    [],
    [],
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder()
  );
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

function setup() {
  const vault = makeVault();
  const query = new VaultQuery(vault);
  const fileSystem = new InMemoryVaultFileSystem();
  const workspace = new Workspace();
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
  const folderOperations = makeFolderOperations(vault, workspace, coordinator);
  const pageOperations = new PageOperations(
    vault,
    workspace,
    documentRegistry,
    saveCoordinator,
    coordinator,
    new PagePathResolver(vault),
    new PageCreator(new UuidGenerator(), new PageFactory()),
    folderOperations,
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

  return { vault, query, workspace, documentRegistry, pageOperations, effectivePageState, folderOperations, fileSystem };
}

describe('EffectivePageState: draft-only entries', () => {
  it('a freshly opened draft appears as a child of its folder before any save', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({
      folderId: null,
      title: 'My Draft',
    });

    const entry = effectivePageState.getPage(draftId);
    expect(entry).toEqual({
      id: draftId,
      type: 'note',
      folderId: null,
      isDraft: true,
      isTemplate: false,
      name: 'My Draft',
      description: null,
      markdown: '',
      icon: null,
      favorite: false,
      cover: null,
      coverCredit: null,
      coverHidden: false,
      coverPositionAbove: 50,
      createdAt: null,
      updatedAt: null,
      archivedAt: null,
    });

    const children = effectivePageState.getChildPages(null);
    expect(children.map((page) => page.id)).toContain(draftId);
  });

  it('an unknown, never-opened id resolves to undefined', () => {
    const { effectivePageState } = setup();

    expect(effectivePageState.getPage('does-not-exist')).toBeUndefined();
  });

  it('a draft not targeting the queried folder is excluded', async () => {
    const { pageOperations, effectivePageState, folderOperations, fileSystem } = setup();
    await fileSystem.createDirectory(ROOT);
    const folderId = await folderOperations.create('Other', null);
    const draftId = await pageOperations.openDraft({ folderId });

    expect(effectivePageState.getChildPages(null)).toEqual([]);
    expect(effectivePageState.getChildPages(folderId).map((page) => page.id)).toContain(draftId);
  });

  it('refuses a draft targeting a nonexistent folder without adding an entry', async () => {
    const { pageOperations, effectivePageState } = setup();
    await expect(pageOperations.openDraft({ folderId: 'some-other-folder' })).rejects.toThrow('Folder not found');
    expect(effectivePageState.getChildPages(null)).toEqual([]);
  });
});

describe('EffectivePageState: promotion transition', () => {
  it('never lists the same id twice across the promotion window, and the entry becomes durable-sourced', async () => {
    const { vault, pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({
      folderId: null,
      title: 'Promote Me',
    });
    await pageOperations.save(draftId, '# Hello');

    expect(vault.getPage(draftId)).toBeDefined();
    expect(pageOperations.getDraft(draftId)).toBeUndefined();

    const children = effectivePageState.getChildPages(null);
    const matches = children.filter((page) => page.id === draftId);

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      id: draftId,
      isDraft: false,
      markdown: '# Hello',
    });
  });
});

describe('EffectivePageState: description/icon (Category 2/4, ADR-020 M3 amendment)', () => {
  it('a draft has no description or icon — neither DraftInfo nor DocumentSession tracks them', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({
      folderId: null,
      title: 'Draft',
    });

    expect(effectivePageState.getPage(draftId)).toMatchObject({
      description: null,
      icon: null,
    });
  });

  it('a persisted page surfaces its durable description and icon, unaffected by an open session', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({
      folderId: null,
      title: 'Persisted',
    });
    await pageOperations.save(draftId, '# Hello');
    await pageOperations.updateMetadata(draftId, {
      description: 'A durable description',
    });

    const entry = effectivePageState.getPage(draftId);
    expect(entry?.description).toBe('A durable description');

    // A live, uncommitted body edit doesn't touch description — Category 4
    // has no Committed stage (ADR-020 Non-Goals) and never will via this
    // path; only markdown (Category 3) is session-sourced.
    pageOperations.commitEdit(draftId, 'unsaved body edit');
    expect(effectivePageState.getPage(draftId)?.description).toBe(
      'A durable description'
    );
  });
});

describe('EffectivePageState: draft discard', () => {
  it('closing an unpersisted draft removes it entirely', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({ folderId: null });
    expect(effectivePageState.getPage(draftId)).toBeDefined();

    pageOperations.close(draftId);

    expect(effectivePageState.getPage(draftId)).toBeUndefined();
    expect(effectivePageState.getChildPages(null)).toEqual([]);
  });
});

describe('EffectivePageState: live body updates from DocumentSession', () => {
  it('reflects an uncommitted-to-disk body edit on an open draft', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({ folderId: null });
    pageOperations.commitEdit(draftId, 'typed content, not yet saved');

    expect(effectivePageState.getPage(draftId)?.markdown).toBe(
      'typed content, not yet saved'
    );
  });

  it('reflects a live body edit on an already-persisted, currently-open page', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({
      folderId: null,
      title: 'Persisted',
    });
    await pageOperations.save(draftId, 'first version');

    pageOperations.commitEdit(draftId, 'second version, not yet saved');

    expect(effectivePageState.getPage(draftId)?.markdown).toBe(
      'second version, not yet saved'
    );
  });

  it('notifies subscribers when a session commits a new revision', async () => {
    const { pageOperations, effectivePageState } = setup();
    const draftId = await pageOperations.openDraft({ folderId: null });

    let notifications = 0;
    effectivePageState.subscribe(() => {
      notifications += 1;
    });

    pageOperations.commitEdit(draftId, 'change');

    expect(notifications).toBeGreaterThan(0);
  });
});

describe('EffectivePageState.getFavoritePages (ADR-022, shared with the Favorites collection page)', () => {
  it('returns only favorited, durable pages, not every open draft', async () => {
    const { pageOperations, effectivePageState } = setup();

    const favoritedId = await pageOperations.openDraft({
      folderId: null,
      title: 'Favorite Me',
    });
    await pageOperations.save(favoritedId, 'content');
    await pageOperations.updateMetadata(favoritedId, { favorite: true });

    await pageOperations.openDraft({ folderId: null, title: 'Not favorited' });

    const favorites = effectivePageState.getFavoritePages();

    expect(favorites.map((page) => page.id)).toEqual([favoritedId]);
  });

  it('reflects a live, uncommitted-to-disk body edit on an open favorited page', async () => {
    const { pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({
      folderId: null,
      title: 'Untitled',
    });
    await pageOperations.save(draftId, '');
    await pageOperations.updateMetadata(draftId, { favorite: true });

    pageOperations.commitEdit(draftId, 'Live, unsaved content');

    const favorites = effectivePageState.getFavoritePages();

    expect(favorites).toEqual([
      expect.objectContaining({
        id: draftId,
        markdown: 'Live, unsaved content',
      }),
    ]);
  });
});

describe('EffectivePageState.getPagesByTag', () => {
  it('returns only pages referencing the tag, reflecting live unsaved content', async () => {
    const { pageOperations, effectivePageState } = setup();

    const taggedId = await pageOperations.openDraft({
      folderId: null,
      title: 'Tagged',
    });
    await pageOperations.save(taggedId, 'Mentions #project here.');

    await pageOperations.openDraft({ folderId: null, title: 'Untagged' });

    const results = effectivePageState.getPagesByTag('project');

    expect(results.map((page) => page.id)).toEqual([taggedId]);
  });

  it('returns an empty array when no page references the tag', () => {
    const { effectivePageState } = setup();

    expect(effectivePageState.getPagesByTag('nonexistent')).toEqual([]);
  });

  it('includes a note that only lists the tag in its frontmatter, and an open draft carrying it', async () => {
    const { pageOperations, effectivePageState, vault } = setup();
    const frontmatterId = await pageOperations.openDraft({ folderId: null, title: 'FM', tags: ['project'] });
    await pageOperations.save(frontmatterId, 'No inline tag here.');
    const draftId = await pageOperations.openDraft({ folderId: null, title: 'Draft', tags: ['project'] });

    expect(vault.getPage(frontmatterId)?.metadata.tags).toEqual(['project']);
    expect(effectivePageState.getPagesByTag('project').map((page) => page.id)).toEqual([frontmatterId, draftId]);
    expect(effectivePageState.hasDraftForTag('project')).toBe(true);
    expect(effectivePageState.hasDraftForTag('other')).toBe(false);
  });

  it('never scans the vault: membership comes from the tag index, drafts from the open pages', async () => {
    const { pageOperations, effectivePageState, vault } = setup();
    await pageOperations.openDraft({ folderId: null, tags: ['project'] });
    const pages = vi.spyOn(vault, 'pages');

    effectivePageState.getPagesByTag('project');
    effectivePageState.getPagesByTag('other');
    effectivePageState.hasDraftForTag('project');

    expect(pages).not.toHaveBeenCalled();
  });
});

describe('EffectivePageState: subscription lifecycle', () => {
  it('survives repeated open/close cycles without leaking session subscriptions', async () => {
    const { pageOperations, effectivePageState, workspace } = setup();

    expect(effectivePageState.subscribedSessionCount).toBe(0);

    let draftId = '';

    for (let i = 0; i < 5; i += 1) {
      draftId = await pageOperations.openDraft({ folderId: null });
      expect(effectivePageState.subscribedSessionCount).toBe(1);
      pageOperations.close(draftId);
      expect(effectivePageState.subscribedSessionCount).toBe(0);
    }

    expect(workspace.isPageOpen(draftId)).toBe(false);
  });

  it('tracks one subscription per concurrently open id, independent of open order', async () => {
    const { pageOperations, effectivePageState } = setup();

    const first = await pageOperations.openDraft({ folderId: null });
    // Persist the first draft (its session stays open as a real page) so
    // the single global draft slot is free for the second — this test
    // needs two concurrently open sessions, which now means one real page
    // plus the one draft.
    await pageOperations.save(first, 'not empty');
    const second = await pageOperations.openDraft({ folderId: null });
    expect(effectivePageState.subscribedSessionCount).toBe(2);

    pageOperations.close(first);
    expect(effectivePageState.subscribedSessionCount).toBe(1);

    pageOperations.close(second);
    expect(effectivePageState.subscribedSessionCount).toBe(0);
  });

  it('unsubscribing a listener stops further notifications', async () => {
    const { pageOperations, effectivePageState } = setup();
    const draftId = await pageOperations.openDraft({ folderId: null });

    let notifications = 0;
    const unsubscribe = effectivePageState.subscribe(() => {
      notifications += 1;
    });

    unsubscribe();
    pageOperations.commitEdit(draftId, 'after unsubscribe');

    expect(notifications).toBe(0);
  });
});

describe('EffectivePageState: disposal', () => {
  it('dispose() unsubscribes from every active DocumentSession', async () => {
    const { pageOperations, effectivePageState } = setup();

    const first = await pageOperations.openDraft({ folderId: null });
    // See the identical comment in the subscription-lifecycle describe
    // above — persisting frees the single draft slot.
    await pageOperations.save(first, 'not empty');
    await pageOperations.openDraft({ folderId: null });
    expect(effectivePageState.subscribedSessionCount).toBe(2);

    effectivePageState.dispose();

    expect(effectivePageState.subscribedSessionCount).toBe(0);
  });

  it('dispose() unsubscribes from Vault and Workspace — no further notifications reach listeners', async () => {
    const { vault, workspace, pageOperations, effectivePageState } = setup();

    const draftId = await pageOperations.openDraft({ folderId: null });
    await pageOperations.save(draftId, 'persisted body');

    let notifications = 0;
    effectivePageState.subscribe(() => {
      notifications += 1;
    });

    effectivePageState.dispose();

    // Post-dispose, none of the three signal sources should still reach
    // this instance's listeners.
    pageOperations.commitEdit(draftId, 'after dispose');
    vault.getPage(draftId); // no-op read, just documents intent below
    workspace.openPage(draftId);

    expect(notifications).toBe(0);
  });

  it('is idempotent — calling dispose() twice does not throw', async () => {
    const { pageOperations, effectivePageState } = setup();
    await pageOperations.openDraft({ folderId: null });

    expect(() => {
      effectivePageState.dispose();
      effectivePageState.dispose();
    }).not.toThrow();
  });
});


describe('EffectivePageState: live task projection', () => {
  it('extracts each unchanged revision once across reads, without sharing scans across documents or stale revisions', async () => {
    const { pageOperations, effectivePageState } = setup();
    const a = await pageOperations.openDraft({ folderId: null, title: 'First' });
    // The first session must be durable before claiming the single draft slot again.
    await pageOperations.save(a, 'Baseline');
    const b = await pageOperations.openDraft({ folderId: null, title: 'Second' });
    pageOperations.commitEdit(a, '- [ ] Alpha');
    pageOperations.commitEdit(b, '- [ ] Beta');
    const spy = vi.spyOn(TaskExtractor.prototype, 'extract');
    try {
      const first = effectivePageState.getTasks();
      expect(first.map((task) => [task.sourcePageId, task.text])).toEqual(
        expect.arrayContaining([[a, 'Alpha'], [b, 'Beta']])
      );
      expect(first).toHaveLength(2);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(effectivePageState.getTasks()).toEqual(first);
      expect(spy).toHaveBeenCalledTimes(2);
      pageOperations.commitEdit(a, '- [x] Alpha');
      spy.mockClear();
      expect(effectivePageState.getTasks()).toEqual(expect.arrayContaining([
        expect.objectContaining({ sourcePageId: a, completed: true }),
        expect.objectContaining({ sourcePageId: b, completed: false }),
      ]));
      expect(spy).toHaveBeenCalledTimes(1);
      pageOperations.close(b);
      expect(effectivePageState.getTasks().map((task) => task.sourcePageId)).toEqual([a]);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('uses unsaved draft content and the existing extractor, excluding fenced-code examples', async () => {
    const { pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null });
    pageOperations.commitEdit(id, '- [ ] Due @2026-11-13\n```md\n- [ ] Example @2026-11-13\n```');
    expect(effectivePageState.getTasks()).toEqual([
      expect.objectContaining({ sourcePageId: id, completed: false, dueDate: '2026-11-13' }),
    ]);
    pageOperations.commitEdit(id, '- [x] Due @2026-11-13');
    expect(effectivePageState.getTasks()[0]?.completed).toBe(true);
    pageOperations.commitEdit(id, 'No tasks');
    expect(effectivePageState.getTasks()).toEqual([]);
  });
  it('does not count a promoted draft twice, and live edits override stale durable tasks', async () => {
    const { pageOperations, effectivePageState, vault } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Task note' });
    await pageOperations.save(id, '- [ ] Original @2026-11-13');
    expect(effectivePageState.getTasks()).toHaveLength(1);
    pageOperations.commitEdit(id, '- [x] Original @2026-11-13\n- [ ] Added @2026-11-12');
    expect([...vault.tasks()]).toHaveLength(1);
    expect([...vault.tasks()][0]?.completed).toBe(false);
    expect(effectivePageState.getTasks()).toEqual([
      expect.objectContaining({ completed: true, sourcePageId: id }),
      expect.objectContaining({ completed: false, sourcePageId: id, dueDate: '2026-11-12' }),
    ]);
    await pageOperations.save(id, '- [x] Original @2026-11-13\n- [ ] Added @2026-11-12');
    expect(effectivePageState.getTasks()).toHaveLength(2);
  });
});

describe('EffectivePageState: registry ownership (ADR-080)', () => {
  it('observes a durable page session independent of workspace, without changing task eligibility', async () => {
    const { workspace, documentRegistry, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Stored' });
    await pageOperations.save(id, '- [ ] Durable');
    pageOperations.close(id);
    expect(workspace.openPages).not.toContain(id);

    const durableTasks = effectivePageState.getTasks();
    expect(durableTasks).toHaveLength(1);
    const snapshots: (string | undefined)[] = [];
    effectivePageState.subscribe(() => snapshots.push(effectivePageState.getPage(id)?.markdown));
    const first = documentRegistry.open(id, '- [ ] Durable');
    expect(effectivePageState.subscribedSessionCount).toBe(1);
    first.commit(new DocumentTransaction('- [ ] Unsaved'));
    expect(snapshots).toEqual(['- [ ] Durable', '- [ ] Unsaved']);
    expect(effectivePageState.getTasks()).toEqual(durableTasks);
    documentRegistry.close(id);
    expect(snapshots.at(-1)).toBe('- [ ] Durable');
    expect(snapshots).toHaveLength(3);
    expect(effectivePageState.subscribedSessionCount).toBe(0);

    const replacement = documentRegistry.open(id, 'replacement');
    expect(replacement).not.toBe(first);
    expect(effectivePageState.subscribedSessionCount).toBe(1);
    replacement.commit(new DocumentTransaction('second revision'));
    first.commit(new DocumentTransaction('stale'));
    expect(snapshots.slice(3)).toEqual(['replacement', 'second revision']);
    documentRegistry.clear();
    expect(snapshots.at(-1)).toBe('- [ ] Durable');
    expect(effectivePageState.subscribedSessionCount).toBe(0);
  });

  it('does not expose a phantom draft when registry closure precedes view/descriptor cleanup', async () => {
    const { documentRegistry, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, tags: ['work'] });
    expect(effectivePageState.hasDraftForTag('work')).toBe(true);
    const snapshots: unknown[] = [];
    effectivePageState.subscribe(() => snapshots.push({
      page: effectivePageState.getPage(id),
      children: effectivePageState.getChildPages(null).map(page => page.id),
      tagged: effectivePageState.hasDraftForTag('work'),
    }));
    documentRegistry.close(id);
    expect(snapshots).toEqual([{ page: undefined, children: [], tagged: false }]);
    expect(effectivePageState.subscribedSessionCount).toBe(0);
    pageOperations.close(id);
  });

  it('observes sessions already present at construction and detaches on disposal', () => {
    const { vault, query, workspace, documentRegistry, pageOperations, effectivePageState } = setup();
    effectivePageState.dispose();
    const session = documentRegistry.open('existing', '');
    const projection = new EffectivePageState(vault, query, pageOperations, workspace, documentRegistry);
    const listener = vi.fn();
    projection.subscribe(listener);
    expect(projection.subscribedSessionCount).toBe(1);
    session.commit(new DocumentTransaction('edit'));
    expect(listener).toHaveBeenCalledTimes(1);
    projection.dispose();
    documentRegistry.clear();
    documentRegistry.open('new', '');
    expect(projection.subscribedSessionCount).toBe(0);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('EffectivePageState: committed presentation fields (ADR-081)', () => {
  it('publishes title and description from their owner before persistence, including clear and cancel', async () => {
    const { vault, pageOperations, workspace, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Stored' });
    await pageOperations.save(id, 'body');
    await pageOperations.updateMetadata(id, { description: 'Stored description' });
    const path = vault.getPage(id)!.path;
    const workspaceObserver = vi.fn();
    const releaseWorkspace = workspace.subscribe(workspaceObserver);
    const snapshots: Array<{ name: string | undefined; description: string | null | undefined; version: number }> = [];
    const unsubscribe = effectivePageState.subscribe(() => {
      const page = effectivePageState.getPage(id);
      snapshots.push({ name: page?.name, description: page?.description, version: effectivePageState.getSnapshot() });
    });
    const before = effectivePageState.getSnapshot();
    pageOperations.commitTitle(id, 'Typed title');
    pageOperations.commitDescription(id, 'Typed description');
    pageOperations.commitDescription(id, '');
    expect(effectivePageState.getPage(id)?.description).toBeNull();
    const after = effectivePageState.getSnapshot();
    pageOperations.commitDescription(id, '');
    expect(effectivePageState.getSnapshot()).toBe(after);
    expect(vault.getPage(id)).toMatchObject({ name: 'Stored', path, metadata: { description: 'Stored description' } });
    expect(workspaceObserver).not.toHaveBeenCalled();
    pageOperations.cancelDescriptionEdit(id);
    pageOperations.cancelTitleEdit(id);
    expect(snapshots).toEqual([
      { name: 'Typed title', description: 'Stored description', version: before + 1 },
      { name: 'Typed title', description: 'Typed description', version: before + 2 },
      { name: 'Typed title', description: null, version: before + 3 },
      { name: 'Typed title', description: 'Stored description', version: before + 4 },
      { name: 'Stored', description: 'Stored description', version: before + 5 },
    ]);
    unsubscribe();
    releaseWorkspace();
    pageOperations.close(id);
    effectivePageState.dispose();
  });

  it('returns to the durable description after save, removes cancelled field state on close and stops observing on disposal', async () => {
    const { vault, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Stored' });
    await pageOperations.save(id, 'body');
    pageOperations.commitDescription(id, 'Saved description');
    await pageOperations.requestDescriptionSave(id);
    expect(pageOperations.getLiveDescription(id)).toBeUndefined();
    expect(vault.getPage(id)?.metadata.description).toBe('Saved description');
    expect(effectivePageState.getPage(id)?.description).toBe('Saved description');
    pageOperations.commitDescription(id, 'Pending');
    pageOperations.close(id);
    expect(effectivePageState.getPage(id)?.description).toBe('Saved description');
    expect(pageOperations.getLiveDescription(id)).toBeUndefined();
    effectivePageState.dispose();
    const version = effectivePageState.getSnapshot();
    pageOperations.commitDescription(id, 'After disposal');
    expect(effectivePageState.getSnapshot()).toBe(version);
    pageOperations.cancelDescriptionEdit(id);
  });
});

describe('EffectivePageState: coherent source snapshots (ADR-081)', () => {
  it('memoises each semantic kind on the exact historical body without eagerly scanning other kinds', async () => {
    const { pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Draft' });
    pageOperations.commitEdit(id, '# First\n\n- [ ] Task #work');
    const first = effectivePageState.getBodySnapshot(id)!;
    const taskScan = vi.spyOn(TaskExtractor.prototype, 'extract');
    const tagScan = vi.spyOn(TagExtractor.prototype, 'extract');
    const headingScan = vi.spyOn(HeadingExtractor.prototype, 'extract');
    try {
      const analysis = effectivePageState.getBodyAnalysis(first);
      expect(taskScan).not.toHaveBeenCalled();
      expect(effectivePageState.getTasks()).toEqual(analysis.tasks.map(task => ({ ...task, snapshot: first })));
      expect(effectivePageState.getTasks()[0]?.snapshot.source).toBe(first.source);
      expect(taskScan).toHaveBeenCalledTimes(1);
      expect(tagScan).not.toHaveBeenCalled();
      expect(headingScan).not.toHaveBeenCalled();
      expect(analysis.tags.map(tag => tag.name)).toEqual(['work']);
      expect(analysis.headings.map(heading => heading.text)).toEqual(['First']);
      expect(effectivePageState.getBodyAnalysis(first)).toBe(analysis);
      expect(tagScan).toHaveBeenCalledTimes(1);
      expect(headingScan).toHaveBeenCalledTimes(1);

      pageOperations.commitEdit(id, '# Second\n\n- [x] Task #home');
      const second = effectivePageState.getBodySnapshot(id)!;
      expect(second.source).not.toBe(first.source);
      expect(effectivePageState.getBodyAnalysis(second).tags.map(tag => tag.name)).toEqual(['home']);
      expect(effectivePageState.getBodyAnalysis(first).tags.map(tag => tag.name)).toEqual(['work']);
      expect(first.markdown).toBe('# First\n\n- [ ] Task #work');
      expect(analysis.tasks[0]?.completed).toBe(false);
    } finally {
      taskScan.mockRestore();
      tagScan.mockRestore();
      headingScan.mockRestore();
      pageOperations.close(id);
      effectivePageState.dispose();
    }
  });

  it('reuses saved facts and distinguishes two same-number sessions and historical reads', async () => {
    const { vault, documentRegistry, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Stored' });
    await pageOperations.save(id, '# Stored\n\n#old');
    pageOperations.close(id);
    const saved = effectivePageState.getBodySnapshot(id)!;
    expect(saved.source).toBe(vault.getPage(id)?.source);
    const scan = vi.spyOn(TagExtractor.prototype, 'extract');
    try {
      expect(effectivePageState.getBodyAnalysis(saved).tags).toBe(vault.getPage(id)?.analysis.tags);
      expect(scan).not.toHaveBeenCalled();
      documentRegistry.open(id, 'body #first');
      const first = effectivePageState.getBodySnapshot(id)!;
      documentRegistry.close(id);
      documentRegistry.open(id, 'body #second');
      const second = effectivePageState.getBodySnapshot(id)!;
      expect(first.source).not.toBe(second.source);
      expect(effectivePageState.getBodyAnalysis(first).tags.map(tag => tag.name)).toEqual(['first']);
      expect(effectivePageState.getBodyAnalysis(second).tags.map(tag => tag.name)).toEqual(['second']);
      documentRegistry.close(id);
      expect(effectivePageState.getBodySnapshot(id)?.source).toBe(saved.source);
    } finally {
      scan.mockRestore();
      effectivePageState.dispose();
    }
  });
});

describe('EffectivePageState — live tag membership and contexts (ADR-081)', () => {
  it('replaces saved inline membership with current facts while preserving independent frontmatter and durable metadata', async () => {
    const { vault, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Saved', tags: ['retained'] });
    await pageOperations.save(id, 'Before #old #retained');
    expect(effectivePageState.getTagByName('old')?.usageCount).toBe(1);
    const seen: number[] = [];
    const unsubscribe = effectivePageState.subscribe(() => seen.push(effectivePageState.getTagByName('new')?.usageCount ?? 0));
    pageOperations.commitEdit(id, 'First #new #new\nSecond #new');
    expect(effectivePageState.getTagByName('old')).toBeUndefined();
    expect(effectivePageState.getPagesByTag('old')).toEqual([]);
    expect(vault.getTagByName('old')?.usageCount).toBe(1);
    expect(effectivePageState.getTagByName('new')?.usageCount).toBe(1);
    expect(effectivePageState.getPagesByTag('new').map(page => page.id)).toEqual([id]);
    const child = effectivePageState.getTagChildren('new')[0]!;
    expect(child.hasFrontmatterMembership).toBe(false);
    expect(child.lineContexts.map(context => context.ranges)).toEqual([[{ from: 6, to: 10 }, { from: 11, to: 15 }], [{ from: 23, to: 27 }]]);
    expect(effectivePageState.getTagChildren('retained')[0]).toMatchObject({ hasFrontmatterMembership: true, lineContexts: [] });
    expect(seen.at(-1)).toBe(1);
    pageOperations.commitEdit(id, 'No inline tags');
    expect(effectivePageState.getTagByName('new')).toBeUndefined();
    expect(effectivePageState.getPagesByTag('new')).toEqual([]);
    expect(effectivePageState.getTagByName('retained')?.usageCount).toBe(1);
    expect(effectivePageState.isBodySnapshotCurrent(child.snapshot)).toBe(false);
    unsubscribe();
    pageOperations.close(id);
    effectivePageState.dispose();
  });

  it('counts visible draft membership once, survives promotion and removes discarded draft-only tags', async () => {
    const { vault, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Draft', tags: ['Project-design'] });
    pageOperations.commitEdit(id, '#project_design #draft-only');
    expect(vault.getPage(id)).toBeUndefined();
    expect(effectivePageState.getTagByName('project design')?.usageCount).toBe(1);
    expect(effectivePageState.getTagChildren('project design')[0]).toMatchObject({ hasFrontmatterMembership: true });
    expect(effectivePageState.getTagByName('draft-only')?.declared).toBe(false);
    expect(effectivePageState.hasDraftForTag('draft-only')).toBe(true);
    await pageOperations.save(id, '#project_design #draft-only');
    expect(effectivePageState.getTagByName('project design')?.usageCount).toBe(1);
    expect(effectivePageState.hasDraftForTag('draft-only')).toBe(false);
    const abandoned = await pageOperations.openDraft({ folderId: null, title: 'Abandoned' });
    pageOperations.commitEdit(abandoned, '#temporary');
    expect(effectivePageState.getTagByName('temporary')?.usageCount).toBe(1);
    pageOperations.close(abandoned);
    expect(effectivePageState.getTagByName('temporary')).toBeUndefined();
    pageOperations.close(id);
    effectivePageState.dispose();
  });

  it('retains declared zero-usage definitions and does not scan the vault for catalogue or membership', async () => {
    const { vault, pageOperations, effectivePageState } = setup();
    vault.setTagMetadata(new Map([['old', { name: 'Old', icon: '📦', favorite: true }]]));
    const id = await pageOperations.openDraft({ folderId: null, title: 'Saved' });
    await pageOperations.save(id, '#old');
    const pages = vi.spyOn(vault, 'pages');
    pageOperations.commitEdit(id, 'removed');
    expect(effectivePageState.getTagByName('old')).toMatchObject({ declared: true, icon: '📦', favorite: true, usageCount: 0 });
    expect(effectivePageState.getPagesByTag('old')).toEqual([]);
    expect(effectivePageState.tags()).toBe(effectivePageState.tags());
    expect(pages).not.toHaveBeenCalled();
    pages.mockRestore();
    pageOperations.close(id);
    effectivePageState.dispose();
  });

  it('accepts an unchanged durable-to-open source but rejects a replaced live session even with identical text', async () => {
    const { documentRegistry, pageOperations, effectivePageState } = setup();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Saved' });
    await pageOperations.save(id, '#tag');
    pageOperations.close(id);
    const durable = effectivePageState.getBodySnapshot(id)!;
    await pageOperations.open(id);
    expect(effectivePageState.isBodySnapshotCurrent(durable)).toBe(true);
    const live = effectivePageState.getBodySnapshot(id)!;
    pageOperations.close(id);
    documentRegistry.open(id, '#tag');
    expect(effectivePageState.isBodySnapshotCurrent(live)).toBe(false);
    expect(effectivePageState.isBodySnapshotCurrent(durable)).toBe(false);
    documentRegistry.close(id);
    effectivePageState.dispose();
  });
});
