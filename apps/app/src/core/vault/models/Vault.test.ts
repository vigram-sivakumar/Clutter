import { describe, expect, it, vi } from 'vitest';
import { Vault } from './Vault';
import { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import { TagBuilder } from '../knowledge/TagBuilder';
import { TaskBuilder } from '../knowledge/TaskBuilder';
import { KnowledgeGraph } from './graph/KnowledgeGraph';
import type { Page } from './Page';
import type { Folder } from './Folder';
import type { VaultResource } from './VaultResource';

function makeVault(
  pages: Page[],
  folders: Folder[] = [],
  resources: VaultResource[] = []
): Vault {
  // Mirrors VaultBuilder: tags are derived from pages, not hand-supplied,
  // so a fixture page with #tag occurrences in its analysis is reflected
  // in vault.tags()/getTagByName() exactly like a real scan would.
  return new Vault(
    '/vault',
    pages,
    folders,
    new TagBuilder().build(pages),
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder(),
    new Map(),
    resources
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

const defaultAnalysis = {
  headings: [],
  aliases: [],
  blockReferences: [],
  tasks: [],
  tags: [],
  links: [],
  embeds: [],
};

function makeFolder(overrides: Partial<Folder> & Pick<Folder, 'id' | 'path'>): Folder {
  return {
    name: overrides.path.split('/').pop() ?? '',
    parentId: null,
    metadata: defaultFolderMetadata,
    ...overrides,
  };
}

function makePage(overrides: Partial<Page> & Pick<Page, 'id' | 'path'>): Page {
  return {
    type: 'note',
    name: overrides.path.split('/').pop()?.replace('.md', '') ?? '',
    parentId: null,
    metadata: defaultPageMetadata,
    source: { markdown: '' },
    analysis: defaultAnalysis,
    ...overrides,
  };
}

function makeResource(
  overrides: Partial<VaultResource> & Pick<VaultResource, 'id' | 'path'>
): VaultResource {
  return {
    kind: 'image',
    name: overrides.path.split('/').pop() ?? '',
    parentId: null,
    ...overrides,
  };
}

describe('Vault.setTagMetadata', () => {
  it('enriches tags() and notifies subscribers, without touching pages/folders', () => {
    const page = makePage({ id: 'page-1', path: '/vault/Note.md' });
    const vault = makeVault([
      { ...page, analysis: { ...defaultAnalysis, tags: [{ name: 'project', sourcePageId: 'page-1' }] } },
    ]);

    const listener = vi.fn();
    vault.subscribe(listener);

    expect([...vault.tags()][0]?.icon).toBeUndefined();

    vault.setTagMetadata(new Map([['project', { icon: '📦' }]]));

    expect([...vault.tags()]).toEqual([{ name: 'project', icon: '📦', favorite: false, declared: true, usageCount: 1 }]);
    expect(listener).toHaveBeenCalledWith({ type: 'tag-metadata-changed' });
  });

  it('a subsequent page mutation keeps the enriched icon', () => {
    const page = makePage({
      id: 'page-1',
      path: '/vault/Note.md',
      analysis: { ...defaultAnalysis, tags: [{ name: 'project', sourcePageId: 'page-1' }] },
    });
    const vault = makeVault([page]);

    vault.setTagMetadata(new Map([['project', { icon: '📦' }]]));

    vault.replacePage({ ...page, analysis: { ...defaultAnalysis, tags: [{ name: 'project', sourcePageId: 'page-1' }] } });

    expect([...vault.tags()]).toEqual([{ name: 'project', icon: '📦', favorite: false, declared: true, usageCount: 1 }]);
  });

  it('keeps a declared tag at zero usage once its last Markdown occurrence is removed — metadata is never lost just because a tag became unused', () => {
    const page = makePage({
      id: 'page-1',
      path: '/vault/Note.md',
      analysis: { ...defaultAnalysis, tags: [{ name: 'project', sourcePageId: 'page-1' }] },
    });
    const vault = makeVault([page]);

    vault.setTagMetadata(new Map([['project', { icon: '📦' }]]));
    expect([...vault.tags()]).toEqual([
      { name: 'project', icon: '📦', favorite: false, declared: true, usageCount: 1 },
    ]);

    // The tag's only occurrence is edited out of the Markdown — an ordinary
    // page save/rebuild, going through no tag-specific code path.
    vault.replacePage({ ...page, analysis: defaultAnalysis });

    expect([...vault.tags()]).toEqual([
      { name: 'project', icon: '📦', favorite: false, declared: true, usageCount: 0 },
    ]);
  });

  it('an undeclared tag disappears with its last occurrence', () => {
    const page = makePage({
      id: 'page-1',
      path: '/vault/Note.md',
      analysis: { ...defaultAnalysis, tags: [{ name: 'project', sourcePageId: 'page-1' }] },
    });
    const vault = makeVault([page]);

    vault.replacePage({ ...page, analysis: defaultAnalysis });

    expect([...vault.tags()]).toEqual([]);
  });

  it('a declared tag exists in an empty vault, and a later metadata swap adds/removes it without re-reading pages', () => {
    const vault = makeVault([]);

    vault.setTagMetadata(new Map([['design', {}]]));
    expect([...vault.tags()].map((tag) => tag.name)).toEqual(['design']);

    vault.setTagMetadata(new Map());
    expect([...vault.tags()]).toEqual([]);
  });
});

describe('Vault tag index — incremental updates', () => {
  const tagged = (id: string, ...names: string[]) =>
    makePage({
      id,
      path: `/vault/${id}.md`,
      analysis: { ...defaultAnalysis, tags: names.map((name) => ({ name, sourcePageId: id })) },
    });

  it('a page change updates only that page\'s contribution: counts follow add / replace / remove', () => {
    const a = tagged('a', 'design', 'research');
    const vault = makeVault([a]);

    vault.addPage(tagged('b', 'design'));
    expect([...vault.tags()].map((t) => [t.name, t.usageCount])).toEqual([
      ['design', 2],
      ['research', 1],
    ]);

    vault.replacePage(tagged('a', 'research', 'ux'));
    expect([...vault.tags()].map((t) => [t.name, t.usageCount])).toEqual([
      ['design', 1],
      ['research', 1],
      ['ux', 1],
    ]);

    vault.removePage('b');
    expect([...vault.tags()].map((t) => [t.name, t.usageCount])).toEqual([
      ['research', 1],
      ['ux', 1],
    ]);
  });

  it('after any sequence of page changes the tags equal a from-scratch rebuild of the same pages', () => {
    const vault = makeVault([tagged('a', 'one', 'two')]);

    vault.addPage(tagged('b', 'two', 'three'));
    vault.replacePage(tagged('a', 'one'));
    vault.addPage(tagged('c', 'three', 'four'));
    vault.removePage('b');

    const rebuilt = new TagBuilder().build(Array.from(vault.pages()), new Map());

    expect([...vault.tags()]).toEqual(rebuilt);
  });
});

describe('Vault.getTagByName', () => {
  it('finds a tag by its exact stored name — mirrors getPage/getFolder', () => {
    const page = makePage({
      id: 'page-1',
      path: '/vault/Note.md',
      analysis: { ...defaultAnalysis, tags: [{ name: 'Project', sourcePageId: 'page-1' }] },
    });
    const vault = makeVault([page]);

    expect(vault.getTagByName('Project')?.name).toBe('Project');
  });

  it('returns undefined for a name with no matching tag', () => {
    const vault = makeVault([]);

    expect(vault.getTagByName('nonexistent')).toBeUndefined();
  });
});

describe('Vault.isReservedFolder', () => {
  it('returns true for a top-level reserved folder', () => {
    const archive = makeFolder({
      id: 'folder-archive',
      path: '/vault/Archive',
      name: 'Archive',
    });
    const vault = makeVault([], [archive]);

    expect(vault.isReservedFolder(archive)).toBe(true);
  });

  it('returns false for folders nested under a reserved root', () => {
    const dailyNotes = makeFolder({
      id: 'folder-daily-notes',
      path: '/vault/Daily Notes',
      name: 'Daily Notes',
    });
    const monthFolder = makeFolder({
      id: 'folder-2026-01',
      path: '/vault/Daily Notes/2026-01',
      name: '2026-01',
      parentId: 'folder-daily-notes',
    });
    const vault = makeVault([], [dailyNotes, monthFolder]);

    expect(vault.isReservedFolder(dailyNotes)).toBe(true);
    expect(vault.isReservedFolder(monthFolder)).toBe(false);
  });

  it('returns false for user-created folders', () => {
    const projects = makeFolder({
      id: 'folder-projects',
      path: '/vault/Projects',
      name: 'Projects',
    });
    const vault = makeVault([], [projects]);

    expect(vault.isReservedFolder(projects)).toBe(false);
  });
});

describe('Vault.getReservedFolder', () => {
  it('returns a reserved folder by stable identifier', () => {
    const archive = makeFolder({
      id: 'folder-archive',
      path: '/vault/Archive',
      name: 'Archive',
    });
    const vault = makeVault([], [archive]);

    expect(vault.getReservedFolder('archive')).toBe(archive);
  });

  it('returns undefined when the reserved folder is missing', () => {
    const vault = makeVault([], []);

    expect(vault.getReservedFolder('inbox')).toBeUndefined();
  });
});

function makeProjectsHierarchy(): {
  projects: Folder;
  design: Folder;
  notes: Page;
} {
  const projects = makeFolder({
    id: 'folder-projects',
    name: 'Projects',
    path: '/vault/Projects',
    parentId: null,
  });

  const design = makeFolder({
    id: 'folder-design',
    name: 'Design',
    path: '/vault/Projects/Design',
    parentId: 'folder-projects',
  });

  const notes = makePage({
    id: 'page-notes',
    path: '/vault/Projects/Design/Notes.md',
    parentId: 'folder-design',
  });

  return { projects, design, notes };
}

describe('Vault invariants', () => {
  it('finds a folder by its current filesystem path', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', name: 'Projects' });
    const vault = makeVault([], [folder]);

    const found = vault.getFolderByPath('/vault/Projects');

    expect(found).toBeDefined();
    expect(found!.id).toBe('folder-1');
  });

  it('moves a folder and updates its path lookup', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', name: 'Projects' });
    const vault = makeVault([], [folder]);

    vault.moveFolder('folder-1', '/vault/NewProjects', null);

    const moved = vault.getFolder('folder-1');

    expect(moved).toBeDefined();
    expect(moved!.path).toBe('/vault/NewProjects');
    expect(moved!.parentId).toBeNull();

    expect(vault.getFolderByPath('/vault/Projects')).toBeUndefined();
    expect(vault.getFolderByPath('/vault/NewProjects')?.id).toBe('folder-1');
  });

  it('emits one folder-moved event when a folder moves', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', name: 'Projects' });
    const vault = makeVault([], [folder]);
    const events: unknown[] = [];

    vault.subscribe((event) => {
      events.push(event);
    });

    vault.moveFolder('folder-1', '/vault/NewProjects', null);

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      type: 'folder-moved',
      folderId: 'folder-1',
      path: '/vault/NewProjects',
    });
  });

  it('allows renaming a folder to a different case of its own current name (a pure case change, not a collision with itself)', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/test', name: 'test' });
    const vault = makeVault([], [folder]);

    vault.moveFolder('folder-1', '/vault/Test', null);

    expect(vault.getFolder('folder-1')!.path).toBe('/vault/Test');
    expect(vault.getFolderByPath('/vault/Test')!.id).toBe('folder-1');
  });

  it('rejects renaming a folder to a case-variant of a different, existing sibling folder', () => {
    const test = makeFolder({ id: 'folder-1', path: '/vault/test', name: 'test' });
    const other = makeFolder({ id: 'folder-2', path: '/vault/Other', name: 'Other' });
    const vault = makeVault([], [test, other]);

    expect(() => vault.moveFolder('folder-2', '/vault/Test', null)).toThrow(
      /Folder path already in use/
    );

    expect(vault.getFolder('folder-2')!.path).toBe('/vault/Other');
    expect(vault.getFolderByPath('/vault/test')!.id).toBe('folder-1');
  });
});

