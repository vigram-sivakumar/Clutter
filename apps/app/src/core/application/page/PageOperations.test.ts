import { describe, expect, it, vi } from 'vitest';
import { newCoverPatch } from './coverPatch';
import { PageOperations } from './PageOperations';
import { PagePersistenceCoordinator } from '../../vault/persistence/PagePersistenceCoordinator';
import { Workspace } from '../../workspace/Workspace';
import { DocumentRegistry } from '../../engine/DocumentRegistry';
import { SaveCoordinator } from '../../engine/SaveCoordinator';
import { DocumentState } from '../../engine/DocumentState';
import { DocumentTransaction } from '../../engine/DocumentTransaction';
import { Vault } from '../../vault/models/Vault';
import { VaultProjectionBuilder } from '../../vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '../../vault/models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '../../vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../../vault/ingest/FrontmatterParser';
import { readCustomProperties } from '../../vault/ingest/frontmatter/customFrontmatter';
import { isPropertiesSectionHidden, readListedSystemProperties } from '../../vault/ingest/frontmatter/propertyVisibility';
import { readPropertySequence } from '../../vault/ingest/frontmatter/propertyLines';
import { PageRebuilder } from '../../vault/ingest/PageRebuilder';
import { MoveService } from '../../vault/persistence/MoveService';
import { PageBuilder } from '../../vault/ingest/PageBuilder';
import { PagePathResolver } from './PagePathResolver';
import { PageCreator } from './PageCreator';
import { PageFactory } from './PageFactory';
import { UuidGenerator } from '../../shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '../../vault/testing/InMemoryVaultFileSystem';
import { FolderOperations } from '../folder/FolderOperations';
import { FolderPathResolver } from '../../vault/persistence/FolderPathResolver';
import { FolderCreator } from '../folder/FolderCreator';
import { DailyNoteService } from '../daily-notes/DailyNoteService';
import type { Page } from '../../vault/models/Page';
import type { Folder } from '../../vault/models/Folder';
import type { VaultFileSystem } from '../../vault/providers/VaultFileSystem';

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

const ROOT = '/vault';
const ARCHIVE_FOLDER_ID = 'folder-archive';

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
    id: ARCHIVE_FOLDER_ID,
    name: 'Archive',
    path: `${ROOT}/Archive`,
    parentId: null,
    metadata: defaultFolderMetadata,
  };
}

function makeDailyNotesFolder(): Folder {
  return {
    id: 'folder-daily-notes',
    name: 'Daily Notes',
    path: `${ROOT}/Daily Notes`,
    parentId: null,
    metadata: defaultFolderMetadata,
  };
}

function archivePathFor(page: Page): string {
  const filename = page.path.slice(page.path.lastIndexOf('/') + 1);
  return `${ROOT}/Archive/${filename}`;
}

function buildPage(
  overrides: { icon?: string; favorite?: boolean } = {}
): Page {
  const builder = new PageBuilder();
  return builder.build({
    parentId: null,
    page: {
      path: `${ROOT}/Note.md`,
      directoryPath: ROOT,
      frontmatter: {
        id: 'page-1',
        icon: overrides.icon,
        favorite: overrides.favorite,
      },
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
}

function buildNamedPage(id: string, path: string): Page {
  const builder = new PageBuilder();
  return builder.build({
    parentId: null,
    page: {
      path,
      directoryPath: ROOT,
      frontmatter: { id },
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
}

function makeVault(
  pages: Page[],
  folders: Folder[] = [makeArchiveFolder()]
): Vault {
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

function setup(
  page: Page,
  fileSystem?: VaultFileSystem,
  folders?: Folder[],
  openFallbackPage: () => void = () => {},
  otherPages: Page[] = []
) {
  const vault = makeVault([page, ...otherPages], folders ?? [makeArchiveFolder()]);
  const resolvedFileSystem = fileSystem ?? new InMemoryVaultFileSystem();

  if (resolvedFileSystem instanceof InMemoryVaultFileSystem) {
    for (const seeded of [page, ...otherPages]) {
      resolvedFileSystem.seedFile(
        seeded.path,
        new FrontmatterSerializer().serializeDocument(seeded, seeded.source.markdown)
      );
    }
  }

  const workspace = new Workspace();
  const documentRegistry = new DocumentRegistry();
  const saveCoordinator = new SaveCoordinator();
  const moveService = new MoveService(vault, resolvedFileSystem);
  const coordinator = new PagePersistenceCoordinator(
    resolvedFileSystem,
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
    openFallbackPage
  );

  return {
    vault,
    fileSystem: resolvedFileSystem,
    workspace,
    documentRegistry,
    coordinator,
    pageOperations,
  };
}

/**
 * Archives a page by enqueueing directly through the coordinator a test's
 * `setup()` already built — bypassing PageOperations.archive() (added in
 * commit 3) since this test file only covers open/close/getSession/save
 * (commit 2's scope).
 */
async function archiveDirectly(
  coordinator: PagePersistenceCoordinator,
  pageId: string
) {
  await coordinator.enqueue(pageId, { kind: 'archive' });
}

describe('PageOperations: open / close / getSession', () => {
  it('open registers a session and marks the page open in the workspace', async () => {
    const page = buildPage();
    const { workspace, documentRegistry, pageOperations } = setup(page);

    await pageOperations.open(page.id);

    expect(documentRegistry.get(page.id)).toBeDefined();
    expect(workspace.isPageOpen(page.id)).toBe(true);
  });

  it('open throws for an unknown page id', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await expect(pageOperations.open('does-not-exist')).rejects.toThrow(
      /Page not found/
    );
  });

  it('getSession returns undefined when no session is open', () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    expect(pageOperations.getSession(page.id)).toBeUndefined();
  });

  it('close removes the session and the workspace entry', async () => {
    const page = buildPage();
    const { workspace, documentRegistry, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    pageOperations.close(page.id);

    expect(documentRegistry.get(page.id)).toBeUndefined();
    expect(workspace.isPageOpen(page.id)).toBe(false);
  });
});

describe('PageOperations.save(): archived pages are view-only', () => {
  it('an archived page can still be opened', async () => {
    const page = buildPage();
    const { documentRegistry, coordinator, pageOperations } = setup(page);

    await archiveDirectly(coordinator, page.id);

    await expect(pageOperations.open(page.id)).resolves.toBeUndefined();
    expect(documentRegistry.get(page.id)?.id).toBe(page.id);
  });

  it('save() rejects for an archived page and never touches the session or disk', async () => {
    const page = buildPage();
    const { vault, fileSystem, coordinator, pageOperations } = setup(page);
    await archiveDirectly(coordinator, page.id);

    await pageOperations.open(page.id);
    const session = pageOperations.getSession(page.id)!;
    const revisionBefore = session.currentRevision;
    const archivePath = archivePathFor(page);
    const diskBefore = await fileSystem.readFile(archivePath);

    await expect(
      pageOperations.save(page.id, 'Attempted edit')
    ).rejects.toThrow(/Cannot edit archived page/);

    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.state).not.toBe(DocumentState.Saving);
    expect(vault.getPage(page.id)!.source.markdown).toBe('Original body');
    expect(await fileSystem.readFile(archivePath)).toBe(diskBefore);
  });

  it('a page archived after its session was already open is still rejected on the next edit', async () => {
    const page = buildPage();
    const { coordinator, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    await expect(
      pageOperations.save(page.id, 'Edit while active')
    ).resolves.toBeUndefined();
    expect(pageOperations.getSession(page.id)!.currentRevision.markdown).toBe(
      'Edit while active'
    );

    await archiveDirectly(coordinator, page.id);

    await expect(
      pageOperations.save(page.id, 'Edit after archiving')
    ).rejects.toThrow(/Cannot edit archived page/);
  });

  it('once a page is restored out of Archive/, edits are allowed again', async () => {
    const page = buildPage();
    const { vault, coordinator, pageOperations } = setup(page);
    await archiveDirectly(coordinator, page.id);
    await pageOperations.open(page.id);

    await expect(pageOperations.save(page.id, 'Blocked')).rejects.toThrow();

    await pageOperations.restore(page.id);

    await expect(pageOperations.save(page.id, 'Edit after restore')).resolves.toBeUndefined();
    expect(vault.getPage(page.id)!.source.markdown).toBe('Edit after restore');
  });
});

describe('PageOperations.updateMetadata()', () => {
  it('persists a metadata patch to disk and the vault, without requiring an open session', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, {
      description: 'A new description',
    });

    expect(vault.getPage(page.id)!.metadata.description).toBe(
      'A new description'
    );
    expect(await fileSystem.readFile(page.path)).toContain(
      'description: A new description'
    );
  });

  it('preserves unrelated metadata (icon, favorite) across a metadata-only patch', async () => {
    const page = buildPage({ icon: '📝', favorite: true });
    const { vault, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, {
      description: 'A new description',
    });

    const updated = vault.getPage(page.id)!;
    expect(updated.metadata.icon).toBe('📝');
    expect(updated.metadata.favorite).toBe(true);
  });

  it("writes the vault's current durable body, leaving a dirty open session untouched", async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    const session = pageOperations.getSession(page.id)!;
    session.commit(new DocumentTransaction('Unsaved editor content'));

    await pageOperations.updateMetadata(page.id, {
      description: 'A new description',
    });

    expect(vault.getPage(page.id)!.source.markdown).toBe('Original body');
    expect(session.currentRevision.markdown).toBe('Unsaved editor content');
    expect(session.isDirty).toBe(true);
  });

  it('rejects for an archived page', async () => {
    const page = buildPage();
    const { coordinator, pageOperations } = setup(page);
    await archiveDirectly(coordinator, page.id);

    await expect(
      pageOperations.updateMetadata(page.id, { description: 'Blocked' })
    ).rejects.toThrow(/Cannot edit archived page/);
  });

  it('rejects for an unknown page id', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await expect(
      pageOperations.updateMetadata('does-not-exist', { description: 'x' })
    ).rejects.toThrow(/Page not found/);
  });

  it('defaults coverLayout to "side" when absent from frontmatter', async () => {
    const page = buildPage();
    const { vault } = setup(page);

    expect(vault.getPage(page.id)!.metadata.coverLayout).toBe('side');
  });

  it('persists a coverLayout patch to disk and the vault, omitting it from frontmatter when set back to "side"', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, { coverLayout: 'above' });

    expect(vault.getPage(page.id)!.metadata.coverLayout).toBe('above');
    expect(await fileSystem.readFile(page.path)).toContain(
      'coverLayout: above'
    );

    await pageOperations.updateMetadata(page.id, { coverLayout: 'side' });

    expect(vault.getPage(page.id)!.metadata.coverLayout).toBe('side');
    expect(await fileSystem.readFile(page.path)).not.toContain('coverLayout');
  });

  it('changing coverLayout never touches cover or coverHidden', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, { cover: 'cover.png' });
    await pageOperations.updateMetadata(page.id, { coverHidden: true });
    await pageOperations.updateMetadata(page.id, { coverLayout: 'above' });

    const updated = vault.getPage(page.id)!;
    expect(updated.metadata.cover).toBe('cover.png');
    expect(updated.metadata.coverHidden).toBe(true);
    expect(updated.metadata.coverLayout).toBe('above');
  });
});

