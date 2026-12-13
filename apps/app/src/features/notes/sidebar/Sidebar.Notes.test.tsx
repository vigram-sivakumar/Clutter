// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { testIds } from '@shared/testing/selectors';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { Notes } from './Sidebar.Notes';
import { SidebarSelectionMenu } from '@app/layouts/sidebar/SidebarSelectionMenu';
import type { Application } from '@core/application/Application';
import { useWorkspace } from '@app/hooks/useWorkspace';
import { AppIcon } from '@shared/icon';
import { PageOperations } from '@core/application/page/PageOperations';
import { EffectivePageState } from '@core/application/page/EffectivePageState';
import { PagePersistenceCoordinator } from '@core/vault/persistence/PagePersistenceCoordinator';
import { Workspace } from '@core/workspace/Workspace';
import { DocumentRegistry } from '@core/engine/DocumentRegistry';
import { SaveCoordinator } from '@core/engine/SaveCoordinator';
import { Vault } from '@core/vault/models/Vault';
import { VaultQuery } from '@core/vault/queries/VaultQuery';
import { MembershipSelector } from '@core/application/membership/MembershipSelector';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { FrontmatterSerializer } from '@core/vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '@core/vault/ingest/FrontmatterParser';
import { PageRebuilder } from '@core/vault/ingest/PageRebuilder';
import { MoveService } from '@core/vault/persistence/MoveService';
import { PagePathResolver } from '@core/application/page/PagePathResolver';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { FolderOperations } from '@core/application/folder/FolderOperations';
import { ResourceOperations } from '@core/application/resource/ResourceOperations';
import { FolderPathResolver } from '@core/vault/persistence/FolderPathResolver';
import { FolderCreator } from '@core/application/folder/FolderCreator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type { Folder } from '@core/vault/models/Folder';
import type { Page } from '@core/vault/models/Page';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { PageBuilder } from '@core/vault/ingest/PageBuilder';

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  // Needed by scrollRowIntoView (the "Reveal in Clutter" reveal effect) —
  // same stub Page.Cover.test.tsx/MarkdownEditor.test.tsx already use for
  // the same prefers-reduced-motion check. jsdom has no real
  // Element.scrollIntoView implementation at all.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Element.prototype.scrollIntoView = vi.fn();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const ROOT = '/vault';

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