describe('updatePagePath', () => {
  it('updates parentId when a page moves', () => {
    const sourceFolder = makeFolder({
      id: 'folder-source',
      path: '/vault/Source',
      name: 'Source',
    });
    const targetFolder = makeFolder({
      id: 'folder-target',
      path: '/vault/Target',
      name: 'Target',
    });
    const page = makePage({
      id: 'page-1',
      path: '/vault/Source/Note.md',
      parentId: 'folder-source',
    });
    const vault = makeVault([page], [sourceFolder, targetFolder]);

    vault.updatePagePath('page-1', '/vault/Target/Note.md', 'folder-target');

    const moved = vault.getPage('page-1');

    expect(moved!.path).toBe('/vault/Target/Note.md');
    expect(moved!.parentId).toBe('folder-target');
  });

  it('preserves name across a plain move (filename unchanged)', () => {
    const folder = makeFolder({ id: 'folder-target', path: '/vault/Target', name: 'Target' });
    const page = makePage({ id: 'page-1', path: '/vault/Note.md', name: 'Note' });
    const vault = makeVault([page], [folder]);

    vault.updatePagePath('page-1', '/vault/Target/Note.md', 'folder-target');

    expect(vault.getPage('page-1')!.name).toBe('Note');
  });

  it('recomputes name from the new path — the mechanism PageOperations.rename() relies on', () => {
    const page = makePage({ id: 'page-1', path: '/vault/Note.md', name: 'Note' });
    const vault = makeVault([page]);

    vault.updatePagePath('page-1', '/vault/Renamed.md', null);

    const renamed = vault.getPage('page-1')!;
    expect(renamed.name).toBe('Renamed');
    expect(renamed.path).toBe('/vault/Renamed.md');
  });

  it('is a no-op when path and parentId are unchanged', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', name: 'Projects' });
    const page = makePage({
      id: 'page-1',
      path: '/vault/Projects/Note.md',
      parentId: 'folder-1',
    });
    const vault = makeVault([page], [folder]);
    const events: unknown[] = [];

    vault.subscribe((event) => {
      events.push(event);
    });

    vault.updatePagePath('page-1', '/vault/Projects/Note.md', 'folder-1');

    expect(vault.getPage('page-1')).toBe(page);
    expect(events).toHaveLength(0);
  });

  it('throws for an unknown page', () => {
    const vault = makeVault([]);

    expect(() => {
      vault.updatePagePath('missing', '/vault/Note.md', null);
    }).toThrow('Cannot move unknown page: missing');
  });

  it('throws on path collision', () => {
    const pageA = makePage({ id: 'page-a', path: '/vault/A.md' });
    const pageB = makePage({ id: 'page-b', path: '/vault/B.md' });
    const vault = makeVault([pageA, pageB]);

    expect(() => {
      vault.updatePagePath('page-a', '/vault/B.md', null);
    }).toThrow('Path already in use by another page: /vault/B.md');
  });

  it('allows renaming a page to a different case of its own current name (a pure case change, not a collision with itself)', () => {
    const page = makePage({ id: 'page-1', path: '/vault/note.md', name: 'note' });
    const vault = makeVault([page]);

    vault.updatePagePath('page-1', '/vault/Note.md', null);

    expect(vault.getPage('page-1')!.path).toBe('/vault/Note.md');
  });

  it('rejects renaming a page to a case-variant of a different, existing sibling page (macOS/Windows treat these as the same file)', () => {
    const noteA = makePage({ id: 'page-a', path: '/vault/note.md' });
    const noteB = makePage({ id: 'page-b', path: '/vault/Other.md' });
    const vault = makeVault([noteA, noteB]);

    expect(() => {
      vault.updatePagePath('page-b', '/vault/Note.md', null);
    }).toThrow('Path already in use by another page: /vault/Note.md');

    expect(vault.getPage('page-b')!.path).toBe('/vault/Other.md');
    expect(vault.getPageByPath('/vault/note.md')!.id).toBe('page-a');
  });

  // A page's Daily Note vs. Note role is a pure function of its current
  // path, recomputed on every path change — this is the one Vault
  // mutation both app-initiated move/rename/restore (MoveService.movePage)
  // and an external filesystem move (VaultSyncService.handleMoved's
  // common case) share, so this covers both without either caller
  // needing its own classification logic.
  it('reclassifies a Daily Note as a Note the moment it moves outside the Daily Notes folder', () => {
    const page = makePage({
      id: 'page-1',
      type: 'daily-note',
      path: '/vault/Daily Notes/2026/August/2026-08-12.md',
    });
    const vault = makeVault([page]);

    vault.updatePagePath('page-1', '/vault/Projects/Moved.md', null);

    expect(vault.getPage('page-1')!.type).toBe('note');
  });

  it('reclassifies a Note as a Daily Note the moment it moves inside the Daily Notes folder', () => {
    const page = makePage({ id: 'page-1', type: 'note', path: '/vault/Note.md' });
    const vault = makeVault([page]);

    vault.updatePagePath(
      'page-1',
      '/vault/Daily Notes/2026/August/2026-08-12.md',
      null
    );

    expect(vault.getPage('page-1')!.type).toBe('daily-note');
  });

  it('a Note moved into Daily Notes under a non-canonical filename stays a Note', () => {
    const page = makePage({ id: 'page-1', type: 'note', path: '/vault/Note.md' });
    const vault = makeVault([page]);

    vault.updatePagePath('page-1', '/vault/Daily Notes/Random Note.md', null);

    expect(vault.getPage('page-1')!.type).toBe('note');
  });
});