describe('PageOperations.updateMetadata(): cover credit (ADR-054)', () => {
  const UNSPLASH_A = 'https://images.unsplash.com/photo-a?ixid=1&w=1080';
  const UNSPLASH_B = 'https://images.unsplash.com/photo-b?ixid=2&w=1080';
  const ALEX = { name: 'Alex Doe', url: 'https://unsplash.com/@alex' };
  const BEA = { name: 'Bea Roe', url: 'https://unsplash.com/@bea' };

  it('persists the credit with the cover, and it survives reparsing the file (a restart)', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, newCoverPatch(UNSPLASH_A, ALEX));

    expect(vault.getPage(page.id)!.metadata.coverCredit).toEqual(ALEX);
    const text = await fileSystem.readFile(page.path);
    expect(text).toContain(`cover: ${UNSPLASH_A}`);
    expect(text).toContain('coverCredit: Alex Doe <https://unsplash.com/@alex>');

    // "Restart": nothing but the file on disk is left.
    const reopened = new FrontmatterParser().parse(text);
    expect(reopened.frontmatter.cover).toBe(UNSPLASH_A);
    expect(reopened.frontmatter.coverCredit).toEqual(ALEX);
  });

  it('replaces the credit when another photo replaces the cover', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, newCoverPatch(UNSPLASH_A, ALEX));
    await pageOperations.updateMetadata(page.id, newCoverPatch(UNSPLASH_B, BEA));

    expect(vault.getPage(page.id)!.metadata.coverCredit).toEqual(BEA);
    const text = await fileSystem.readFile(page.path);
    expect(text).toContain('coverCredit: Bea Roe <https://unsplash.com/@bea>');
    expect(text).not.toContain('Alex Doe');
  });

  it.each([
    ['a link', 'https://example.com/cover.png'],
    ['an upload or vault asset', 'Assets/cover.png'],
  ])('clears the credit when %s replaces an Unsplash cover', async (_label, replacement) => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, newCoverPatch(UNSPLASH_A, ALEX));
    await pageOperations.updateMetadata(page.id, newCoverPatch(replacement));

    expect(vault.getPage(page.id)!.metadata.cover).toBe(replacement);
    expect(vault.getPage(page.id)!.metadata.coverCredit).toBeNull();
    expect(await fileSystem.readFile(page.path)).not.toContain('coverCredit');
  });

  it('clears the credit when the cover is removed', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, newCoverPatch(UNSPLASH_A, ALEX));
    await pageOperations.updateMetadata(page.id, { cover: null, coverCredit: null });

    expect(vault.getPage(page.id)!.metadata.cover).toBeNull();
    expect(vault.getPage(page.id)!.metadata.coverCredit).toBeNull();
    expect(await fileSystem.readFile(page.path)).not.toContain('coverCredit');
  });

  it('keeps the credit when the cover is only hidden, repositioned or re-laid out', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, newCoverPatch(UNSPLASH_A, ALEX));
    await pageOperations.updateMetadata(page.id, { coverHidden: true });
    await pageOperations.updateMetadata(page.id, { coverLayout: 'above' });
    await pageOperations.updateMetadata(page.id, { coverPositionAbove: 20 });

    expect(vault.getPage(page.id)!.metadata.coverCredit).toEqual(ALEX);
  });

  it('a draft given an Unsplash cover promotes with the credit in its first frontmatter', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty([makeArchiveFolder(), makeDailyNotesFolder()]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-02.md`;
    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });

    await pageOperations.updateMetadata(id, newCoverPatch(UNSPLASH_A, ALEX));

    expect(vault.getPage(id)!.metadata.coverCredit).toEqual(ALEX);
    expect(await fileSystem.readFile(path)).toContain('coverCredit: Alex Doe <https://unsplash.com/@alex>');
  });
});

describe('PageOperations.updateMetadata(): aliases', () => {
  function buildPageWithAliases(id: string, path: string, aliases: string[]): Page {
    return new PageBuilder().build({
      parentId: null,
      page: {
        path,
        directoryPath: ROOT,
        frontmatter: { id, aliases },
        frontmatterAnalysis: { aliases: aliases.map((value) => ({ value })) },
        content: 'Body',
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

  function setupPair(ownAliases: string[], otherAliases: string[]) {
    const page = buildPageWithAliases('page-1', `${ROOT}/Note.md`, ownAliases);
    const other = buildPageWithAliases('page-2', `${ROOT}/Other.md`, otherAliases);
    return { page, ...setup(page, undefined, undefined, undefined, [other]) };
  }

  it('adds and removes aliases, persisting them to frontmatter and both alias representations', async () => {
    const { page, vault, fileSystem, pageOperations } = setupPair(['First'], []);

    await pageOperations.updateMetadata(page.id, { aliases: ['First', 'Second'] });

    let updated = vault.getPage(page.id)!;
    expect(updated.metadata.aliases).toEqual(['First', 'Second']);
    expect(updated.analysis.aliases.map((alias) => alias.value)).toEqual(['First', 'Second']);
    expect(await fileSystem.readFile(page.path)).toContain('aliases:\n  - First\n  - Second');

    await pageOperations.updateMetadata(page.id, { aliases: ['Second'] });

    updated = vault.getPage(page.id)!;
    expect(updated.metadata.aliases).toEqual(['Second']);
    expect(await fileSystem.readFile(page.path)).not.toContain('First');

    await pageOperations.updateMetadata(page.id, { aliases: [] });

    expect(vault.getPage(page.id)!.metadata.aliases).toEqual([]);
    // The entry stays (now an empty list) where it was — an emptied entry is not deleted.
    expect(await fileSystem.readFile(page.path)).toContain('aliases: []');
    expect(await fileSystem.readFile(page.path)).not.toContain('Second');
  });

  it('keeps existing aliases through an unrelated metadata save', async () => {
    const { page, vault, fileSystem, pageOperations } = setupPair(['Keep Me', 'And: me'], []);

    await pageOperations.updateMetadata(page.id, { favorite: true });

    expect(vault.getPage(page.id)!.metadata.aliases).toEqual(['Keep Me', 'And: me']);
    expect(await fileSystem.readFile(page.path)).toContain('  - Keep Me\n  - "And: me"');
  });

  it("editing an alias rewrites only this page's aliases; other pages and their files are untouched", async () => {
    const { page, vault, fileSystem, pageOperations } = setupPair(['UX', 'Design System'], ['UX']);
    const otherPath = vault.getPage('page-2')!.path;
    const otherBefore = await fileSystem.readFile(otherPath);

    await pageOperations.updateMetadata(page.id, { aliases: ['User Experience', 'Design System'] });

    expect(await fileSystem.readFile(page.path)).toContain(
      'aliases:\n  - User Experience\n  - Design System'
    );
    expect(await fileSystem.readFile(page.path)).not.toContain('  - UX');
    // The renamed alias resolves to this page right away (analysis.aliases
    // is rebuilt from the saved file — what WikiLink resolution reads).
    expect(vault.getPage(page.id)!.analysis.aliases.map((alias) => alias.value)).toEqual([
      'User Experience',
      'Design System',
    ]);
    expect(await fileSystem.readFile(otherPath)).toBe(otherBefore);
    expect(vault.getPage('page-2')!.metadata.aliases).toEqual(['UX']);
  });

  it('allows the same alias on more than one page — aliases are not unique', async () => {
    const { page, vault, pageOperations } = setupPair([], ['Shared']);

    await pageOperations.updateMetadata(page.id, { aliases: ['Shared'] });

    expect(vault.getPage(page.id)!.metadata.aliases).toEqual(['Shared']);
    expect(vault.getPage('page-2')!.metadata.aliases).toEqual(['Shared']);
  });
});

describe('PageOperations.renameCustomProperty()', () => {
  async function setupWithFrontmatter(yaml: string, otherYaml = 'priority: low') {
    const parser = new FrontmatterParser();
    const build = (id: string, path: string, frontmatterYaml: string) => {
      const parsed = parser.parse(`---\nid: ${id}\n${frontmatterYaml}\n---\nBody text`);
      return new PageBuilder().build({
        parentId: null,
        page: {
          path,
          directoryPath: ROOT,
          frontmatter: parsed.frontmatter,
          frontmatterAnalysis: parsed.frontmatterAnalysis,
          content: parsed.body,
          analysis: parsed.analysis,
        },
      });
    };
    const page = build('page-1', `${ROOT}/Note.md`, yaml);
    const other = build('page-2', `${ROOT}/Other.md`, otherYaml);
    return { page, other, ...setup(page, undefined, undefined, undefined, [other]) };
  }

  it('composes queued body, property and metadata edits against the actual dequeued page', async () => {
    const { page, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane\npriority: high');
    const body = coordinator.enqueue(page.id, { kind: 'save', content: 'New body' });
    const rename = pageOperations.renameCustomProperty(page.id, 'priority', 'importance');
    const value = pageOperations.setCustomPropertyValue(page.id, 'author', 'text', 'Ada');
    const description = pageOperations.updateMetadata(page.id, { description: 'New description' });
    await Promise.all([body, rename, value, description]);
    const saved = vault.getPage(page.id)!;
    expect(saved.source.markdown).toBe('New body');
    expect(saved.metadata.unownedFrontmatter).toEqual(['author: Ada', 'importance: high']);
    expect(saved.metadata.description).toBe('New description');
    expect(await fileSystem.readFile(page.path)).toContain('New body');
  });

  it('rechecks archived admission when a metadata request waits behind archive', async () => {
    const { page, coordinator, vault, pageOperations } = await setupWithFrontmatter('author: Jane');
    const archive = coordinator.enqueue(page.id, { kind: 'archive' });
    const metadata = pageOperations.updateMetadata(page.id, { description: 'Must not write' });
    const refusal = expect(metadata).rejects.toThrow(/Cannot edit archived page/);
    expect((await archive).status).toBe('saved');
    await refusal;
    expect(vault.getPage(page.id)!.metadata.status).toBe('archived');
    expect(vault.getPage(page.id)!.metadata.description).not.toBe('Must not write');
  });

  it('evaluates no-op intent after preceding property edits and performs no extra write', async () => {
    const { page, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane');
    const write = vi.spyOn(fileSystem, 'writeFile');
    await Promise.all([
      pageOperations.addSystemProperty(page.id, 'tags'),
      pageOperations.addSystemProperty(page.id, 'tags'),
    ]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(await fileSystem.readFile(page.path)).toContain('tags: []');
  });

  it("renames only this note's frontmatter key, keeping the value, other keys, and other notes", async () => {
    const { page, other, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
      'author: Jane\npriority: high\nmeta:\n  nested: yes\ntags:\n  - work'
    );
    const otherBefore = await fileSystem.readFile(other.path);

    await pageOperations.renameCustomProperty(page.id, 'priority', 'importance');

    const content = await fileSystem.readFile(page.path);
    expect(content).toContain('importance: high');
    expect(content).not.toContain('priority');
    expect(content).toContain('author: Jane\nimportance: high\nmeta:\n  nested: yes');
    expect(content).toContain('tags:\n  - work');
    expect(content).toContain('Body text');
    expect(vault.getPage(page.id)!.metadata.unownedFrontmatter).toEqual([
      'author: Jane',
      'importance: high',
      'meta:',
      '  nested: yes',
    ]);
    // Never across other notes.
    expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
  });

  it.each(['tags', 'Tags', 'CREATED', 'coverLayout', '', '   '])(
    'rejects %j without writing anything',
    async (name) => {
      const { page, fileSystem, pageOperations } = await setupWithFrontmatter('priority: high');
      const before = await fileSystem.readFile(page.path);

      await expect(pageOperations.renameCustomProperty(page.id, 'priority', name)).rejects.toThrow(
        /Cannot rename property/
      );
      expect(await fileSystem.readFile(page.path)).toBe(before);
    }
  );

  it('removeCustomPropertyItem removes one list item from this note only', async () => {
    const { page, other, fileSystem, pageOperations } = await setupWithFrontmatter(
      'people:\n  - Ana\n  - Bo\npriority: high',
      'people:\n  - Ana\n  - Bo'
    );
    const otherBefore = await fileSystem.readFile(other.path);

    await pageOperations.removeCustomPropertyItem(page.id, 'people', 0, 'Ana');

    const content = await fileSystem.readFile(page.path);
    expect(content).toContain('people:\n  - Bo\npriority: high');
    expect(content).not.toContain('Ana');
    expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
  });

  it('removeCustomPropertyItem writes nothing when the item shown is stale', async () => {
    const { page, fileSystem, pageOperations } = await setupWithFrontmatter('people:\n  - Ana');
    const before = await fileSystem.readFile(page.path);

    await expect(pageOperations.removeCustomPropertyItem(page.id, 'people', 0, 'Bo')).rejects.toThrow();
    expect(await fileSystem.readFile(page.path)).toBe(before);
  });

  it('setCustomPropertyList replaces the whole list through the Gate, this note only', async () => {
    const { page, other, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
      'people:\n  - Ana\n  - Bo\npriority: high',
      'people:\n  - Ana\n  - Bo'
    );
    const otherBefore = await fileSystem.readFile(other.path);

    // Add.
    await pageOperations.setCustomPropertyList(page.id, 'people', ['Ana', 'Bo', 'Cy']);
    expect(await fileSystem.readFile(page.path)).toContain('people:\n  - Ana\n  - Bo\n  - Cy\npriority: high');

    // Edit.
    await pageOperations.setCustomPropertyList(page.id, 'people', ['Ana', 'Bob', 'Cy']);
    expect(await fileSystem.readFile(page.path)).toContain('people:\n  - Ana\n  - Bob\n  - Cy\npriority: high');

    // Remove.
    await pageOperations.setCustomPropertyList(page.id, 'people', ['Bob']);
    const content = await fileSystem.readFile(page.path);
    expect(content).toContain('people:\n  - Bob\npriority: high');
    expect(content).toContain('Body text');
    // The Gate's save rebuilt the page in Vault from what it wrote.
    expect(vault.getPage(page.id)!.metadata.unownedFrontmatter).toEqual([
      'people:',
      '  - Bob',
      'priority: high',
    ]);
    expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
  });

  it('[Ana, Bob] → [Ana] → []: the property stays as `people: []`, a list that takes a value again', async () => {
    const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
      'author: Jane\npeople:\n  - Ana\n  - Bob\npriority: high'
    );

    await pageOperations.removeCustomPropertyItem(page.id, 'people', 1, 'Bob');
    expect(await fileSystem.readFile(page.path)).toContain('author: Jane\npeople:\n  - Ana\npriority: high');

    await pageOperations.removeCustomPropertyItem(page.id, 'people', 0, 'Ana');

    const content = await fileSystem.readFile(page.path);
    expect(content).toContain('author: Jane\npeople: []\npriority: high');
    expect(content).toContain('Body text');
    const lines = vault.getPage(page.id)!.metadata.unownedFrontmatter!;
    expect(lines).toEqual(['author: Jane', 'people: []', 'priority: high']);
    expect(readCustomProperties(lines)[1]).toEqual({ key: 'people', type: 'list', value: [] });

    await pageOperations.setCustomPropertyList(page.id, 'people', ['Cy']);
    expect(await fileSystem.readFile(page.path)).toContain('author: Jane\npeople:\n  - Cy\npriority: high');
  });

  it('setCustomPropertyList with no values leaves `people: []`, not a removed property', async () => {
    const { page, fileSystem, pageOperations } = await setupWithFrontmatter('people:\n  - Ana\npriority: high');

    await pageOperations.setCustomPropertyList(page.id, 'people', []);

    expect(await fileSystem.readFile(page.path)).toContain('people: []\npriority: high');
  });

  it('setCustomPropertyList writes through the coordinator, and consecutive commits land in order', async () => {
    const { page, coordinator, fileSystem, pageOperations } = await setupWithFrontmatter('labels: [a]');
    const enqueue = vi.spyOn(coordinator, 'enqueue');

    await Promise.all([
      pageOperations.setCustomPropertyList(page.id, 'labels', ['a', 'b']),
      pageOperations.setCustomPropertyList(page.id, 'labels', ['a', 'b', 'c']),
    ]);

    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue.mock.calls.every(([, operation]) => operation.kind === 'save')).toBe(true);
    expect(await fileSystem.readFile(page.path)).toContain('labels: [a, b, c]');
  });

  it('setCustomPropertyList writes nothing for a non-list property, a line break, or an unknown page', async () => {
    const { page, fileSystem, pageOperations } = await setupWithFrontmatter('priority: high\npeople: [Ana]');
    const before = await fileSystem.readFile(page.path);

    await expect(pageOperations.setCustomPropertyList(page.id, 'priority', ['x'])).rejects.toThrow();
    await expect(pageOperations.setCustomPropertyList(page.id, 'people', ['a\nb'])).rejects.toThrow();
    await expect(pageOperations.setCustomPropertyList('nope', 'people', ['x'])).rejects.toThrow(/Page not found/);
    expect(await fileSystem.readFile(page.path)).toBe(before);
  });

  it('setCustomPropertyList rejects for an archived page, writing nothing', async () => {
    const { page, coordinator, pageOperations } = await setupWithFrontmatter('people: [Ana]');
    await archiveDirectly(coordinator, page.id);
    const enqueue = vi.spyOn(coordinator, 'enqueue');

    await expect(pageOperations.setCustomPropertyList(page.id, 'people', ['Ana', 'Bo'])).rejects.toThrow(
      /Cannot edit archived page/
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  describe('adding and setting custom properties', () => {
    it.each([
      ['text', { type: 'text', value: null }, 'fresh:'],
      ['number', { type: 'number', value: null }, 'fresh: # number'],
      ['date', { type: 'date', value: null }, 'fresh: # date'],
      ['url', { type: 'url', value: null }, 'fresh: # url'],
      ['boolean', { type: 'boolean', value: false }, 'fresh: false'],
      ['multi-select', { type: 'multi-select', value: [] }, 'fresh: []'],
    ] as const)(
      'addCustomProperty writes an empty %s through the Gate, typed, keeping every other line',
      async (type, property, written) => {
        const { page, other, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'author: Jane\npeople:\n  - Ana\npriority: high'
        );
        const otherBefore = await fileSystem.readFile(other.path);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.addCustomProperty(page.id, 'fresh', property);

        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue.mock.calls[0]![1].kind).toBe('save');
        const content = await fileSystem.readFile(page.path);
        expect(content).toContain(`author: Jane\npeople:\n  - Ana\npriority: high\n${written}`);
        expect(content).toContain('Body text');
        // Reread from what the Gate wrote: still that type, never text.
        const read = readCustomProperties(vault.getPage(page.id)!.metadata.unownedFrontmatter!);
        expect(read.find((p) => p.key === 'fresh')!.type).toBe(type === 'multi-select' ? 'list' : type);
        expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
      }
    );

    it.each([['Due'], ['PRIORITY'], ['priority'], ['tags'], ['Created'], ['  ']])(
      'addCustomProperty rejects %j (case-insensitive duplicate, reserved, or empty) and writes nothing',
      async (name) => {
        const { page, fileSystem, pageOperations } = await setupWithFrontmatter(
          'Priority: high\ndue: 2026-01-01'
        );
        const before = await fileSystem.readFile(page.path);
        const write = vi.spyOn(fileSystem, 'writeFile');

        await expect(
          pageOperations.addCustomProperty(page.id, name, { type: 'text', value: null })
        ).rejects.toThrow();
        expect(write).not.toHaveBeenCalled();
        expect(await fileSystem.readFile(page.path)).toBe(before);
      }
    );

    it('renameCustomProperty uses the same case-insensitive rule', async () => {
      const { page, fileSystem, pageOperations } = await setupWithFrontmatter('Priority: high\nowner: Jane');
      const before = await fileSystem.readFile(page.path);

      await expect(pageOperations.renameCustomProperty(page.id, 'owner', 'priority')).rejects.toThrow(/taken/);
      expect(await fileSystem.readFile(page.path)).toBe(before);

      // Changing only its own letter case is fine.
      await pageOperations.renameCustomProperty(page.id, 'owner', 'Owner');
      expect(await fileSystem.readFile(page.path)).toContain('Owner: Jane');
    });

    it('addCustomProperty and setCustomPropertyValue reject for an archived page, writing nothing', async () => {
      const { page, coordinator, pageOperations } = await setupWithFrontmatter('priority: high');
      await archiveDirectly(coordinator, page.id);
      const enqueue = vi.spyOn(coordinator, 'enqueue');

      await expect(
        pageOperations.addCustomProperty(page.id, 'fresh', { type: 'text', value: null })
      ).rejects.toThrow(/Cannot edit archived page/);
      await expect(
        pageOperations.setCustomPropertyValue(page.id, 'priority', 'text', 'low')
      ).rejects.toThrow(/Cannot edit archived page/);
      expect(enqueue).not.toHaveBeenCalled();
    });

    it('setCustomPropertyValue sets a value through the Gate and keeps every other line', async () => {
      const { page, other, vault, coordinator, fileSystem, pageOperations } = await setupWithFrontmatter(
        'author: Jane\ndue: 2026-01-01\npriority: high',
        'due: 2026-01-01'
      );
      const otherBefore = await fileSystem.readFile(other.path);
      const enqueue = vi.spyOn(coordinator, 'enqueue');

      await pageOperations.setCustomPropertyValue(page.id, 'due', 'date', '2026-10-02');

      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(await fileSystem.readFile(page.path)).toContain('author: Jane\ndue: 2026-10-02\npriority: high');
      expect(readCustomProperties(vault.getPage(page.id)!.metadata.unownedFrontmatter!)[1]).toEqual({
        key: 'due',
        type: 'date',
        value: '2026-10-02',
      });
      expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
    });

    it('clearing a typed value keeps its type after the Gate rewrites the page', async () => {
      const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
        'est: 3\ndue: 2026-01-01\nsite: https://a.example'
      );

      await pageOperations.setCustomPropertyValue(page.id, 'est', 'number', null);
      await pageOperations.setCustomPropertyValue(page.id, 'due', 'date', null);
      await pageOperations.setCustomPropertyValue(page.id, 'site', 'url', null);

      const content = await fileSystem.readFile(page.path);
      expect(content).toContain('est: # number\ndue: # date\nsite: # url');
      expect(readCustomProperties(vault.getPage(page.id)!.metadata.unownedFrontmatter!)).toEqual([
        { key: 'est', type: 'number', value: null },
        { key: 'due', type: 'date', value: null },
        { key: 'site', type: 'url', value: null },
      ]);
    });

    it('a url value written through the Gate reads back as a url, and a value that would read back as text is refused', async () => {
      const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('site: # url');

      await pageOperations.setCustomPropertyValue(page.id, 'site', 'url', 'https://example.com/a');
      expect(readCustomProperties(vault.getPage(page.id)!.metadata.unownedFrontmatter!)[0]).toMatchObject({
        key: 'site',
        type: 'url',
        value: 'https://example.com/a',
      });

      const before = await fileSystem.readFile(page.path);
      for (const bad of ['example.com', 'mailto:a@b.co', 'not a url']) {
        await expect(pageOperations.setCustomPropertyValue(page.id, 'site', 'url', bad)).rejects.toThrow();
      }
      expect(await fileSystem.readFile(page.path)).toBe(before);
    });

    it('setCustomPropertyValue writes nothing for a list, a missing key, or a bad value', async () => {
      const { page, fileSystem, pageOperations } = await setupWithFrontmatter('people: [Ana]\nest: 3');
      const before = await fileSystem.readFile(page.path);

      await expect(pageOperations.setCustomPropertyValue(page.id, 'people', 'text', 'x')).rejects.toThrow();
      await expect(pageOperations.setCustomPropertyValue(page.id, 'missing', 'text', 'x')).rejects.toThrow();
      await expect(
        pageOperations.setCustomPropertyValue(page.id, 'est', 'number', Number.NaN)
      ).rejects.toThrow();
      expect(await fileSystem.readFile(page.path)).toBe(before);
    });
  });

  describe('the Properties model (ADR-058: a property is declared by its frontmatter key)', () => {
    const listedOf = (vault: any, id: string) =>
      readListedSystemProperties(vault.getPage(id)!.metadata.frontmatterEntryOrder);
    const linesOf = (vault: any, id: string) => vault.getPage(id)!.metadata.unownedFrontmatter ?? [];

    describe('the order of the Properties list is the physical order of the frontmatter entries', () => {
      const sequenceOf = (vault: any, id: string) =>
        readPropertySequence({
          lines: vault.getPage(id)!.metadata.unownedFrontmatter ?? [],
          order: vault.getPage(id)!.metadata.frontmatterEntryOrder,
        }).map((ref) => ref.key);
      /** What a fresh start would read: the Markdown file parsed again, not the in-memory page. */
      const reloaded = async (fileSystem: any, path: string) => {
        const { frontmatter } = new FrontmatterParser().parse(await fileSystem.readFile(path));

        return {
          sequence: readPropertySequence({ lines: frontmatter.unownedLines ?? [], order: frontmatter.entryOrder }).map((ref) => ref.key),
          // The entries Clutter always keeps (a bare test note gains them on its first save) are not what these
          // tests are about.
          entries: (frontmatter.entryOrder ?? []).filter((entry) => !['id', 'created', 'modified', 'favorite', 'status'].includes(entry)),
        };
      };

      it('reorderProperties moves the whole entry in one save — a nested mapping with its key line — and it survives reloading the file', async () => {
        const { page, other, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'tags:\n  - work\nproject:\n  name: Clutter\n  settings:\n    priority: high\nOwner: Vikram',
          'priority: low'
        );
        const otherBefore = await fileSystem.readFile(other.path);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.reorderProperties(page.id, ['Owner', 'tags', 'project'], 'Owner');

        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue.mock.calls[0]![1].kind).toBe('save');
        const content = await fileSystem.readFile(page.path);
        expect(content).toContain('Owner: Vikram\ntags:\n  - work\nproject:\n  name: Clutter\n  settings:\n    priority: high\n');
        expect(content).not.toContain('properties');
        expect(content).toContain('Body text');
        expect(sequenceOf(vault, page.id)).toEqual(['Owner', 'tags', 'project']);
        expect((await reloaded(fileSystem, page.path)).sequence).toEqual(['Owner', 'tags', 'project']);
        expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
      });

      it('moving a property changes nothing but the order of the entries', async () => {
        const { page, vault, pageOperations } = await setupWithFrontmatter('A: 1\ntags:\n  - x');

        await pageOperations.reorderProperties(page.id, ['tags', 'A'], 'tags');

        expect(sequenceOf(vault, page.id)).toEqual(['tags', 'A']);
        expect(vault.getPage(page.id)!.metadata.unownedFrontmatter).toEqual(['A: 1']);
        expect(vault.getPage(page.id)!.metadata.tags).toEqual(['x']);
      });

      it('adding a system property with no entry appends its entry after the others (an empty list); Tags then shows last', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('A: 1\nB: 2');

        await pageOperations.addSystemProperty(page.id, 'tags');

        const content = await fileSystem.readFile(page.path);
        expect(content).toContain('B: 2\ntags: []\n');
        expect(sequenceOf(vault, page.id).slice(0, 3)).toEqual(['A', 'B', 'tags']);
        expect((await reloaded(fileSystem, page.path)).entries.slice(-1)).toEqual(['tags']);
      });

      it('with its entry already there it is already listed: nothing is written, nothing duplicated or moved', async () => {
        const { page, fileSystem, pageOperations } = await setupWithFrontmatter('tags:\n  - x\nA: 1');
        const before = await fileSystem.readFile(page.path);
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.addSystemProperty(page.id, 'tags');

        expect(write).not.toHaveBeenCalled();
        expect(await fileSystem.readFile(page.path)).toBe(before);
      });

      it('removing a system property deletes its entry; adding it again declares an empty one at the end', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('A: 1\ntags:\n  - x\nB: 2');

        await pageOperations.removeSystemProperty(page.id, 'tags');
        expect(await fileSystem.readFile(page.path)).not.toContain('tags');
        expect((await reloaded(fileSystem, page.path)).entries).toEqual(['A', 'B']);

        await pageOperations.addSystemProperty(page.id, 'tags');

        expect((await reloaded(fileSystem, page.path)).entries).toEqual(['A', 'B', 'tags']);
        expect(vault.getPage(page.id)!.metadata.tags).toEqual([]);
      });

      it('opening or reading a note writes nothing — whatever the order of its entries', async () => {
        const { page, coordinator, fileSystem, pageOperations } = await setupWithFrontmatter('A: 1\ncreated: true\nB: 2');
        const before = await fileSystem.readFile(page.path);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.open(page.id);

        expect(enqueue).not.toHaveBeenCalled();
        expect(await fileSystem.readFile(page.path)).toBe(before);
      });

      it('an order that changes nothing writes nothing', async () => {
        const { page, pageOperations, fileSystem } = await setupWithFrontmatter('A: 1\nB: 2');
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.reorderProperties(page.id, ['A', 'B']);
        await pageOperations.reorderProperties(page.id, ['ghost']);

        expect(write).not.toHaveBeenCalled();
      });

      it('rejects for an archived page, writing nothing', async () => {
        const { page, coordinator, pageOperations } = await setupWithFrontmatter('a: 1\nb: 2');
        await archiveDirectly(coordinator, page.id);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await expect(pageOperations.reorderProperties(page.id, ['b', 'a'])).rejects.toThrow(/Cannot edit archived page/);
        expect(enqueue).not.toHaveBeenCalled();
      });

      it('a failed save leaves the page and the file as they were', async () => {
        const { page, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter('a: 1\nb: 2');
        const before = await fileSystem.readFile(page.path);
        const entriesBefore = vault.getPage(page.id)!.metadata.frontmatterEntryOrder;
        const original = coordinator.enqueue.bind(coordinator);
        vi.spyOn(coordinator, 'enqueue').mockImplementation(((id: string, operation: any) =>
          operation.kind === 'save' ? Promise.reject(new Error('disk full')) : original(id, operation)) as any);

        await expect(pageOperations.reorderProperties(page.id, ['b', 'a'], 'b')).rejects.toThrow('disk full');

        expect(vault.getPage(page.id)!.metadata.frontmatterEntryOrder).toEqual(entriesBefore);
        expect(sequenceOf(vault, page.id)).toEqual(['a', 'b']);
        expect(await fileSystem.readFile(page.path)).toBe(before);
      });

      it('a renamed property keeps its entry where it is; a deleted one leaves; a recreated one goes last', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('a: 1\nb: 2\nc: 3');

        await pageOperations.renameCustomProperty(page.id, 'b', 'bb');
        expect(sequenceOf(vault, page.id)).toEqual(['a', 'bb', 'c']);

        await pageOperations.deleteCustomProperty(page.id, 'a');
        await pageOperations.addCustomProperty(page.id, 'a', { type: 'text', value: 'x' });

        expect(sequenceOf(vault, page.id)).toEqual(['bb', 'c', 'a']);
        expect((await reloaded(fileSystem, page.path)).sequence).toEqual(['bb', 'c', 'a']);
      });

      it('a property whose name contains a colon is added, edited, reordered, renamed and deleted under that exact name, and reloads from the file', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane');
        const keys = async () =>
          readCustomProperties(new FrontmatterParser().parse(await fileSystem.readFile(page.path)).frontmatter.unownedLines ?? []).map((property) => [property.key, property.value]);

        await pageOperations.addCustomProperty(page.id, 'Project: Name', { type: 'text', value: 'Clutter' });
        expect(await fileSystem.readFile(page.path)).toContain('"Project: Name": Clutter');
        expect(await keys()).toEqual([['author', 'Jane'], ['Project: Name', 'Clutter']]);

        await pageOperations.setCustomPropertyValue(page.id, 'Project: Name', 'text', 'Other');
        expect(await keys()).toEqual([['author', 'Jane'], ['Project: Name', 'Other']]);

        await pageOperations.reorderProperties(page.id, ['Project: Name', 'author'], 'Project: Name');
        expect(sequenceOf(vault, page.id)).toEqual(['Project: Name', 'author']);
        expect((await reloaded(fileSystem, page.path)).sequence).toEqual(['Project: Name', 'author']);

        await pageOperations.renameCustomProperty(page.id, 'Project: Name', 'Project: Title');
        expect((await reloaded(fileSystem, page.path)).sequence).toEqual(['Project: Title', 'author']);

        await pageOperations.deleteCustomProperty(page.id, 'Project: Title');
        expect(await keys()).toEqual([['author', 'Jane']]);
        expect(await fileSystem.readFile(page.path)).not.toContain('Project');
      });
    });

    describe('addSystemProperty', () => {
      it.each(['tags', 'aliases', 'created', 'modified'] as const)(
        'declares %s by its key through the Gate in one save — no configuration is written, nothing else is touched',
        async (key) => {
          const { page, other, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
            'author: Jane\npriority: high',
            'priority: low'
          );
          const otherBefore = await fileSystem.readFile(other.path);
          const enqueue = vi.spyOn(coordinator, 'enqueue');

          await pageOperations.addSystemProperty(page.id, key);

          expect(enqueue).toHaveBeenCalledTimes(1);
          expect(enqueue.mock.calls[0]![1].kind).toBe('save');
          const content = await fileSystem.readFile(page.path);
          // The key is the declaration: a list gets an empty list, a date gets `true` (no date is ever written).
          const entry = key === 'tags' || key === 'aliases' ? `${key}: []\n` : `${key}: true\n`;
          expect(content).toContain(`author: Jane\npriority: high\n${entry}favorite: false\nstatus: active`);
          expect(content).not.toContain('properties');
          expect(content).not.toContain('showProperties');
          expect(content).toContain('Body text');
          expect(listedOf(vault, page.id)).toEqual([key]);
          expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
        }
      );

      it('a declared Created / Last edited survives later saves, and writes no date into the file', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane');

        await pageOperations.addSystemProperty(page.id, 'created');
        await pageOperations.open(page.id);
        await pageOperations.save(page.id, 'An edit of the body.');
        await pageOperations.updateMetadata(page.id, { description: 'd' });

        const content = await fileSystem.readFile(page.path);
        expect(content).toMatch(/^created: true$/m);
        expect(content).not.toMatch(/^created: \d/m);
        expect(content).not.toMatch(/^modified:/m);
        expect(listedOf(vault, page.id)).toEqual(['created']);
      });

      it('an existing value is untouched: only a missing one is declared empty', async () => {
        const { page, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane');

        await pageOperations.addSystemProperty(page.id, 'tags');
        await pageOperations.addSystemProperty(page.id, 'aliases');

        const content = await fileSystem.readFile(page.path);
        expect(content).toContain('author: Jane');
        expect(content).toContain('tags: []');
        expect(content).toContain('aliases: []');
      });

      it('lifts an explicit `showProperties: false`, so choosing a property makes the section appear, in the same save', async () => {
        const { page, coordinator, vault, pageOperations } = await setupWithFrontmatter(
          'showProperties: false\ntags:\n  - x'
        );
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.addSystemProperty(page.id, 'created');

        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(isPropertiesSectionHidden(linesOf(vault, page.id))).toBe(false);
        expect(listedOf(vault, page.id)).toEqual(['tags', 'created']);
        expect(linesOf(vault, page.id).join('\n')).not.toContain('showProperties');
      });

      it('already listed in a visible section is a no-op without a write', async () => {
        const { page, pageOperations, fileSystem } = await setupWithFrontmatter('tags:\n  - x');
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.addSystemProperty(page.id, 'tags');

        expect(write).not.toHaveBeenCalled();
      });

      it('recognizes keys case-insensitively, and rejects custom keys, lastOpened, archived and unknown pages with no write', async () => {
        const { page, coordinator, pageOperations, fileSystem } = await setupWithFrontmatter('priority: high\nTags:\n  - x');
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.addSystemProperty(page.id, 'tags');
        expect(write).not.toHaveBeenCalled();

        for (const key of ['priority', 'properties', 'showProperties', 'lastOpened']) {
          await expect(pageOperations.addSystemProperty(page.id, key as 'tags')).rejects.toThrow(/not a system property/);
        }
        await expect(pageOperations.addSystemProperty('nope', 'tags')).rejects.toThrow(/Page not found/);
        expect(write).not.toHaveBeenCalled();

        await archiveDirectly(coordinator, page.id);
        await expect(pageOperations.addSystemProperty(page.id, 'created')).rejects.toThrow(/Cannot edit archived page/);
      });
    });

    describe('removeSystemProperty — removes the key and its value', () => {
      it.each([
        ['tags', 'tags:\n  - work\n  - home'],
        ['aliases', 'aliases:\n  - Alt'],
      ] as const)('%s: its entry and value leave the frontmatter, in one save; everything else stays', async (key, valueYaml) => {
        const { page, other, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          `${valueYaml}\nauthor: Jane\ncreated: true`,
          'priority: low'
        );
        const otherBefore = await fileSystem.readFile(other.path);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.removeSystemProperty(page.id, key);

        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue.mock.calls[0]![1].kind).toBe('save');
        const content = await fileSystem.readFile(page.path);
        expect(content).not.toContain(valueYaml);
        expect(content).toContain('author: Jane');
        expect(content).toContain('created: true');
        expect(listedOf(vault, page.id)).toEqual(['created']);
        expect(vault.getPage(page.id)!.metadata[key]).toEqual([]);
        expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
      });

      it.each(['created', 'modified'] as const)('%s: its entry and value leave the frontmatter; the other date and the tags stay', async (key) => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'tags:\n  - work\nauthor: Jane\ncreated: true\nmodified: true'
        );
        const keep = key === 'created' ? 'modified' : 'created';

        await pageOperations.removeSystemProperty(page.id, key);

        const content = await fileSystem.readFile(page.path);
        expect(content).not.toMatch(new RegExp(`^${key}:`, 'm'));
        expect(content).toMatch(new RegExp(`^${keep}: true`, 'm'));
        expect(listedOf(vault, page.id)).toEqual(['tags', keep]);
        expect(vault.getPage(page.id)!.metadata.tags).toEqual(['work']);
      });

      it('removing the last declared system property leaves no configuration — custom properties are still displayed', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('tags:\n  - work\nauthor: Jane');

        await pageOperations.removeSystemProperty(page.id, 'tags');

        const content = await fileSystem.readFile(page.path);
        expect(content).not.toContain('properties');
        expect(content).not.toContain('showProperties');
        expect(content).toContain('author: Jane');
        expect(listedOf(vault, page.id)).toEqual([]);
        expect(readCustomProperties(linesOf(vault, page.id)).map((property) => property.key)).toEqual(['author']);
      });

      it('not listed is a no-op; custom keys, lastOpened, archived and unknown pages are rejected with no write', async () => {
        const { page, coordinator, pageOperations, fileSystem } = await setupWithFrontmatter('priority: high\ncreated: true');
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.removeSystemProperty(page.id, 'tags');
        expect(write).not.toHaveBeenCalled();

        for (const key of ['priority', 'properties', 'showProperties', 'lastOpened']) {
          await expect(pageOperations.removeSystemProperty(page.id, key as 'tags')).rejects.toThrow(/can be removed/);
        }
        await expect(pageOperations.removeSystemProperty('nope', 'tags')).rejects.toThrow(/Page not found/);
        expect(write).not.toHaveBeenCalled();

        await archiveDirectly(coordinator, page.id);
        await expect(pageOperations.removeSystemProperty(page.id, 'created')).rejects.toThrow(/Cannot edit archived page/);
      });

      it('removes the entry under the file’s own spelling of the key too: a `Tags:` entry leaves with its value', async () => {
        const { page, fileSystem, pageOperations } = await setupWithFrontmatter('Tags:\n  - work\ncreated: true');

        await pageOperations.removeSystemProperty(page.id, 'tags');

        const content = await fileSystem.readFile(page.path);
        expect(content).not.toMatch(/tags:/i);
        expect(content).not.toContain('work');
      });
    });

    describe('custom properties', () => {
      it('addCustomProperty is one save: the property appears because its key exists — nothing is listed for it', async () => {
        const { page, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane');
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.addCustomProperty(page.id, 'Due date', { type: 'date', value: null });

        expect(enqueue).toHaveBeenCalledTimes(1);
        const content = await fileSystem.readFile(page.path);
        expect(content).toContain('author: Jane\nDue date: # date');
        expect(content).not.toContain('properties');
        expect(readCustomProperties(linesOf(vault, page.id)).at(-1)).toEqual({ key: 'Due date', type: 'date', value: null });
      });

      it('addCustomProperty lifts an explicit hide in the same save', async () => {
        const { page, vault, pageOperations } = await setupWithFrontmatter('author: Jane\nshowProperties: false\ntags: []');

        await pageOperations.addCustomProperty(page.id, 'Due date', { type: 'date', value: null });

        expect(isPropertiesSectionHidden(linesOf(vault, page.id))).toBe(false);
        expect(linesOf(vault, page.id)).toEqual(['author: Jane', 'Due date: # date']);
        expect(listedOf(vault, page.id)).toEqual(['tags']);
      });

      it('renameCustomProperty changes only the key', async () => {
        const { page, vault, pageOperations } = await setupWithFrontmatter('priority: high\ntags:\n  - x');

        await pageOperations.renameCustomProperty(page.id, 'priority', 'importance');

        expect(linesOf(vault, page.id)).toEqual(['importance: high']);
        expect(listedOf(vault, page.id)).toEqual(['tags']);
      });

      it('deleteCustomProperty removes the actual frontmatter key and its value in one save, keeping everything else', async () => {
        const { page, other, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'author: Jane\npeople:\n  - Ana\n  - Bo\npriority: high\ntags:\n  - x',
          'people:\n  - Zed'
        );
        const otherBefore = await fileSystem.readFile(other.path);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.deleteCustomProperty(page.id, 'people');

        expect(enqueue).toHaveBeenCalledTimes(1);
        const content = await fileSystem.readFile(page.path);
        expect(content).toContain('author: Jane\npriority: high\ntags:\n  - x');
        expect(content).not.toContain('people');
        expect(content).not.toContain('Ana');
        expect(content).toContain('Body text');
        expect(readCustomProperties(linesOf(vault, page.id)).map((p) => p.key)).toEqual(['author', 'priority']);
        expect(listedOf(vault, page.id)).toEqual(['tags']);
        expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
      });

      it('deleting the last custom property leaves no configuration behind', async () => {
        const { page, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane');
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.deleteCustomProperty(page.id, 'author');

        expect(enqueue).toHaveBeenCalledTimes(1);
        const content = await fileSystem.readFile(page.path);
        for (const gone of ['properties', 'showProperties', 'author']) {
          expect(content).not.toContain(gone);
        }
        expect(listedOf(vault, page.id)).toEqual([]);
      });

      it('rejects a missing key, a system key, `properties` / `showProperties`, or an archived page, writing nothing', async () => {
        const { page, coordinator, fileSystem, pageOperations } = await setupWithFrontmatter('priority: high\ntags:\n  - x');
        const before = await fileSystem.readFile(page.path);
        const write = vi.spyOn(fileSystem, 'writeFile');

        for (const key of ['missing', 'tags', 'created', 'properties', 'showProperties']) {
          await expect(pageOperations.deleteCustomProperty(page.id, key)).rejects.toThrow(/No custom property/);
        }
        expect(write).not.toHaveBeenCalled();
        expect(await fileSystem.readFile(page.path)).toBe(before);

        await archiveDirectly(coordinator, page.id);
        await expect(pageOperations.deleteCustomProperty(page.id, 'priority')).rejects.toThrow(/Cannot edit archived page/);
      });
    });

    describe('deleteAllProperties', () => {
      it('removes every property in one save — custom ones and the system ones with their values — and the configuration, keeping the body and other pages', async () => {
        const { page, other, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'tags:\n  - work\nauthor: Jane\npeople:\n  - Ana\nshowProperties: false\ncreated: true',
          'people:\n  - Zed'
        );
        const otherBefore = await fileSystem.readFile(other.path);
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.deleteAllProperties(page.id);

        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue.mock.calls[0]![1].kind).toBe('save');
        const content = await fileSystem.readFile(page.path);
        for (const gone of ['author', 'people', 'Ana', 'showProperties', 'tags', 'work', 'created:']) {
          expect(content).not.toContain(gone);
        }
        expect(content).toContain('Body text');
        expect(vault.getPage(page.id)!.metadata.tags).toEqual([]);
        expect(readCustomProperties(linesOf(vault, page.id))).toEqual([]);
        expect(linesOf(vault, page.id)).toEqual([]);
        expect(listedOf(vault, page.id)).toEqual([]);
        expect(await fileSystem.readFile(other.path)).toBe(otherBefore);
      });

      it('on a page already without properties writes nothing, and rejects an archived or unknown page', async () => {
        const { page, coordinator, pageOperations, fileSystem } = await setupWithFrontmatter('');
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.deleteAllProperties(page.id);
        expect(write).not.toHaveBeenCalled();

        await expect(pageOperations.deleteAllProperties('nope')).rejects.toThrow(/Page not found/);
        await archiveDirectly(coordinator, page.id);
        await expect(pageOperations.deleteAllProperties(page.id)).rejects.toThrow(/Cannot edit archived page/);
      });
    });

    describe('the Properties section (showProperties)', () => {
      it('hiding writes only `showProperties: false` — every property and value stays', async () => {
        const { page, coordinator, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'tags:\n  - work\nauthor: Jane\ncreated: true'
        );
        const enqueue = vi.spyOn(coordinator, 'enqueue');

        await pageOperations.setPropertiesSectionHidden(page.id, true);

        expect(enqueue).toHaveBeenCalledTimes(1);
        const content = await fileSystem.readFile(page.path);
        expect(content).toContain('showProperties: false');
        expect(content).toContain('tags:\n  - work\nauthor: Jane');
        expect(content).toContain('created: true');
        expect(isPropertiesSectionHidden(linesOf(vault, page.id))).toBe(true);
        expect(listedOf(vault, page.id)).toEqual(['tags', 'created']);
        expect(vault.getPage(page.id)!.metadata.tags).toEqual(['work']);
      });

      it('hiding, showing and reordering keep nested mappings, arrays and unrelated custom frontmatter byte-identical', async () => {
        const body =
          'project:\n  name: Clutter\n  settings:\n    priority: high\nPeople:\n  - Ana\n  - "Bo, Jr."\nnote: keep # a comment\ntags:\n  - work';
        const { page, fileSystem, pageOperations } = await setupWithFrontmatter(body);

        await pageOperations.setPropertiesSectionHidden(page.id, true);
        await pageOperations.setPropertiesSectionHidden(page.id, false);
        await pageOperations.reorderProperties(page.id, ['note', 'project', 'People', 'tags'], 'note');
        await pageOperations.reorderProperties(page.id, ['project', 'People', 'note', 'tags'], 'note');

        const content = await fileSystem.readFile(page.path);
        expect(content).toContain(body);
        expect(content).not.toContain('showProperties');
      });

      it('showing removes the entry — `showProperties: true` is never written — and leaves everything else', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter(
          'author: Jane\nshowProperties: false\ntags:\n  - x'
        );

        await pageOperations.setPropertiesSectionHidden(page.id, false);

        const content = await fileSystem.readFile(page.path);
        expect(content).not.toContain('showProperties');
        expect(content).toContain('author: Jane\ntags:\n  - x');
        expect(isPropertiesSectionHidden(linesOf(vault, page.id))).toBe(false);
      });

      it('hide then show round-trips to the original frontmatter', async () => {
        const { page, vault, fileSystem, pageOperations } = await setupWithFrontmatter('author: Jane\ntags:\n  - x');
        const original = [...linesOf(vault, page.id)];
        const before = await fileSystem.readFile(page.path);

        await pageOperations.setPropertiesSectionHidden(page.id, true);
        await pageOperations.setPropertiesSectionHidden(page.id, false);

        expect(linesOf(vault, page.id)).toEqual(original);
        expect(await fileSystem.readFile(page.path)).toBe(before.replace(/\nfavorite: false\nstatus: active/, '\nfavorite: false\nstatus: active'));
      });

      it('setting what it already is writes nothing; `showProperties: true` counts as shown and is left as written', async () => {
        const { page, vault, pageOperations, fileSystem } = await setupWithFrontmatter('showProperties: true\ntags: []');
        const write = vi.spyOn(fileSystem, 'writeFile');

        await pageOperations.setPropertiesSectionHidden(page.id, false);
        expect(write).not.toHaveBeenCalled();
        expect(linesOf(vault, page.id)).toEqual(['showProperties: true']);

        await pageOperations.setPropertiesSectionHidden(page.id, true);
        expect(write).toHaveBeenCalledTimes(1);

        await pageOperations.setPropertiesSectionHidden(page.id, true);
        expect(write).toHaveBeenCalledTimes(1);
      });

      it('rejects for an archived or unknown page, writing nothing', async () => {
        const { page, coordinator, pageOperations } = await setupWithFrontmatter('author: Jane');
        await expect(pageOperations.setPropertiesSectionHidden('nope', true)).rejects.toThrow(/Page not found/);
        await archiveDirectly(coordinator, page.id);
        await expect(pageOperations.setPropertiesSectionHidden(page.id, true)).rejects.toThrow(/Cannot edit archived page/);
      });
    });

    it('exposes exactly the current property operations: no per-property hide, no hidden-custom show, no visibility setter', () => {
      const names = Object.getOwnPropertyNames(PageOperations.prototype);

      expect(names).toEqual(
        expect.arrayContaining([
          'addSystemProperty',
          'removeSystemProperty',
          'setPropertiesSectionHidden',
          'deleteCustomProperty',
          'deleteAllProperties',
        ])
      );
      for (const gone of ['hideProperty', 'showProperty', 'setPropertiesSectionVisibility', 'setPropertyVisibility']) {
        expect(names).not.toContain(gone);
      }
    });
  });

  it('an unchanged name is a no-op', async () => {
    const { page, fileSystem, pageOperations } = await setupWithFrontmatter('priority: high');
    const before = await fileSystem.readFile(page.path);

    await pageOperations.renameCustomProperty(page.id, 'priority', ' priority ');

    expect(await fileSystem.readFile(page.path)).toBe(before);
  });

  it('rejects for an archived page', async () => {
    const { page, coordinator, pageOperations } = await setupWithFrontmatter('priority: high');
    await archiveDirectly(coordinator, page.id);

    await expect(pageOperations.renameCustomProperty(page.id, 'priority', 'importance')).rejects.toThrow(
      /Cannot edit archived page/
    );
  });
});

describe('PageOperations: differently-cased system keys are preserved until edited', () => {
  function setupFromFile(yaml: string) {
    const parsed = new FrontmatterParser().parse(`---\nid: page-1\n${yaml}\n---\nBody`);
    const page = new PageBuilder().build({
      parentId: null,
      page: {
        path: `${ROOT}/Note.md`,
        directoryPath: ROOT,
        frontmatter: parsed.frontmatter,
        frontmatterAnalysis: parsed.frontmatterAnalysis,
        content: parsed.body,
        analysis: parsed.analysis,
      },
    });
    return { page, ...setup(page) };
  }

  it('an unrelated edit keeps `Tags:`; editing Tags canonicalizes only that key — and unlisting a property never rewrites it', async () => {
    const { page, fileSystem, pageOperations } = setupFromFile(
      'Tags:\n  - work\nCREATED: 2026-01-01T00:00:00.000Z\nproperties:\n  visible:\n    - tags\n    - created'
    );

    await pageOperations.removeSystemProperty(page.id, 'created');
    let content = await fileSystem.readFile(page.path);
    expect(content).toContain('Tags:\n  - work');
    expect(content).not.toMatch(/^tags:/m);

    await pageOperations.updateMetadata(page.id, { tags: ['work', 'home'] });
    content = await fileSystem.readFile(page.path);
    expect(content).toMatch(/^tags:\n {2}- work\n {2}- home/m);
    expect(content).not.toContain('Tags:');
  });

  it('an unrelated edit keeps `Aliases:`; editing Aliases writes `aliases:` (other spellings kept)', async () => {
    const { page, fileSystem, pageOperations } = setupFromFile('Aliases:\n  - UX\nFavorite: true');

    // Unrelated metadata edit, then an unrelated body edit.
    await pageOperations.updateMetadata(page.id, { description: 'Notes' });
    await pageOperations.mutateBody(page.id, (markdown) => `${markdown}\nMore`);

    let content = await fileSystem.readFile(page.path);
    expect(content).toContain('Aliases:\n  - UX');
    expect(content).toContain('Favorite: true');
    expect(content).not.toMatch(/^aliases:/m);

    // The first intentional edit of Aliases canonicalizes only that key.
    await pageOperations.updateMetadata(page.id, { aliases: ['UX', 'User Experience'] });

    content = await fileSystem.readFile(page.path);
    expect(content).toContain('aliases:\n  - UX\n  - User Experience');
    expect(content).not.toMatch(/^Aliases:/m);
    expect(content).toContain('Favorite: true');
  });

  it('editing one differently-cased property canonicalizes it even when its value is unchanged in kind', async () => {
    const { page, fileSystem, pageOperations } = setupFromFile('FAVORITE: false');

    await pageOperations.updateMetadata(page.id, { favorite: true });

    const content = await fileSystem.readFile(page.path);
    expect(content).toContain('favorite: true');
    expect(content).not.toContain('FAVORITE');
  });
});

describe('PageOperations.save(): round-trip and failure behavior', () => {
  it('preserves the page id and updates the markdown body on disk and in the vault', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    await pageOperations.save(page.id, 'Edited body');

    expect(await fileSystem.readFile(page.path)).toContain('Edited body');
    const updated = vault.getPage(page.id);
    expect(updated!.id).toBe(page.id);
    expect(updated!.source.markdown).toBe('Edited body');
  });

  it('preserves unrelated metadata (icon, favorite) across a content-only save', async () => {
    const page = buildPage({ icon: '📝', favorite: true });
    const { vault, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    await pageOperations.save(page.id, 'New content');

    const updated = vault.getPage(page.id)!;
    expect(updated.metadata.icon).toBe('📝');
    expect(updated.metadata.favorite).toBe(true);
  });

  it('re-derives analysis (tags/tasks) from the newly saved markdown', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    await pageOperations.save(page.id, 'New body #project\n- [ ] follow up');

    const updated = vault.getPage(page.id)!;
    expect(updated.analysis.tags.map((t) => t.name)).toContain('project');
    expect(updated.analysis.tasks).toHaveLength(1);
    expect(Array.from(vault.tags()).map((t) => t.name)).toContain('project');
  });

  it('marks the session saved and clean after a successful save', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await pageOperations.open(page.id);
    await pageOperations.save(page.id, 'New content');

    const session = pageOperations.getSession(page.id)!;
    expect(session.state).toBe(DocumentState.Clean);
    expect(session.isDirty).toBe(false);
  });

  // Note: the pre-consolidation PersistenceService.save(session, revision)
  // took an externally-supplied revision, so a caller could pass a stale
  // one — exercised by a dedicated "no-op when the supplied revision is
  // stale" test. PageOperations.save(pageId, markdown) commits and captures
  // its own revision internally; there is no longer a seam for a caller to
  // supply a stale revision at all, so that scenario is not merely
  // untested, it's structurally unreachable now. This is a strengthening
  // (impossible by construction beats guarded-at-runtime), not a coverage
  // loss — recorded in ADR-012.

  it('rejects immediately, before any write, when the page no longer exists when save() is called', async () => {
    // This is a strictly earlier-firing guard than the Gate's own
    // replacePage-after-write abandon path (see the "removed while the
    // write is in flight" test below) — save()'s own vault existence check
    // (inherited from PageApplicationService.updateMarkdown) catches this
    // case before ever committing a transaction or reaching the Gate.
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);
    const diskBefore = await fileSystem.readFile(page.path);

    await pageOperations.open(page.id);
    vault.removePage(page.id);

    await expect(pageOperations.save(page.id, 'New content')).rejects.toThrow(
      /Page not found/
    );

    expect(await fileSystem.readFile(page.path)).toBe(diskBefore);
  });

  it('propagates writeFile failures, marks the session SaveError, and does not touch the vault', async () => {
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);
    fileSystem.writeFile = async () => {
      throw new Error('disk full');
    };

    await pageOperations.open(page.id);

    await expect(pageOperations.save(page.id, 'New content')).rejects.toThrow(
      'disk full'
    );

    expect(pageOperations.getSession(page.id)!.state).toBe(
      DocumentState.SaveError
    );
    expect(vault.getPage(page.id)!.source.markdown).toBe('Original body');
  });

  it('resolves cleanly, without an uncaught rejection, when the page is removed while the write is in flight', async () => {
    // Removal must happen mid-write, not before save() is even called —
    // save()'s own up-front existence check (inherited from
    // PageApplicationService.updateMarkdown) would otherwise reject with
    // "Page not found" before ever reaching the Gate at all, which is a
    // different, earlier-firing guard than the one this test targets: the
    // Gate's own replacePage-after-write abandon path, for a page that
    // vanishes only after its save was already queued and its write
    // already started. In that window the write itself still lands on disk
    // (at-least-once write semantics — the same tradeoff already accepted
    // for the Gate's `create` kind, see ADR-011); what must not happen is
    // an uncaught rejection or a Vault left out of sync with what's on
    // disk, and the session must end up reflecting the failure.
    const page = buildPage();
    const { vault, fileSystem, pageOperations } = setup(page);
    let releaseWrite!: () => void;
    const originalWriteFile = fileSystem.writeFile.bind(fileSystem);
    fileSystem.writeFile = async (path: string, contents: string) => {
      await new Promise<void>((resolve) => {
        releaseWrite = resolve;
      });
      return originalWriteFile(path, contents);
    };

    await pageOperations.open(page.id);
    const savePromise = pageOperations.save(page.id, 'New content');

    await vi.waitFor(() => expect(releaseWrite).toBeDefined());
    vault.removePage(page.id);
    releaseWrite();

    await expect(savePromise).resolves.toBeUndefined();

    expect(pageOperations.getSession(page.id)!.state).toBe(
      DocumentState.SaveError
    );
    expect(vault.getPage(page.id)).toBeUndefined();
    expect(await fileSystem.readFile(page.path)).toContain('New content');
  });
});

describe('PageOperations.save(): concurrent saves on the same page', () => {
  it('two overlapping saves for the same page resolve in call order, vault reflects the last write', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.open(page.id);

    const saveA = pageOperations.save(page.id, 'Revision A');
    const saveB = pageOperations.save(page.id, 'Revision B');

    await Promise.all([saveA, saveB]);

    const session = pageOperations.getSession(page.id)!;
    expect(vault.getPage(page.id)!.source.markdown).toBe('Revision B');
    expect(session.isDirty).toBe(false);
    expect(session.savedRevision.markdown).toBe('Revision B');
  });

  it('a stale completion does not mark the session saved with an old revision', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await pageOperations.open(page.id);

    const saveA = pageOperations.save(page.id, 'Revision A');
    const saveB = pageOperations.save(page.id, 'Revision B');
    await Promise.all([saveA, saveB]);

    const session = pageOperations.getSession(page.id)!;
    expect(session.savedRevision.markdown).toBe('Revision B');
    expect(session.savedRevision.markdown).not.toBe('Revision A');
  });
});

function makeFolder(id: string, path: string): Folder {
  return {
    id,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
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
}

describe('PageOperations.create() — body, description and Templates (Create template)', () => {
  const templatesFolder = (): Folder => ({
    ...makeFolder('templates', `${ROOT}/Templates`),
    name: 'Templates',
  });

  it('writes the given body and description in the same create, with a fresh page identity', async () => {
    const source = buildPage();
    const { vault, workspace, pageOperations } = setup(source, undefined, [makeArchiveFolder(), templatesFolder()]);

    const newId = await pageOperations.create({
      folderId: 'templates',
      title: 'Standup',
      body: '# Agenda\n\n- [ ] item',
      description: 'Weekly sync',
      activate: false,
    });

    const created = vault.getPage(newId)!;
    expect(created.id).not.toBe(source.id);
    expect(created.path).toBe(`${ROOT}/Templates/Standup.md`);
    expect(created.parentId).toBe('templates');
    expect(created.source.markdown).toContain('# Agenda');
    expect(created.metadata.description).toBe('Weekly sync');
    // activate: false — nothing opens, nothing navigates.
    expect(workspace.isPageOpen(newId)).toBe(false);
    expect(workspace.activePageId).not.toBe(newId);
  });

  it('a page created inside Templates is a Template: it carries the kind marker (ADR-041)', async () => {
    const source = buildPage();
    const { vault, pageOperations } = setup(source, undefined, [makeArchiveFolder(), templatesFolder()]);

    const newId = await pageOperations.create({ folderId: 'templates', title: 'Standup', activate: false });

    expect(vault.getPage(newId)!.metadata.unownedFrontmatter ?? []).toContain('kind: template');
  });

  it('a page created outside Templates gets no template marker', async () => {
    const source = buildPage();
    const { vault, pageOperations } = setup(source);

    const newId = await pageOperations.create({ folderId: null, title: 'Plain', activate: false });

    expect((vault.getPage(newId)!.metadata.unownedFrontmatter ?? []).some((line) => line.startsWith('kind'))).toBe(false);
  });

  it('creating never touches the source page', async () => {
    const source = buildPage();
    const { vault, pageOperations } = setup(source, undefined, [makeArchiveFolder(), templatesFolder()]);
    const before = JSON.stringify(vault.getPage(source.id));

    await pageOperations.create({ folderId: 'templates', title: 'Copy', body: source.source.markdown, activate: false });

    expect(JSON.stringify(vault.getPage(source.id))).toBe(before);
    expect(vault.getPage(source.id)!.path).toBe(source.path);
  });

  it('canCreate refuses an exact sibling title in that folder, case-insensitively, and allows a free or blank one', async () => {
    const source = buildPage();
    const { pageOperations } = setup(source, undefined, [makeArchiveFolder(), templatesFolder()]);
    await pageOperations.create({ folderId: 'templates', title: 'Standup', activate: false });

    expect(pageOperations.canCreate('templates', 'Standup')).toBe(false);
    expect(pageOperations.canCreate('templates', 'standup')).toBe(false);
    expect(pageOperations.canCreate('templates', 'Retro')).toBe(true);
    expect(pageOperations.canCreate('templates', '   ')).toBe(true);
    expect(pageOperations.canCreate(null, 'Standup')).toBe(true);
  });
});

describe('PageOperations.create()', () => {
  it('creates the page, writes it to disk, and opens it in the workspace', async () => {
    const existing = buildPage();
    const { vault, fileSystem, workspace, pageOperations } = setup(existing);

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
    });

    expect(
      (fileSystem as InMemoryVaultFileSystem).hasFileSync(`${ROOT}/Idea.md`)
    ).toBe(true);
    const created = vault.getPage(newId);
    expect(created).toBeDefined();
    expect(created!.path).toBe(`${ROOT}/Idea.md`);
    expect(workspace.isPageOpen(newId)).toBe(true);
  });

  it('creates the page inside the given folder', async () => {
    const existing = buildPage();
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, pageOperations } = setup(existing, undefined, [
      makeArchiveFolder(),
      folder,
    ]);

    const newId = await pageOperations.create({
      folderId: 'folder-1',
      title: 'Roadmap',
    });

    const created = vault.getPage(newId)!;
    expect(created.path).toBe(`${ROOT}/Projects/Roadmap.md`);
    expect(created.parentId).toBe('folder-1');
  });

  it('throws for an unknown destination folder', async () => {
    const existing = buildPage();
    const { pageOperations } = setup(existing);

    await expect(
      pageOperations.create({ folderId: 'does-not-exist', title: 'Idea' })
    ).rejects.toThrow(/Folder not found/);
  });

  it('picks the next free numbered name when the title collides', async () => {
    const existing = buildPage();
    const { vault, fileSystem, pageOperations } = setup(existing);
    (fileSystem as InMemoryVaultFileSystem).seedFile(
      `${ROOT}/Idea.md`,
      '---\nid: page-occupant\n---\nAlready here'
    );
    vault.addPage(
      new PageBuilder().build({
        parentId: null,
        page: {
          path: `${ROOT}/Idea.md`,
          directoryPath: ROOT,
          frontmatter: { id: 'page-occupant' },
          frontmatterAnalysis: { aliases: [] },
          content: 'Already here',
          analysis: {
            headings: [],
            blockReferences: [],
            tasks: [],
            tags: [],
            links: [],
            embeds: [],
          },
        },
      })
    );

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
    });

    expect(vault.getPage(newId)!.path).toBe(`${ROOT}/Idea 2.md`);
  });

  // Regression test for the same case-insensitive-filesystem ghost-duplicate
  // bug this file's Folder-side sibling documents (see FolderOperations.
  // test.ts's identical scenario for the full mechanism write-up) — macOS
  // (APFS) and Windows (NTFS) collapse "Idea.md" and "idea.md" into one
  // file/path on disk, but Vault.pagesByPath (and, before this fix,
  // PagePathResolver.createNotePath's isTaken check) treated them as
  // distinct.
  it('creating "idea" (lowercase) when "Idea.md" already exists on disk does not corrupt the existing page or fork the Vault projection', async () => {
    const existing = buildPage();
    const { vault, fileSystem, pageOperations } = setup(existing);
    (fileSystem as InMemoryVaultFileSystem).seedFile(
      `${ROOT}/Idea.md`,
      '---\nid: page-occupant\n---\nOriginal content'
    );
    vault.addPage(
      new PageBuilder().build({
        parentId: null,
        page: {
          path: `${ROOT}/Idea.md`,
          directoryPath: ROOT,
          frontmatter: { id: 'page-occupant' },
          frontmatterAnalysis: { aliases: [] },
          content: 'Original content',
          analysis: {
            headings: [],
            blockReferences: [],
            tasks: [],
            tags: [],
            links: [],
            embeds: [],
          },
        },
      })
    );

    const newId = await pageOperations.create({ folderId: null, title: 'idea' });

    expect(newId).not.toBe('page-occupant');
    const created = vault.getPage(newId)!;
    expect(created.path).toBe(`${ROOT}/idea 2.md`);

    expect((fileSystem as InMemoryVaultFileSystem).getFileSync(`${ROOT}/Idea.md`)).toBe(
      '---\nid: page-occupant\n---\nOriginal content'
    );
    expect(vault.getPage('page-occupant')!.path).toBe(`${ROOT}/Idea.md`);
    expect(vault.getPageByPath(`${ROOT}/idea.md`)).toBeUndefined();
  });

  it('the created page id in the Vault matches the id PageCreator generated', async () => {
    const existing = buildPage();
    const { vault, pageOperations } = setup(existing);

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
    });

    const created = vault.getPage(newId)!;
    expect(created.id).toBe(newId);
  });

  // Regression: create() persisted the page and made it the active view
  // (workspace.openPage()) but never opened its DocumentSession — unlike
  // open(), which calls documentRegistry.open() before workspace.openPage().
  // PageHost's render logic (PageHost.tsx) requires a session to exist
  // before it renders anything at all — `if (!session || !activePageId)
  // return null;` runs before the draft/real-page branch — so the created
  // page was the active view yet had nothing to render: a blank main pane,
  // with no thrown error, immediately after create(). Discovered via the
  // pre-existing unresolved-WikiLink-click-creates-a-page flow
  // (resolveWikiLink.ts's createReferencedPage), the only production
  // caller of create() at all.
  it('opens a DocumentSession for the created page, not just Vault registration and workspace activation', async () => {
    const existing = buildPage();
    const { vault, workspace, documentRegistry, pageOperations } = setup(existing);

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
    });

    // The three facts PageHost's render path actually depends on, all
    // simultaneously true the instant create() resolves — this is the
    // "immediately renderable through the normal PageHost lifecycle"
    // contract: Vault registration (structural presentation), workspace
    // activation (which view is active), and DocumentSession (the gate
    // PageHost's own render checks first, before it even looks at whether
    // the active id resolves to a draft or a real Vault page).
    expect(vault.getPage(newId)).toBeDefined();
    expect(workspace.activePageId).toBe(newId);
    expect(documentRegistry.get(newId)).toBeDefined();
  });

  it("the opened session's initial content matches the persisted page's own markdown", async () => {
    const existing = buildPage();
    const { vault, documentRegistry, pageOperations } = setup(existing);

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
    });

    const created = vault.getPage(newId)!;
    const session = documentRegistry.get(newId)!;
    expect(session.currentRevision.markdown).toBe(created.source.markdown);
  });

  // Regression: WikiLink autocomplete's "+ Create" acceptance must only
  // insert/create a page, never switch the user away from the page they're
  // currently editing (docs/decisions/editor-decision-log.md's
  // "autocomplete acceptance is insertion-only" invariant). `activate:
  // false` is the option that lets a caller opt out of create()'s default
  // "also make this the active view" behavior.
  it('with activate: false, persists the page without opening a session or changing the active view', async () => {
    const existing = buildPage();
    const { vault, workspace, documentRegistry, pageOperations } = setup(existing);
    await pageOperations.open(existing.id);
    expect(workspace.activePageId).toBe(existing.id);

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
      activate: false,
    });

    expect(vault.getPage(newId)).toBeDefined();
    expect(workspace.activePageId).toBe(existing.id);
    expect(workspace.isPageOpen(newId)).toBe(false);
    expect(documentRegistry.get(newId)).toBeUndefined();
  });
});