function makePage(
  id: string,
  path: string,
  overrides?: { favorite?: boolean }
): Page {
  return new PageBuilder().build({
    parentId: null,
    page: {
      path,
      directoryPath: path.slice(0, path.lastIndexOf('/')),
      frontmatter: { id, favorite: overrides?.favorite },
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
}

function makeResource(overrides: Partial<VaultResource> = {}): VaultResource {
  return {
    id: 'resource-1',
    kind: 'image',
    name: 'photo.png',
    path: `${ROOT}/photo.png`,
    parentId: null,
    ...overrides,
  };
}

function setup(
  folders: Folder[],
  pages: Page[] = [],
  resources: VaultResource[] = []
) {
  const vault = new Vault(
    ROOT,
    pages,
    folders,
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder(),
    new Map(),
    resources
  );
  const query = new VaultQuery(vault);
  const fileSystem = new InMemoryVaultFileSystem();
  const workspace = new Workspace();
  // These tests were written when folders started expanded; keep that starting point.
  for (const folder of folders) workspace.setFolderExpanded(folder.id, true);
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
  const folderOperations = new FolderOperations(
    vault,
    workspace,
    coordinator,
    new FolderPathResolver(vault),
    new FolderCreator(new UuidGenerator()),
    () => {},
    documentRegistry,
    saveCoordinator,
    () => {}
  );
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
  const resourceOperations = new ResourceOperations(coordinator);
  const effectivePageState = new EffectivePageState(
    vault,
    query,
    pageOperations,
    workspace,
    documentRegistry
  );
  const membershipSelector = new MembershipSelector(
    vault,
    query,
    effectivePageState
  );
  const navigation = {
    openWorkspace: vi.fn(),
    openFavorites: vi.fn(),
    openAssets: vi.fn(),
  } as unknown as NavigationRouter;

  return {
    vault,
    query,
    workspace,
    pageOperations,
    folderOperations,
    resourceOperations,
    effectivePageState,
    membershipSelector,
    navigation,
  };
}

function notesElement(
  deps: ReturnType<typeof setup>,
  overrides?: {
    onOpen?(pageId: string): void;
    onOpenFolder?(folderId: string): void;
    onRequestNewFolder?(): void;
    revealPageId?: string | null;
    revealTarget?: React.ComponentProps<typeof Notes>['revealTarget'];
    onRevealHandled?(): void;
    getFolderSort?: React.ComponentProps<typeof Notes>['getFolderSort'];
    getLevelOrder?: React.ComponentProps<typeof Notes>['getLevelOrder'];
    onToggleFolderCap?(key: string): void;
    onFolderSortChange?: React.ComponentProps<typeof Notes>['onFolderSortChange'];
    renderSelectionMenu?: React.ComponentProps<typeof Notes>['renderSelectionMenu'];
  }
) {
  return (
    <Notes
      vault={deps.vault}
      query={deps.query}
      workspace={deps.workspace}
      navigation={deps.navigation}
      pageOperations={deps.pageOperations}
      folderOperations={deps.folderOperations}
      resourceOperations={deps.resourceOperations}
      effectivePageState={deps.effectivePageState}
      membershipSelector={deps.membershipSelector}
      onOpen={overrides?.onOpen ?? vi.fn()}
      onOpenFolder={overrides?.onOpenFolder ?? vi.fn()}
      onRequestNewFolder={overrides?.onRequestNewFolder ?? vi.fn()}
      onOpenDraft={vi.fn()}
      revealTarget={overrides?.revealTarget ?? (overrides?.revealPageId ? { kind: 'page', id: overrides.revealPageId } : null)}
      onRevealHandled={overrides?.onRevealHandled}
      getFolderSort={overrides?.getFolderSort}
      getLevelOrder={overrides?.getLevelOrder}
      onToggleFolderCap={overrides?.onToggleFolderCap}
      onFolderSortChange={overrides?.onFolderSortChange}
      renderSelectionMenu={overrides?.renderSelectionMenu}
    />
  );
}

function renderNotes(
  deps: ReturnType<typeof setup>,
  overrides?: Parameters<typeof notesElement>[1]
) {
  return render(notesElement(deps, overrides));
}

function overflowButtonFor(rowTitle: string): HTMLElement {
  const row = screen.getByText(rowTitle).closest('.entry');
  if (!row) {
    throw new Error(`expected an entry row for "${rowTitle}"`);
  }
  // OverflowMenu's trigger is the one button with aria-haspopup="menu" — a
  // stable selector regardless of a row's other action buttons (e.g. a
  // folder's "+") or their relative order.
  const overflow = row.querySelector('button[aria-haspopup="menu"]');
  if (!overflow) {
    throw new Error(`expected an overflow button on the "${rowTitle}" row`);
  }
  return overflow as HTMLElement;
}

/** Same lookup as overflowButtonFor, but scoped to a specific row title
 *  element rather than found via text (needed when the same title renders
 *  more than once, e.g. a favorited page's Favorites row and Workspace row). */
function overflowButtonForEntry(rowTitleElement: HTMLElement): HTMLElement {
  const row = rowTitleElement.closest('.entry');
  if (!row) {
    throw new Error('expected an entry row for the given title element');
  }
  const overflow = row.querySelector('button[aria-haspopup="menu"]');
  if (!overflow) {
    throw new Error('expected an overflow button on the given row');
  }
  return overflow as HTMLElement;
}

describe('Sidebar Notes: keyboard tree', () => {
  it('uses every visible row and its native controls without activating on focus', () => {
    const folder = makeFolder('f', ROOT + '/Folder');
    const childFolder = { ...makeFolder('c', ROOT + '/Folder/Child'), parentId: 'f' };
    const deps = setup([folder, childFolder], [makePage('n', ROOT + '/Note.md')]);
    deps.workspace.setFolderExpanded('f', false);
    const onOpen = vi.fn();
    const onOpenFolder = vi.fn();
    const callbacks = { onOpen, onOpenFolder };
    const view = renderNotes(deps, callbacks);
    const row = (title: string) => screen.getByText(title).closest<HTMLElement>('.entry')!;
    const root = row('Folder');
    const note = row('Note');
    const controls = () => Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
    const header = screen.getByText('Folders').closest<HTMLElement>('.section-header')!;
    expect(header.tabIndex).toBe(0);
    expect([...header.querySelectorAll<HTMLButtonElement>('button')].map(button => [button.getAttribute('aria-label'), button.tabIndex]))
      .toEqual([['New folder', 0], ['Folders actions', 0]]);
    expect(header.querySelector('.section-header__caret')?.getAttribute('aria-hidden')).toBe('true');
    expect(root).toHaveAttribute('tabindex', '0');
    expect(note).toHaveAttribute('tabindex', '0');
    expect(controls().map(button => button.getAttribute('aria-label'))).toEqual(['Expand folder', 'New note', 'More actions']);
    expect(controls().map(button => button.tabIndex)).toEqual([0, 0, 0]);
    expect(overflowButtonFor('Note')).toHaveAttribute('tabindex', '0');
    const scope = root.closest<HTMLElement>('[data-item-selection-scope]')!;
    act(() => scope.focus());
    fireEvent.keyDown(scope, { key: 'ArrowDown' });
    expect(root).toHaveFocus();
    fireEvent.keyDown(root, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(root, { key: 'ArrowRight', keyCode: 229 });
    expect(deps.workspace.isFolderExpanded('f')).toBe(false);
    fireEvent.keyDown(root, { key: 'ArrowRight' });
    expect(deps.workspace.isFolderExpanded('f')).toBe(true);
    expect(root).toHaveFocus();
    view.rerender(notesElement(deps, callbacks));
    const child = row('Child');
    expect(controls()[0]).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(root, { key: 'ArrowRight' });
    expect(child).toHaveFocus();
    expect(root).toHaveAttribute('tabindex', '0');
    expect(controls().map(button => button.tabIndex)).toEqual([0, 0, 0]);
    expect(child.querySelector('button.caret-slot')).toBeDisabled();
    fireEvent.keyDown(child, { key: 'ArrowLeft' });
    expect(root).toHaveFocus();
    fireEvent.keyDown(root, { key: 'ArrowDown' });
    expect(child).toHaveFocus();
    fireEvent.keyDown(child, { key: 'End' });
    expect(note).toHaveFocus();
    expect(overflowButtonFor('Note')).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(note, { key: 'ArrowDown' });
    expect(note).toHaveFocus();
    fireEvent.keyDown(note, { key: 'Home' });
    expect(root).toHaveFocus();
    const add = controls()[1]!;
    act(() => add.focus());
    fireEvent.keyDown(add, { key: 'ArrowDown' });
    expect(add).toHaveFocus();
    expect(onOpen).not.toHaveBeenCalled();
    expect(onOpenFolder).not.toHaveBeenCalled();
    act(() => root.focus());
    fireEvent.keyDown(root, { key: 'ArrowLeft' });
    expect(deps.workspace.isFolderExpanded('f')).toBe(false);
    view.rerender(notesElement(deps, callbacks));
    expect(screen.queryByText('Child')).not.toBeInTheDocument();
    fireEvent.keyDown(root, { key: 'Enter' });
    expect(onOpenFolder).toHaveBeenCalledTimes(1);
    expect(onOpenFolder).toHaveBeenCalledWith('f');
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('Sidebar Notes: focus recovery', () => {
  it('recovers visible neighbours on external collapse and the existing header on section closure', async () => {
    const folder = makeFolder('f', ROOT + '/Folder');
    const child = { ...makeFolder('c', ROOT + '/Folder/Child'), parentId: 'f' };
    const deps = setup([folder, child], [makePage('n', ROOT + '/Note.md')]);
    const onOpen = vi.fn();
    const onOpenFolder = vi.fn();
    const callbacks = { onOpen, onOpenFolder };
    const view = renderNotes(deps, callbacks);
    const row = (title: string) => screen.getByText(title).closest<HTMLElement>('.entry')!;
    act(() => row('Child').focus());
    deps.workspace.setFolderExpanded('f', false);
    view.rerender(notesElement(deps, callbacks));
    expect(screen.queryByText('Child')).not.toBeInTheDocument();
    await waitFor(() => expect(row('Note')).toHaveFocus());
    expect(row('Note')).toHaveAttribute('aria-pressed', 'false');
    deps.workspace.setSectionExpanded('folders', false);
    view.rerender(notesElement(deps, callbacks));
    await waitFor(() => expect(row('Folders')).toHaveFocus());
    expect(screen.queryByText('Note')).not.toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
    expect(onOpenFolder).not.toHaveBeenCalled();
  });
});

describe('Sidebar Notes: Assets shortcut', () => {
  it('is visible in the Notes sidebar, rendered in the navigation area (.view--navigation) alongside New/Inbox/Templates — not inside the Workspace/content area', () => {
    const deps = setup([]);

    const { container } = renderNotes(deps);

    const assetsRow = screen.getByText('Assets').closest('.entry');
    if (!assetsRow) {
      throw new Error('expected an entry row for Assets');
    }

    expect(assetsRow.closest('.view--navigation')).not.toBeNull();
    expect(assetsRow.closest('.view--content')).toBeNull();

    // Same navigation list as the other fixed shortcuts, not a second,
    // Assets-only navigation section.
    const navigation = container.querySelector('.view--navigation');
    expect(navigation?.textContent).toContain('New');
    expect(navigation?.textContent).toContain('Inbox');
    expect(navigation?.textContent).toContain('Templates');
    expect(navigation?.textContent).toContain('Assets');
  });

  it('uses the layers icon', () => {
    const deps = setup([]);

    renderNotes(deps);

    const row = screen.getByText('Assets').closest('.entry');
    if (!row) {
      throw new Error('expected an entry row for Assets');
    }

    const { container: reference } = render(<AppIcon icon="layers" />);

    expect(row.querySelector('.app-icon svg')?.outerHTML).toBe(
      reference.querySelector('.app-icon svg')?.outerHTML
    );
  });

  it('clicking it opens the Assets destination via NavigationRouter.openAssets', () => {
    const deps = setup([]);

    renderNotes(deps);

    fireEvent.click(screen.getByText('Assets'));

    expect(deps.navigation.openAssets).toHaveBeenCalledTimes(1);
  });
});

describe('Sidebar Notes: only one row menu is open at a time', () => {
  it("opening a second row's menu closes the first", () => {
    const folderA = makeFolder('folder-a', `${ROOT}/Alpha`);
    const folderB = makeFolder('folder-b', `${ROOT}/Beta`);
    const deps = setup([folderA, folderB]);

    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Alpha'));
    expect(screen.getAllByText('Move to archive')).toHaveLength(1);

    fireEvent.click(overflowButtonFor('Beta'));

    // Still exactly one Archive item rendered — Alpha's menu closed when
    // Beta's opened, rather than both being open simultaneously.
    expect(screen.getAllByText('Move to archive')).toHaveLength(1);
  });

  it("clicking the same row's overflow button again closes its own menu", () => {
    const folderA = makeFolder('folder-a', `${ROOT}/Alpha`);
    const deps = setup([folderA]);

    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Alpha'));
    expect(screen.queryByText('Move to archive')).toBeInTheDocument();

    fireEvent.click(overflowButtonFor('Alpha'));
    expect(screen.queryByText('Move to archive')).not.toBeInTheDocument();
  });
});

describe("Sidebar Notes: a favorited page's Favorites row and Workspace row have independent menu state", () => {
  it("opening the Favorites row's overflow menu does not also open the Workspace row's menu for the same page ID", () => {
    // A favorited root-level page renders twice — once under Favorites,
    // once under Workspace — both referencing the same page ID. Each is
    // still its own Entry instance and must own its own menu state.
    const page = makePage('page-a', `${ROOT}/Idea.md`, { favorite: true });
    const deps = setup([], [page]);

    renderNotes(deps);

    const rows = screen.getAllByText('Idea');
    expect(rows).toHaveLength(2);
    const [favoritesRow, workspaceRow] = rows as [HTMLElement, HTMLElement];

    fireEvent.click(overflowButtonForEntry(favoritesRow));

    // Only the Favorites row's menu opened — a single Archive item, not two
    // (two would mean the Workspace row for the same page ID opened too).
    expect(screen.getAllByText('Move to archive')).toHaveLength(1);

    // The Workspace row's own overflow button opens its own menu on top of
    // the still-open Favorites one — proving the two are independently
    // owned, not just coincidentally closed a moment ago. (If both were
    // still driven by one shared "which id is open" boolean, this second
    // click would have no visible effect beyond what the first already
    // caused.)
    fireEvent.click(overflowButtonForEntry(workspaceRow));
    expect(screen.getAllByText('Move to archive')).toHaveLength(2);
  });
});

// Favorites shows the SAME resource-action menu as the resource anywhere else (ADR-048) — one surface
// profile, the same handlers, the same inline rename — so nothing drifts between a favorite and its
// tree row.
describe('Sidebar Notes: a favorited resource has the same actions as the resource itself', () => {
  const menuLabels = (menu: HTMLElement) =>
    Array.from(menu.querySelectorAll('[role="menuitem"]')).map((item) => item.textContent?.trim());
  const favoriteFolder = (id: string, path: string): Folder => {
    const folder = makeFolder(id, path);
    return { ...folder, metadata: { ...folder.metadata, favorite: true } };
  };

  it('a favorited Note offers Rename, and the menu (order and dividers included) equals its tree row\'s', () => {
    const page = makePage('page-a', `${ROOT}/Idea.md`, { favorite: true });
    renderNotes(setup([], [page]));
    const [favoritesRow, treeRow] = screen.getAllByText('Idea') as [HTMLElement, HTMLElement];

    fireEvent.click(overflowButtonForEntry(favoritesRow));
    fireEvent.click(overflowButtonForEntry(treeRow));
    const [favoritesMenu, treeMenu] = screen.getAllByRole('menu') as [HTMLElement, HTMLElement];

    expect(menuLabels(favoritesMenu)).toContain('Rename');
    expect(menuLabels(favoritesMenu)).toEqual(menuLabels(treeMenu));
    expect(favoritesMenu.querySelectorAll('.menu__divider').length).toBe(treeMenu.querySelectorAll('.menu__divider').length);
  });

  it('a favorited Folder offers Rename, and its menu equals its tree row\'s', () => {
    renderNotes(setup([favoriteFolder('folder-1', `${ROOT}/Projects`)]));
    const [favoritesRow, treeRow] = screen.getAllByText('Projects') as [HTMLElement, HTMLElement];

    fireEvent.click(overflowButtonForEntry(favoritesRow));
    fireEvent.click(overflowButtonForEntry(treeRow));
    const [favoritesMenu, treeMenu] = screen.getAllByRole('menu') as [HTMLElement, HTMLElement];

    expect(menuLabels(favoritesMenu)).toContain('Rename');
    expect(menuLabels(favoritesMenu)).toEqual(menuLabels(treeMenu));
  });

  it('a favorited Template offers Rename and Move — and, like every Template, no Save as template', () => {
    const templates = makeFolder('templates', `${ROOT}/Templates`);
    const template = { ...makePage('tpl-1', `${ROOT}/Templates/Standup.md`, { favorite: true }), parentId: 'templates' };
    renderNotes(setup([templates], [template]));

    fireEvent.click(overflowButtonFor('Standup'));
    const labels = menuLabels(screen.getByRole('menu'));

    expect(labels).toContain('Rename');
    expect(labels).toContain('Move to…');
    expect(labels).not.toContain('Save as template');
    expect(labels).toContain('Remove from favorites');
  });

  it('Rename on a favorited Note renames the underlying page, in the Favorites row only', () => {
    const page = makePage('page-a', `${ROOT}/Idea.md`, { favorite: true });
    const deps = setup([], [page]);
    const commitSpy = vi.spyOn(deps.pageOperations, 'commitTitle');
    const saveSpy = vi.spyOn(deps.pageOperations, 'requestTitleSave').mockResolvedValue(undefined);
    renderNotes(deps);
    const [favoritesRow] = screen.getAllByText('Idea') as [HTMLElement, HTMLElement];

    fireEvent.click(overflowButtonForEntry(favoritesRow));
    fireEvent.click(screen.getByText('Rename'));

    // One edit field — the tree row for the same page is not also in edit mode.
    const field = screen.getByRole('textbox');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    fireEvent.input(field, { target: { textContent: 'Idea 2' } });
    fireEvent.blur(field);

    expect(commitSpy).toHaveBeenCalledWith('page-a', 'Idea 2');
    expect(saveSpy).toHaveBeenCalledWith('page-a');
  });

  it('Rename on a favorited Folder renames the underlying folder, in the Favorites row only', () => {
    const deps = setup([favoriteFolder('folder-1', `${ROOT}/Projects`)]);
    const commitSpy = vi.spyOn(deps.folderOperations, 'commitName');
    const saveSpy = vi.spyOn(deps.folderOperations, 'requestNameSave').mockResolvedValue(undefined);
    renderNotes(deps);
    const [favoritesRow] = screen.getAllByText('Projects') as [HTMLElement, HTMLElement];

    fireEvent.click(overflowButtonForEntry(favoritesRow));
    fireEvent.click(screen.getByText('Rename'));

    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    fireEvent.input(screen.getByRole('textbox'), { target: { textContent: 'Work' } });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(commitSpy).toHaveBeenCalledWith('folder-1', 'Work');
    expect(saveSpy).toHaveBeenCalledWith('folder-1');
  });
});

// Section headers are disclosure controls only (Section.Header.tsx's
// isTitleToggle): clicking the header row — or its caret — expands/collapses
// and never navigates. The Workspace/Favorites Collection pages are not
// opened from here.
describe('Sidebar Notes: the "Folders" section header only expands/collapses', () => {
  function headerOf(): HTMLElement {
    return screen
      .getByText('Folders')
      .closest('.section-header') as HTMLElement;
  }

  it('clicking the title toggles the section (collapse, then expand) and never calls openWorkspace()', () => {
    // Non-empty list, deliberately — see Section.test.tsx on isEmpty defaults.
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    // Production re-renders on workspace change via Sidebar.tsx's
    // useWorkspace(); rerender() stands in for it here.
    const { rerender } = renderNotes(deps);

    expect(deps.workspace.isSectionExpanded('folders')).toBe(true);
    expect(screen.queryByText('Alpha')).not.toBeNull();

    fireEvent.click(screen.getByText('Folders'));
    rerender(notesElement(deps));
    expect(deps.workspace.isSectionExpanded('folders')).toBe(false);
    expect(screen.queryByText('Alpha')).toBeNull();
    expect(headerOf().getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(screen.getByText('Folders'));
    rerender(notesElement(deps));
    expect(deps.workspace.isSectionExpanded('folders')).toBe(true);
    expect(screen.queryByText('Alpha')).not.toBeNull();
    expect(headerOf().getAttribute('aria-expanded')).toBe('true');

    expect(deps.navigation.openWorkspace).not.toHaveBeenCalled();
  });

  it('clicking the decorative caret bubbles to the header exactly once, without navigating', () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    const { rerender } = renderNotes(deps);

    fireEvent.click(
      headerOf().querySelector('.section-header__caret') as HTMLElement
    );
    rerender(notesElement(deps));

    expect(deps.workspace.isSectionExpanded('folders')).toBe(false);
    expect(deps.navigation.openWorkspace).not.toHaveBeenCalled();
  });

  it('is keyboard-operable: Enter on the focused header toggles it', () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    renderNotes(deps);

    fireEvent.keyDown(headerOf(), { key: 'Enter' });

    expect(deps.workspace.isSectionExpanded('folders')).toBe(false);
    expect(deps.navigation.openWorkspace).not.toHaveBeenCalled();
  });

  it("the header's '+' action creates a folder and does not toggle the section or navigate", () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    renderNotes(deps);

    fireEvent.click(
      headerOf().querySelector('.entry__actions button') as HTMLElement
    );

    expect(deps.workspace.isSectionExpanded('folders')).toBe(true);
    expect(deps.navigation.openWorkspace).not.toHaveBeenCalled();
  });

  it('clicking a child note still opens it', () => {
    const page = makePage('page-a', `${ROOT}/Idea.md`);
    const deps = setup([], [page]);
    const onOpen = vi.fn();
    render(notesElement(deps, { onOpen }));

    fireEvent.click(screen.getByText('Idea'));

    expect(onOpen).toHaveBeenCalledWith('page-a');
  });
});

describe('Sidebar Notes: the "Favorites" section header only expands/collapses', () => {
  it('clicking it toggles the section and never calls openFavorites()', () => {
    const page = makePage('page-a', `${ROOT}/Idea.md`, { favorite: true });
    const deps = setup([], [page]);
    const { rerender } = renderNotes(deps);

    expect(deps.workspace.isSectionExpanded('favorites')).toBe(true);

    fireEvent.click(screen.getByText('Favorites'));
    rerender(notesElement(deps));
    expect(deps.workspace.isSectionExpanded('favorites')).toBe(false);

    fireEvent.click(screen.getByText('Favorites'));
    rerender(notesElement(deps));
    expect(deps.workspace.isSectionExpanded('favorites')).toBe(true);

    expect(deps.navigation.openFavorites).not.toHaveBeenCalled();
  });
});

describe('Sidebar Notes: the global New shortcut always creates in Inbox', () => {
  const INBOX_ID = 'inbox-folder-id';

  function clickNew(deps: ReturnType<typeof setup>) {
    const ensure = vi
      .spyOn(deps.folderOperations, 'ensureReservedFolder')
      .mockResolvedValue({ id: INBOX_ID } as Folder);
    const openDraft = vi
      .spyOn(deps.pageOperations, 'openDraft')
      .mockResolvedValue('draft-1');
    renderNotes(deps);
    fireEvent.click(screen.getByTestId(testIds.sidebar.createNoteButton));
    return { ensure, openDraft };
  }

  it('resolves Inbox through ensureReservedFolder and opens a draft in it (not root)', async () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    const { ensure, openDraft } = clickNew(deps);

    await waitFor(() => expect(openDraft).toHaveBeenCalledTimes(1));
    expect(ensure).toHaveBeenCalledWith('inbox');
    expect(openDraft).toHaveBeenCalledWith({ folderId: INBOX_ID });
  });

  it('still targets Inbox when another folder is the active one', async () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    deps.workspace.openFolder('folder-a');
    const { openDraft } = clickNew(deps);

    await waitFor(() => expect(openDraft).toHaveBeenCalledTimes(1));
    expect(openDraft).toHaveBeenCalledWith({ folderId: INBOX_ID });
  });

  it('still targets Inbox when a Collection page (filtered view) is open', async () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    deps.workspace.openFilteredView({ kind: 'workspace' });
    const { openDraft } = clickNew(deps);

    await waitFor(() => expect(openDraft).toHaveBeenCalledTimes(1));
    expect(openDraft).toHaveBeenCalledWith({ folderId: INBOX_ID });
  });

  it("a folder row's own + still creates in that folder, not Inbox", () => {
    const deps = setup([makeFolder('folder-a', `${ROOT}/Alpha`)]);
    const ensure = vi.spyOn(deps.folderOperations, 'ensureReservedFolder');
    const openDraft = vi
      .spyOn(deps.pageOperations, 'openDraft')
      .mockResolvedValue('draft-1');
    renderNotes(deps);

    const row = screen.getByText('Alpha').closest('.entry') as HTMLElement;
    fireEvent.click(row.querySelector('.entry__actions button') as HTMLElement);

    expect(openDraft).toHaveBeenCalledWith({ folderId: 'folder-a' });
    expect(ensure).not.toHaveBeenCalled();
  });
});

describe('Sidebar Notes: empty-vault detection considers root resources', () => {
  it('a vault with only a root-level resource (no folders, no pages) does not default the Workspace section to collapsed', () => {
    const resource = makeResource({
      id: 'resource-1',
      name: 'photo.png',
      parentId: null,
    });
    const deps = setup([], [], [resource]);

    renderNotes(deps);

    // If isFoldersEmpty wrongly ignored root resources, Section would
    // default to collapsed (isEmpty && !hasBeenToggled) and render no
    // children at all — the resource row would not be in the document.
    expect(screen.getByText('photo')).toBeInTheDocument();
  });
});

describe('Sidebar Notes: an empty Folders section explains itself', () => {
  const MESSAGE = 'Create a folder to keep your notes organized';

  it('shows the hint (not collapsed away) when the vault has no folders, pages or files', () => {
    renderNotes(setup([]));

    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
  });

  it('is plain text, not a button — the section\'s "+" is the way to create', () => {
    renderNotes(setup([]));

    expect(
      screen.queryByRole('button', { name: MESSAGE })
    ).not.toBeInTheDocument();
    expect(screen.queryByText('New folder')).not.toBeInTheDocument();
  });

  it('requests the shared New folder dialog from the Folders plus without creating an inline row', () => {
    const deps = setup([]);
    const onRequestNewFolder = vi.fn();
    const create = vi.spyOn(deps.folderOperations, 'create');
    renderNotes(deps, { onRequestNewFolder });

    fireEvent.click(screen.getByRole('button', { name: 'New folder' }));

    expect(onRequestNewFolder).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('is not shown once the section has anything in it', () => {
    renderNotes(setup([makeFolder('folder-a', `${ROOT}/Alpha`)]));

    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  });
});

// No "Sidebar Notes: folder delete wiring" describe block — the sidebar
// folder menu never includes a 'delete' item (deletion-UX product
// decision), so there is nothing here to dispatch. Permanent Delete moved
// entirely to the topbar — see
// app/layouts/page/topbar/ResourceTopBarActions.test.tsx.

describe('Sidebar Notes: Duplicate leaves the current selection untouched', () => {
  it("a note row's Duplicate calls PageOperations.duplicate but never opens or selects the result", async () => {
    const page = makePage('page-a', `${ROOT}/Idea.md`);
    const deps = setup([], [page]);
    const duplicateSpy = vi
      .spyOn(deps.pageOperations, 'duplicate')
      .mockResolvedValue('page-copy');
    const openSpy = vi.spyOn(deps.pageOperations, 'open');
    const onOpen = vi.fn();

    renderNotes(deps, { onOpen });

    fireEvent.click(overflowButtonFor('Idea'));
    fireEvent.click(screen.getByText('Duplicate'));

    await Promise.resolve();
    await Promise.resolve();

    expect(duplicateSpy).toHaveBeenCalledWith('page-a');
    expect(openSpy).not.toHaveBeenCalled();
    // The row's own click handler must not have fired either — clicking a
    // menu item bubbling into the row's onClick was the actual bug (see
    // OverflowMenu.test.tsx's matching regression test).
    expect(onOpen).not.toHaveBeenCalled();
    // Nothing was ever selected — the sidebar's Duplicate never navigates.
    expect(deps.workspace.activePageId).toBeNull();
  });

  it("regression: Note A open, sidebar-duplicating Note B leaves Note A open (the reported bug — Note B's own row was incorrectly opening)", async () => {
    const noteA = makePage('page-a', `${ROOT}/Note A.md`);
    const noteB = makePage('page-b', `${ROOT}/Note B.md`);
    const deps = setup([], [noteA, noteB]);
    vi.spyOn(deps.pageOperations, 'duplicate').mockResolvedValue('page-b-copy');
    const onOpen = vi.fn((pageId: string) => {
      // Mirrors production's real wiring (Sidebar.tsx: onOpen={(id) =>
      // pageOperations.open(id)}) closely enough to prove the row's
      // onClick never fires for a menu selection: if it did, this would
      // switch the active page away from Note A.
      deps.workspace.openPage(pageId);
    });

    // Note A is the currently open page — the state the bug clobbered.
    deps.workspace.openPage('page-a');

    renderNotes(deps, { onOpen });

    fireEvent.click(overflowButtonFor('Note B'));
    fireEvent.click(screen.getByText('Duplicate'));

    await Promise.resolve();
    await Promise.resolve();

    expect(onOpen).not.toHaveBeenCalled();
    expect(deps.workspace.activePageId).toBe('page-a');
  });
});

// Consistency fix: one confirmation mechanism (the shared Confirmation/
// Dialog surface, never window.confirm()), one domain operation regardless
// of entry point, and no resurrection of navigation.openWorkspace() as a
// destructive-action fallback. Delete has no sidebar entry point any more
// (deletion-UX product decision) — the delete-specific cases this
// describe block used to cover moved to
// app/layouts/page/topbar/ResourceTopBarActions.test.tsx.
describe('Sidebar Notes: archive confirmation consistency', () => {
  it('note archive calls PageOperations.archive() directly, with no confirmation dialog', () => {
    const page = makePage('page-1', `${ROOT}/Note.md`);
    const deps = setup([], [page]);
    const archiveSpy = vi
      .spyOn(deps.pageOperations, 'archive')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Note'));
    fireEvent.click(screen.getByText('Move to archive'));

    expect(archiveSpy).toHaveBeenCalledWith('page-1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('empty folder archive calls FolderOperations.archive() directly, with no confirmation dialog', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const deps = setup([folder]);
    const archiveSpy = vi
      .spyOn(deps.folderOperations, 'archive')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Projects'));
    fireEvent.click(screen.getByText('Move to archive'));

    expect(archiveSpy).toHaveBeenCalledWith('folder-1');
    expect(screen.queryByText(/Move this folder to Archive/)).toBeNull();
  });

  it('non-empty folder archive: shows the shared Confirmation dialog, Cancel does not archive', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const note = {
      ...makePage('page-1', `${ROOT}/Projects/Note.md`),
      parentId: 'folder-1',
    };
    const deps = setup([folder], [note]);
    const archiveSpy = vi
      .spyOn(deps.folderOperations, 'archive')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Projects'));
    fireEvent.click(screen.getByText('Move to archive'));

    expect(archiveSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Move this folder to archive?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(archiveSpy).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Move this folder to archive?')
    ).not.toBeInTheDocument();
  });

  it('non-empty folder archive: Confirm invokes FolderOperations.archive()', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const note = {
      ...makePage('page-1', `${ROOT}/Projects/Note.md`),
      parentId: 'folder-1',
    };
    const deps = setup([folder], [note]);
    const archiveSpy = vi
      .spyOn(deps.folderOperations, 'archive')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Projects'));
    fireEvent.click(screen.getByText('Move to archive'));
    const confirmButtons = screen.getAllByRole('button', {
      name: 'Move to archive',
    });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);

    expect(archiveSpy).toHaveBeenCalledWith('folder-1');
    expect(
      screen.queryByText('Move this folder to archive?')
    ).not.toBeInTheDocument();
  });

  it('never calls navigation.openWorkspace() for any archive flow — the deprecated fallback must not resurface', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const note = {
      ...makePage('page-1', `${ROOT}/Projects/Note.md`),
      parentId: 'folder-1',
    };
    const deps = setup([folder], [note]);
    vi.spyOn(deps.folderOperations, 'archive').mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Projects'));
    fireEvent.click(screen.getByText('Move to archive'));
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Move to archive' }).at(-1)!
    );

    expect(deps.navigation.openWorkspace).not.toHaveBeenCalled();
  });
});

describe('Sidebar Notes: overflow → Rename focus transition', () => {
  // Regression: the overflow menu's own "return focus to trigger on
  // close" accessibility behavior (useOverlayFocus) used to run *after*
  // the newly-mounted EditableText's autoFocus (React always finishes
  // every layout effect before any passive effect in the same commit),
  // silently stealing focus back and ending the rename session before the
  // user could type anything. Fixed generically in OverflowMenu/Overlay
  // (opensInlineEdit + suppressReturnFocusRef) — these confirm both a
  // Note and a Folder row (the two existing "Rename" consumers besides
  // Tag) actually benefit from it, not just Tag.
  it('a Note row: clicking Rename leaves the EditableText mounted and focused, caret at the end', () => {
    const note = makePage('page-1', `${ROOT}/Meeting notes.md`);
    const deps = setup([], [note]);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Meeting notes'));
    fireEvent.click(screen.getByText('Rename'));

    const field = screen.getByRole('textbox');
    expect(field).toBe(document.activeElement);
    const selection = window.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(selection?.anchorOffset).toBe('Meeting notes'.length);
  });

  it('a Folder row: clicking Rename leaves the EditableText mounted and focused, caret at the end', () => {
    const folder = makeFolder('folder-1', `${ROOT}/Projects`);
    const deps = setup([folder]);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('Projects'));
    fireEvent.click(screen.getByText('Rename'));

    const field = screen.getByRole('textbox');
    expect(field).toBe(document.activeElement);
    const selection = window.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(selection?.anchorOffset).toBe('Projects'.length);
  });

  it('a Resource row: clicking Rename leaves the EditableText mounted and focused, seeded with the extension-free name', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const deps = setup([], [], [resource]);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));
    fireEvent.click(screen.getByText('Rename'));

    const field = screen.getByRole('textbox');
    expect(field).toBe(document.activeElement);
    expect(field).toHaveTextContent('floorplan');
  });
});