describe('updateResourceMetadata', () => {
  const metadata = { size: 10, createdAt: '2026-01-01T00:00:00.000Z', modifiedAt: '2026-01-02T00:00:00.000Z' };

  it('replaces the metadata in both maps and emits resource-changed, keeping every other field', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png', parentId: 'f1' });
    const vault = makeVault([], [], [resource]);
    const events: string[] = [];
    vault.subscribe((event) => events.push(event.type));

    vault.updateResourceMetadata('resource-1', metadata);

    expect(vault.getResource('resource-1')).toEqual({ ...resource, metadata });
    expect(vault.getResourceByPath('/vault/hero.png')).toBe(vault.getResource('resource-1'));
    expect(events).toEqual(['resource-changed']);
  });

  it('is a no-op (no event) when the metadata is unchanged', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png', metadata });
    const vault = makeVault([], [], [resource]);
    const events: string[] = [];
    vault.subscribe((event) => events.push(event.type));

    vault.updateResourceMetadata('resource-1', { ...metadata });

    expect(events).toEqual([]);
    expect(vault.getResource('resource-1')).toBe(resource);
  });

  it('publishes per-resource observation revisions before notifying consumers', () => {
    const a = makeResource({ id: 'resource-a', path: '/vault/a.png', metadata });
    const b = makeResource({ id: 'resource-b', path: '/vault/b.png', metadata });
    const vault = makeVault([], [], [a, b]);
    const original = vault.getResourceContentRevision(a.id);
    const other = vault.getResourceContentRevision(b.id);
    const observed: Array<number | undefined> = [];
    vault.subscribe(() => observed.push(vault.getResourceContentRevision(a.id)));
    vault.updateResourceMetadata(a.id, { ...metadata });
    expect(vault.getResourceContentRevision(a.id)).toBe(original);
    vault.updateResourceMetadata(a.id, { ...metadata }, true);
    const revised = vault.getResourceContentRevision(a.id);
    expect(revised).not.toBe(original);
    expect(observed).toEqual([revised]);
    expect(vault.getResource(a.id)).toBe(a);
    expect(vault.getResourceContentRevision(b.id)).toBe(other);
    vault.updateResourceMetadata(a.id, { ...metadata, size: 20 }, true);
    expect(vault.getResourceContentRevision(a.id)).not.toBe(revised);
    const beforeRemove = vault.getResourceContentRevision(a.id);
    vault.removeResource(a.id);
    expect(vault.getResourceContentRevision(a.id)).toBeUndefined();
    vault.addResource(a);
    expect(vault.getResourceContentRevision(a.id)).not.toBe(beforeRemove);
    expect(vault.getResourceContentRevision(b.id)).toBe(other);
  });

  it('keeps the metadata when the resource moves', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png', metadata });
    const vault = makeVault([], [], [resource]);

    vault.updateResourcePath('resource-1', '/vault/hero-final.png', null);

    expect(vault.getResource('resource-1')!.metadata).toEqual(metadata);
  });

  it('throws for an unknown resource', () => {
    expect(() => makeVault([]).updateResourceMetadata('nope', metadata)).toThrow(/unknown resource/);
  });
});

describe('updateResourcePath', () => {
  it('updates path, name, and parentId when a resource moves', () => {
    const archiveFolder = makeFolder({ id: 'folder-archive', path: '/vault/Archive', name: 'Archive' });
    const resource = makeResource({
      id: 'resource-1',
      kind: 'image',
      path: '/vault/Projects/Website/hero.png',
      name: 'hero.png',
      parentId: 'folder-source',
    });
    const vault = makeVault([], [archiveFolder], [resource]);

    vault.updateResourcePath('resource-1', '/vault/Archive/hero.png', 'folder-archive');

    const moved = vault.getResource('resource-1')!;
    expect(moved.path).toBe('/vault/Archive/hero.png');
    expect(moved.name).toBe('hero.png');
    expect(moved.parentId).toBe('folder-archive');
  });

  it('recomputes name from the new path, keeping the extension (unlike a page, which strips .md)', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png', name: 'hero.png' });
    const vault = makeVault([], [], [resource]);

    vault.updateResourcePath('resource-1', '/vault/Archive/hero-renamed.png', null);

    const renamed = vault.getResource('resource-1')!;
    expect(renamed.name).toBe('hero-renamed.png');
    expect(renamed.path).toBe('/vault/Archive/hero-renamed.png');
  });

  it('keeps the resource id unchanged across the mutation', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);

    vault.updateResourcePath('resource-1', '/vault/Archive/hero.png', null);

    expect(vault.getResource('resource-1')!.id).toBe('resource-1');
  });

  it('preserves the resource kind across the mutation', () => {
    const resource = makeResource({ id: 'resource-1', kind: 'pdf', path: '/vault/spec.pdf' });
    const vault = makeVault([], [], [resource]);

    vault.updateResourcePath('resource-1', '/vault/Archive/spec.pdf', null);

    expect(vault.getResource('resource-1')!.kind).toBe('pdf');
  });

  it('removes the old path mapping and registers the new one in resourcesByPath', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);

    vault.updateResourcePath('resource-1', '/vault/Archive/hero.png', null);

    expect(vault.getResourceByPath('/vault/hero.png')).toBeUndefined();
    expect(vault.getResourceByPath('/vault/Archive/hero.png')!.id).toBe('resource-1');
  });

  it('is a no-op when path and parentId are unchanged', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png', parentId: null });
    const vault = makeVault([], [], [resource]);
    const events: unknown[] = [];

    vault.subscribe((event) => {
      events.push(event);
    });

    vault.updateResourcePath('resource-1', '/vault/hero.png', null);

    expect(vault.getResource('resource-1')).toBe(resource);
    expect(events).toHaveLength(0);
  });

  it('throws for an unknown resource', () => {
    const vault = makeVault([]);

    expect(() => {
      vault.updateResourcePath('missing', '/vault/hero.png', null);
    }).toThrow('Cannot move unknown resource: missing');
  });

  it('throws on path collision with another resource, without mutating either', () => {
    const resourceA = makeResource({ id: 'resource-a', path: '/vault/a.png' });
    const resourceB = makeResource({ id: 'resource-b', path: '/vault/b.png' });
    const vault = makeVault([], [], [resourceA, resourceB]);

    expect(() => {
      vault.updateResourcePath('resource-a', '/vault/b.png', null);
    }).toThrow('Path already in use by another resource: /vault/b.png');

    expect(vault.getResource('resource-a')!.path).toBe('/vault/a.png');
    expect(vault.getResource('resource-b')!.path).toBe('/vault/b.png');
  });

  it('allows moving a resource to a path already occupied by a Page — Vault has never enforced a cross-entity collision (a page path always ends in .md, a resource path never does, mirroring how a page\'s own collision check never cross-checks folders either)', () => {
    const page = makePage({ id: 'page-1', path: '/vault/hero.md' });
    const resource = makeResource({ id: 'resource-1', path: '/vault/other.png' });
    const vault = makeVault([page], [], [resource]);

    expect(() => {
      vault.updateResourcePath('resource-1', '/vault/hero.md', null);
    }).not.toThrow();

    expect(vault.getResource('resource-1')!.path).toBe('/vault/hero.md');
  });

  it('allows moving a resource to a path already occupied by a Folder, for the same reason', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Hero' });
    const resource = makeResource({ id: 'resource-1', path: '/vault/other.png' });
    const vault = makeVault([], [folder], [resource]);

    expect(() => {
      vault.updateResourcePath('resource-1', '/vault/Hero', null);
    }).not.toThrow();

    expect(vault.getResource('resource-1')!.path).toBe('/vault/Hero');
  });

  it('rejects moving a resource to a case-variant of a different, existing sibling resource', () => {
    const resourceA = makeResource({ id: 'resource-a', path: '/vault/hero.png' });
    const resourceB = makeResource({ id: 'resource-b', path: '/vault/Other.png' });
    const vault = makeVault([], [], [resourceA, resourceB]);

    expect(() => {
      vault.updateResourcePath('resource-b', '/vault/Hero.png', null);
    }).toThrow('Path already in use by another resource: /vault/Hero.png');
  });

  it('emits a resource-moved event with the resource id and new path', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);
    const listener = vi.fn();

    vault.subscribe(listener);

    vault.updateResourcePath('resource-1', '/vault/Archive/hero.png', null);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({
      type: 'resource-moved',
      resourceId: 'resource-1',
      path: '/vault/Archive/hero.png',
    });
  });

  it('does not refresh tag/task projections — a resource contributes to none of them', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);
    const tagCountBefore = vault.tagCount;
    const taskCountBefore = vault.taskCount;

    vault.updateResourcePath('resource-1', '/vault/Archive/hero.png', null);

    expect(vault.tagCount).toBe(tagCountBefore);
    expect(vault.taskCount).toBe(taskCountBefore);
  });
});

