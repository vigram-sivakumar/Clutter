import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Vault } from '@core/vault/models/Vault';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { TagBuilder } from '@core/vault/knowledge/TagBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import type { Page } from '@core/vault/models/Page';
import type { Folder } from '@core/vault/models/Folder';
import type { CreatePageOptions, PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';

import { formatDateDisplay } from '@shared/time';
import { writeDateFormatChoice } from '@shared/time/dateFormatPreference';

import { createWikiLinkResolver, createReferencedPage } from './resolveWikiLink';
import { createPageEmbedResolver } from './resolvePageEmbed';
import { createWikiLinkSuggester } from '../suggestions/wikiLinkSuggestions';
import { createEmbedSuggester } from '../suggestions/embedSuggestions';
import { referenceTestState } from '@core/application/page/testing/referenceTestSupport';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';

function makeVault(pages: Page[], folders: Folder[] = []): Vault {
  return new Vault(
    '/vault',
    pages,
    folders,
    new TagBuilder().build(pages),
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder()
  );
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

function makeFolder(overrides: Partial<Folder> & Pick<Folder, 'id' | 'path'>): Folder {
  return {
    name: overrides.path.split('/').pop() ?? overrides.path,
    parentId: null,
    metadata: defaultFolderMetadata,
    ...overrides,
  };
}

const defaultPageMetadata = {
  icon: null,
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  description: '',
  favorite: false,
  status: 'active' as const,
  archivedAt: null,
  originalParentId: null,
  originalPath: null,
  createdAt: null,
  updatedAt: null,
};

function makePage(overrides: Partial<Page> & Pick<Page, 'id' | 'path' | 'name'>): Page {
  return {
    type: 'note',
    parentId: null,
    metadata: defaultPageMetadata,
    source: { markdown: '' },
    analysis: { headings: [], aliases: [], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    ...overrides,
  };
}

/**
 * Both fakes below actually mutate the shared `vault` on "creation",
 * mirroring what the real Gate-backed `PageOperations.create()`/
 * `FolderOperations.create()` do by the time their returned promise
 * resolves (`Vault.addPage`/`Vault.addFolder`). This is what makes the
 * resolver's own re-check-before-create guard (and the "repeated
 * activation" / "already exists" tests below) meaningful — a fake that
 * only records calls without touching `Vault` couldn't distinguish "the
 * resolver checked and found nothing" from "the resolver never checked
 * at all".
 */
function fakePageOperations(
  vault: Vault,
  options: {
    open?: (id: string) => void;
    create?: (options: CreatePageOptions) => void;
  } = {}
): PageOperations {
  return {
    open: (id: string) => {
      options.open?.(id);
      return Promise.resolve();
    },
    create: (createOptions: CreatePageOptions) => {
      options.create?.(createOptions);

      const folderPath = createOptions.folderId
        ? (vault.getFolder(createOptions.folderId)?.path ?? vault.root)
        : vault.root;
      const title = createOptions.title ?? 'Untitled';
      const path = `${folderPath}/${title}.md`;
      const id = `page:${path}`;
      vault.addPage(makePage({ id, path, name: title }));

      return Promise.resolve(id);
    },
  } as unknown as PageOperations;
}

function fakeFolderOperations(
  vault: Vault,
  options: { create?: (name: string, parentId: string | null) => void } = {}
): FolderOperations {
  return {
    create: (name: string, parentId: string | null) => {
      options.create?.(name, parentId);

      const parentPath = parentId ? (vault.getFolder(parentId)?.path ?? vault.root) : vault.root;
      const path = `${parentPath}/${name}`;
      const id = `folder:${path}`;
      vault.addFolder(makeFolder({ id, path, parentId }));

      return Promise.resolve(id);
    },
  } as unknown as FolderOperations;
}

/**
 * `WikiLinkResolution.activate` is typed `() => void` (locked contract —
 * not changed here), so callers, including these tests, have no promise
 * to await directly. A single macrotask flush reliably drains the whole
 * chained-await sequence inside `createReferencedPage`/`ensureFolderChain`
 * regardless of how many folder levels it walks, since every step in
 * that chain is a microtask (our fakes above resolve synchronously,
 * wrapped in `Promise.resolve()`) and a `setTimeout` callback is only
 * ever run after all currently-pending microtasks have drained.
 */
async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('createWikiLinkResolver', () => {
  it('resolves a literal vault-relative path (no extension) to the target page', () => {
    const page = makePage({ id: 'p1', path: '/vault/Projects/Page.md', name: 'Page' });
    const vault = makeVault([page]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    const resolution = resolve('Projects/Page', null);

    expect(resolution.status).toBe('resolved');
    expect(resolution.displayLabel).toBe('Page');
  });

  it('display label precedence: local alias > filename, regardless of frontmatter aliases', () => {
    const page = makePage({
      id: 'p1',
      path: '/vault/Page.md',
      name: 'Page',
      analysis: { headings: [], aliases: [{ value: 'Primary Alias' }, { value: 'Other Alias' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });
    const vault = makeVault([page]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    expect(resolve('Page', 'Local Alias').displayLabel).toBe('Local Alias');
    expect(resolve('Page', null).displayLabel).toBe('Page');
    expect(resolve('Page', 'Other Alias').displayLabel).toBe('Other Alias');
    expect(resolve('Primary Alias', null)).toMatchObject({ status: 'resolved', pageId: 'p1', displayLabel: 'Page' });
  });

  it('falls back to alias-based resolution only after a literal path match fails', () => {
    const page = makePage({
      id: 'p1',
      path: '/vault/Real/Path.md',
      name: 'Path',
      analysis: { headings: [], aliases: [{ value: 'Alpha' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });
    const vault = makeVault([page]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    const resolution = resolve('Alpha', null);

    expect(resolution.status).toBe('resolved');
    expect(resolution.displayLabel).toBe('Path');
  });

  it('returns ambiguous, never a silent pick, when multiple pages share an alias', () => {
    const pageA = makePage({
      id: 'p1',
      path: '/vault/A.md',
      name: 'A',
      analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });
    const pageB = makePage({
      id: 'p2',
      path: '/vault/B.md',
      name: 'B',
      analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });
    const vault = makeVault([pageA, pageB]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    expect(resolve('Dup', null).status).toBe('ambiguous');
  });

  it('returns unresolved when nothing matches by path or alias', () => {
    const vault = makeVault([]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    const resolution = resolve('Missing/Page', null);

    expect(resolution.status).toBe('unresolved');
    // Never the directory-qualified path — bare filename only.
    expect(resolution.displayLabel).toBe('Page');
  });

  // Display label must always be "alias if present, else the bare target
  // filename" — never the directory-qualified path — regardless of
  // resolution status. Six cases: {resolved, unresolved, ambiguous} x
  // {no alias, local alias}.
  describe('display label is alias-or-filename, never the directory-qualified path, for every resolution status', () => {
    it('resolved, no alias -> filename only, directory stripped', () => {
      const page = makePage({ id: 'p1', path: '/vault/Projects/Project A.md', name: 'Project A' });
      const vault = makeVault([page]);
      const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

      expect(resolve('Projects/Project A', null).displayLabel).toBe('Project A');
    });

    it('unresolved, no alias -> filename only, directory stripped', () => {
      const vault = makeVault([]);
      const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

      expect(resolve('Projects/Project A', null).displayLabel).toBe('Project A');
    });

    it('ambiguous, no alias -> filename only, directory stripped', () => {
      const pageA = makePage({
        id: 'p1',
        path: '/vault/A.md',
        name: 'A',
        analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
      });
      const pageB = makePage({
        id: 'p2',
        path: '/vault/B.md',
        name: 'B',
        analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
      });
      const vault = makeVault([pageA, pageB]);
      const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

      const resolution = resolve('Dup', null);
      expect(resolution.status).toBe('ambiguous');
      // "Dup" itself has no directory component, so also cover a
      // directory-qualified ambiguous reference explicitly.
      expect(resolve('Projects/Dup', null).displayLabel).toBe('Dup');
    });

    it('resolved, with local alias -> alias, not the filename', () => {
      const page = makePage({ id: 'p1', path: '/vault/Projects/Project A.md', name: 'Project A' });
      const vault = makeVault([page]);
      const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

      expect(resolve('Projects/Project A', 'Display name').displayLabel).toBe('Display name');
    });

    it('unresolved, with local alias -> alias, not the path', () => {
      const vault = makeVault([]);
      const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

      expect(resolve('Projects/Project A', 'Display name').displayLabel).toBe('Display name');
    });

    it('ambiguous, with local alias -> alias, not the path', () => {
      const pageA = makePage({
        id: 'p1',
        path: '/vault/A.md',
        name: 'A',
        analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
      });
      const pageB = makePage({
        id: 'p2',
        path: '/vault/B.md',
        name: 'B',
        analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
      });
      const vault = makeVault([pageA, pageB]);
      const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

      expect(resolve('Dup', 'Display name').displayLabel).toBe('Display name');
    });
  });

  // Requirement 1: resolved WikiLink -> existing page opens. Resolved
  // behavior is unchanged by the unresolved-activation work below.
  it('activate() opens the resolved page through PageOperations.open, and never creates', () => {
    const page = makePage({ id: 'p1', path: '/vault/Page.md', name: 'Page' });
    const vault = makeVault([page]);
    const open = vi.fn();
    const create = vi.fn();
    const resolve = createWikiLinkResolver(
      vault,
      fakePageOperations(vault, { open, create }),
      fakeFolderOperations(vault)
    );

    resolve('Page', null).activate();

    expect(open).toHaveBeenCalledWith('p1');
    expect(create).not.toHaveBeenCalled();
  });

  // Requirement 3: ambiguous WikiLink -> no silent create or open.
  it('activate() on an ambiguous WikiLink never creates or opens anything', () => {
    const pageA = makePage({
      id: 'p1',
      path: '/vault/A.md',
      name: 'A',
      analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });
    const pageB = makePage({
      id: 'p2',
      path: '/vault/B.md',
      name: 'B',
      analysis: { headings: [], aliases: [{ value: 'Dup' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });
    const vault = makeVault([pageA, pageB]);
    const open = vi.fn();
    const create = vi.fn();
    const resolve = createWikiLinkResolver(
      vault,
      fakePageOperations(vault, { open, create }),
      fakeFolderOperations(vault)
    );

    resolve('Dup', null).activate();

    expect(open).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  // Requirement 2: unresolved WikiLink -> the missing folder hierarchy
  // (if any) is created first, then the note is created at the exact
  // referenced path, then it opens — via the existing
  // PageOperations.create()/FolderOperations.create() flows only.
  describe('activate() on an unresolved WikiLink — full-path create-then-open', () => {
    // 1. Root-level unresolved note.
    it('creates a note in Inbox when the referenced path has no directory component', async () => {
      const vault = makeVault([]);
      const createPage = vi.fn();
      const createFolder = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { create: createPage }),
        fakeFolderOperations(vault, { create: createFolder })
      );

      resolve('Does Not Exist', null).activate();
      await flushAsync();

      expect(createFolder).toHaveBeenCalledExactlyOnceWith('Inbox', null);
      expect(createPage).toHaveBeenCalledWith({ folderId: 'folder:/vault/Inbox', title: 'Does Not Exist', activate: true });
      expect(vault.getPageByPath('/vault/Inbox/Does Not Exist.md')).toBeDefined();
    });

    // 2. Existing parent folder + missing note.
    it('creates the note directly inside an already-existing parent folder, creating no folder', async () => {
      const projects = makeFolder({ id: 'folder-projects', path: '/vault/Projects' });
      const vault = makeVault([], [projects]);
      const createPage = vi.fn();
      const createFolder = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { create: createPage }),
        fakeFolderOperations(vault, { create: createFolder })
      );

      resolve('Projects/New Page', null).activate();
      await flushAsync();

      expect(createFolder).not.toHaveBeenCalled();
      expect(createPage).toHaveBeenCalledWith({ folderId: 'folder-projects', title: 'New Page', activate: true });
    });

    // 3. Missing one intermediate folder.
    it('creates a single missing intermediate folder, then the note inside it', async () => {
      const vault = makeVault([]);
      const createPage = vi.fn();
      const createFolder = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { create: createPage }),
        fakeFolderOperations(vault, { create: createFolder })
      );

      resolve('Projects/New Page', null).activate();
      await flushAsync();

      expect(createFolder).toHaveBeenCalledTimes(1);
      expect(createFolder).toHaveBeenCalledWith('Projects', null);

      const createdFolder = vault.getFolderByPath('/vault/Projects');
      expect(createdFolder).toBeDefined();
      expect(createPage).toHaveBeenCalledWith({ folderId: createdFolder?.id, title: 'New Page', activate: true });
      expect(vault.getPageByPath('/vault/Projects/New Page.md')).toBeDefined();
    });

    // 4. Missing multiple intermediate folders.
    it('creates every missing intermediate folder in order, then the note inside the innermost one', async () => {
      const vault = makeVault([]);
      const createPage = vi.fn();
      const createFolder = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { create: createPage }),
        fakeFolderOperations(vault, { create: createFolder })
      );

      resolve('Projects/Project B/Note', null).activate();
      await flushAsync();

      expect(createFolder).toHaveBeenCalledTimes(2);
      expect(createFolder).toHaveBeenNthCalledWith(1, 'Projects', null);

      const projectsFolder = vault.getFolderByPath('/vault/Projects');
      expect(projectsFolder).toBeDefined();
      expect(createFolder).toHaveBeenNthCalledWith(2, 'Project B', projectsFolder?.id);

      const projectBFolder = vault.getFolderByPath('/vault/Projects/Project B');
      expect(projectBFolder).toBeDefined();
      expect(createPage).toHaveBeenCalledWith({ folderId: projectBFolder?.id, title: 'Note', activate: true });
      expect(vault.getPageByPath('/vault/Projects/Project B/Note.md')).toBeDefined();
    });

    // 5. Fully existing path -> resolved branch, no create.
    it('never enters the create flow when the referenced path already exists — resolved handles it instead', () => {
      const projects = makeFolder({ id: 'folder-projects', path: '/vault/Projects' });
      const page = makePage({ id: 'p1', path: '/vault/Projects/Existing.md', name: 'Existing' });
      const vault = makeVault([page], [projects]);
      const open = vi.fn();
      const createPage = vi.fn();
      const createFolder = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { open, create: createPage }),
        fakeFolderOperations(vault, { create: createFolder })
      );

      const resolution = resolve('Projects/Existing', null);
      expect(resolution.status).toBe('resolved');

      resolution.activate();

      expect(open).toHaveBeenCalledWith('p1');
      expect(createPage).not.toHaveBeenCalled();
      expect(createFolder).not.toHaveBeenCalled();
    });

    // A wiki link never creates anything inside the Daily Notes folder: that tree holds only the
    // Daily Notes the calendar makes.
    describe('inside the Daily Notes folder', () => {
      it.each([
        'Daily Notes/Foo',
        'Daily Notes/2026/October/Foo',
        'Daily Notes/2099/March/Foo', // would also have created a year and a month folder
        'daily notes/2026/October/Foo',
      ])('activating an unresolved link to "%s" creates no note and no folder', async (path) => {
        const vault = makeVault([]);
        const createPage = vi.fn();
        const createFolder = vi.fn();
        const resolve = createWikiLinkResolver(
          vault,
          fakePageOperations(vault, { create: createPage }),
          fakeFolderOperations(vault, { create: createFolder })
        );

        const resolution = resolve(path, null);
        expect(resolution.status).toBe('unresolved');
        resolution.activate();
        await flushAsync();

        expect(createPage).not.toHaveBeenCalled();
        expect(createFolder).not.toHaveBeenCalled();
      });

      it('still opens a note that already exists there', () => {
        const month = makeFolder({ id: 'oct', path: '/vault/Daily Notes/2026/October' });
        const page = makePage({ id: 'd1', path: '/vault/Daily Notes/2026/October/2026-10-03.md', name: '2026-10-03' });
        const vault = makeVault([page], [month]);
        const open = vi.fn();
        const resolve = createWikiLinkResolver(vault, fakePageOperations(vault, { open }), fakeFolderOperations(vault));

        const resolution = resolve('Daily Notes/2026/October/2026-10-03', null);
        expect(resolution.status).toBe('resolved');
        resolution.activate();

        expect(open).toHaveBeenCalledWith('d1');
      });

      it('does not affect a folder that merely looks similar, or one of that name elsewhere', async () => {
        for (const path of ['Daily Notes Archive/Foo', 'Projects/Daily Notes/Foo']) {
          const vault = makeVault([]);
          const createPage = vi.fn();
          const resolve = createWikiLinkResolver(
            vault,
            fakePageOperations(vault, { create: createPage }),
            fakeFolderOperations(vault)
          );

          resolve(path, null).activate();
          await flushAsync();

          expect(createPage).toHaveBeenCalledTimes(1);
        }
      });
    });

    // 6. Repeated activation after creation does not create another note
    // (or folder) — the second activation finds the now-existing page in
    // Vault and opens it instead.
    it('does not create a duplicate note or folder on a repeated activation of the same reference', async () => {
      const vault = makeVault([]);
      const open = vi.fn();
      const createPage = vi.fn();
      const createFolder = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { open, create: createPage }),
        fakeFolderOperations(vault, { create: createFolder })
      );

      const resolution = resolve('Projects/New Page', null);

      resolution.activate();
      await flushAsync();

      expect(createPage).toHaveBeenCalledTimes(1);
      expect(createFolder).toHaveBeenCalledTimes(1);

      resolution.activate();
      await flushAsync();

      expect(createPage).toHaveBeenCalledTimes(1);
      expect(createFolder).toHaveBeenCalledTimes(1);

      const created = vault.getPageByPath('/vault/Projects/New Page.md');
      expect(created).toBeDefined();
      expect(open).toHaveBeenCalledWith(created?.id);
    });

    it('does not use the local alias as the created note title', async () => {
      const vault = makeVault([]);
      const createPage = vi.fn();
      const resolve = createWikiLinkResolver(
        vault,
        fakePageOperations(vault, { create: createPage }),
        fakeFolderOperations(vault)
      );

      resolve('Does Not Exist', 'A Friendly Alias').activate();
      await flushAsync();

      expect(createPage).toHaveBeenCalledWith({ folderId: 'folder:/vault/Inbox', title: 'Does Not Exist', activate: true });
    });
  });
});

describe('wiki-links and archived notes', () => {
  const aliased = (overrides: Partial<Page> & Pick<Page, 'id' | 'path' | 'name'>, alias: string): Page =>
    makePage({
      analysis: { headings: [], aliases: [{ value: alias }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
      ...overrides,
    });
  const archivedMeta = { ...defaultPageMetadata, status: 'archived' as const };

  it('a link to an archived note still resolves, and activating it opens that note', () => {
    const open = vi.fn();
    const old = aliased({ id: 'old', path: '/vault/Archive/Old.md', name: 'Old', metadata: archivedMeta }, 'Old plan');
    const vault = makeVault([old]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault, { open }), fakeFolderOperations(vault));

    // Literal path to the archived file, and its alias (when nothing active claims it).
    for (const target of ['Archive/Old', 'Old plan']) {
      const resolution = resolve(target, null);

      expect(resolution.status, target).toBe('resolved');
      resolution.activate();
      expect(open).toHaveBeenLastCalledWith('old');
    }
  });

  it('an archived note never makes an alias ambiguous: the active note wins', () => {
    const live = aliased({ id: 'live', path: '/vault/Live.md', name: 'Live' }, 'Plan');
    const old = aliased({ id: 'old', path: '/vault/Archive/Old.md', name: 'Old', metadata: archivedMeta }, 'Plan');
    const vault = makeVault([live, old]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    const resolution = resolve('Plan', null);

    expect(resolution.status).toBe('resolved');
    expect((resolution as { pageId: string }).pageId).toBe('live');
  });

  it('a note inside an archived folder counts as archived for alias matching, but still resolves when alone', () => {
    const archivedFolder = makeFolder({ id: 'f', path: '/vault/Archive/Old', metadata: { ...defaultFolderMetadata, status: 'archived' } });
    const inside = aliased({ id: 'inside', path: '/vault/Archive/Old/N.md', name: 'N', parentId: 'f' }, 'Shared');
    const live = aliased({ id: 'live', path: '/vault/Live.md', name: 'Live' }, 'Shared');
    const vault = makeVault([inside, live], [archivedFolder]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));

    expect((resolve('Shared', null) as { pageId: string }).pageId).toBe('live');
  });
});

describe('wiki-links in a read-only host (createMissing: false) — an archived note', () => {
  const readOnlyOptions = { createMissing: false } as const;

  it('an unresolved link creates nothing: no page, no folder', async () => {
    const create = vi.fn();
    const createFolder = vi.fn();
    const vault = makeVault([]);
    const resolve = createWikiLinkResolver(
      vault,
      fakePageOperations(vault, { create }),
      fakeFolderOperations(vault, { create: createFolder }),
      undefined,
      readOnlyOptions
    );

    const resolution = resolve('Brand new/Page', null);
    resolution.activate();
    await flushAsync();

    expect(resolution.status).toBe('unresolved');
    expect(create).not.toHaveBeenCalled();
    expect(createFolder).not.toHaveBeenCalled();
    expect(vault.getPageByPath('/vault/Brand new/Page.md')).toBeUndefined();
  });

  it('an existing target still opens', () => {
    const open = vi.fn();
    const page = makePage({ id: 'p1', path: '/vault/Real.md', name: 'Real' });
    const vault = makeVault([page]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault, { open }), fakeFolderOperations(vault), undefined, readOnlyOptions);

    const resolution = resolve('Real', null);
    resolution.activate();

    expect(resolution.status).toBe('resolved');
    expect(open).toHaveBeenCalledWith('p1');
  });

  it('the default host still creates the missing page', async () => {
    const create = vi.fn();
    const vault = makeVault([]);
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault, { create }), fakeFolderOperations(vault));

    resolve('Fresh', null).activate();
    await flushAsync();

    expect(create).toHaveBeenCalled();
  });
});

describe('wiki-links with a heading or block reference (Note#Heading, Note#^block-id)', () => {
  const markdown = '# Decisions\n\nWe decided.\n^decision-1\n\n## Action Items\n\nDo things.\n';
  const alpha = () =>
    makePage({
      id: 'p1',
      path: '/vault/Projects/Alpha.md',
      name: 'Alpha',
      source: { markdown },
      analysis: { headings: [], aliases: [{ value: 'Al' }], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    });

  function setup(effective?: (id: string) => { markdown: string } | undefined) {
    const vault = makeVault([alpha()]);
    const open = vi.fn();
    const create = vi.fn();
    const resolve = createWikiLinkResolver(
      vault,
      fakePageOperations(vault, { open, create }),
      fakeFolderOperations(vault),
      effective ? ({ getPage: effective } as never) : undefined
    );
    return { vault, resolve, open, create };
  }

  it('Note (no fragment) resolves to the page, labelled by its filename', () => {
    const { resolve } = setup();

    expect(resolve('Projects/Alpha', null)).toMatchObject({ status: 'resolved', pageId: 'p1', displayLabel: 'Alpha' });
  });

  it.each([
    // Explicit display text wins; otherwise use the filename with the heading / block appended.
    ['Projects/Alpha#Decisions', null, 'Alpha › Decisions'],
    ['Projects/Alpha#Action Items', 'View actions', 'View actions'],
    ['Projects/Alpha#^decision-1', null, 'Alpha › ^decision-1'],
    ['Projects/Alpha#  Decisions ', null, 'Alpha › Decisions'],
  ])('%s resolves to the page by its note part, with the right label', (path, alias, label) => {
    const { resolve } = setup();

    expect(resolve(path, alias)).toMatchObject({ status: 'resolved', pageId: 'p1', displayLabel: label });
  });

  it('resolves through a frontmatter alias, then checks the heading in that page', () => {
    const { resolve } = setup();

    expect(resolve('Al#Decisions', null)).toMatchObject({ status: 'resolved', pageId: 'p1' });
    expect(resolve('Al#Nope', null)).toMatchObject({ status: 'unresolved' });
  });

  it.each(['Projects/Alpha#Nope', 'Projects/Alpha#^nope', 'Projects/Alpha#decisions'])(
    '%s: the note exists but the heading/block does not -> unresolved, and activating opens the note, never creates one',
    (path) => {
      const { resolve, open, create } = setup();

      const resolution = resolve(path, null);
      resolution.activate();

      expect(resolution.status).toBe('unresolved');
      expect(open).toHaveBeenCalledWith('p1');
      expect(create).not.toHaveBeenCalled();
    }
  );

  it('a heading is matched against the effective (unsaved) markdown, not the saved copy', () => {
    const { resolve } = setup(() => ({ markdown: '# Brand New\n' }));

    expect(resolve('Projects/Alpha#Brand New', null).status).toBe('resolved');
    expect(resolve('Projects/Alpha#Decisions', null).status).toBe('unresolved');
  });

  it('activating a resolved heading link opens the note', () => {
    const { resolve, open } = setup();

    resolve('Projects/Alpha#Decisions', null).activate();

    expect(open).toHaveBeenCalledWith('p1');
  });

  it('a missing note with a heading creates the NOTE (Missing), never a page named after the whole Missing#Heading text', async () => {
    const { vault, resolve, create } = setup();

    const resolution = resolve('Missing#Heading', null);
    resolution.activate();
    await new Promise((r) => setTimeout(r, 0));

    expect(resolution).toMatchObject({ status: 'unresolved', displayLabel: 'Missing' });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Missing' }));
    expect(vault.getPageByPath('/vault/Missing#Heading.md')).toBeUndefined();
  });
});

describe('activating a wiki link with a heading (openPage)', () => {
  const markdown = '# Decisions\n\n^decision-1\n\n## Action Items\n';

  function setup() {
    const page = makePage({ id: 'p1', path: '/vault/Projects/Alpha.md', name: 'Alpha', source: { markdown } });
    const vault = makeVault([page]);
    const open = vi.fn();
    const openPage = vi.fn();
    const resolve = createWikiLinkResolver(
      vault,
      fakePageOperations(vault, { open }),
      fakeFolderOperations(vault),
      undefined,
      { openPage }
    );
    return { resolve, open, openPage };
  }

  it('a plain link keeps its behavior: the note opens with no heading', () => {
    const { resolve, openPage } = setup();

    resolve('Projects/Alpha', null).activate();

    expect(openPage).toHaveBeenCalledWith('p1', null);
  });

  it.each([
    ['Projects/Alpha#Decisions', null, 'Decisions'],
    ['Projects/Alpha#Action Items', 'View actions', 'Action Items'],
    ['Projects/Alpha# Decisions ', null, 'Decisions'],
  ])('%s opens the right note at its heading (alias %j does not affect the target)', (path, alias, heading) => {
    const { resolve, openPage } = setup();

    resolve(path, alias).activate();

    expect(openPage).toHaveBeenCalledWith('p1', heading);
  });

  it('a block reference opens the note, no heading', () => {
    const { resolve, openPage } = setup();

    resolve('Projects/Alpha#^decision-1', null).activate();

    expect(openPage).toHaveBeenCalledWith('p1', null);
  });

  it('a missing heading opens the note through plain open — no reveal path, no error', () => {
    const { resolve, open, openPage } = setup();

    resolve('Projects/Alpha#Nope', null).activate();

    expect(open).toHaveBeenCalledWith('p1');
    expect(openPage).not.toHaveBeenCalled();
  });

  it('without an openPage callback a heading link falls back to a plain open', () => {
    const page = makePage({ id: 'p1', path: '/vault/Alpha.md', name: 'Alpha', source: { markdown } });
    const vault = makeVault([page]);
    const open = vi.fn();
    const resolve = createWikiLinkResolver(vault, fakePageOperations(vault, { open }), fakeFolderOperations(vault));

    resolve('Alpha#Decisions', null).activate();

    expect(open).toHaveBeenCalledWith('p1');
  });
});

describe('createWikiLinkResolver — Daily Note display label follows the Date format', () => {
  const dailyPath = '/vault/Daily Notes/2026/September/2026-09-30.md';
  const target = 'Daily Notes/2026/September/2026-09-30';

  function resolverFor(pages: Page[]) {
    const vault = makeVault(pages);
    return createWikiLinkResolver(vault, fakePageOperations(vault), fakeFolderOperations(vault));
  }

  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows the configured format, never the raw ISO name', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 4, 12));
    const resolve = resolverFor([makePage({ id: 'd1', path: dailyPath, name: '2026-09-30', type: 'daily-note' })]);

    writeDateFormatChoice('dmy');
    expect(resolve(target, null).displayLabel).toBe(formatDateDisplay('2026-09-30', 'heading', new Date(2026, 9, 4, 12), { format: 'dmy' }));
    expect(resolve(target, null).displayLabel).not.toContain('2026-09-30');

    writeDateFormatChoice('ymd');
    expect(resolve(target, null).displayLabel).toBe(formatDateDisplay('2026-09-30', 'heading', new Date(2026, 9, 4, 12), { format: 'ymd' }));
  });

  it('changing the format changes only the label, not the target', () => {
    const resolve = resolverFor([makePage({ id: 'd1', path: dailyPath, name: '2026-09-30', type: 'daily-note' })]);
    writeDateFormatChoice('dmy');
    const dmy = resolve(target, null);
    writeDateFormatChoice('mdy');
    const mdy = resolve(target, null);

    expect(dmy.displayLabel).not.toBe(mdy.displayLabel);
    expect(dmy.status === 'resolved' && mdy.status === 'resolved' && dmy.pageId === mdy.pageId).toBe(true);
  });

  it('keeps a local alias over the formatted date', () => {
    const resolve = resolverFor([makePage({ id: 'd1', path: dailyPath, name: '2026-09-30', type: 'daily-note' })]);
    writeDateFormatChoice('dmy');
    expect(resolve(target, 'standup').displayLabel).toBe('standup');
  });

  it('leaves an ordinary note whose name looks like a date untouched', () => {
    const resolve = resolverFor([makePage({ id: 'n1', path: '/vault/2026-09-30.md', name: '2026-09-30' })]);
    writeDateFormatChoice('dmy');
    expect(resolve('2026-09-30', null).displayLabel).toBe('2026-09-30');
  });
});


describe('current reference presentation (ADR-081)', () => {
  it('shares the current committed title across links, embeds and both target popups without changing saved link identity', () => {
    const page = makePage({ id: 'p1', path: '/vault/Projects/Alpha.md', name: 'Alpha', source: { markdown: '# Detail\ntext' } });
    const vault = makeVault([page]);
    const { effective, titles } = referenceTestState(vault);
    const pageOperations = fakePageOperations(vault);
    const folderOperations = fakeFolderOperations(vault);
    const resolve = createWikiLinkResolver(vault, pageOperations, folderOperations, effective);
    const embed = createPageEmbedResolver(vault, effective);
    const suggest = createWikiLinkSuggester(vault, pageOperations, folderOperations, undefined, undefined, undefined, undefined, undefined, effective);
    const membership = { getAllVisibleResources: () => [] } as unknown as MembershipSelector;
    const suggestEmbed = createEmbedSuggester(vault, membership, undefined, undefined, effective);

    titles.set(page.id, 'New title');
    expect(resolve('Projects/Alpha', null)).toMatchObject({ status: 'resolved', pageId: page.id, displayLabel: 'New title' });
    expect(resolve('Projects/Alpha#Detail', null)).toMatchObject({ status: 'resolved', displayLabel: 'New title › Detail' });
    expect(resolve('Projects/Alpha', 'Local label').displayLabel).toBe('Local label');
    expect(embed('Projects/Alpha')).toMatchObject({ status: 'resolved', pageId: page.id, title: 'New title' });
    expect(embed('Projects/Alpha#Detail')).toMatchObject({ status: 'resolved', title: 'New title › Detail' });
    expect(suggest('Alpha')).toEqual([expect.objectContaining({ kind: 'page', path: 'Projects/Alpha', title: 'New title' })]);
    expect(suggestEmbed('Alpha')).toEqual([expect.objectContaining({ kind: 'page', path: 'Projects/Alpha', title: 'New title' })]);
    expect(resolve('Projects/New title', null).status).toBe('unresolved');
    expect(vault.getPage(page.id)).toBe(page);
    titles.delete(page.id);
    expect(resolve('Projects/Alpha', null).displayLabel).toBe('Alpha');
    expect(suggest('Alpha')[0]).toMatchObject({ title: 'Alpha', path: 'Projects/Alpha' });
    expect(suggestEmbed('Alpha')[0]).toMatchObject({ title: 'Alpha', path: 'Projects/Alpha' });
  });
});


it('shared creation makes the full folder chain once without navigation for note embeds', async () => {
  const vault = makeVault([]);
  const open = vi.fn(), createPage = vi.fn(), createFolder = vi.fn();
  const pages = fakePageOperations(vault, { open, create: createPage });
  const folders = fakeFolderOperations(vault, { create: createFolder });
  await Promise.all([
    createReferencedPage(vault, folders, pages, 'New/Child/Plan', false),
    createReferencedPage(vault, folders, pages, 'New/Child/Plan', false),
  ]);
  expect(vault.getPageByPath('/vault/New/Child/Plan.md')).toBeDefined();
  expect(createFolder).toHaveBeenCalledTimes(2);
  expect(createPage).toHaveBeenCalledTimes(1);
  expect(createPage).toHaveBeenCalledWith(expect.objectContaining({ title: 'Plan', activate: false }));
  expect(open).not.toHaveBeenCalled();
});