describe('PageOperations.delete()', () => {
  it('closes the session, deletes the file, and closes the workspace entry', async () => {
    const page = buildPage();
    const { vault, fileSystem, workspace, documentRegistry, pageOperations } =
      setup(page);

    await pageOperations.open(page.id);
    expect(documentRegistry.get(page.id)).toBeDefined();

    await pageOperations.delete(page.id, { allowActive: true });

    expect(documentRegistry.get(page.id)).toBeUndefined();
    expect(workspace.isPageOpen(page.id)).toBe(false);
    expect((fileSystem as InMemoryVaultFileSystem).hasFileSync(page.path)).toBe(
      false
    );
    expect(vault.getPage(page.id)).toBeUndefined();
  });

  it('closes the session only after enqueueing and successfully completing the disk delete', async () => {
    const page = buildPage();
    const { documentRegistry, coordinator, pageOperations } = setup(page);
    await pageOperations.open(page.id);

    const closeSpy = vi.spyOn(documentRegistry, 'close');
    const enqueueSpy = vi.spyOn(coordinator, 'enqueue');

    await pageOperations.delete(page.id, { allowActive: true });

    expect(closeSpy).toHaveBeenCalledWith(page.id);
    expect(enqueueSpy).toHaveBeenCalledWith(page.id, expect.objectContaining({ kind: 'delete', editProof: expect.any(Object) }));
    const closeOrder = closeSpy.mock.invocationCallOrder[0]!;
    const enqueueOrder = enqueueSpy.mock.invocationCallOrder[0]!;
    expect(closeOrder).toBeGreaterThan(enqueueOrder);
  });

  it('resolves without throwing for an unknown page id and touches no disk (ADR-017: delete has no existence check, matching a never-persisted draft)', async () => {
    const page = buildPage();
    const { fileSystem, pageOperations } = setup(page);

    await expect(
      pageOperations.delete('does-not-exist', { allowActive: true })
    ).resolves.toBeUndefined();
    expect((fileSystem as InMemoryVaultFileSystem).hasFileSync(page.path)).toBe(
      true
    );
  });

  // ADR-025: deleting the active page must never leave the app without a
  // valid page — either a previously-open page is restored (Workspace's
  // own job), or PageOperations asks the Composition Root to open its
  // fallback page. delete() never knows what that fallback page is.
  describe('fallback-page navigation (ADR-025)', () => {
    it('opens the fallback page when deleting the only open (active) page', async () => {
      const page = buildPage();
      const openFallbackPage = vi.fn();
      const { workspace, pageOperations } = setup(
        page,
        undefined,
        undefined,
        openFallbackPage
      );

      await pageOperations.open(page.id);
      expect(workspace.activePageId).toBe(page.id);

      await pageOperations.delete(page.id, { allowActive: true });

      expect(workspace.activeView).toBeNull();
      expect(openFallbackPage).toHaveBeenCalledTimes(1);
    });

    it('restores the previously-open page instead of opening the fallback page', async () => {
      const activePage = buildNamedPage('page-active', `${ROOT}/Active.md`);
      const previousPage = buildNamedPage(
        'page-previous',
        `${ROOT}/Previous.md`
      );
      const openFallbackPage = vi.fn();
      const vault = makeVault([activePage, previousPage]);
      const fileSystem = new InMemoryVaultFileSystem();
      fileSystem.seedFile(
        activePage.path,
        new FrontmatterSerializer().serializeDocument(
          activePage,
          activePage.source.markdown
        )
      );
      fileSystem.seedFile(
        previousPage.path,
        new FrontmatterSerializer().serializeDocument(
          previousPage,
          previousPage.source.markdown
        )
      );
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
        openFallbackPage
      );

      // Both open, in order, so previousPage is the workspace's next
      // fallback once activePage closes.
      await pageOperations.open(previousPage.id);
      await pageOperations.open(activePage.id);
      expect(workspace.activePageId).toBe(activePage.id);

      await pageOperations.delete(activePage.id, { allowActive: true });

      expect(workspace.activePageId).toBe(previousPage.id);
      expect(openFallbackPage).not.toHaveBeenCalled();
    });

    it('does not open the fallback page when deleting a page that is not the active one', async () => {
      const activePage = buildNamedPage('page-active', `${ROOT}/Active.md`);
      const backgroundPage = buildNamedPage(
        'page-background',
        `${ROOT}/Background.md`
      );
      const openFallbackPage = vi.fn();
      const vault = makeVault([activePage, backgroundPage]);
      const fileSystem = new InMemoryVaultFileSystem();
      fileSystem.seedFile(
        activePage.path,
        new FrontmatterSerializer().serializeDocument(
          activePage,
          activePage.source.markdown
        )
      );
      fileSystem.seedFile(
        backgroundPage.path,
        new FrontmatterSerializer().serializeDocument(
          backgroundPage,
          backgroundPage.source.markdown
        )
      );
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
        openFallbackPage
      );

      await pageOperations.open(backgroundPage.id);
      await pageOperations.open(activePage.id);

      await pageOperations.delete(backgroundPage.id, { allowActive: true });

      expect(workspace.activePageId).toBe(activePage.id);
      expect(openFallbackPage).not.toHaveBeenCalled();
    });

    it('opens the fallback page when deleting an unpersisted draft that was the only open page', async () => {
      const page = buildPage();
      const openFallbackPage = vi.fn();
      const { workspace, pageOperations } = setup(
        page,
        undefined,
        undefined,
        openFallbackPage
      );

      const draftId = await pageOperations.openDraft({ folderId: null });
      expect(workspace.activePageId).toBe(draftId);

      await pageOperations.delete(draftId, { allowActive: true });

      expect(workspace.activeView).toBeNull();
      expect(openFallbackPage).toHaveBeenCalledTimes(1);
    });
  });
});