describe('Sidebar Notes: Resource menu — exactly Rename, Move to, and Archive', () => {
  it('the overflow menu contains exactly Rename, Move to, and Archive, nothing else', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const deps = setup([], [], [resource]);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));

    expect(screen.getByText('Rename')).toBeInTheDocument();
    expect(screen.getByText('Move to…')).toBeInTheDocument();
    expect(screen.getByText('Move to archive')).toBeInTheDocument();
    expect(screen.queryByText('Add to favorites')).toBeNull();
    expect(screen.queryByText('Remove from favorites')).toBeNull();
    expect(screen.queryByText('Restore')).toBeNull();
    expect(screen.queryByText('Delete permanently')).toBeNull();
    expect(screen.queryByText('Duplicate')).toBeNull();
    expect(screen.queryByText('Change icon')).toBeNull();
  });

  it('a pdf resource shows the same overflow menu as an image resource', () => {
    const resource = makeResource({
      id: 'resource-1',
      kind: 'pdf',
      name: 'contract.pdf',
    });
    const deps = setup([], [], [resource]);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('contract'));

    expect(screen.getByText('Rename')).toBeInTheDocument();
    expect(screen.getByText('Move to…')).toBeInTheDocument();
    expect(screen.getByText('Move to archive')).toBeInTheDocument();
  });
});