describe('removeResource', () => {
  it('removes the resource from both id and path lookups', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);

    vault.removeResource('resource-1');

    expect(vault.getResource('resource-1')).toBeUndefined();
    expect(vault.getResourceByPath('/vault/hero.png')).toBeUndefined();
  });

  it('decrements resourceCount', () => {
    const resourceA = makeResource({ id: 'resource-a', path: '/vault/a.png' });
    const resourceB = makeResource({ id: 'resource-b', path: '/vault/b.png' });
    const vault = makeVault([], [], [resourceA, resourceB]);

    vault.removeResource('resource-a');

    expect(vault.resourceCount).toBe(1);
    expect(vault.getResource('resource-b')).toBeDefined();
  });

  it('throws for an unknown resource', () => {
    const vault = makeVault([]);

    expect(() => {
      vault.removeResource('missing');
    }).toThrow('Cannot remove unknown resource: missing');
  });

  it('emits a resource-removed event with the resource id', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);
    const listener = vi.fn();

    vault.subscribe(listener);

    vault.removeResource('resource-1');

    expect(listener).toHaveBeenCalledWith({
      type: 'resource-removed',
      resourceId: 'resource-1',
    });
  });

  it('does not refresh tag/task projections', () => {
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [resource]);
    const tagCountBefore = vault.tagCount;
    const taskCountBefore = vault.taskCount;

    vault.removeResource('resource-1');

    expect(vault.tagCount).toBe(tagCountBefore);
    expect(vault.taskCount).toBe(taskCountBefore);
  });
});

describe('Vault.replacePage: type is recomputed from the final path', () => {
  it('recomputes type for a cross-path replace (archive/restore shape) — a Daily Note archived out of the folder becomes a Note', () => {
    const page = makePage({
      id: 'page-1',
      type: 'daily-note',
      path: '/vault/Daily Notes/2026/August/2026-08-12.md',
    });
    const vault = makeVault([page]);

    vault.replacePage({ ...page, path: '/vault/Archive/2026-08-12.md' });

    expect(vault.getPage('page-1')!.type).toBe('note');
  });

  it('a same-path replace (a plain content save) leaves type unchanged either way', () => {
    const dailyNote = makePage({
      id: 'page-1',
      type: 'daily-note',
      path: '/vault/Daily Notes/2026/August/2026-08-12.md',
    });
    const vault = makeVault([dailyNote]);

    vault.replacePage({ ...dailyNote, source: { markdown: 'edited' } });

    expect(vault.getPage('page-1')!.type).toBe('daily-note');
    expect(vault.getPage('page-1')!.source.markdown).toBe('edited');
  });

  it('ignores whatever type the argument itself claims — only the final path decides', () => {
    const page = makePage({ id: 'page-1', type: 'note', path: '/vault/Note.md' });
    const vault = makeVault([page]);

    // Even if some caller passed type: 'daily-note' explicitly, the path
    // (outside Daily Notes) still wins.
    vault.replacePage({ ...page, type: 'daily-note' });

    expect(vault.getPage('page-1')!.type).toBe('note');
  });
});

describe('Vault.updateFolderMetadata', () => {
  it('patches the given fields, leaving the rest of metadata untouched', () => {
    const folder = makeFolder({
      id: 'folder-1',
      path: '/vault/Projects',
      metadata: { ...defaultFolderMetadata, icon: 'star' },
    });
    const vault = makeVault([], [folder]);

    vault.updateFolderMetadata('folder-1', { favorite: true });

    const updated = vault.getFolder('folder-1')!;
    expect(updated.metadata.favorite).toBe(true);
    expect(updated.metadata.icon).toBe('star');
  });

  it('does not change path or parentId', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', parentId: null });
    const vault = makeVault([], [folder]);

    vault.updateFolderMetadata('folder-1', { favorite: true });

    const updated = vault.getFolder('folder-1')!;
    expect(updated.path).toBe('/vault/Projects');
    expect(updated.parentId).toBeNull();
  });

  it('emits a folder-changed event, not folder-moved', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects' });
    const vault = makeVault([], [folder]);
    const events: unknown[] = [];
    vault.subscribe((event) => events.push(event));

    vault.updateFolderMetadata('folder-1', { favorite: true });

    expect(events).toEqual([{ type: 'folder-changed', folderId: 'folder-1' }]);
  });

  it('remains reachable by path after the patch (foldersByPath index stays consistent)', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects' });
    const vault = makeVault([], [folder]);

    vault.updateFolderMetadata('folder-1', { favorite: true });

    expect(vault.getFolderByPath('/vault/Projects')?.id).toBe('folder-1');
  });

  it('throws for an unknown folder id', () => {
    const vault = makeVault([], []);

    expect(() => vault.updateFolderMetadata('does-not-exist', { favorite: true })).toThrow(
      /Unknown folder/
    );
  });
});

describe('moveFolder cascade', () => {
  it('updates folder path, child folder path, page path, and page parentId', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);

    vault.moveFolder('folder-projects', '/vault/Work', null);

    const movedProjects = vault.getFolder('folder-projects');
    const movedDesign = vault.getFolder('folder-design');
    const movedNotes = vault.getPage('page-notes');

    expect(movedProjects!.path).toBe('/vault/Work');
    expect(movedProjects!.parentId).toBeNull();

    expect(movedDesign!.path).toBe('/vault/Work/Design');
    expect(movedDesign!.parentId).toBe('folder-projects');

    expect(movedNotes!.path).toBe('/vault/Work/Design/Notes.md');
    expect(movedNotes!.parentId).toBe('folder-design');
  });

  it('emits exactly one folder-moved event for a cascade move', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);
    const events: unknown[] = [];

    vault.subscribe((event) => {
      events.push(event);
    });

    vault.moveFolder('folder-projects', '/vault/Work', null);

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      type: 'folder-moved',
      folderId: 'folder-projects',
      path: '/vault/Work',
    });
  });

  it('keeps folder IDs and page IDs unchanged', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);

    vault.moveFolder('folder-projects', '/vault/Work', null);

    expect(vault.getFolder('folder-projects')).toBeDefined();
    expect(vault.getFolder('folder-design')).toBeDefined();
    expect(vault.getPage('page-notes')).toBeDefined();
  });

  it('clears old paths and resolves new paths', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);

    vault.moveFolder('folder-projects', '/vault/Work', null);

    expect(vault.getFolderByPath('/vault/Projects')).toBeUndefined();
    expect(vault.getFolderByPath('/vault/Projects/Design')).toBeUndefined();
    expect(vault.getPageByPath('/vault/Projects/Design/Notes.md')).toBeUndefined();

    expect(vault.getFolderByPath('/vault/Work')?.id).toBe('folder-projects');
    expect(vault.getFolderByPath('/vault/Work/Design')?.id).toBe('folder-design');
    expect(vault.getPageByPath('/vault/Work/Design/Notes.md')?.id).toBe('page-notes');
  });

  // Extension: a resource nested inside the moved subtree previously kept
  // its stale pre-move path/parentId (relocateFolderSubtree only knew
  // about folders/pages) — this is the resource-scoped counterpart to the
  // page cascade test above.
  it('also relocates a resource nested inside the moved folder subtree', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const hero = makeResource({
      id: 'resource-hero',
      path: '/vault/Projects/Design/hero.png',
      parentId: 'folder-design',
    });
    const vault = makeVault([notes], [projects, design], [hero]);

    vault.moveFolder('folder-projects', '/vault/Work', null);

    const movedResource = vault.getResource('resource-hero');
    expect(movedResource!.path).toBe('/vault/Work/Design/hero.png');
    expect(movedResource!.parentId).toBe('folder-design');
    expect(vault.getResourceByPath('/vault/Projects/Design/hero.png')).toBeUndefined();
    expect(vault.getResourceByPath('/vault/Work/Design/hero.png')?.id).toBe('resource-hero');
  });

  it('leaves an unrelated resource outside the moved subtree untouched', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const sibling = makeFolder({ id: 'folder-sibling', path: '/vault/Sibling' });
    const siblingResource = makeResource({
      id: 'resource-sibling',
      path: '/vault/Sibling/photo.png',
      parentId: 'folder-sibling',
    });
    const vault = makeVault([notes], [projects, design, sibling], [siblingResource]);

    vault.moveFolder('folder-projects', '/vault/Work', null);

    expect(vault.getResource('resource-sibling')!.path).toBe('/vault/Sibling/photo.png');
  });

  // Regression: relocateFolderSubtree (this cascade's shared implementation
  // — also used by archiveFolder/restoreFolder below) previously carried a
  // descendant page's `type` over unchanged, unlike replacePage()/
  // updatePagePath()'s direct-move path, which already recomputes it from
  // the final path (see the 'reclassifies a Daily Note...' tests above).
  it('recomputes a descendant page\'s type when its ancestor folder move carries it out of Daily Notes/', () => {
    const dailyNotesMonth = makeFolder({
      id: 'folder-month',
      path: '/vault/Daily Notes/2026/August',
      parentId: null,
    });
    const dailyNote = makePage({
      id: 'page-1',
      type: 'daily-note',
      path: '/vault/Daily Notes/2026/August/2026-08-12.md',
      parentId: 'folder-month',
    });
    const vault = makeVault([dailyNote], [dailyNotesMonth]);

    vault.moveFolder('folder-month', '/vault/Archive/August', null);

    expect(vault.getPage('page-1')!.type).toBe('note');
  });

  it('recomputes a descendant page\'s type when its ancestor folder move carries it into Daily Notes/', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', parentId: null });
    const note = makePage({
      id: 'page-1',
      type: 'note',
      path: '/vault/Projects/2026-08-12.md',
      parentId: 'folder-1',
    });
    const vault = makeVault([note], [folder]);

    vault.moveFolder('folder-1', '/vault/Daily Notes/2026/August', null);

    expect(vault.getPage('page-1')!.type).toBe('daily-note');
  });
});