// Archive ≠ Delete: archive is a soft-delete — the page still exists, only
// relocated into Archive/ and restatused. It must never touch Workspace,
// whether or not the archived page is the active one. Workspace tracks the
// active view by page id, and the Gate's `archive` dispatch updates that
// same page in Vault in place, so an open active page simply keeps
// rendering itself at its new Archive/ location — no close, no fallback.
describe('PageOperations.archive() navigation (Archive ≠ Delete)', () => {
  it('keeps the active page open after archiving it', async () => {
    const page = buildPage();
    const openFallbackPage = vi.fn();
    const { workspace, vault, pageOperations } = setup(
      page,
      undefined,
      undefined,
      openFallbackPage
    );

    await pageOperations.open(page.id);
    expect(workspace.activePageId).toBe(page.id);

    await pageOperations.archive(page.id);

    expect(workspace.activePageId).toBe(page.id);
    expect(workspace.isPageOpen(page.id)).toBe(true);
    expect(openFallbackPage).not.toHaveBeenCalled();
    expect(vault.getPage(page.id)!.metadata.status).toBe('archived');
  });

  it('does not navigate at all when archiving a page that is not the active one — the soft-archive/non-active case', async () => {
    const activePage = buildNamedPage('page-active', `${ROOT}/Active.md`);
    const backgroundPage = buildNamedPage(
      'page-background',
      `${ROOT}/Background.md`
    );
    const openFallbackPage = vi.fn();
    const vault = makeVault([activePage, backgroundPage]);
    const fileSystem = new InMemoryVaultFileSystem();
    fileSystem.seedFile(
      activePage.path,
      new FrontmatterSerializer().serializeDocument(
        activePage,
        activePage.source.markdown
      )
    );
    fileSystem.seedFile(
      backgroundPage.path,
      new FrontmatterSerializer().serializeDocument(
        backgroundPage,
        backgroundPage.source.markdown
      )
    );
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
      openFallbackPage
    );

    await pageOperations.open(backgroundPage.id);
    await pageOperations.open(activePage.id);

    await pageOperations.archive(backgroundPage.id);

    // The still-active page is untouched, the background page stays open
    // (its tab is not force-closed — archive is soft, unlike delete) and
    // no fallback is ever consulted.
    expect(workspace.activePageId).toBe(activePage.id);
    expect(workspace.isPageOpen(backgroundPage.id)).toBe(true);
    expect(openFallbackPage).not.toHaveBeenCalled();
  });

  it('archiving a page that is not open at all triggers no navigation', async () => {
    const page = buildPage();
    const openFallbackPage = vi.fn();
    const { workspace, pageOperations } = setup(
      page,
      undefined,
      undefined,
      openFallbackPage
    );

    await pageOperations.archive(page.id);

    expect(workspace.activeView).toBeNull();
    expect(openFallbackPage).not.toHaveBeenCalled();
  });
});