describe('Sidebar Notes: Resource move', () => {
  it('selecting Move to… opens the same picker, rooted at Assets, and choosing a destination calls ResourceOperations.moveResource', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const assets = makeFolder('assets', `${ROOT}/Assets`);
    const images = { ...makeFolder('assets-images', `${ROOT}/Assets/Images`), parentId: 'assets' };
    const projects = makeFolder('folder-1', `${ROOT}/Projects`);
    const deps = setup([assets, images, projects], [], [resource]);
    const moveSpy = vi
      .spyOn(deps.resourceOperations, 'moveResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));
    fireEvent.click(screen.getByText('Move to…'));
    const picker = document.querySelector<HTMLElement>('.picker-list')!;

    // Assets root first, then only its own folders — no ordinary folder, no vault root.
    // ("Assets" appears as the root row and as the path under its subfolder.)
    expect(within(picker).getAllByText('Assets').length).toBeGreaterThan(0);
    expect(within(picker).queryByText('Projects')).not.toBeInTheDocument();
    expect(within(picker).queryByText('Home')).not.toBeInTheDocument();

    fireEvent.click(within(picker).getByText('Images'));

    expect(moveSpy).toHaveBeenCalledWith('resource-1', 'assets-images');
  });

  it('choosing the Assets root moves the asset to the Assets folder itself', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const assets = makeFolder('assets', `${ROOT}/Assets`);
    const deps = setup([assets], [], [resource]);
    const moveSpy = vi
      .spyOn(deps.resourceOperations, 'moveResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));
    fireEvent.click(screen.getByText('Move to…'));
    fireEvent.click(within(document.querySelector<HTMLElement>('.picker-list')!).getByText('Assets'));

    expect(moveSpy).toHaveBeenCalledWith('resource-1', 'assets');
  });
});