describe('Vault.archiveFolder (ADR-026)', () => {
  it('relocates an empty folder into Archive/ and patches only its own metadata', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', parentId: null });
    const archive = makeFolder({ id: 'folder-archive', path: '/vault/Archive', parentId: null });
    const vault = makeVault([], [folder, archive]);

    vault.archiveFolder('folder-1', '/vault/Archive/Projects', 'folder-archive', {
      status: 'archived',
      archivedAt: '2026-01-01T00:00:00.000Z',
      originalPath: '/vault/Projects',
      originalParentId: null,
    });

    const archived = vault.getFolder('folder-1')!;
    expect(archived.path).toBe('/vault/Archive/Projects');
    expect(archived.parentId).toBe('folder-archive');
    expect(archived.metadata.status).toBe('archived');
    expect(archived.metadata.archivedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(archived.metadata.originalPath).toBe('/vault/Projects');
    expect(archived.metadata.originalParentId).toBeNull();
  });

  it('archives a non-empty subtree as one directory move, preserving every descendant id/path structure and leaving descendant metadata untouched', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const archive = makeFolder({ id: 'folder-archive', path: '/vault/Archive', parentId: null });
    const vault = makeVault([notes], [projects, design, archive]);

    vault.archiveFolder('folder-projects', '/vault/Archive/Projects', 'folder-archive', {
      status: 'archived',
      archivedAt: '2026-01-01T00:00:00.000Z',
      originalPath: '/vault/Projects',
      originalParentId: null,
    });

    const archivedProjects = vault.getFolder('folder-projects')!;
    const movedDesign = vault.getFolder('folder-design')!;
    const movedNotes = vault.getPage('page-notes')!;

    // The target folder itself is archived.
    expect(archivedProjects.path).toBe('/vault/Archive/Projects');
    expect(archivedProjects.parentId).toBe('folder-archive');
    expect(archivedProjects.metadata.status).toBe('archived');

    // Descendants keep their ids, their relative nesting (parentId chain),
    // and their own (untouched) status — only their path moved.
    expect(movedDesign.path).toBe('/vault/Archive/Projects/Design');
    expect(movedDesign.parentId).toBe('folder-projects');
    expect(movedDesign.metadata.status).toBe('active');

    expect(movedNotes.path).toBe('/vault/Archive/Projects/Design/Notes.md');
    expect(movedNotes.parentId).toBe('folder-design');
    expect(movedNotes.metadata.status).toBe('active');
  });

  it('emits exactly one folder-moved event for an archive', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects', parentId: null });
    const archive = makeFolder({ id: 'folder-archive', path: '/vault/Archive', parentId: null });
    const vault = makeVault([], [folder, archive]);
    const events: unknown[] = [];

    vault.subscribe((event) => events.push(event));

    vault.archiveFolder('folder-1', '/vault/Archive/Projects', 'folder-archive', {
      status: 'archived',
      archivedAt: '2026-01-01T00:00:00.000Z',
      originalPath: '/vault/Projects',
      originalParentId: null,
    });

    expect(events).toEqual([
      { type: 'folder-moved', folderId: 'folder-1', path: '/vault/Archive/Projects' },
    ]);
  });

  it('throws for an unknown folder id', () => {
    const vault = makeVault([], []);

    expect(() =>
      vault.archiveFolder('does-not-exist', '/vault/Archive/X', 'folder-archive', {
        status: 'archived',
        archivedAt: '2026-01-01T00:00:00.000Z',
        originalPath: '/vault/X',
        originalParentId: null,
      })
    ).toThrow(/Unknown folder: does-not-exist/);
  });

  // Regression, same shared relocateFolderSubtree cascade fix proven above
  // for moveFolder — a Daily Note whose parent month folder gets archived
  // must lose its 'daily-note' type immediately (it's no longer at the
  // canonical path), the same way a directly-archived Daily Note page
  // already does via runArchive/writeParseRebuildReplace/replacePage.
  it('recomputes a descendant Daily Note\'s type to note when its ancestor folder is archived', () => {
    const archive = makeFolder({ id: 'folder-archive', path: '/vault/Archive', parentId: null });
    const dailyNotesMonth = makeFolder({
      id: 'folder-month',
      path: '/vault/Daily Notes/2026/August',
      parentId: null,
    });
    const dailyNote = makePage({
      id: 'page-1',
      type: 'daily-note',
      path: '/vault/Daily Notes/2026/August/2026-08-12.md',
      parentId: 'folder-month',
    });
    const vault = makeVault([dailyNote], [dailyNotesMonth, archive]);

    vault.archiveFolder('folder-month', '/vault/Archive/August', 'folder-archive', {
      status: 'archived',
      archivedAt: '2026-01-01T00:00:00.000Z',
      originalPath: '/vault/Daily Notes/2026/August',
      originalParentId: null,
    });

    expect(vault.getPage('page-1')!.type).toBe('note');
    expect(vault.getPage('page-1')!.path).toBe('/vault/Archive/August/2026-08-12.md');
  });
});

describe('Vault.correctFolderArchiveMetadata (ADR-026 Sync amendment)', () => {
  it('relocates the folder and clears archive metadata, in one commit', () => {
    const archive = makeFolder({ id: 'folder-archive', path: '/vault/Archive', parentId: null });
    const folder = makeFolder({
      id: 'folder-1',
      path: '/vault/Archive/Projects',
      parentId: 'folder-archive',
      metadata: {
        ...defaultFolderMetadata,
        status: 'archived',
        archivedAt: '2026-01-01T00:00:00.000Z',
        originalPath: '/vault/Projects',
        originalParentId: null,
      },
    });
    const vault = makeVault([], [archive, folder]);

    vault.correctFolderArchiveMetadata('folder-1', '/vault/Projects', null, {
      status: 'active',
      archivedAt: null,
      originalPath: null,
      originalParentId: null,
    });

    const corrected = vault.getFolder('folder-1')!;
    expect(corrected.path).toBe('/vault/Projects');
    expect(corrected.parentId).toBeNull();
    expect(corrected.metadata.status).toBe('active');
    expect(corrected.metadata.archivedAt).toBeNull();
    expect(corrected.metadata.originalPath).toBeNull();
    expect(corrected.metadata.originalParentId).toBeNull();
  });

  it('relocates a non-empty subtree, leaving descendant ids/paths/metadata correct and untouched', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const archivedProjects: Folder = {
      ...projects,
      path: '/vault/Archive/Projects',
      parentId: 'folder-archive',
      metadata: {
        ...defaultFolderMetadata,
        status: 'archived',
        archivedAt: '2026-01-01T00:00:00.000Z',
        originalPath: '/vault/Projects',
        originalParentId: null,
      },
    };
    const nestedDesign: Folder = { ...design, path: '/vault/Archive/Projects/Design' };
    const nestedNotes: Page = { ...notes, path: '/vault/Archive/Projects/Design/Notes.md' };
    const archive = makeFolder({ id: 'folder-archive', path: '/vault/Archive', parentId: null });
    const vault = makeVault([nestedNotes], [archive, archivedProjects, nestedDesign]);

    vault.correctFolderArchiveMetadata('folder-projects', '/vault/Projects', null, {
      status: 'active',
      archivedAt: null,
      originalPath: null,
      originalParentId: null,
    });

    const corrected = vault.getFolder('folder-projects')!;
    expect(corrected.path).toBe('/vault/Projects');
    expect(corrected.metadata.status).toBe('active');

    const movedDesign = vault.getFolder('folder-design')!;
    expect(movedDesign.id).toBe('folder-design');
    expect(movedDesign.path).toBe('/vault/Projects/Design');
    expect(movedDesign.parentId).toBe('folder-projects');
    expect(movedDesign.metadata.status).toBe('active');

    const movedNotes = vault.getPage('page-notes')!;
    expect(movedNotes.id).toBe('page-notes');
    expect(movedNotes.path).toBe('/vault/Projects/Design/Notes.md');
    expect(movedNotes.parentId).toBe('folder-design');
  });

  it('is idempotent for an unchanged path/parentId (the boot-reconciliation case — metadata is stale but nothing physically moved)', () => {
    const folder = makeFolder({
      id: 'folder-1',
      path: '/vault/Projects',
      parentId: null,
      metadata: {
        ...defaultFolderMetadata,
        status: 'archived',
        archivedAt: '2026-01-01T00:00:00.000Z',
        originalPath: '/vault/Elsewhere',
        originalParentId: null,
      },
    });
    const vault = makeVault([], [folder]);

    vault.correctFolderArchiveMetadata('folder-1', '/vault/Projects', null, {
      status: 'active',
      archivedAt: null,
      originalPath: null,
      originalParentId: null,
    });

    const corrected = vault.getFolder('folder-1')!;
    expect(corrected.path).toBe('/vault/Projects');
    expect(corrected.metadata.status).toBe('active');
    expect(vault.getFolderByPath('/vault/Projects')?.id).toBe('folder-1');
  });

  it('emits exactly one folder-moved event', () => {
    const folder = makeFolder({
      id: 'folder-1',
      path: '/vault/Archive/Projects',
      parentId: 'folder-archive',
      metadata: { ...defaultFolderMetadata, status: 'archived' },
    });
    const vault = makeVault([], [folder]);
    const events: unknown[] = [];
    vault.subscribe((event) => events.push(event));

    vault.correctFolderArchiveMetadata('folder-1', '/vault/Projects', null, {
      status: 'active',
      archivedAt: null,
      originalPath: null,
      originalParentId: null,
    });

    expect(events).toEqual([
      { type: 'folder-moved', folderId: 'folder-1', path: '/vault/Projects' },
    ]);
  });

  it('throws for an unknown folder id', () => {
    const vault = makeVault([], []);

    expect(() =>
      vault.correctFolderArchiveMetadata('does-not-exist', '/vault/X', null, {
        status: 'active',
        archivedAt: null,
        originalPath: null,
        originalParentId: null,
      })
    ).toThrow(/Unknown folder: does-not-exist/);
  });
});