describe('PageOperations: create/save concurrency', () => {
  it('create immediately followed by save on the same freshly-created id applies both writes in order', async () => {
    const existing = buildPage();
    const { vault, pageOperations } = setup(existing);

    const newId = await pageOperations.create({
      folderId: null,
      title: 'Idea',
    });
    await pageOperations.open(newId);
    await pageOperations.save(newId, 'Edited body');

    expect(vault.getPage(newId)!.source.markdown).toBe('Edited body');
  });
});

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
    this.writeCallOrder.push(contents);
    await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    await this.inner.writeFile(path, contents);
  }
}

/**
 * Ported from the retired PersistenceDuplication.test.ts (originally
 * regression-testing PersistenceService vs. PageMutationService racing on
 * the same page before they shared one PagePersistenceCoordinator). Both
 * methods now live on PageOperations and already share the same coordinator
 * instance by construction, but the cross-method race itself is still worth
 * proving directly against the consolidated facade.
 */
describe('PageOperations: save/archive cross-method concurrency', () => {
  it('a concurrent save and archive on the same page both apply — content updates and archived status survive', async () => {
    const page = buildPage();
    const sharedStorage = new InMemoryVaultFileSystem();
    sharedStorage.seedFile(
      page.path,
      new FrontmatterSerializer().serializeDocument(page, page.source.markdown)
    );
    const slowFileSystem = new SlowWriteFileSystem(sharedStorage, 20);
    const { vault, pageOperations } = setup(page, slowFileSystem);

    await pageOperations.open(page.id);

    const savePromise = pageOperations.save(page.id, 'Edited body');
    const archivePromise = pageOperations.archive(page.id);

    await Promise.all([savePromise, archivePromise]);

    expect(slowFileSystem.writeCallOrder).toHaveLength(2);
    expect(slowFileSystem.writeCallOrder[0]).toContain('Edited body');

    const finalPage = vault.getPage(page.id)!;
    const archivePath = archivePathFor(page);
    expect(finalPage.path).toBe(archivePath);
    expect(finalPage.source.markdown).toBe('Edited body');
    expect(finalPage.metadata.status).toBe('archived');
    expect(finalPage.metadata.archivedAt).not.toBeNull();
    expect(await sharedStorage.readFile(archivePath)).toContain('Edited body');
    expect(sharedStorage.hasFileSync(page.path)).toBe(false);
  });

  // The retired test's second case ("a markdown edit saved after archiving
  // preserves status") is not ported: it called PersistenceService.save()
  // directly, bypassing PageApplicationService.updateMarkdown's archived
  // check entirely, to prove the Gate mechanism itself preserves archived
  // status through a content-only write. Now that PageOperations owns both
  // the write and the archived-page-view-only rule, editing an archived
  // page is rejected by design — already proven by the "archived pages are
  // view-only" describe block above. Porting this scenario as written would
  // assert the opposite of that already-correct behavior.
});

describe('PageOperations.move()', () => {
  it('moves the page into the destination folder', async () => {
    const page = buildPage();
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      folder,
    ]);

    await pageOperations.move(page.id, 'folder-1');

    const moved = vault.getPage(page.id)!;
    expect(moved.path).toBe(`${ROOT}/Projects/Note.md`);
    expect(moved.parentId).toBe('folder-1');
  });

  it('throws for an unknown destination folder', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await expect(
      pageOperations.move(page.id, 'does-not-exist')
    ).rejects.toThrow(/Folder not found/);
  });

  // MoveService.resolveMoveDestination (persistence/MoveService.ts) is
  // called by the Gate's own 'move' handler before movePage() ever runs
  // (PagePersistenceCoordinator.ts) — it always picks a collision-free
  // name via resolveCollisionFreeName({ firstSuffix: 1 }), the same
  // Finder-style numbering FolderPathResolver's own move destination uses.
  // movePage()'s own "Path already in use" throw exists as a defensive
  // guard against a resolve-time/execute-time race, not as the normal-path
  // collision contract — a plain, non-racing collision like this one is
  // expected to resolve to "Note 1.md", not reject. This test previously
  // asserted the opposite (a throw) — that assertion predates
  // resolveMoveDestination's collision-avoidance and no longer matches the
  // documented, intentional behavior.
  it('resolves a collision at the destination path by appending a numeric suffix, never throwing', async () => {
    const page = buildPage();
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const occupant = new PageBuilder().build({
      parentId: 'folder-1',
      page: {
        path: `${ROOT}/Projects/Note.md`,
        directoryPath: `${ROOT}/Projects`,
        frontmatter: { id: 'page-occupant' },
        frontmatterAnalysis: { aliases: [] },
        content: 'Existing occupant.',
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
    const { vault, pageOperations, fileSystem } = setup(page, undefined, [
      makeArchiveFolder(),
      folder,
    ]);
    vault.addPage(occupant);
    (fileSystem as InMemoryVaultFileSystem).seedFile(
      occupant.path,
      new FrontmatterSerializer().serializeDocument(
        occupant,
        occupant.source.markdown
      )
    );

    await pageOperations.move(page.id, 'folder-1');

    const moved = vault.getPage(page.id)!;
    expect(moved.path).toBe(`${ROOT}/Projects/Note 1.md`);
    expect(moved.parentId).toBe('folder-1');
    // The pre-existing occupant is completely untouched.
    expect(vault.getPage('page-occupant')?.path).toBe(`${ROOT}/Projects/Note.md`);
  });

  it('throws for an unknown page id', async () => {
    const page = buildPage();
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      folder,
    ]);

    await expect(
      pageOperations.move('does-not-exist', 'folder-1')
    ).rejects.toThrow(/Page not found/);
  });

  it('a move immediately followed by a save on the same id resolves in order', async () => {
    const page = buildPage();
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      folder,
    ]);

    await pageOperations.open(page.id);
    await pageOperations.move(page.id, 'folder-1');
    await pageOperations.save(page.id, 'Edited after move');

    const moved = vault.getPage(page.id)!;
    expect(moved.path).toBe(`${ROOT}/Projects/Note.md`);
    expect(moved.source.markdown).toBe('Edited after move');
  });
});