describe('Sidebar Notes: Resource rename', () => {
  it('confirming a rename calls ResourceOperations.renameResource with the resource id and the extension-free logical name typed', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const deps = setup([], [], [resource]);
    const renameSpy = vi
      .spyOn(deps.resourceOperations, 'renameResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));
    fireEvent.click(screen.getByText('Rename'));

    const field = screen.getByRole('textbox');
    fireEvent.input(field, { target: { textContent: 'blueprint' } });
    fireEvent.blur(field);

    expect(renameSpy).toHaveBeenCalledWith('resource-1', 'blueprint');
  });

  it('cancel (Escape) does not call renameResource', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const deps = setup([], [], [resource]);
    const renameSpy = vi
      .spyOn(deps.resourceOperations, 'renameResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));
    fireEvent.click(screen.getByText('Rename'));

    const field = screen.getByRole('textbox');
    fireEvent.input(field, { target: { textContent: 'blueprint' } });
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(renameSpy).not.toHaveBeenCalled();
  });

  it('a pdf resource supports rename the same way an image resource does', () => {
    const resource = makeResource({
      id: 'resource-1',
      kind: 'pdf',
      name: 'contract.pdf',
    });
    const deps = setup([], [], [resource]);
    const renameSpy = vi
      .spyOn(deps.resourceOperations, 'renameResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('contract'));
    fireEvent.click(screen.getByText('Rename'));

    const field = screen.getByRole('textbox');
    fireEvent.input(field, { target: { textContent: 'signed-contract' } });
    fireEvent.blur(field);

    expect(renameSpy).toHaveBeenCalledWith('resource-1', 'signed-contract');
  });
});

describe('Sidebar Notes: Resource archive', () => {
  it('selecting Archive calls ResourceOperations.archiveResource with the resource id, no confirmation dialog', () => {
    const resource = makeResource({ id: 'resource-1', name: 'floorplan.png' });
    const deps = setup([], [], [resource]);
    const archiveSpy = vi
      .spyOn(deps.resourceOperations, 'archiveResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('floorplan'));
    fireEvent.click(screen.getByText('Move to archive'));

    expect(archiveSpy).toHaveBeenCalledWith('resource-1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a pdf resource supports archive the same way an image resource does', () => {
    const resource = makeResource({
      id: 'resource-1',
      kind: 'pdf',
      name: 'contract.pdf',
    });
    const deps = setup([], [], [resource]);
    const archiveSpy = vi
      .spyOn(deps.resourceOperations, 'archiveResource')
      .mockResolvedValue(undefined);
    renderNotes(deps);

    fireEvent.click(overflowButtonFor('contract'));
    fireEvent.click(screen.getByText('Move to archive'));

    expect(archiveSpy).toHaveBeenCalledWith('resource-1');
  });
});

describe('Sidebar Notes: Resource existing behavior unchanged', () => {
  it('clicking an image resource row still opens the existing image overlay wiring (onOpenResource)', () => {
    const resource = makeResource({
      id: 'resource-1',
      kind: 'image',
      name: 'photo.png',
    });
    const deps = setup([], [], [resource]);
    const onOpenResource = vi.fn();

    render(
      <Notes
        vault={deps.vault}
        query={deps.query}
        workspace={deps.workspace}
        navigation={deps.navigation}
        pageOperations={deps.pageOperations}
        folderOperations={deps.folderOperations}
        resourceOperations={deps.resourceOperations}
        effectivePageState={deps.effectivePageState}
        membershipSelector={deps.membershipSelector}
        onOpen={vi.fn()}
        onOpenFolder={vi.fn()}
        onRequestNewFolder={vi.fn()}
        onOpenDraft={vi.fn()}
        onOpenResource={onOpenResource}
      />
    );

    fireEvent.click(screen.getByText('photo').closest('.entry')!);

    expect(onOpenResource).toHaveBeenCalledWith(resource);
  });

  it('clicking a pdf resource row invokes onOpenResource, reaching the PdfOverlay wiring', () => {
    const resource = makeResource({
      id: 'resource-1',
      kind: 'pdf',
      name: 'contract.pdf',
    });
    const deps = setup([], [], [resource]);
    const onOpenResource = vi.fn();

    render(
      <Notes
        vault={deps.vault}
        query={deps.query}
        workspace={deps.workspace}
        navigation={deps.navigation}
        pageOperations={deps.pageOperations}
        folderOperations={deps.folderOperations}
        resourceOperations={deps.resourceOperations}
        effectivePageState={deps.effectivePageState}
        membershipSelector={deps.membershipSelector}
        onOpen={vi.fn()}
        onOpenFolder={vi.fn()}
        onRequestNewFolder={vi.fn()}
        onOpenDraft={vi.fn()}
        onOpenResource={onOpenResource}
      />
    );

    fireEvent.click(screen.getByText('contract').closest('.entry')!);

    expect(onOpenResource).toHaveBeenCalledWith(resource);
  });
});

describe('Sidebar Notes: revealPageId ("Reveal in Clutter")', () => {
  // The real app (Sidebar.tsx) wraps Notes in `useWorkspace`, which
  // re-renders on every `workspace.notify()` — including the notify the
  // reveal effect's own `setFolderExpanded` calls trigger, which is what
  // lets the second render actually show the just-expanded folder's
  // children. Rendering `<Notes>` directly (as `notesElement` does
  // elsewhere in this file) skips that subscription entirely, so any
  // test that needs the post-expand re-render to actually happen must
  // render through this wrapper instead.
  function ReactiveNotes({
    deps,
    overrides,
  }: {
    deps: ReturnType<typeof setup>;
    overrides?: Parameters<typeof notesElement>[1];
  }) {
    const workspace = useWorkspace(deps.workspace);
    return notesElement({ ...deps, workspace }, overrides);
  }

  function makeNestedFolders(): Folder[] {
    const grandparent = makeFolder('grandparent', `${ROOT}/Projects`);
    const parent = {
      ...makeFolder('parent', `${ROOT}/Projects/Work`),
      parentId: 'grandparent',
    };
    return [grandparent, parent];
  }

  it('expands every ancestor folder required to make the revealed note visible', () => {
    const folders = makeNestedFolders();
    const page = {
      ...makePage('p1', `${ROOT}/Projects/Work/Note.md`),
      parentId: 'parent',
    };
    const deps = setup(folders, [page]);
    // Both ancestors start collapsed — folders default to expanded, so
    // this is the only way to actually prove the reveal forces them open
    // rather than merely finding an already-visible row.
    deps.workspace.toggleFolderExpanded('grandparent');
    deps.workspace.toggleFolderExpanded('parent');

    // Mounted first with no reveal pending, then re-rendered with the
    // reveal target — matching the real app, where Sidebar.tsx's
    // useWorkspace subscription is already established long before any
    // "Reveal in Clutter" click, rather than racing to subscribe on the
    // very same mount that triggers the expand.
    const { rerender } = render(
      <ReactiveNotes deps={deps} overrides={{ revealPageId: null }} />
    );
    rerender(<ReactiveNotes deps={deps} overrides={{ revealPageId: 'p1' }} />);

    expect(deps.workspace.isFolderExpanded('grandparent')).toBe(true);
    expect(deps.workspace.isFolderExpanded('parent')).toBe(true);
    expect(screen.getByTestId('sidebar.noteItem.p1')).toBeInTheDocument();
  });

  it.each(['image', 'pdf'] as const)('expands the same tree for a nested %s and highlights its exact resource row', kind => {
    const folders = makeNestedFolders();
    const resource = makeResource({ kind, parentId: 'parent', path: `${ROOT}/Projects/Work/file.${kind === 'image' ? 'png' : 'pdf'}` });
    const deps = setup(folders, [], [resource]);
    const onRevealHandled = vi.fn();
    const { rerender } = render(<ReactiveNotes deps={deps} />);
    rerender(<ReactiveNotes deps={deps} overrides={{ revealTarget: { kind: 'resource', id: resource.id }, onRevealHandled }} />);
    expect(deps.workspace.isFolderExpanded('grandparent')).toBe(true);
    expect(deps.workspace.isFolderExpanded('parent')).toBe(true);
    const row = document.querySelector('[data-sidebar-reveal-id="asset:resource-1"]')!;
    expect(row).toHaveAttribute('data-reveal-highlight', 'visible');
    expect(deps.workspace.activePageId).toBeNull();
    expect(onRevealHandled).toHaveBeenCalledTimes(1);
  });

  it('rejects a managed Assets target that has no Notes tree row rather than leaving an impossible reveal pending', () => {
    const folder = makeFolder('assets', `${ROOT}/Assets`);
    const resource = makeResource({ parentId: folder.id, path: `${folder.path}/photo.png` });
    const deps = setup([folder], [], [resource]);
    const onRevealHandled = vi.fn();
    render(notesElement(deps, { revealTarget: { kind: 'resource', id: resource.id }, onRevealHandled }));
    expect(onRevealHandled).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-sidebar-reveal-id="asset:resource-1"]')).toBeNull();
    expect(deps.workspace.activePageId).toBeNull();
  });

  it('applies the temporary flash-highlight class to the revealed row', () => {
    const folders = makeNestedFolders();
    const page = {
      ...makePage('p1', `${ROOT}/Projects/Work/Note.md`),
      parentId: 'parent',
    };
    const deps = setup(folders, [page]);

    render(notesElement(deps, { revealPageId: 'p1' }));

    const row = screen.getByTestId('sidebar.noteItem.p1');
    expect(row.hasAttribute('data-reveal-highlight')).toBe(true);
    expect(row.getAttribute('data-reveal-highlight') === 'visible').toBe(
      true
    );
  });

  it('calls onRevealHandled once the row has been located and flashed', () => {
    const folders = makeNestedFolders();
    const page = {
      ...makePage('p1', `${ROOT}/Projects/Work/Note.md`),
      parentId: 'parent',
    };
    const deps = setup(folders, [page]);
    const onRevealHandled = vi.fn();

    render(notesElement(deps, { revealPageId: 'p1', onRevealHandled }));

    expect(onRevealHandled).toHaveBeenCalledTimes(1);
  });

  it('never opens the note, selects it, or changes the active page', () => {
    const folders = makeNestedFolders();
    const page = {
      ...makePage('p1', `${ROOT}/Projects/Work/Note.md`),
      parentId: 'parent',
    };
    const deps = setup(folders, [page]);
    const openSpy = vi.spyOn(deps.pageOperations, 'open');

    render(notesElement(deps, { revealPageId: 'p1' }));

    expect(openSpy).not.toHaveBeenCalled();
    expect(deps.workspace.activePageId).toBeNull();
    // Not the "selected/active" treatment — just the temporary flash.
    expect(
      screen
        .getByTestId('sidebar.noteItem.p1')
        .classList.contains('entry-selected')
    ).toBe(false);
  });

  it('does nothing when revealPageId is absent', () => {
    const folders = makeNestedFolders();
    const page = {
      ...makePage('p1', `${ROOT}/Projects/Work/Note.md`),
      parentId: 'parent',
    };
    const deps = setup(folders, [page]);
    deps.workspace.toggleFolderExpanded('grandparent');

    render(notesElement(deps, { revealPageId: null }));

    expect(deps.workspace.isFolderExpanded('grandparent')).toBe(false);
    expect(screen.queryByText('Note')).toBeNull();
  });

  it('calls onRevealHandled and does not throw for an unknown pageId', () => {
    const deps = setup([]);
    const onRevealHandled = vi.fn();

    render(
      notesElement(deps, { revealPageId: 'nonexistent', onRevealHandled })
    );

    expect(onRevealHandled).toHaveBeenCalledTimes(1);
  });
});


describe('Notes: the Folders section\'s three-dot menu sorts the vault root (ADR-055)', () => {
  const headerButtons = () => {
    const header = screen.getByText('Folders').closest('.section')!.querySelector('[class*="header"]')!;
    return Array.from(header.querySelectorAll('button'));
  };
  const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Folders actions' }));

  it('is the last button in the header, after the "+"', () => {
    const deps = setup([makeFolder('f1', `${ROOT}/Projects`)]);
    renderNotes(deps, {});
    expect(headerButtons().at(-1)).toBe(screen.getByRole('button', { name: 'Folders actions' }));
  });

  it('keeps the header\'s actions shown while its menu is open, so the menu stays anchored to the button', () => {
    const deps = setup([makeFolder('f1', `${ROOT}/Projects`)]);
    renderNotes(deps, {});
    const header = () => screen.getByText('Folders').closest('.entry')!;

    expect(header()).not.toHaveClass('entry-force-hover');
    openMenu();
    expect(header()).toHaveClass('entry-force-hover'); // as a folder row does (Folder.tsx)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(header()).not.toHaveClass('entry-force-hover');
  });

  it('lists the four choices directly under a "Sort by" heading — no submenu — and nothing else', () => {
    const deps = setup([makeFolder('f1', `${ROOT}/Projects`)]);
    renderNotes(deps, { getFolderSort: () => undefined });
    openMenu();

    const menu = screen.getByRole('menu');
    const heading = within(menu).getByText('Sort by');
    expect(heading.closest('button, [role="menuitem"]')).toBeNull(); // a label, not a row or a submenu trigger
    expect(within(menu).getAllByRole('menuitem').map((item) => item.querySelector('.menu__item-label')?.textContent?.trim())).toEqual(
      ['Name', 'Created', 'Last edited', 'Manual']
    );
    expect(within(menu).queryByText('Reset to name order')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Kind')).not.toBeInTheDocument();
  });

  it('ticks the effective sort, including default Name', () => {
    const deps = setup([makeFolder('f1', `${ROOT}/Projects`)]);
    const view = renderNotes(deps, { getFolderSort: () => undefined });
    openMenu();
    // The active choice carries the tick icon in its leading slot; the others have an empty one.
    const ticked = () =>
      within(screen.getByRole('menu'))
        .getAllByRole('menuitem')
        .filter((item) => item.querySelector('.entry__leading svg') !== null)
        .map((item) => item.querySelector('.menu__item-label')?.textContent?.trim());
    expect(ticked()).toEqual(['Name']);
    expect(within(screen.getByRole('menu')).getByText('A–Z')).toBeInTheDocument();
    view.unmount();

    renderNotes(deps, { getFolderSort: () => ({ key: 'updated', direction: 'down' }) });
    openMenu();
    expect(ticked()).toEqual(['Last edited']);
    expect(within(screen.getByRole('menu')).getByText('Newest first')).toBeInTheDocument();
  });

  it('first Name click reverses the implicit alphabetical root order', () => {
    const deps = setup([makeFolder('f1', `${ROOT}/Projects`)]);
    const onFolderSortChange = vi.fn();
    renderNotes(deps, { getFolderSort: () => undefined, onFolderSortChange });
    openMenu();
    fireEvent.click(within(screen.getByRole('menu')).getByText('Name'));
    expect(onFolderSortChange).toHaveBeenCalledExactlyOnceWith(null, { key: 'name', direction: 'up' });
  });

  it.each([
    ['Name', { key: 'name', direction: 'down' }],
    ['Created', { key: 'created', direction: 'down' }],
    ['Last edited', { key: 'updated', direction: 'down' }],
    ['Manual', { key: 'manual', direction: 'down' }],
  ])('picking %s sorts the root (null) with that choice\'s default direction', (label, sort) => {
    const deps = setup([makeFolder('f1', `${ROOT}/Projects`)]);
    const onFolderSortChange = vi.fn();
    renderNotes(deps, { getFolderSort: () => ({ key: 'manual', direction: 'up' }), onFolderSortChange });
    openMenu();
    fireEvent.click(within(screen.getByRole('menu')).getByText(label));

    expect(onFolderSortChange).toHaveBeenCalledExactlyOnceWith(null, sort);
  });
});

describe('Sidebar Notes: "Reveal in Clutter" counts positions in the level\'s manual order', () => {
  const MANUAL = { key: 'manual', direction: 'down' } as const;
  const notesIn = (folderId: string, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      ...makePage(`n${i + 1}`, `${ROOT}/F/Note ${String(i + 1).padStart(2, '0')}.md`),
      parentId: folderId,
    }));

  it('a note near the front of a hand-ordered folder is within the cap even though it is last alphabetically', () => {
    const deps = setup([makeFolder('f', `${ROOT}/F`)], notesIn('f', 12));
    const toggled = vi.fn();
    // Manual order is the reverse of the alphabetical one: Note 12 first … Note 01 last.
    const order = notesIn('f', 12).map((page) => `n:${page.id}`).reverse();
    const manual = {
      getFolderSort: (parentId: string | null) => (parentId === 'f' ? MANUAL : undefined),
      getLevelOrder: (parentId: string | null) => (parentId === 'f' ? order : undefined),
      onToggleFolderCap: toggled,
    };

    render(notesElement(deps, { revealPageId: 'n12', ...manual }));
    expect(toggled).not.toHaveBeenCalled(); // index 0: visible without expanding "N more"
  });

  it('a note near the back of a hand-ordered folder is past the cap even though it is first alphabetically', () => {
    const deps = setup([makeFolder('f', `${ROOT}/F`)], notesIn('f', 12));
    const toggled = vi.fn();
    const order = notesIn('f', 12).map((page) => `n:${page.id}`).reverse();

    render(
      notesElement(deps, {
        revealPageId: 'n1',
        getFolderSort: (parentId) => (parentId === 'f' ? MANUAL : undefined),
        getLevelOrder: (parentId) => (parentId === 'f' ? order : undefined),
        onToggleFolderCap: toggled,
      })
    );
    expect(toggled).toHaveBeenCalledWith('f'); // index 11: "N more" must open
  });

  it('the same for the root: a folder moved to the front is not counted at its alphabetical place', () => {
    const folders = Array.from({ length: 12 }, (_, i) => makeFolder(`r${i + 1}`, `${ROOT}/R${String(i + 1).padStart(2, '0')}`));
    const page = { ...makePage('p1', `${ROOT}/R12/Note.md`), parentId: 'r12' };
    const deps = setup(folders, [page]);
    const toggled = vi.fn();
    const order = folders.map((folder) => `f:${folder.id}`).reverse(); // R12 first

    render(
      notesElement(deps, {
        revealPageId: 'p1',
        getFolderSort: (parentId) => (parentId === null ? MANUAL : undefined),
        getLevelOrder: (parentId) => (parentId === null ? order : undefined),
        onToggleFolderCap: toggled,
      })
    );
    expect(toggled).not.toHaveBeenCalledWith('__root__');
  });
});

describe('Sidebar Notes: Inbox count badge', () => {
  const inboxRow = () => screen.getByText('Inbox', { selector: '.sidebar__navigation .entry__content' }).closest('.entry') as HTMLElement;

  function inboxVault(noteCount: number) {
    const inbox = makeFolder('inbox-id', `${ROOT}/Inbox`);
    const sub = { ...makeFolder('inbox-sub', `${ROOT}/Inbox/Sub`), parentId: 'inbox-id' };
    const pages = Array.from({ length: noteCount }, (_, index) =>
      new PageBuilder().build({
        parentId: 'inbox-id',
        page: {
          path: `${ROOT}/Inbox/n${index}.md`,
          directoryPath: `${ROOT}/Inbox`,
          frontmatter: { id: `n${index}` },
          frontmatterAnalysis: { aliases: [] },
          content: 'Body',
          analysis: { headings: [], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
        },
      })
    );
    return setup([inbox, sub], pages);
  }

  it('counts the Inbox’s notes and subfolders, in a badge on the Inbox shortcut', () => {
    renderNotes(inboxVault(3));

    const badge = inboxRow().querySelector('.entry__meta .count-badge') as HTMLElement;
    expect(badge.textContent).toBe('4');
    expect(badge).toHaveClass('count-badge--on-sidebar-hover');
  });

  it('shows no badge when the Inbox is empty or does not exist yet', () => {
    renderNotes(setup([makeFolder('inbox-id', `${ROOT}/Inbox`)]));
    expect(inboxRow().querySelector('.count-badge')).toBeNull();
    cleanup();

    renderNotes(setup([]));
    expect(inboxRow().querySelector('.count-badge')).toBeNull();
  });
});


describe('Notes tree shared selection', () => {
  const row = (name: string) => screen.getByText(name).closest('.entry') as HTMLElement;
  const selected = (container: HTMLElement) => Array.from(container.querySelectorAll('[data-item-selection-scope] .entry[aria-pressed="true"]'));
  it('modifier selection and ranges do not navigate; a plain click clears selection and opens normally', () => {
    const deps = setup([makeFolder('a', ROOT + '/Alpha'), makeFolder('b', ROOT + '/Beta'), makeFolder('c', ROOT + '/Gamma')]);
    const onOpenFolder = vi.fn();
    const { container } = renderNotes(deps, { onOpenFolder });
    const modifier = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? { metaKey: true } : { ctrlKey: true };
    fireEvent.click(row('Alpha'), modifier);
    fireEvent.click(row('Gamma'), { shiftKey: true });
    expect(selected(container)).toEqual([row('Alpha'), row('Beta'), row('Gamma')]);
    expect(onOpenFolder).not.toHaveBeenCalled();
    expect(selected(container).every(el => el.classList.contains('entry-selected'))).toBe(true);
    expect(container.querySelector('[data-item-selection-scope] [role="checkbox"]')).toBeNull();
    fireEvent.click(row('Beta'));
    expect(selected(container)).toHaveLength(0);
    expect(onOpenFolder).toHaveBeenCalledWith('b');
    fireEvent.click(row('Gamma'), { shiftKey: true });
    expect(selected(container)).toEqual([row('Beta'), row('Gamma')]);
    expect(onOpenFolder).toHaveBeenCalledTimes(1);
  });

  it('preserves the open folder highlight during multi-selection, with accent only for checked rows', () => {
    const deps = setup([makeFolder('a', ROOT + '/Alpha'), makeFolder('b', ROOT + '/Beta'), makeFolder('c', ROOT + '/Gamma')]);
    deps.workspace.openFolder('a');
    renderNotes(deps);
    const modifier = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? { metaKey: true } : { ctrlKey: true };
    fireEvent.click(row('Beta'), modifier);
    fireEvent.click(row('Gamma'), modifier);
    expect(row('Alpha')).toHaveClass('entry-selected');
    expect(row('Alpha')).toHaveAttribute('aria-pressed', 'false');
    expect(row('Beta')).toHaveClass('entry-selected');
    expect(row('Beta')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Gamma')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(row('Alpha'), modifier);
    expect(row('Alpha')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(row('Alpha'), { key: 'Escape' });
    expect(row('Alpha')).toHaveClass('entry-selected');
    expect(row('Alpha')).toHaveAttribute('aria-pressed', 'false');
    expect(row('Beta')).not.toHaveClass('entry-selected');
    expect(deps.workspace.activeFolderId).toBe('a');
  });

  it('select-all is scoped to the folders tree; Escape clears it without navigation', () => {
    const deps = setup([makeFolder('a', ROOT + '/Alpha'), makeFolder('b', ROOT + '/Beta')]);
    const onOpenFolder = vi.fn();
    const { container } = renderNotes(deps, { onOpenFolder });
    const modifier = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? { metaKey: true } : { ctrlKey: true };
    fireEvent.keyDown(row('Alpha'), { key: 'a', ...modifier });
    expect(selected(container)).toEqual([row('Alpha'), row('Beta')]);
    fireEvent.keyDown(row('Alpha'), { key: 'Escape' });
    expect(selected(container)).toHaveLength(0);
    expect(onOpenFolder).not.toHaveBeenCalled();
  });

  it('ranges follow the rendered tree depth-first and collapsed descendants are not eligible', () => {
    const alpha = makeFolder('a', ROOT + '/Alpha');
    const child = { ...makeFolder('child', ROOT + '/Alpha/Child'), parentId: 'a' };
    const beta = makeFolder('b', ROOT + '/Beta');
    const deps = setup([alpha, child, beta]);
    const { container, rerender } = renderNotes(deps);
    const modifier = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? { metaKey: true } : { ctrlKey: true };
    fireEvent.click(row('Alpha'), modifier);
    fireEvent.click(row('Beta'), { shiftKey: true });
    expect(selected(container)).toEqual([row('Alpha'), row('Child'), row('Beta')]);
    deps.workspace.setFolderExpanded('a', false);
    rerender(notesElement(deps));
    expect(screen.queryByText('Child')).toBeNull();
    expect(selected(container)).toEqual([row('Alpha'), row('Beta')]);
    deps.workspace.setFolderExpanded('a', true);
    rerender(notesElement(deps));
    expect(row('Child')).toHaveAttribute('aria-pressed', 'false');
  });
});


describe('Notes tree shared bulk context menu', () => {
  const row = (name: string) => screen.getByText(name).closest('.entry') as HTMLElement;
  const modifier = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? { metaKey: true } : { ctrlKey: true };
  function draw() {
    const deps = setup([makeFolder('a', ROOT + '/Alpha'), makeFolder('b', ROOT + '/Beta'), makeFolder('c', ROOT + '/Gamma')]);
    const application = deps as unknown as Application;
    const archive = vi.spyOn(deps.folderOperations, 'archive').mockResolvedValue(undefined);
    renderNotes(deps, { renderSelectionMenu: (selection, render) => <SidebarSelectionMenu application={application} selection={selection} render={render} /> });
    return { archive };
  }
  it('right-click on a selected row preserves the group and opens only the shared menu', () => {
    draw();
    fireEvent.click(row('Alpha'), modifier());
    fireEvent.click(row('Beta'), modifier());
    fireEvent.contextMenu(row('Beta'), { clientX: 40, clientY: 50 });
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    expect(screen.getAllByText('Move to archive')).toHaveLength(1);
    expect(screen.queryByText('Rename')).toBeNull();
    expect(row('Alpha')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Beta')).toHaveAttribute('aria-pressed', 'true');
  });
  it('right-click on an unselected row in selection mode isolates it', () => {
    draw();
    fireEvent.click(row('Alpha'), modifier());
    fireEvent.click(row('Beta'), modifier());
    fireEvent.contextMenu(row('Gamma'), { clientX: 40, clientY: 50 });
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(row('Alpha')).toHaveAttribute('aria-pressed', 'false');
    expect(row('Beta')).toHaveAttribute('aria-pressed', 'false');
    expect(row('Gamma')).toHaveAttribute('aria-pressed', 'true');
  });
  it.each(['Delete', 'Backspace'])('%s asks before archiving and cancellation preserves the selection', key => {
    const { archive } = draw();
    fireEvent.click(row('Alpha'), modifier());
    fireEvent.click(row('Beta'), modifier());
    fireEvent.keyDown(row('Beta'), { key });
    expect(screen.getByText('Move 2 items to archive?')).toBeInTheDocument();
    expect(archive).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(archive).not.toHaveBeenCalled();
    expect(row('Alpha')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Beta')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Sidebar Favorites keyboard group', () => {
  it('keeps its row focus independent from the duplicate tree rows', () => {
    const deps = setup([], [
      makePage('a', ROOT + '/Alpha.md', { favorite: true }),
      makePage('b', ROOT + '/Beta.md', { favorite: true }),
    ]);
    const onOpen = vi.fn();
    renderNotes(deps, { onOpen });
    const [aFavorite, aTree] = screen.getAllByText('Alpha').map(title => title.closest<HTMLElement>('[data-roving-navigation-item]')!);
    const [bFavorite, bTree] = screen.getAllByText('Beta').map(title => title.closest<HTMLElement>('[data-roving-navigation-item]')!);
    expect(aFavorite!.closest('[data-roving-navigation]')).not.toBe(aTree!.closest('[data-roving-navigation]'));
    expect(aFavorite!.tabIndex).toBe(0);
    expect(aTree!.tabIndex).toBe(0);
    expect(bFavorite!.tabIndex).toBe(0);
    expect(bTree!.tabIndex).toBe(0);
    act(() => aFavorite!.focus());
    fireEvent.keyDown(aFavorite!, { key: 'ArrowDown' });
    expect(bFavorite).toHaveFocus();
    expect(bFavorite!.tabIndex).toBe(0);
    expect(aTree!.tabIndex).toBe(0);
    expect(overflowButtonForEntry(bFavorite!).tabIndex).toBe(0);
    expect(overflowButtonForEntry(bTree!).tabIndex).toBe(0);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.keyDown(bFavorite!, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('b');
  });
});