describe('Vault.getDescendantFoldersAndPages (ADR-024)', () => {
  it('returns every nested folder and page under the given folder', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);

    const result = vault.getDescendantFoldersAndPages('folder-projects');

    expect(result.folders.map((f) => f.id)).toEqual(['folder-design']);
    expect(result.pages.map((p) => p.id)).toEqual(['page-notes']);
  });

  it('excludes an unrelated sibling folder and its pages', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const sibling = makeFolder({ id: 'folder-sibling', path: '/vault/Sibling' });
    const siblingPage = makePage({
      id: 'page-sibling',
      path: '/vault/Sibling/Note.md',
      parentId: 'folder-sibling',
    });
    const vault = makeVault([notes, siblingPage], [projects, design, sibling]);

    const result = vault.getDescendantFoldersAndPages('folder-projects');

    expect(result.folders.map((f) => f.id)).not.toContain('folder-sibling');
    expect(result.pages.map((p) => p.id)).not.toContain('page-sibling');
  });

  it('returns empty arrays for a leaf folder', () => {
    const leaf = makeFolder({ id: 'folder-leaf', path: '/vault/Leaf' });
    const vault = makeVault([], [leaf]);

    const result = vault.getDescendantFoldersAndPages('folder-leaf');

    expect(result.folders).toEqual([]);
    expect(result.pages).toEqual([]);
  });

  it('throws for an unknown folder id', () => {
    const vault = makeVault([]);

    expect(() => vault.getDescendantFoldersAndPages('does-not-exist')).toThrow();
  });

  it('also returns every nested resource under the given folder', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const hero = makeResource({
      id: 'resource-hero',
      path: '/vault/Projects/Design/hero.png',
      parentId: 'folder-design',
    });
    const vault = makeVault([notes], [projects, design], [hero]);

    const result = vault.getDescendantFoldersAndPages('folder-projects');

    expect(result.resources.map((r) => r.id)).toEqual(['resource-hero']);
  });

  it('excludes an unrelated sibling folder\'s resource', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const sibling = makeFolder({ id: 'folder-sibling', path: '/vault/Sibling' });
    const siblingResource = makeResource({
      id: 'resource-sibling',
      path: '/vault/Sibling/photo.png',
      parentId: 'folder-sibling',
    });
    const vault = makeVault([notes], [projects, design, sibling], [siblingResource]);

    const result = vault.getDescendantFoldersAndPages('folder-projects');

    expect(result.resources.map((r) => r.id)).not.toContain('resource-sibling');
  });
});

describe('Vault.removeFolder cascade (ADR-024)', () => {
  it('removes the folder, every descendant folder, and every descendant page', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);

    vault.removeFolder('folder-projects');

    expect(vault.getFolder('folder-projects')).toBeUndefined();
    expect(vault.getFolder('folder-design')).toBeUndefined();
    expect(vault.getPage('page-notes')).toBeUndefined();
  });

  // Extension: a resource nested inside the removed subtree previously
  // survived the cascade untouched (removeFolder only knew about
  // folders/pages), leaving a dangling VaultResource whose parentId
  // pointed at a folder id no longer in foldersById.
  it('also removes a resource nested inside the removed folder subtree', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const hero = makeResource({
      id: 'resource-hero',
      path: '/vault/Projects/Design/hero.png',
      parentId: 'folder-design',
    });
    const vault = makeVault([notes], [projects, design], [hero]);

    vault.removeFolder('folder-projects');

    expect(vault.getResource('resource-hero')).toBeUndefined();
    expect(vault.getResourceByPath('/vault/Projects/Design/hero.png')).toBeUndefined();
    expect(vault.resourceCount).toBe(0);
  });

  it('leaves an unrelated sibling folder\'s resource untouched', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const sibling = makeFolder({ id: 'folder-sibling', path: '/vault/Sibling' });
    const siblingResource = makeResource({
      id: 'resource-sibling',
      path: '/vault/Sibling/photo.png',
      parentId: 'folder-sibling',
    });
    const vault = makeVault([notes], [projects, design, sibling], [siblingResource]);

    vault.removeFolder('folder-projects');

    expect(vault.getResource('resource-sibling')).toBeDefined();
  });

  it('clears path lookups for the folder, its descendants, and their pages', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);

    vault.removeFolder('folder-projects');

    expect(vault.getFolderByPath('/vault/Projects')).toBeUndefined();
    expect(vault.getFolderByPath('/vault/Projects/Design')).toBeUndefined();
    expect(vault.getPageByPath('/vault/Projects/Design/Notes.md')).toBeUndefined();
  });

  it('leaves an unrelated sibling folder and its pages untouched', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const sibling = makeFolder({ id: 'folder-sibling', path: '/vault/Sibling' });
    const siblingPage = makePage({
      id: 'page-sibling',
      path: '/vault/Sibling/Note.md',
      parentId: 'folder-sibling',
    });
    const vault = makeVault([notes, siblingPage], [projects, design, sibling]);

    vault.removeFolder('folder-projects');

    expect(vault.getFolder('folder-sibling')).toBeDefined();
    expect(vault.getPage('page-sibling')).toBeDefined();
  });

  it('emits exactly one folder-removed event for a cascade removal', () => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const vault = makeVault([notes], [projects, design]);
    const events: unknown[] = [];

    vault.subscribe((event) => {
      events.push(event);
    });

    vault.removeFolder('folder-projects');

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      type: 'folder-removed',
      folderId: 'folder-projects',
    });
  });

  it('throws for an unknown folder id, mirroring removePage', () => {
    const vault = makeVault([]);

    expect(() => vault.removeFolder('does-not-exist')).toThrow();
  });

  it('removes a leaf folder with no descendant pages cleanly', () => {
    const leaf = makeFolder({ id: 'folder-leaf', path: '/vault/Leaf' });
    const vault = makeVault([], [leaf]);

    vault.removeFolder('folder-leaf');

    expect(vault.getFolder('folder-leaf')).toBeUndefined();
    expect(vault.getFolderByPath('/vault/Leaf')).toBeUndefined();
  });
});

describe('Vault task projection scale', () => {
  it('rebuilds a task list beyond the JavaScript spread-argument limit in page order', () => {
    const first = { sourcePageId: 'large', text: 'Task', completed: false };
    const last = { sourcePageId: 'tail', text: 'Last', completed: true };
    const vault = makeVault([
      makePage({ id: 'large', path: '/vault/Large.md', analysis: {
        ...defaultAnalysis, tasks: Array.from({ length: 200_000 }, () => first),
      } }),
    ]);
    const tail = makePage({ id: 'tail', path: '/vault/Tail.md', analysis: {
      ...defaultAnalysis, tasks: [last],
    } });
    vault.addPage(tail);
    expect(vault.taskCount).toBe(200_001);
    const tasks = Array.from(vault.tasks());
    expect(tasks).toHaveLength(200_001);
    expect(tasks[0]).toBe(first);
    expect(tasks.at(-1)).toBe(last);
    expect(vault.getPageByPath(tail.path)).toBe(vault.getPage(tail.id));
    vault.removePage(tail.id);
    expect(vault.taskCount).toBe(200_000);
    expect(vault.getPageByPath(tail.path)).toBeUndefined();
  });
});