describe('PageOperations.canMove() — the read-only twin of move()', () => {
  it('accepts what move() accepts, and enqueues nothing', () => {
    const page = buildPage();
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), folder]);

    expect(pageOperations.canMove(page.id, 'folder-1')).toBe(true);
    expect(vault.getPage(page.id)!.parentId).toBeNull(); // nothing moved
  });

  it('rejects an unknown page or destination', () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    expect(pageOperations.canMove('missing', null)).toBe(false);
    expect(pageOperations.canMove(page.id, 'does-not-exist')).toBe(false);
  });

  it('rejects a destination inside Daily Notes and an archived destination', () => {
    const page = buildPage();
    const daily = makeFolder('daily', `${ROOT}/Daily Notes`);
    // Archived is a place, not a flag: a folder inside Archive/.
    const archived = { ...makeFolder('old', `${ROOT}/Archive/Old`), parentId: ARCHIVE_FOLDER_ID };
    const { pageOperations } = setup(page, undefined, [makeArchiveFolder(), daily, archived]);

    expect(pageOperations.canMove(page.id, 'daily')).toBe(false);
    expect(pageOperations.canMove(page.id, 'old')).toBe(false);
  });

  it('agrees with move() about Templates: an ordinary destination', () => {
    const page = buildPage();
    const templates = { ...makeFolder('templates', `${ROOT}/Templates`), name: 'Templates' };
    const { pageOperations } = setup(page, undefined, [makeArchiveFolder(), templates]);

    expect(pageOperations.canMove(page.id, 'templates')).toBe(true);
  });
});

describe('PageOperations.move() — kind: template marker', () => {
  const templatesFolder = (): Folder => ({
    ...makeFolder('templates', `${ROOT}/Templates`),
    name: 'Templates',
  });
  const withKind = (page: Page, lines: string[]): Page => ({
    ...page,
    metadata: { ...page.metadata, unownedFrontmatter: lines },
  });
  const markerLines = (vault: Vault, id: string) =>
    vault.getPage(id)!.metadata.unownedFrontmatter ?? [];

  it('adds `kind: template` when a note moves into Templates', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), templatesFolder()]);

    await pageOperations.move(page.id, 'templates');

    expect(markerLines(vault, page.id)).toContain('kind: template');
  });

  it('moves an ordinary note into Templates, keeping its id', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), templatesFolder()]);

    await pageOperations.move(page.id, 'templates');

    expect(vault.getPage(page.id)!.parentId).toBe('templates');
    expect(vault.getPage(page.id)!.path).toBe(`${ROOT}/Templates/Note.md`);
  });

  it('updates an existing `kind` line instead of adding a second one', async () => {
    const page = withKind(buildPage(), ['kind: book']);
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), templatesFolder()]);

    await pageOperations.move(page.id, 'templates');

    const lines = markerLines(vault, page.id);
    expect(lines.filter((line) => line.startsWith('kind'))).toEqual(['kind: template']);
  });

  it('removes `kind: template` when the note moves out of Templates', async () => {
    const page = withKind(buildPage(), ['kind: template']);
    const projects = makeFolder('projects', `${ROOT}/Projects`);
    const { vault, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      templatesFolder(),
      projects,
    ]);

    await pageOperations.move(page.id, 'projects');

    expect(markerLines(vault, page.id).some((line) => line.startsWith('kind'))).toBe(false);
  });

  it('moves a note into a nested Templates folder and back to the vault root, keeping its id; the marker follows the location', async () => {
    const page = buildPage();
    const nested = { ...makeFolder('templates-meetings', `${ROOT}/Templates/Meetings`), name: 'Meetings', parentId: 'templates' };
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), templatesFolder(), nested]);

    await pageOperations.move(page.id, 'templates-meetings');

    expect(vault.getPage(page.id)!.parentId).toBe('templates-meetings');
    expect(vault.isFolderWithinReservedFolder(vault.getPage(page.id)!.parentId, 'templates')).toBe(true);
    expect(markerLines(vault, page.id)).toContain('kind: template');

    await pageOperations.move(page.id, null);

    const back = vault.getPage(page.id)!;
    expect(back.id).toBe(page.id);
    expect(back.parentId).toBeNull();
    expect(vault.isFolderWithinReservedFolder(back.parentId, 'templates')).toBe(false);
    expect(markerLines(vault, page.id).some((line) => line.startsWith('kind'))).toBe(false);
  });

  it('moves a template between Templates folders, still a template', async () => {
    const page = withKind(buildPage(), ['kind: template']);
    const nested = { ...makeFolder('templates-meetings', `${ROOT}/Templates/Meetings`), name: 'Meetings', parentId: 'templates' };
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), templatesFolder(), nested]);
    await pageOperations.move(page.id, 'templates');

    await pageOperations.move(page.id, 'templates-meetings');

    expect(vault.getPage(page.id)!.path).toBe(`${ROOT}/Templates/Meetings/Note.md`);
    expect(markerLines(vault, page.id)).toContain('kind: template');
  });

  it("leaves a user's own `kind` value alone when moving between ordinary folders", async () => {
    const page = withKind(buildPage(), ['kind: book']);
    const projects = makeFolder('projects', `${ROOT}/Projects`);
    const { vault, pageOperations } = setup(page, undefined, [makeArchiveFolder(), projects]);

    await pageOperations.move(page.id, 'projects');

    expect(markerLines(vault, page.id)).toContain('kind: book');
  });
});

describe('PageOperations.rename() (completes spec §6 rename())', () => {
  it('renames the page in place, updating its path and name, without reparenting', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.rename(page.id, 'Renamed');

    const renamed = vault.getPage(page.id)!;
    expect(renamed.path).toBe(`${ROOT}/Renamed.md`);
    expect(renamed.name).toBe('Renamed');
    expect(renamed.parentId).toBeNull();
  });

  it('preserves the page under its current folder', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = new PageBuilder().build({
      parentId: 'folder-1',
      page: {
        path: `${ROOT}/Projects/Note.md`,
        directoryPath: `${ROOT}/Projects`,
        frontmatter: { id: 'page-1' },
        frontmatterAnalysis: { aliases: [] },
        content: 'Body',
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
    const { vault, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      folder,
    ]);

    await pageOperations.rename(page.id, 'Renamed');

    const renamed = vault.getPage(page.id)!;
    expect(renamed.parentId).toBe('folder-1');
    expect(renamed.path).toBe(`${ROOT}/Projects/Renamed.md`);
  });

  it('throws for an unknown page id', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await expect(
      pageOperations.rename('does-not-exist', 'Renamed')
    ).rejects.toThrow(/Page not found/);
  });

  it('a rename immediately followed by a save on the same id resolves in order', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    await pageOperations.rename(page.id, 'Renamed');
    await pageOperations.save(page.id, 'Edited after rename');

    const renamed = vault.getPage(page.id)!;
    expect(renamed.path).toBe(`${ROOT}/Renamed.md`);
    expect(renamed.source.markdown).toBe('Edited after rename');
  });

  it('rejects a rename to an existing sibling title instead of auto-suffixing', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);
    vault.addPage(buildNamedPage('page-sibling', `${ROOT}/Existing.md`));

    await expect(pageOperations.rename(page.id, 'Existing')).rejects.toThrow(
      /already exists/
    );

    const unchanged = vault.getPage(page.id)!;
    expect(unchanged.path).toBe(`${ROOT}/Note.md`);
  });

  it('does not reject a rename that collides only with itself (a no-op title)', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.rename(page.id, 'Note');

    expect(vault.getPage(page.id)!.path).toBe(`${ROOT}/Note.md`);
  });

  it('does not reject a same-title collision against a sibling in a different folder', async () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const page = new PageBuilder().build({
      parentId: 'folder-1',
      page: {
        path: `${ROOT}/Projects/Note.md`,
        directoryPath: `${ROOT}/Projects`,
        frontmatter: { id: 'page-1' },
        frontmatterAnalysis: { aliases: [] },
        content: 'Body',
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
    const { vault, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      folder,
    ]);
    vault.addPage(buildNamedPage('page-sibling', `${ROOT}/Existing.md`));

    await pageOperations.rename(page.id, 'Existing');

    expect(vault.getPage(page.id)!.path).toBe(`${ROOT}/Projects/Existing.md`);
  });
});

describe('PageOperations.canRename()', () => {
  it('returns false for an existing sibling title', () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);
    vault.addPage(buildNamedPage('page-sibling', `${ROOT}/Existing.md`));

    expect(pageOperations.canRename(page.id, 'Existing')).toBe(false);
  });

  it('returns true for a free title', () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    expect(pageOperations.canRename(page.id, 'Free Title')).toBe(true);
  });

  it('returns true for a no-op (same-title) rename', () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    expect(pageOperations.canRename(page.id, 'Note')).toBe(true);
  });

  it('returns true for an empty title (falls through to auto-generated naming, unchanged)', () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    expect(pageOperations.canRename(page.id, '')).toBe(true);
    expect(pageOperations.canRename(page.id, '   ')).toBe(true);
  });

  it('returns false for a case-variant of an existing sibling title (macOS/Windows are case-insensitive on disk)', () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);
    vault.addPage(buildNamedPage('page-sibling', `${ROOT}/Existing.md`));

    expect(pageOperations.canRename(page.id, 'EXISTING')).toBe(false);
    expect(pageOperations.canRename(page.id, 'existing')).toBe(false);
  });
});

function setupEmpty(folders: Folder[] = [makeArchiveFolder()]) {
  const vault = makeVault([], folders);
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

  return {
    vault,
    fileSystem,
    workspace,
    documentRegistry,
    coordinator,
    pageOperations,
  };
}

describe('PageOperations: drafts (ADR-017)', () => {
  it('openDraft opens a session and marks the workspace open, with no Vault entry and no disk write', async () => {
    const { vault, fileSystem, workspace, documentRegistry, pageOperations } =
      setupEmpty();

    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Untitled',
    });

    expect(documentRegistry.get(id)).toBeDefined();
    expect(workspace.isPageOpen(id)).toBe(true);
    expect(vault.getPage(id)).toBeUndefined();
    expect(fileSystem.hasFileSync(`${ROOT}/Untitled.md`)).toBe(false);
  });

  it("first save() on a draft persists it through the Gate's create path, at a collision-free path", async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();

    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'My Note',
    });
    await pageOperations.save(id, 'First real content');

    const page = vault.getPage(id)!;
    expect(page.id).toBe(id);
    expect(page.path).toBe(`${ROOT}/My Note.md`);
    expect(page.source.markdown).toBe('First real content');
    expect(fileSystem.hasFileSync(`${ROOT}/My Note.md`)).toBe(true);
  });

  it('a second save() on an already-persisted (promoted) draft is an ordinary save, not another create', async () => {
    const { vault, pageOperations } = setupEmpty();

    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Note',
    });
    await pageOperations.save(id, 'First');
    await pageOperations.save(id, 'Second');

    expect(vault.getPage(id)!.source.markdown).toBe('Second');
  });

  it('deleting a draft that was never saved is a no-op: no throw, no disk write, closes the session', async () => {
    const { fileSystem, workspace, documentRegistry, pageOperations } =
      setupEmpty();

    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Abandoned',
    });
    await expect(pageOperations.delete(id, { allowActive: true })).resolves.toBeUndefined();

    expect(documentRegistry.get(id)).toBeUndefined();
    expect(workspace.isPageOpen(id)).toBe(false);
    expect(fileSystem.hasFileSync(`${ROOT}/Abandoned.md`)).toBe(false);
  });

  it("save() on a real page that vanished out from under its session still throws 'Page not found', not a draft error", async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.open(page.id);
    vault.removePage(page.id);

    await expect(pageOperations.save(page.id, 'x')).rejects.toThrow(
      /Page not found/
    );
  });

  it('openAtPath opens the real Vault page directly when one already exists at that path', async () => {
    const page = buildPage();
    const { workspace, documentRegistry, pageOperations } = setup(page);

    const id = await pageOperations.openAtPath(page.path, {
      type: 'daily-note',
    });

    expect(id).toBe(page.id);
    expect(documentRegistry.get(page.id)).toBeDefined();
    expect(workspace.isPageOpen(page.id)).toBe(true);
  });
});

describe('PageOperations: create note from folder ("+" button, ADR-017 reuse)', () => {
  it('openDraft({ folderId }) scopes the draft to that folder with no Vault entry and no disk write', async () => {
    const folder = {
      ...makeFolder('folder-1', `${ROOT}/Projects`),
      parentId: null,
    };
    const { vault, fileSystem, workspace, documentRegistry, pageOperations } =
      setupEmpty([folder]);

    const id = await pageOperations.openDraft({ folderId: folder.id });

    expect(pageOperations.getDraft(id)?.folderId).toBe(folder.id);
    expect(documentRegistry.get(id)).toBeDefined();
    expect(workspace.isPageOpen(id)).toBe(true);
    expect(workspace.activePageId).toBe(id);
    expect(vault.getPage(id)).toBeUndefined();
    expect(fileSystem.hasFileSync(`${ROOT}/Projects/Untitled.md`)).toBe(false);
  });

  it('openDraft({ folderId }) works for a nested folder', async () => {
    const parent = {
      ...makeFolder('folder-1', `${ROOT}/Projects`),
      parentId: null,
    };
    const child = {
      ...makeFolder('folder-2', `${ROOT}/Projects/Q1`),
      parentId: 'folder-1',
    };
    const { pageOperations } = setupEmpty([parent, child]);

    const id = await pageOperations.openDraft({ folderId: child.id });

    expect(pageOperations.getDraft(id)?.folderId).toBe(child.id);
  });

  it('opening a draft in a second folder retargets an empty draft there — and persists a draft with content into its own folder first, then drafts for the new folder', async () => {
    const folderA = { ...makeFolder('folder-a', `${ROOT}/A`), parentId: null };
    const folderB = { ...makeFolder('folder-b', `${ROOT}/B`), parentId: null };
    const { vault, pageOperations } = setupEmpty([folderA, folderB]);

    const idA = await pageOperations.openDraft({ folderId: folderA.id });
    const idB = await pageOperations.openDraft({ folderId: folderB.id });

    expect(idB).toBe(idA);
    expect(pageOperations.getDraft(idA)?.folderId).toBe(folderB.id);

    pageOperations.commitEdit(idA, 'Real content');
    const idC = await pageOperations.openDraft({ folderId: folderA.id });

    expect(vault.getPage(idA)?.parentId).toBe(folderB.id);
    expect(idC).not.toBe(idA);
    expect(pageOperations.getDraft(idC)?.folderId).toBe(folderA.id);
  });

  it('first save() persists the folder-scoped draft as a markdown file inside that folder', async () => {
    const folder = {
      ...makeFolder('folder-1', `${ROOT}/Projects`),
      parentId: null,
    };
    const { vault, fileSystem, pageOperations } = setupEmpty([folder]);

    const id = await pageOperations.openDraft({
      folderId: folder.id,
      title: 'Kickoff',
    });
    await pageOperations.save(id, 'Agenda');

    const page = vault.getPage(id)!;
    expect(page.parentId).toBe(folder.id);
    expect(page.path).toBe(`${ROOT}/Projects/Kickoff.md`);
    expect(fileSystem.hasFileSync(`${ROOT}/Projects/Kickoff.md`)).toBe(true);
  });

  it('deleting the folder-scoped draft before any save is a no-op that closes the session, per the existing draft-deletion lifecycle', async () => {
    const folder = {
      ...makeFolder('folder-1', `${ROOT}/Projects`),
      parentId: null,
    };
    const { fileSystem, workspace, documentRegistry, pageOperations } =
      setupEmpty([folder]);

    const id = await pageOperations.openDraft({ folderId: folder.id });
    await expect(pageOperations.delete(id, { allowActive: true })).resolves.toBeUndefined();

    expect(documentRegistry.get(id)).toBeUndefined();
    expect(workspace.isPageOpen(id)).toBe(false);
    expect(fileSystem.hasFileSync(`${ROOT}/Projects/Untitled.md`)).toBe(false);
  });

  it('openAtPath opens a draft when nothing exists at that path yet, and a second call for the same path reuses it', async () => {
    const { vault, pageOperations } = setupEmpty();
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;

    const firstId = await pageOperations.openAtPath(path, {
      type: 'daily-note',
    });
    const secondId = await pageOperations.openAtPath(path, {
      type: 'daily-note',
    });

    expect(secondId).toBe(firstId);
    expect(vault.getPage(firstId)).toBeUndefined();
  });

  it('openAtPath defaults the draft title to the filename (minus .md) when no title is given, matching PageBuilder', async () => {
    const { pageOperations } = setupEmpty();
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;

    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });

    expect(pageOperations.getDraft(id)?.title).toBe('2026-08-01');
  });

  it('openAtPath-opened draft persists at its exact deterministic path on first save, not a PagePathResolver-computed one', async () => {
    const { vault, pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;

    const id = await pageOperations.openAtPath(path, {
      type: 'daily-note',
      title: '2026-08-01',
    });
    await pageOperations.save(id, "Today's entry");

    const persisted = vault.getPage(id)!;
    expect(persisted.path).toBe(path);
    expect(persisted.type).toBe('daily-note');
  });

  // Regression test for the reported bug: a Daily Note for any month
  // other than the one bootstrap-time scaffolding used to cover (retired
  // by ADR-019) failed to persist, because openAtPath's folderId fallback
  // (null, when the month folder isn't scanned yet) was trusted at save
  // time instead of being re-resolved. persistDraft now calls
  // DailyNoteService.ensureFolderChain for daily notes, which is what
  // this test actually exercises — no year/month folder exists in this
  // fixture at all, only the "Daily Notes" reserved root.
  it('persists a Daily Note whose year/month folder does not exist yet — materializing the chain via FolderOperations, not relying on a stale open-time parentId', async () => {
    const { vault, pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2027/March/2027-03-15.md`;

    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });
    await pageOperations.save(id, "March's entry");

    const persisted = vault.getPage(id)!;
    expect(persisted.path).toBe(path);

    const yearFolder = vault.getFolderByPath(`${ROOT}/Daily Notes/2027`);
    const monthFolder = vault.getFolderByPath(`${ROOT}/Daily Notes/2027/March`);
    expect(yearFolder).toBeDefined();
    expect(monthFolder).toBeDefined();
    expect(yearFolder!.parentId).toBe('folder-daily-notes');
    expect(monthFolder!.parentId).toBe(yearFolder!.id);
    expect(persisted.parentId).toBe(monthFolder!.id);
  });
});

describe('PageOperations.updateDraftTitle()', () => {
  it('a non-empty committed title promotes a regular-note draft immediately, with an empty body', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateDraftTitle(id, 'Test note');

    const persisted = vault.getPage(id)!;
    expect(persisted.path).toBe(`${ROOT}/Test note.md`);
    expect(persisted.name).toBe('Test note');
    expect(persisted.source.markdown).toBe('');
    expect(fileSystem.hasFileSync(`${ROOT}/Test note.md`)).toBe(true);
    expect(pageOperations.getDraft(id)).toBeUndefined();
  });

  it('a subsequent body save on a title-promoted draft is an ordinary save, not another create', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateDraftTitle(id, 'Test note');
    await pageOperations.open(id);
    await pageOperations.save(id, 'Hey');

    const persisted = vault.getPage(id)!;
    expect(persisted.path).toBe(`${ROOT}/Test note.md`);
    expect(persisted.source.markdown).toBe('Hey');
  });

  it('re-committing the same title is not a committed change: no promotion, no error', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Same',
    });

    await pageOperations.updateDraftTitle(id, 'Same');

    expect(vault.getPage(id)).toBeUndefined();
    expect(pageOperations.getDraft(id)?.title).toBe('Same');
  });

  it('an empty committed title is not a committed change: no promotion, no error', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateDraftTitle(id, '');

    expect(vault.getPage(id)).toBeUndefined();
  });

  it('rejects a committed title that collides with an existing sibling instead of promoting/auto-suffixing', async () => {
    const { vault, pageOperations } = setupEmpty();
    vault.addPage(buildNamedPage('page-sibling', `${ROOT}/Existing.md`));
    const id = await pageOperations.openDraft({ folderId: null });

    await expect(pageOperations.updateDraftTitle(id, 'Existing')).rejects.toThrow(
      /already exists/
    );

    expect(vault.getPage(id)).toBeUndefined();
    expect(pageOperations.getDraft(id)?.title).toBeUndefined();
  });

  it('canRename() returns false for a draft title colliding with an existing sibling', async () => {
    const { vault, pageOperations } = setupEmpty();
    vault.addPage(buildNamedPage('page-sibling', `${ROOT}/Existing.md`));
    const id = await pageOperations.openDraft({ folderId: null });

    expect(pageOperations.canRename(id, 'Existing')).toBe(false);
    expect(pageOperations.canRename(id, 'Free title')).toBe(true);
  });

  it('canRename() is always true for a deterministic-path (Daily Note) draft — title commit never collision-checks', async () => {
    const { pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;
    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });

    expect(pageOperations.canRename(id, 'Anything')).toBe(true);
  });

  it('does not promote a Daily Note draft on title commit — only its own body/metadata commits do', async () => {
    const { vault, pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;
    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });

    await pageOperations.updateDraftTitle(id, 'Something else entirely');

    expect(vault.getPage(id)).toBeUndefined();
    expect(pageOperations.getDraft(id)?.title).toBe('Something else entirely');
  });

  it("notifies Workspace observers (ADR-006's amendment) for a non-promoting (Daily Note) title commit", async () => {
    const { workspace, pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;
    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });
    const listener = vi.fn();
    workspace.subscribe(listener);

    await pageOperations.updateDraftTitle(id, 'Something else entirely');

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('throws for a non-draft id, and never calls Workspace.refresh()', async () => {
    const { workspace, pageOperations } = setupEmpty();
    const listener = vi.fn();
    workspace.subscribe(listener);

    await expect(
      pageOperations.updateDraftTitle('does-not-exist', 'x')
    ).rejects.toThrow(/No draft descriptor/);
    expect(listener).not.toHaveBeenCalled();
  });

  it('throws once a draft has been promoted to a persisted page', async () => {
    const { pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Note',
    });
    await pageOperations.save(id, 'First content');

    await expect(
      pageOperations.updateDraftTitle(id, 'Renamed')
    ).rejects.toThrow(/No draft descriptor/);
  });
});

describe('PageOperations.updateMetadata(): draft promotion', () => {
  it('a committed metadata patch promotes a regular-note draft immediately, with an empty body', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateMetadata(id, { favorite: true });

    const persisted = vault.getPage(id)!;
    expect(persisted.metadata.favorite).toBe(true);
    expect(persisted.source.markdown).toBe('');
    expect(persisted.path).toBe(`${ROOT}/Untitled.md`);
    expect(fileSystem.hasFileSync(`${ROOT}/Untitled.md`)).toBe(true);
    expect(pageOperations.getDraft(id)).toBeUndefined();
  });

  it("a patch matching every field's default is not a committed change: no promotion, no error", async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateMetadata(id, {
      favorite: false,
      description: null,
    });

    expect(vault.getPage(id)).toBeUndefined();
    expect(pageOperations.getDraft(id)).toBeDefined();
  });

  it('promotion via metadata uses whatever title was already captured', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });
    await pageOperations.updateDraftTitle(id, ''); // no-op, still a draft
    const draft = await pageOperations.openDraft({
      folderId: null,
      title: 'My favorite note',
    });

    await pageOperations.updateMetadata(draft, { favorite: true });

    expect(vault.getPage(draft)!.path).toBe(`${ROOT}/My favorite note.md`);
  });

  // ADR-017's second amendment (Cover Image milestone): a Daily Note
  // draft now promotes on a genuine committed metadata change, the same
  // way an ordinary Note draft already does and the same way save()'s
  // body trigger already promoted one — reversing the prior amendment's
  // exclusion, which this test previously asserted as intended behavior
  // (see the ADR for why: setting a cover/favorite/etc. from a real menu
  // action is an explicit user action, not incidental draft interaction).
  it('promotes a Daily Note draft on a metadata commit, same as an ordinary Note draft', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;
    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });

    await pageOperations.updateMetadata(id, { favorite: true });

    const persisted = vault.getPage(id)!;
    expect(persisted.metadata.favorite).toBe(true);
    expect(persisted.path).toBe(path);
    expect(fileSystem.hasFileSync(path)).toBe(true);
    expect(pageOperations.getDraft(id)).toBeUndefined();
  });

  it('rejects for a truly unknown id', async () => {
    const { pageOperations } = setupEmpty();

    await expect(
      pageOperations.updateMetadata('does-not-exist', { favorite: true })
    ).rejects.toThrow(/Page not found/);
  });

  it('a tags patch promotes the draft and persists the tag in frontmatter — the "+" create-note-with-tag flow', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateMetadata(id, { tags: ['Project'] });

    const persisted = vault.getPage(id)!;
    expect(persisted.metadata.tags).toEqual(['Project']);
    const content = await fileSystem.readFile(persisted.path);
    expect(content).toContain('tags:\n  - Project');
    expect(pageOperations.getDraft(id)).toBeUndefined();
  });

  it('an aliases patch promotes the draft and persists the aliases in frontmatter', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateMetadata(id, { aliases: ['Nickname', 'a: b'] });

    const persisted = vault.getPage(id)!;
    expect(persisted.metadata.aliases).toEqual(['Nickname', 'a: b']);
    expect(await fileSystem.readFile(persisted.path)).toContain(
      'aliases:\n  - Nickname\n  - "a: b"'
    );
  });

  // The "Add a description" milestone's own draft-promotion case: a
  // description commit is a genuine committed change, promoting the draft
  // exactly like favorite/cover already do — the first persisted save
  // includes the description.
  it('a Note draft + description promotes to a persisted Note with the description in frontmatter, same id', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.updateMetadata(id, { description: 'A description' });

    const persisted = vault.getPage(id)!;
    expect(persisted.id).toBe(id);
    expect(persisted.metadata.description).toBe('A description');
    expect(persisted.source.markdown).toBe('');
    expect(fileSystem.hasFileSync(`${ROOT}/Untitled.md`)).toBe(true);
    expect(pageOperations.getDraft(id)).toBeUndefined();
  });
});

// Regression coverage for the "Cover image" feature's draft-promotion
// flow (Draft → Add cover → persist/promote draft → save cover → persisted
// page), scoped specifically to the `cover` field and the guarantees the
// feature depends on: same id across promotion, no duplicate page, and
// existing (already-persisted) resources are unaffected by the widened
// draft-promotion trigger.
describe('Tags written through Properties reach the vault tag list (what the Tags sidebar shows)', () => {
  const tagNames = (vault: { tags(): Iterable<{ name: string; usageCount: number }> }) =>
    [...vault.tags()].map((tag) => `${tag.name}:${tag.usageCount}`);

  it('adding a tag through Properties lists it, live — and removing it unlists it', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });
    await pageOperations.updateMetadata(id, { tags: ['design', 'research'] });

    expect(tagNames(vault)).toEqual(['design:1', 'research:1']);

    await pageOperations.updateMetadata(id, { tags: ['design'] });
    expect(tagNames(vault)).toEqual(['design:1']);

    await pageOperations.updateMetadata(id, { tags: [] });
    expect(tagNames(vault)).toEqual([]);
  });

  it('the same tag in the body and in Properties is one tag, used by one note', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });
    await pageOperations.save(id, 'Plan #design');
    await pageOperations.updateMetadata(id, { tags: ['design'] });

    expect(tagNames(vault)).toEqual(['design:1']);
  });

  it('a body tag and a Properties tag both count; removing the body tag leaves the Properties one', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });
    await pageOperations.save(id, 'Plan #body');
    await pageOperations.updateMetadata(id, { tags: ['property'] });

    expect(tagNames(vault)).toEqual(['body:1', 'property:1']);

    await pageOperations.save(id, 'Plan');
    expect(tagNames(vault)).toEqual(['property:1']);
  });

  it('deleting the note takes its tags with it', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });
    await pageOperations.updateMetadata(id, { tags: ['design'] });

    await pageOperations.delete(id, { allowActive: true });

    expect(tagNames(vault)).toEqual([]);
  });
});

describe('PageOperations: custom properties on a draft', () => {
  it('a first custom property promotes the draft: one file, created already holding the property, same id', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.addCustomProperty(id, 'priority', { type: 'text', value: null });

    const persisted = vault.getPage(id)!;
    expect(persisted.id).toBe(id);
    expect(pageOperations.getDraft(id)).toBeUndefined();
    const content = await fileSystem.readFile(persisted.path);
    expect(content).toContain('priority:');
    expect(content.match(/^---$/gm)).toHaveLength(2);
    expect(readCustomProperties(persisted.metadata.unownedFrontmatter ?? []).map((property) => property.key)).toEqual([
      'priority',
    ]);
  });

  it('listing a system property promotes the draft the same way', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.addSystemProperty(id, 'tags');

    const saved = vault.getPage(id)!.metadata;
    // Only the property that was added is declared — not Created / Last edited as well.
    expect(readListedSystemProperties(saved.frontmatterEntryOrder)).toEqual(['tags']);
    expect(pageOperations.getDraft(id)).toBeUndefined();
  });

  it.each([
    ['created', ['created']],
    ['modified', ['modified']],
  ] as const)('adding %s to a draft declares only %s, never the other date', async (key, expected) => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.addSystemProperty(id, key);

    const page = vault.getPage(id)!;
    expect(readListedSystemProperties(page.metadata.frontmatterEntryOrder)).toEqual(expected);
    const content = await fileSystem.readFile(page.path);
    expect(content).toMatch(new RegExp(`^${key}: true$`, 'm'));
    expect(content).not.toMatch(key === 'created' ? /^modified:/m : /^created:/m);
  });

  it('adding both dates explicitly declares both', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.addSystemProperty(id, 'created');
    await pageOperations.addSystemProperty(id, 'modified');

    expect(readListedSystemProperties(vault.getPage(id)!.metadata.frontmatterEntryOrder)).toEqual([
      'created',
      'modified',
    ]);
  });

  it('keeps what the draft already had — its title and its body', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null, title: 'Trip plan' });
    pageOperations.commitEdit(id, 'Pack light');

    await pageOperations.addCustomProperty(id, 'priority', { type: 'text', value: null });

    const persisted = vault.getPage(id)!;
    expect(persisted.path).toBe(`${ROOT}/Trip plan.md`);
    expect(persisted.source.markdown).toBe('Pack light');
    expect(await fileSystem.readFile(persisted.path)).toContain('Pack light');
  });

  it('a refused property (reserved or empty name) writes nothing and leaves a draft', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await expect(pageOperations.addCustomProperty(id, '', { type: 'text', value: null })).rejects.toThrow();
    await expect(pageOperations.addCustomProperty(id, 'tags', { type: 'text', value: null })).rejects.toThrow();

    expect(vault.getPage(id)).toBeUndefined();
    expect(pageOperations.getDraft(id)).toBeDefined();
    expect(fileSystem.hasFileSync(`${ROOT}/Untitled.md`)).toBe(false);
  });

  it('a change that writes nothing (hiding the section, deleting all) leaves a draft', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.deleteAllProperties(id);
    await pageOperations.setPropertiesSectionHidden(id, false);

    expect(vault.getPage(id)).toBeUndefined();
    expect(pageOperations.getDraft(id)).toBeDefined();
  });

  it('after the first property the page is an ordinary page: the next property is a save, not another create', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    await pageOperations.addCustomProperty(id, 'priority', { type: 'text', value: null });
    const path = vault.getPage(id)!.path;
    await pageOperations.addCustomProperty(id, 'owner', { type: 'text', value: null });

    expect(vault.getPage(id)!.path).toBe(path);
    expect(vault.getPage(id)!.id).toBe(id);
    expect(
      readCustomProperties(vault.getPage(id)!.metadata.unownedFrontmatter ?? []).map((property) => property.key)
    ).toEqual(['priority', 'owner']);
    expect(await fileSystem.readFile(path)).toContain('owner:');
  });

  it('an unknown id still throws', async () => {
    const { pageOperations } = setupEmpty();

    await expect(pageOperations.addCustomProperty('nope', 'priority', { type: 'text', value: null })).rejects.toThrow(
      'Page not found'
    );
  });
});

describe('PageOperations.updateMetadata(): "Cover image" draft-promotion flow', () => {
  it('a Note draft + cover promotes to a persisted Note with the cover in frontmatter, same id', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({ folderId: null });

    expect(pageOperations.getDraft(id)).toBeDefined();
    expect(vault.getPage(id)).toBeUndefined();

    await pageOperations.updateMetadata(id, {
      cover: 'https://example.com/cover.png',
    });

    const persisted = vault.getPage(id)!;
    expect(persisted.id).toBe(id);
    expect(persisted.metadata.cover).toBe('https://example.com/cover.png');
    expect(pageOperations.getDraft(id)).toBeUndefined();
    const content = await fileSystem.readFile(`${ROOT}/Untitled.md`);
    expect(content).toContain('https://example.com/cover.png');
  });

  it('a Daily Note draft + cover promotes to a persisted Daily Note with the cover in frontmatter, same id, no duplicate page', async () => {
    const { vault, fileSystem, pageOperations } = setupEmpty([
      makeArchiveFolder(),
      makeDailyNotesFolder(),
    ]);
    const path = `${ROOT}/Daily Notes/2026/August/2026-08-01.md`;
    const id = await pageOperations.openAtPath(path, { type: 'daily-note' });

    expect(pageOperations.getDraft(id)).toBeDefined();
    expect(vault.getPage(id)).toBeUndefined();

    await pageOperations.updateMetadata(id, {
      cover: 'https://example.com/daily-cover.png',
    });

    const persisted = vault.getPage(id)!;
    expect(persisted.id).toBe(id);
    expect(persisted.path).toBe(path);
    expect(persisted.metadata.cover).toBe(
      'https://example.com/daily-cover.png'
    );
    expect(pageOperations.getDraft(id)).toBeUndefined();
    const content = await fileSystem.readFile(path);
    expect(content).toContain('https://example.com/daily-cover.png');

    // No duplicate page: exactly one Vault page exists after promotion,
    // and re-opening "today" resolves to the same real page, not a second
    // draft (openAtPath's existing-page branch).
    expect(vault.pageCount).toBe(1);
    const reopenedId = await pageOperations.openAtPath(path, {
      type: 'daily-note',
    });
    expect(reopenedId).toBe(id);
    expect(vault.pageCount).toBe(1);
  });

  it('existing persisted pages continue to accept cover updates unchanged after this widening', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);

    await pageOperations.updateMetadata(page.id, {
      cover: 'https://example.com/existing.png',
    });

    expect(vault.getPage(page.id)!.metadata.cover).toBe(
      'https://example.com/existing.png'
    );
  });
});

describe("Draft promotion race: a losing create attempt must not lose the other trigger's change", () => {
  // Scope, matching the ADR-017 amendment: this milestone guarantees exactly
  // one page is created, no duplicate create occurs, and no user-owned
  // metadata is lost when two promotion attempts race. It does NOT
  // guarantee which of two *different destination paths* (i.e. a
  // concurrent title change) wins — reconciling that is the future rename
  // capability's job, not draft promotion's. These tests deliberately
  // assert nothing about the resulting path.
  it('title-triggered and metadata-triggered promotion racing on the same draft: exactly one page is created, metadata is preserved, no errors', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Race note',
    });

    const titlePromotion = pageOperations.updateDraftTitle(
      id,
      'Race note updated'
    );
    const metadataPromotion = pageOperations.updateMetadata(id, {
      favorite: true,
    });

    await Promise.all([titlePromotion, metadataPromotion]);

    expect(Array.from(vault.pages())).toHaveLength(1);
    const persisted = vault.getPage(id)!;
    expect(persisted.metadata.favorite).toBe(true);
  });

  it('the reverse arrival order also creates exactly one page with metadata preserved, no errors', async () => {
    const { vault, pageOperations } = setupEmpty();
    const id = await pageOperations.openDraft({
      folderId: null,
      title: 'Race note',
    });

    const metadataPromotion = pageOperations.updateMetadata(id, {
      favorite: true,
    });
    const titlePromotion = pageOperations.updateDraftTitle(
      id,
      'Race note updated'
    );

    await Promise.all([metadataPromotion, titlePromotion]);

    expect(Array.from(vault.pages())).toHaveLength(1);
    const persisted = vault.getPage(id)!;
    expect(persisted.metadata.favorite).toBe(true);
  });
});

describe('PageOperations.move()', () => {
  it('moves a note into an arbitrary destination folder, preserving its filename', async () => {
    const page = buildPage();
    const destination: Folder = {
      id: 'folder-1',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
      metadata: defaultFolderMetadata,
    };
    const { vault, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      destination,
    ]);

    await pageOperations.move(page.id, 'folder-1');

    const moved = vault.getPage(page.id)!;
    expect(moved.path).toBe(`${ROOT}/Projects/Note.md`);
    expect(moved.parentId).toBe('folder-1');
  });

  it('moves a note to the vault root when destinationFolderId is null', async () => {
    const nested = buildNamedPage('page-1', `${ROOT}/Projects/Note.md`);
    const destination: Folder = {
      id: 'folder-1',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
      metadata: defaultFolderMetadata,
    };
    const { vault, pageOperations } = setup(nested, undefined, [
      makeArchiveFolder(),
      destination,
    ]);

    await pageOperations.move(nested.id, null);

    const moved = vault.getPage(nested.id)!;
    expect(moved.path).toBe(`${ROOT}/Note.md`);
    expect(moved.parentId).toBeNull();
  });

  it('throws for an unknown page id', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);

    await expect(
      pageOperations.move('does-not-exist', ARCHIVE_FOLDER_ID)
    ).rejects.toThrow(/Page not found/);
  });

  it('rejects moving an archived page', async () => {
    const page = buildPage();
    const destination: Folder = {
      id: 'folder-1',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
      metadata: defaultFolderMetadata,
    };
    const { coordinator, pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      destination,
    ]);
    await archiveDirectly(coordinator, page.id);

    await expect(pageOperations.move(page.id, 'folder-1')).rejects.toThrow(
      /Cannot move an archived page/
    );
  });

  it('rejects moving into the reserved Daily Notes folder', async () => {
    const page = buildPage();
    const dailyNotes = makeDailyNotesFolder();
    const { pageOperations } = setup(page, undefined, [
      makeArchiveFolder(),
      dailyNotes,
    ]);

    await expect(pageOperations.move(page.id, dailyNotes.id)).rejects.toThrow(
      /Cannot move into Daily Notes/
    );
  });

  it('rejects moving a Daily Note', async () => {
    const dailyNotes = makeDailyNotesFolder();
    const dailyNote = new PageBuilder(ROOT).build({
      parentId: dailyNotes.id,
      page: {
        path: `${ROOT}/Daily Notes/2026/August/2026-08-12.md`,
        directoryPath: `${ROOT}/Daily Notes/2026/August`,
        frontmatter: { id: 'page-daily' },
        frontmatterAnalysis: { aliases: [] },
        content: 'Body',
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
    const destination: Folder = {
      id: 'folder-1',
      name: 'Projects',
      path: `${ROOT}/Projects`,
      parentId: null,
      metadata: defaultFolderMetadata,
    };
    expect(dailyNote.type).toBe('daily-note');
    const { pageOperations } = setup(dailyNote, undefined, [
      makeArchiveFolder(),
      destination,
    ]);

    await expect(pageOperations.move(dailyNote.id, 'folder-1')).rejects.toThrow(
      /Cannot move a Daily Note/
    );
  });
});

describe('PageOperations.archive: pending edits are saved first, never archived over', () => {
  it('an edit committed but not yet saved (still in its debounce window) is in the archived file', async () => {
    const page = buildPage();
    const { vault, fileSystem, documentRegistry, pageOperations } = setup(page);
    await pageOperations.open(page.id);

    pageOperations.commitEdit(page.id, 'Typed just before archiving');
    expect(documentRegistry.get(page.id)!.isDirty).toBe(true);

    await pageOperations.archive(page.id);

    const archived = vault.getPage(page.id)!;
    expect(archived.metadata.status).toBe('archived');
    expect(archived.source.markdown).toBe('Typed just before archiving');
    expect(await fileSystem.readFile(archivePathFor(page))).toContain('Typed just before archiving');
    expect(documentRegistry.get(page.id)!.isDirty).toBe(false);
    expect(documentRegistry.get(page.id)!.state).not.toBe(DocumentState.SaveError);
  });

  it('if the pending edit cannot be saved the archive is aborted and the page stays active and unsaved-but-intact', async () => {
    const page = buildPage();
    const { vault, fileSystem, documentRegistry, pageOperations } = setup(page);
    await pageOperations.open(page.id);
    pageOperations.commitEdit(page.id, 'Edit that cannot be saved');
    vi.spyOn(pageOperations, 'save').mockRejectedValue(new Error('disk full'));

    await expect(pageOperations.archive(page.id)).rejects.toThrow(/unsaved/i);

    expect(vault.getPage(page.id)!.metadata.status).toBe('active');
    expect(vault.getPage(page.id)!.path).toBe(page.path);
    expect(await fileSystem.exists(page.path)).toBe(true);
    expect(documentRegistry.get(page.id)!.currentRevision.markdown).toBe('Edit that cannot be saved');
  });

  it('a page with nothing pending archives exactly as before', async () => {
    const page = buildPage();
    const { vault, pageOperations } = setup(page);
    await pageOperations.open(page.id);

    await pageOperations.archive(page.id);

    expect(vault.getPage(page.id)!.metadata.status).toBe('archived');
  });
});

describe('PageOperations: a page inside an archived folder is as read-only as an archived page', () => {
  const insideArchivedFolder = () => {
    const folder: Folder = {
      id: 'folder-old',
      name: 'Old',
      path: `${ROOT}/Archive/Old`,
      parentId: ARCHIVE_FOLDER_ID,
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    };
    const page = { ...buildPage(), path: `${ROOT}/Archive/Old/Note.md`, parentId: 'folder-old' } as Page;

    return { page, ...setup(page, undefined, [makeArchiveFolder(), folder]) };
  };

  it('has its own status untouched, yet save, updateMetadata and mutateBody are all refused', async () => {
    const { page, pageOperations } = insideArchivedFolder();
    await pageOperations.open(page.id);

    expect(page.metadata.status).toBe('active');
    await expect(pageOperations.save(page.id, 'x')).rejects.toThrow(/archived/);
    await expect(pageOperations.updateMetadata(page.id, { favorite: true })).rejects.toThrow(/archived/);
    await expect(pageOperations.mutateBody(page.id, (markdown) => `${markdown}!`)).rejects.toThrow(/archived/);
  });

  it('maintenance that explicitly allows archived pages (a tag rename) still reaches it', async () => {
    const { page, vault, pageOperations } = insideArchivedFolder();

    await pageOperations.mutateBody(page.id, (markdown) => `${markdown} edited`, { allowArchived: true });

    expect(vault.getPage(page.id)!.source.markdown).toContain('edited');
  });

  it('a page in an ordinary folder is unaffected', async () => {
    const page = buildPage();
    const { pageOperations } = setup(page);
    await pageOperations.open(page.id);

    await expect(pageOperations.save(page.id, 'fine')).resolves.toBeUndefined();
  });
});

describe('PageOperations: nothing is created in, or moved into, an archived folder', () => {
  const archivedFolder: Folder = {
    id: 'folder-old',
    name: 'Old',
    path: `${ROOT}/Archive/Old`,
    parentId: ARCHIVE_FOLDER_ID,
    metadata: { ...defaultFolderMetadata, status: 'archived' },
  };
  const inside: Folder = {
    id: 'folder-inside',
    name: 'Inside',
    path: `${ROOT}/Archive/Old/Inside`,
    parentId: 'folder-old',
    metadata: defaultFolderMetadata,
  };
  const build = () => setup(buildPage(), undefined, [makeArchiveFolder(), archivedFolder, inside]);

  it('create, openDraft and move all refuse an archived folder or one inside it', async () => {
    const { pageOperations } = build();

    for (const folderId of ['folder-old', 'folder-inside']) {
      await expect(pageOperations.create({ folderId, title: 'New' })).rejects.toThrow(/archived folder/);
      await expect(pageOperations.openDraft({ folderId })).rejects.toThrow(/archived folder/);
      await expect(pageOperations.move('page-1', folderId)).rejects.toThrow(/archived folder/);
    }
  });

  it('an ordinary folder is unaffected', async () => {
    const { pageOperations } = build();

    await expect(pageOperations.create({ folderId: null, title: 'Fine' })).resolves.toEqual(expect.any(String));
  });
});

describe('PageOperations: archive integrity at the domain (Phase 10)', () => {
  const archivedFolder: Folder = {
    id: 'folder-old',
    name: 'Old',
    path: `${ROOT}/Archive/Old`,
    parentId: ARCHIVE_FOLDER_ID,
    metadata: { ...defaultFolderMetadata, status: 'archived' },
  };
  const nestedFolder: Folder = {
    id: 'folder-nested',
    name: 'Nested',
    path: `${ROOT}/Archive/Old/Nested`,
    parentId: 'folder-old',
    metadata: defaultFolderMetadata,
  };
  const folders = [makeArchiveFolder(), archivedFolder, nestedFolder];

  /** An archived note (own status), and a note inside an archived folder (own status active). */
  const archivedNote = (): Page =>
    ({
      ...buildPage(),
      path: `${ROOT}/Archive/Note.md`,
      parentId: ARCHIVE_FOLDER_ID,
      metadata: { ...buildPage().metadata, status: 'archived' },
    }) as Page;
  const noteInArchivedFolder = (): Page =>
    ({ ...buildPage(), path: `${ROOT}/Archive/Old/Note.md`, parentId: 'folder-old' }) as Page;
  const both = [
    ['an archived note', archivedNote],
    ['a note inside an archived folder', noteInArchivedFolder],
  ] as const;

  describe.each(both)('%s', (_label, build) => {
    it('cannot be renamed, by the facade or through the title channel', async () => {
      const page = build();
      const { pageOperations } = setup(page, undefined, folders);

      await expect(pageOperations.rename(page.id, 'Other')).rejects.toThrow(/archived/);
      expect(() => pageOperations.commitTitle(page.id, 'Other')).toThrow(/archived/);
    });

    it('cannot have its description, body or other edits committed', async () => {
      const page = build();
      const { pageOperations } = setup(page, undefined, folders);
      await pageOperations.open(page.id);

      expect(() => pageOperations.commitDescription(page.id, 'About')).toThrow(/archived/);
      expect(() => pageOperations.commitEdit(page.id, 'typed')).toThrow(/archived/);
    });

    it('cannot be duplicated', async () => {
      const page = build();
      const { pageOperations } = setup(page, undefined, folders);

      await expect(pageOperations.duplicate(page.id)).rejects.toThrow(/archived/);
    });

    it('cannot be moved out, and the Gate itself refuses it', async () => {
      const page = build();
      const { pageOperations, coordinator } = setup(page, undefined, folders);

      await expect(pageOperations.move(page.id, null)).rejects.toThrow(/archived/);
      await expect(coordinator.enqueue(page.id, { kind: 'move', destinationFolderId: null })).rejects.toThrow(/archived/);
    });

    it('cannot be archived again', async () => {
      const page = build();
      const { pageOperations, vault } = setup(page, undefined, folders);

      await expect(pageOperations.archive(page.id)).rejects.toThrow(/already archived/);
      expect(vault.getPage(page.id)!.path).toBe(page.path);
    });

    it('can be permanently deleted', async () => {
      const page = build();
      const { pageOperations, vault } = setup(page, undefined, folders);

      await pageOperations.delete(page.id);

      expect(vault.getPage(page.id)).toBeUndefined();
    });

    it('keeps the maintenance escape hatch: allowArchived still reaches it', async () => {
      const page = build();
      const { pageOperations, vault } = setup(page, undefined, folders);

      await pageOperations.mutateBody(page.id, (markdown) => `${markdown} maintained`, { allowArchived: true });

      expect(vault.getPage(page.id)!.source.markdown).toContain('maintained');
    });
  });

  it('a folder inside an archived folder cannot be archived again, nor moved, nor deleted while active', async () => {
    const page = noteInArchivedFolder();
    const { coordinator } = setup(page, undefined, folders);

    await expect(coordinator.enqueue('folder-nested', { kind: 'archive-folder' })).rejects.toThrow(/already archived/);
    await expect(coordinator.enqueue('folder-nested', { kind: 'move-folder', destinationFolderId: null })).rejects.toThrow(/archived/);
  });

  describe('permanent delete is only for archived pages', () => {
    it('refuses an active page, leaving it and its file in place', async () => {
      const page = buildPage();
      const { pageOperations, vault, fileSystem } = setup(page);

      await expect(pageOperations.delete(page.id)).rejects.toThrow(/not archived/);

      expect(vault.getPage(page.id)).toBeDefined();
      expect(await fileSystem.exists(page.path)).toBe(true);
    });

    it('the explicit allowActive escape (used when a restore replaces an occupying Daily Note) still deletes', async () => {
      const page = buildPage();
      const { pageOperations, vault } = setup(page);

      await pageOperations.delete(page.id, { allowActive: true });

      expect(vault.getPage(page.id)).toBeUndefined();
    });

    it('a draft that was never saved can still be discarded', async () => {
      const { pageOperations } = setup(buildPage());

      await expect(pageOperations.delete('no-such-persisted-page')).resolves.toBeUndefined();
    });
  });

  describe('restore is only for archived pages', () => {
    it('refuses an active page, and a note that is only inside an archived folder', async () => {
      const active = buildPage();
      const { pageOperations } = setup(active);
      await expect(pageOperations.restore(active.id)).rejects.toThrow(/not archived/);

      const inside = noteInArchivedFolder();
      const second = setup(inside, undefined, folders);
      await expect(second.pageOperations.restore(inside.id)).rejects.toThrow(/not archived/);
    });

    it('restores an archived page to where it was', async () => {
      const page = buildPage();
      const { pageOperations, vault } = setup(page);
      await pageOperations.archive(page.id);

      await pageOperations.restore(page.id);

      expect(vault.getPage(page.id)!.metadata.status).toBe('active');
      expect(vault.getPage(page.id)!.path).toBe(page.path);
    });
  });

  describe('a note archived only by location (status active, placed in Archive/ from outside)', () => {
    const external = (): Page => ({ ...buildPage(), path: `${ROOT}/Archive/Note.md`, parentId: ARCHIVE_FOLDER_ID }) as Page;

    it('can be permanently deleted (Delete All) although Clutter never archived it', async () => {
      const page = external();
      const { pageOperations, vault } = setup(page, undefined, folders);

      await pageOperations.delete(page.id);

      expect(vault.getPage(page.id)).toBeUndefined();
    });

    it('is read-only: edits are refused', async () => {
      const page = external();
      const { pageOperations } = setup(page, undefined, folders);
      await pageOperations.open(page.id);

      await expect(pageOperations.mutateBody(page.id, (markdown) => `${markdown}!`)).rejects.toThrow(/archived/);
    });
  });

  describe('maintenance edits reach an archived note that is open in an editor session', () => {
    it('mutateBody({ allowArchived }) writes through to disk and leaves the session clean — not in SaveError', async () => {
      const page = archivedNote();
      const { pageOperations, vault, fileSystem, documentRegistry } = setup(page, undefined, folders);
      await pageOperations.open(page.id);

      await pageOperations.mutateBody(page.id, (markdown) => `${markdown} #renamed`, { allowArchived: true });

      const session = documentRegistry.get(page.id)!;
      expect(session.currentRevision.markdown).toContain('#renamed');
      expect(session.isDirty).toBe(false);
      expect(session.state).not.toBe(DocumentState.SaveError);
      expect(vault.getPage(page.id)!.source.markdown).toContain('#renamed');
      expect(await fileSystem.readFile(page.path)).toContain('#renamed');
      expect(vault.getPage(page.id)!.metadata.status).toBe('archived');
    });

    it('the same for a note inside an archived folder', async () => {
      const page = noteInArchivedFolder();
      const { pageOperations, fileSystem, documentRegistry } = setup(page, undefined, folders);
      await pageOperations.open(page.id);

      await pageOperations.mutateBody(page.id, (markdown) => `${markdown} #renamed`, { allowArchived: true });

      expect(documentRegistry.get(page.id)!.isDirty).toBe(false);
      expect(await fileSystem.readFile(page.path)).toContain('#renamed');
    });

    it('without allowArchived it is still refused', async () => {
      const page = archivedNote();
      const { pageOperations } = setup(page, undefined, folders);
      await pageOperations.open(page.id);

      await expect(pageOperations.mutateBody(page.id, (markdown) => `${markdown}!`)).rejects.toThrow(/archived/);
    });
  });
});