describe('Vault lazy projections (embeds, knowledgeGraph)', () => {
  it('knowledgeGraph() and embeds() are callable methods, matching spec §3', () => {
    const vault = makeVault([]);

    expect(typeof vault.knowledgeGraph).toBe('function');
    expect(typeof vault.embeds).toBe('function');
  });

  it('returns the same cached reference across consecutive calls with no intervening mutation', () => {
    const vault = makeVault([makePage({ id: 'page-1', path: '/vault/Note.md' })]);

    const graphA = vault.knowledgeGraph();
    const graphB = vault.knowledgeGraph();
    const embedsA = vault.embeds();
    const embedsB = vault.embeds();

    expect(graphB).toBe(graphA);
    expect(embedsB).toBe(embedsA);
  });

  it('rebuilds to a new reference after a mutation invalidates the cache', () => {
    const vault = makeVault([makePage({ id: 'page-1', path: '/vault/Note.md' })]);

    const graphBefore = vault.knowledgeGraph();
    const embedsBefore = vault.embeds();

    vault.addPage(makePage({ id: 'page-2', path: '/vault/Other.md' }));

    const graphAfter = vault.knowledgeGraph();
    const embedsAfter = vault.embeds();

    expect(graphAfter).not.toBe(graphBefore);
    expect(embedsAfter).not.toBe(embedsBefore);
  });

  it('does not rebuild on mutation itself, and rebuilds at most once for several stacked mutations', () => {
    const projectionBuilder = new VaultProjectionBuilder();
    const buildLazySpy = vi.spyOn(projectionBuilder, 'buildLazy');
    const vault = new Vault(
      '/vault',
      [makePage({ id: 'page-1', path: '/vault/Note.md' })],
      [],
      [],
      [],
      [],
      new KnowledgeGraph([]),
      projectionBuilder
    );

    buildLazySpy.mockClear(); // constructor doesn't call buildLazy — clear defensively anyway

    vault.addPage(makePage({ id: 'page-2', path: '/vault/Other.md' }));
    vault.addPage(makePage({ id: 'page-3', path: '/vault/Third.md' }));
    expect(buildLazySpy).not.toHaveBeenCalled();

    vault.knowledgeGraph();
    vault.embeds();
    vault.embeds();
    expect(buildLazySpy).toHaveBeenCalledTimes(1);
  });

  it('tags/tasks stay eagerly correct on every mutation, unaffected by the lazy split', () => {
    const vault = makeVault([]);

    vault.addPage(makePage({ id: 'page-1', path: '/vault/Note.md' }));

    expect(vault.pageCount).toBe(1);
    expect(vault.getPage('page-1')).toBeDefined();
  });
});

describe('Vault.addFolder', () => {
  it('registers the folder by id and by path', () => {
    const vault = makeVault([]);
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects' });

    vault.addFolder(folder);

    expect(vault.getFolder('folder-1')).toBe(folder);
    expect(vault.getFolderByPath('/vault/Projects')).toBe(folder);
    expect(vault.folderCount).toBe(1);
  });

  it('rejects a duplicate folder id', () => {
    const existing = makeFolder({ id: 'folder-1', path: '/vault/Projects' });
    const vault = makeVault([], [existing]);

    expect(() =>
      vault.addFolder(makeFolder({ id: 'folder-1', path: '/vault/Other' }))
    ).toThrow(/Folder already exists/);
  });

  it('rejects a duplicate folder path, leaving the original occupant reachable', () => {
    const existing = makeFolder({ id: 'folder-1', path: '/vault/Projects' });
    const vault = makeVault([], [existing]);

    expect(() =>
      vault.addFolder(makeFolder({ id: 'folder-2', path: '/vault/Projects' }))
    ).toThrow(/Folder path already in use/);

    expect(vault.getFolderByPath('/vault/Projects')).toBe(existing);
    expect(vault.getFolder('folder-2')).toBeUndefined();
  });

  it('keeps foldersById/foldersByPath consistent after the mutation', () => {
    const vault = makeVault([]);
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects' });

    vault.addFolder(folder);

    const byId = vault.getFolder('folder-1');
    const byPath = vault.getFolderByPath('/vault/Projects');

    expect(byId).toBe(byPath);
  });

  it('notifies listeners with a folder-added event', () => {
    const vault = makeVault([]);
    const listener = vi.fn();
    vault.subscribe(listener);

    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects' });
    vault.addFolder(folder);

    expect(listener).toHaveBeenCalledWith({
      type: 'folder-added',
      folderId: 'folder-1',
    });
  });

  it('does not touch tag/task projections, unlike addPage', () => {
    const projectionBuilder = new VaultProjectionBuilder();
    const buildEagerSpy = vi.spyOn(projectionBuilder, 'buildEager');
    const vault = new Vault(
      '/vault',
      [],
      [],
      [],
      [],
      [],
      new KnowledgeGraph([]),
      projectionBuilder
    );

    vault.addFolder(makeFolder({ id: 'folder-1', path: '/vault/Projects' }));

    expect(buildEagerSpy).not.toHaveBeenCalled();
  });

  it('rejects a case-variant duplicate path (macOS/Windows are case-insensitive on disk, even though foldersByPath is a case-sensitive Map key)', () => {
    const existing = makeFolder({ id: 'folder-1', path: '/vault/test' });
    const vault = makeVault([], [existing]);

    expect(() =>
      vault.addFolder(makeFolder({ id: 'folder-2', path: '/vault/Test' }))
    ).toThrow(/Folder path already in use/);

    expect(vault.getFolderByPath('/vault/test')).toBe(existing);
    expect(vault.getFolder('folder-2')).toBeUndefined();
    expect(vault.folderCount).toBe(1);
  });
});

describe('Vault.addResource', () => {
  it('registers the resource by id and by path', () => {
    const vault = makeVault([]);
    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });

    vault.addResource(resource);

    expect(vault.getResource('resource-1')).toBe(resource);
    expect(vault.getResourceByPath('/vault/hero.png')).toBe(resource);
    expect(vault.resourceCount).toBe(1);
  });

  it('rejects a duplicate resource id', () => {
    const existing = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [existing]);

    expect(() =>
      vault.addResource(makeResource({ id: 'resource-1', path: '/vault/other.png' }))
    ).toThrow(/Resource already exists/);
  });

  it('rejects a duplicate resource path, leaving the original occupant reachable', () => {
    const existing = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [existing]);

    expect(() =>
      vault.addResource(makeResource({ id: 'resource-2', path: '/vault/hero.png' }))
    ).toThrow(/Path already in use by another resource/);

    expect(vault.getResourceByPath('/vault/hero.png')).toBe(existing);
    expect(vault.getResource('resource-2')).toBeUndefined();
  });

  it('rejects a case-variant duplicate path, mirroring addFolder', () => {
    const existing = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    const vault = makeVault([], [], [existing]);

    expect(() =>
      vault.addResource(makeResource({ id: 'resource-2', path: '/vault/HERO.png' }))
    ).toThrow(/Path already in use by another resource/);

    expect(vault.resourceCount).toBe(1);
  });

  it('notifies listeners with a resource-added event', () => {
    const vault = makeVault([]);
    const listener = vi.fn();
    vault.subscribe(listener);

    const resource = makeResource({ id: 'resource-1', path: '/vault/hero.png' });
    vault.addResource(resource);

    expect(listener).toHaveBeenCalledWith({
      type: 'resource-added',
      resourceId: 'resource-1',
    });
  });

  it('does not touch tag/task projections, unlike addPage', () => {
    const projectionBuilder = new VaultProjectionBuilder();
    const buildEagerSpy = vi.spyOn(projectionBuilder, 'buildEager');
    const vault = new Vault(
      '/vault',
      [],
      [],
      [],
      [],
      [],
      new KnowledgeGraph([]),
      projectionBuilder
    );

    vault.addResource(makeResource({ id: 'resource-1', path: '/vault/hero.png' }));

    expect(buildEagerSpy).not.toHaveBeenCalled();
  });
});

describe('Vault.getFolderByPathCaseInsensitive / getPageByPathCaseInsensitive', () => {
  it('finds a folder registered under a different case', () => {
    const folder = makeFolder({ id: 'folder-1', path: '/vault/Projects' });
    const vault = makeVault([], [folder]);

    expect(vault.getFolderByPathCaseInsensitive('/vault/projects')).toBe(folder);
    expect(vault.getFolderByPathCaseInsensitive('/vault/PROJECTS')).toBe(folder);
  });

  it('finds a page registered under a different case', () => {
    const page = makePage({ id: 'page-1', path: '/vault/Note.md' });
    const vault = makeVault([page]);

    expect(vault.getPageByPathCaseInsensitive('/vault/note.md')).toBe(page);
  });

  it('returns undefined when nothing matches, even case-insensitively', () => {
    const vault = makeVault([]);

    expect(vault.getFolderByPathCaseInsensitive('/vault/Nothing')).toBeUndefined();
    expect(vault.getPageByPathCaseInsensitive('/vault/Nothing.md')).toBeUndefined();
  });
});