describe('Assets note creation boundary', () => {
  it('refuses eager creation, draft creation, deterministic creation and a direct Gate write', async () => {
    const root = makeFolder('assets-root', `${ROOT}/Assets`);
    const child = { ...makeFolder('asset-child', `${ROOT}/Assets/Images`), parentId: root.id };
    const { pageOperations, coordinator, vault, fileSystem } = setup(buildPage(), undefined, [makeArchiveFolder(), root, child]);
    const message = 'Notes cannot be created in Assets.';
    await expect(pageOperations.create({ folderId: child.id, title: 'New', activate: false })).rejects.toThrow(message);
    await expect(pageOperations.openDraft({ folderId: child.id })).rejects.toThrow(message);
    const path = `${ROOT}/Assets/Images/New.md`;
    await expect(pageOperations.ensureAtPath(path, { type: 'note' })).rejects.toThrow(message);
    await expect(coordinator.enqueue('direct-create', { kind: 'create', path, parentId: child.id, content: 'Body' })).rejects.toThrow(message);
    expect(vault.getPageByPath(path)).toBeUndefined();
    expect((fileSystem as InMemoryVaultFileSystem).hasFileSync(path)).toBe(false);
  });
  it('still creates notes in an ordinary nested folder named Assets', async () => {
    const parent = makeFolder('project-root', `${ROOT}/Projects`);
    const child = { ...makeFolder('ordinary-assets', `${ROOT}/Projects/Assets`), parentId: parent.id };
    const { pageOperations, vault } = setup(buildPage(), undefined, [makeArchiveFolder(), parent, child]);
    const id = await pageOperations.create({ folderId: child.id, title: 'New', activate: false });
    expect(vault.getPage(id)?.path).toBe(`${ROOT}/Projects/Assets/New.md`);
  });
});