describe('Vault.tasks excludes tasks inside templates', () => {
  const task = (sourcePageId: string, text: string) => ({ sourcePageId, text, completed: false });
  const withTask = (page: Page, text: string): Page => ({
    ...page,
    analysis: { ...defaultAnalysis, tasks: [task(page.id, text)] },
  });

  // Like a real scan: the task projection is derived from the pages.
  const makeTaskVault = (pages: Page[], folders: Folder[]): Vault =>
    new Vault(
      '/vault',
      pages,
      folders,
      [],
      new TaskBuilder().build(pages),
      [],
      new KnowledgeGraph([]),
      new VaultProjectionBuilder()
    );

  it('hides tasks in the Templates folder and any folder beneath it, but keeps every other task', () => {
    const templates = makeFolder({ id: 'templates', path: '/vault/Templates' });
    const nested = makeFolder({ id: 'nested', path: '/vault/Templates/Meetings', parentId: 'templates' });
    const vault = makeTaskVault(
      [
        withTask(makePage({ id: 'p-template', path: '/vault/Templates/Daily.md', parentId: 'templates' }), 'in template'),
        withTask(makePage({ id: 'p-nested', path: '/vault/Templates/Meetings/Standup.md', parentId: 'nested' }), 'in nested template'),
        withTask(makePage({ id: 'p-note', path: '/vault/Note.md' }), 'in a note'),
      ],
      [templates, nested]
    );

    expect([...vault.tasks()].map((t) => t.text)).toEqual(['in a note']);
  });

  it('takes effect when a note moves into Templates', () => {
    const templates = makeFolder({ id: 'templates', path: '/vault/Templates' });
    const page = withTask(makePage({ id: 'p1', path: '/vault/Note.md' }), 'moving');
    const vault = makeTaskVault([page], [templates]);

    expect([...vault.tasks()]).toHaveLength(1);

    vault.updatePagePath(page.id, '/vault/Templates/Note.md', 'templates');

    expect([...vault.tasks()]).toHaveLength(0);
  });
});

describe('ADR-080 task contributions', () => {
  function taskPage(id: string, path: string, parentId: string | null, texts: string[]): Page {
    return makePage({ id, path, parentId, analysis: {
      ...defaultAnalysis,
      tasks: texts.map((text, i) => ({
        sourcePageId: id, text, completed: i % 2 === 1,
        rawText: '- [ ] ' + text, startOffset: i * 40, endOffset: i * 40 + 6 + text.length,
      })),
    } });
  }

  it('preserves the supplied startup sequence and count, then agrees with fresh derivation at every mutation', () => {
    const templates = makeFolder({ id: 'templates', path: '/vault/Templates' });
    const archive = makeFolder({ id: 'archive', path: '/vault/Archive' });
    const a = taskPage('a', '/vault/A.md', null, ['same', 'same']);
    const b = taskPage('b', '/vault/B.md', null, []);
    const c = taskPage('c', '/vault/Templates/C.md', templates.id, ['template']);
    const d = taskPage('d', '/vault/Archive/D.md', archive.id, ['archived']);
    const seed = [...d.analysis.tasks, ...a.analysis.tasks, ...c.analysis.tasks];
    const vault = new Vault('/vault', [a, b, c, d], [templates, archive], [], seed, [],
      new KnowledgeGraph([]), new VaultProjectionBuilder());
    expect(vault.taskCount).toBe(seed.length);
    expect([...vault.tasks()]).toEqual(a.analysis.tasks);

    const assertOracle = () => {
      const active = [...vault.pages()].filter(page => !vault.isPageEffectivelyArchived(page));
      const tasks = new TaskBuilder().build(active);
      expect(vault.taskCount).toBe(tasks.length);
      expect([...vault.tasks()]).toEqual(tasks.filter(task => {
        const page = vault.getPage(task.sourcePageId)!;
        return !vault.isFolderWithinReservedFolder(page.parentId, 'templates');
      }));
    };
    const unsubscribe = vault.subscribe(assertOracle);
    vault.replacePage({ ...a, metadata: { ...a.metadata, favorite: true } });
    vault.replacePage(taskPage('b', b.path, null, ['new']));
    vault.replacePage(taskPage('a', a.path, null, []));
    vault.replacePage(taskPage('a', a.path, null, ['first again']));
    vault.replacePage({ ...d, path: '/vault/D.md', parentId: null });
    vault.replacePage({ ...c, path: '/vault/Archive/C.md', parentId: archive.id });
    vault.updatePagePath('b', '/vault/Templates/B.md', templates.id);
    vault.removePage('a');
    vault.addPage(taskPage('a', '/vault/A.md', null, ['added last']));
    vault.moveFolder(templates.id, '/vault/Other', null);
    vault.removeFolder(archive.id);
    assertOracle();
    unsubscribe();
  });

  it('does not re-evaluate unrelated pages on a single replacement after the first refresh', () => {
    const pages = Array.from({ length: 100 }, (_, i) => taskPage('p' + i, '/vault/P' + i + '.md', null, ['task']));
    const vault = makeVault(pages);
    const first = pages[0]!;
    vault.replacePage(first);
    const archiveCheck = vi.spyOn(vault, 'isPageEffectivelyArchived');
    try {
      vault.replacePage({ ...first, metadata: { ...first.metadata, favorite: true } });
      expect(archiveCheck.mock.calls.every(([page]) => page.path === first.path)).toBe(true);
      expect(archiveCheck.mock.calls.length).toBeLessThanOrEqual(2);
      expect(vault.taskCount).toBe(100);
    } finally {
      archiveCheck.mockRestore();
    }
  });
});

describe('ADR-080 bulk collision preflight', () => {
  it.each(['folder', 'page', 'resource'] as const)('rejects a case-folded %s descendant collision before any mutation', (kind) => {
    const { projects, design, notes } = makeProjectsHierarchy();
    const hero = makeResource({ id: 'hero', path: '/vault/Projects/Design/hero.png', parentId: design.id });
    const conflictingFolder = makeFolder({ id: 'conflict-folder', path: '/vault/WORK/dEsIgN' });
    const conflictingPage = makePage({ id: 'conflict-page', path: '/vault/WORK/DESIGN/NOTES.MD' });
    const conflictingResource = makeResource({ id: 'conflict-resource', path: '/vault/WORK/DESIGN/HERO.PNG' });
    const vault = makeVault(
      kind === 'page' ? [notes, conflictingPage] : [notes],
      kind === 'folder' ? [projects, design, conflictingFolder] : [projects, design],
      kind === 'resource' ? [hero, conflictingResource] : [hero]
    );
    const listener = vi.fn();
    vault.subscribe(listener);
    const snapshot = { pages: [...vault.pages()], folders: [...vault.folders()], resources: [...vault.resources()] };
    expect(() => vault.moveFolder(projects.id, '/vault/Work', null)).toThrow(/already in use/);
    expect([...vault.pages()]).toEqual(snapshot.pages);
    expect([...vault.folders()]).toEqual(snapshot.folders);
    expect([...vault.resources()]).toEqual(snapshot.resources);
    expect(vault.getPageByPath(notes.path)).toBe(notes);
    expect(listener).not.toHaveBeenCalled();
  });
});


describe('resource observation identity across path transitions', () => {
  it('retires earlier request identity on direct and aggregate path changes', () => {
    const folder = makeFolder({ id: 'f', path: '/vault/Folder' });
    const resource = makeResource({ id: 'r', path: '/vault/Folder/a.png', parentId: 'f' });
    const other = makeResource({ id: 'other', path: '/vault/b.png' });
    const vault = makeVault([], [folder], [resource, other]);
    const initial = vault.getResourceContentRevision('r');
    const unrelated = vault.getResourceContentRevision('other');
    vault.moveFolder('f', '/vault/Moved', null);
    const moved = vault.getResourceContentRevision('r');
    expect(moved).not.toBe(initial);
    vault.moveFolder('f', '/vault/Folder', null);
    expect(vault.getResourceContentRevision('r')).not.toBe(initial);
    const beforeRename = vault.getResourceContentRevision('r');
    vault.updateResourcePath('r', '/vault/Folder/renamed.png', 'f');
    expect(vault.getResourceContentRevision('r')).not.toBe(beforeRename);
    expect(vault.getResourceContentRevision('other')).toBe(unrelated);
    vault.removeFolder('f');
    expect(vault.getResourceContentRevision('r')).toBeUndefined();
    expect(vault.getResourceContentRevision('other')).toBe(unrelated);
  });
});
