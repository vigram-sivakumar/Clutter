// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppLayout } from '../app-layout/AppLayout';
import { Application } from '@core/application/Application';
import { Vault } from '@core/vault/models/Vault';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { writeFolderItemLimitChoice } from '@shared/preferences/folderItemLimitPreference';
import { SpaceProfileStore } from '@core/application/space/SpaceProfileStore';
import type { Folder } from '@core/vault/models/Folder';

// Same reason Application.test.ts mocks this: Application's constructor
// (via attachVault's isTauri() branch) reaches Tauri IPC with no runtime
// to answer it under vitest.
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
  convertFileSrc: (path: string) => `app://${path}`,
}));

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const ROOT = '/vault';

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

/** The default active sidebar tab is Daily Notes — resource rows only render under the Notes tab. */
function switchToNotesTab(): void {
  fireEvent.click(screen.getByTestId('sidebar.tab.notes'));
}

function makeApplication(resources: VaultResource[]): Application {
  const vault = new Vault(
    ROOT,
    [],
    [],
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder(),
    new Map(),
    resources
  );
  const application = new Application(vault, new InMemoryVaultFileSystem());
  application.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
  return application;
}

describe('Sidebar view tab semantics', () => {
  it('moves focus without changing the mounted view, then updates the shared panel label on selection', () => {
    render(<AppLayout application={makeApplication([makeResource()])} />);
    switchToNotesTab();
    const notes = screen.getByRole('tab', { name: 'Notes' });
    const group = screen.getByRole('tablist', { name: 'Sidebar views' });
    const tabs = within(group).getAllByRole('tab');
    expect(tabs.map(tab => tab.getAttribute('data-testid'))).toEqual([
      'sidebar.tab.notes', 'sidebar.tab.daily-notes', 'sidebar.tab.tasks', 'sidebar.tab.tags',
    ]);
    expect(tabs.map(tab => tab.tabIndex)).toEqual([0, 0, 0, 0]);
    const panel = screen.getByRole('tabpanel', { name: 'Notes' });
    expect(notes.getAttribute('aria-controls')).toBe(panel.id);
    notes.focus();
    expect(fireEvent.keyDown(notes, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(tabs[3]!, { key: 'Tab', shiftKey: true })).toBe(true);
    fireEvent.keyDown(notes, { key: 'End' });
    const tags = screen.getByRole('tab', { name: 'Tags' });
    expect(tags).toHaveFocus();
    expect(notes).toHaveAttribute('aria-selected', 'true');
    expect(panel).toHaveAccessibleName('Notes');
    fireEvent.click(tags);
    expect(tags).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Tags' })).toBe(panel);
    expect(tags.getAttribute('aria-controls')).toBe(panel.id);
  });
});

/** The background remains mounted but inert; jsdom's role query does
 * not implement the native inert accessibility exclusion. Scope to the
 * actual active viewer and assert the background boundary separately. */
function viewerMoreActions(): HTMLElement {
  const viewer = screen.getByRole('dialog');
  expect(viewer).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByTestId('sidebar').closest('[inert]')).not.toBeNull();
  const trigger = within(viewer).getByRole('button', { name: 'More actions' });
  expect(trigger.closest('[inert]')).toBeNull();
  return trigger;
}

describe('Sidebar: opening a local resource image shows ImageOverlay More Actions', () => {
  it('clicking an image resource row opens ImageOverlay with the More Actions control (resourceId wired directly, no resolution step needed)', () => {
    const resource = makeResource();
    const application = makeApplication([resource]);
    render(<AppLayout application={application} />);
    switchToNotesTab();

    const row = screen.getByText('photo');
    fireEvent.click(row);

    expect(document.querySelector('.image-overlay__img')).not.toBeNull();
    expect(viewerMoreActions()).toBeInTheDocument();
  });

  it('opens the exact same Resource menu the Sidebar row\'s own overflow menu shows — Move to…, Reveal in Finder, Copy path, Archive, no Rename (the canonical asset actions reused, not a second menu implementation)', () => {
    const resource = makeResource();
    const application = makeApplication([resource]);
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('photo'));
    fireEvent.click(viewerMoreActions());

    expect(screen.getByText('Move to…')).toBeInTheDocument();
    expect(screen.getByText('Reveal in Finder')).toBeInTheDocument();
    expect(screen.getByText('Copy path')).toBeInTheDocument();
    expect(screen.getByText('Move to archive')).toBeInTheDocument();
    expect(screen.queryByText('Rename')).not.toBeInTheDocument();
  });

  it('Copy path submenu keyboard navigation still works (preserved submenu keyboard/focus behavior)', () => {
    const resource = makeResource();
    const application = makeApplication([resource]);
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('photo'));
    const trigger = viewerMoreActions();
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const parentMenu = screen.getByRole('menu');

    const items = within(parentMenu).getAllByRole('menuitem');
    const copyPath = within(parentMenu).getByRole('menuitem', { name: 'Copy path' });
    expect(parentMenu.getAttribute('aria-activedescendant')).toBe(within(parentMenu).getByRole('menuitem', { name: 'Set as cover image' }).id);
    expect(items.indexOf(copyPath)).toBeGreaterThan(items.indexOf(within(parentMenu).getByRole('menuitem', { name: 'Move to…' })));
    for (const item of items.slice(1, items.indexOf(copyPath) + 1)) {
      fireEvent.keyDown(parentMenu, { key: 'ArrowDown' });
      expect(parentMenu.getAttribute('aria-activedescendant')).toBe(item.id);
    }
    fireEvent.keyDown(parentMenu, { key: 'ArrowRight' });

    const submenu = screen.getAllByRole('menu').find((menu) => menu !== parentMenu)!;
    expect(document.activeElement).toBe(submenu);
    expect(submenu.getAttribute('aria-activedescendant')).toBe(screen.getByRole('menuitem', { name: 'From vault' }).id);
    expect(screen.getByText('From vault')).toBeInTheDocument();
    expect(screen.getByText('Full path')).toBeInTheDocument();
    expect(screen.getByText('As Markdown')).toBeInTheDocument();
  });

  it('Reveal in Finder / Archive dispatch through the real Application operations (the same primitives the row\'s own context menu already dispatches through, never a second implementation)', () => {
    const resource = makeResource();
    const application = makeApplication([resource]);
    const archiveSpy = vi.spyOn(application.resourceOperations, 'archiveResource');
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('photo'));
    fireEvent.click(viewerMoreActions());
    fireEvent.click(screen.getByText('Move to archive'));

    expect(archiveSpy).toHaveBeenCalledWith('resource-1');
  });
});

describe('Sidebar: opening a local resource pdf shows PdfOverlay, not ImageOverlay', () => {
  it('clicking a pdf resource row opens PdfOverlay (toolbar with the resource filename), never ImageOverlay', () => {
    const resource = makeResource({ kind: 'pdf', name: 'contract.pdf' });
    const application = makeApplication([resource]);
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('contract'));

    expect(document.querySelector('.pdf-viewer')).not.toBeNull();
    expect(screen.getByText('contract.pdf')).toBeInTheDocument();
    expect(document.querySelector('.image-overlay__img')).toBeNull();
  });

  it('closing the pdf overlay (Escape) and then opening an image resource still opens ImageOverlay — the two overlays share one discriminated state, never both open at once', () => {
    const pdf = makeResource({ id: 'resource-pdf', kind: 'pdf', name: 'contract.pdf' });
    const image = makeResource({ id: 'resource-image', kind: 'image', name: 'photo.png' });
    const application = makeApplication([pdf, image]);
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('contract'));
    expect(document.querySelector('.pdf-viewer')).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.pdf-viewer')).toBeNull();

    fireEvent.click(screen.getByText('photo'));
    expect(document.querySelector('.image-overlay__img')).not.toBeNull();
    expect(document.querySelector('.pdf-viewer')).toBeNull();
  });

  it('has no Close ("X") control — the toolbar shows "More actions" instead, dispatching through the real ResourceOperations', () => {
    const resource = makeResource({ kind: 'pdf', name: 'contract.pdf' });
    const application = makeApplication([resource]);
    const archiveSpy = vi.spyOn(application.resourceOperations, 'archiveResource');
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('contract'));

    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    const moreActions = viewerMoreActions();
    expect(moreActions).toBeInTheDocument();

    fireEvent.click(moreActions);
    expect(screen.getByText('Move to…')).toBeInTheDocument();
    expect(screen.getByText('Reveal in Finder')).toBeInTheDocument();
    expect(screen.getByText('Copy path')).toBeInTheDocument();
    expect(screen.getByText('Move to archive')).toBeInTheDocument();
    expect(screen.queryByText('Rename')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Move to archive'));
    expect(archiveSpy).toHaveBeenCalledWith('resource-1');
  });

  it('Escape still closes the overlay with no Close button present', () => {
    const resource = makeResource({ kind: 'pdf', name: 'contract.pdf' });
    const application = makeApplication([resource]);
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('contract'));
    expect(document.querySelector('.pdf-viewer')).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.pdf-viewer')).toBeNull();
  });
});

// A sidebar resource row always represents a real, already-resolved
// VaultResource — there is no "external image" row a sidebar click could
// ever produce, unlike a Markdown `![alt](url)` image. The
// resourceId-gates-the-button behavior itself (an external/unresolved
// image never gets the control) is already covered where it's actually
// decided, ImageOverlay.test.tsx's own "is absent for an external URL"
// test — not duplicated here as a second implementation of that check.

describe('Sidebar: the Folder items setting and an opened "N more"', () => {
  const twelveFiles = () =>
    Array.from({ length: 12 }, (_, i) => {
      const name = `file-${String(i).padStart(2, '0')}.png`;
      return makeResource({ id: `r-${i}`, name, path: `${ROOT}/${name}` });
    });

  afterEach(() => localStorage.clear());

  it('puts every opened "N more" back to the new limit, so no folder is left expanded under it', () => {
    render(<AppLayout application={makeApplication(twelveFiles())} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('2 more'));
    expect(screen.getByText('Show less')).toBeInTheDocument();

    act(() => writeFolderItemLimitChoice(5));

    expect(screen.queryByText('Show less')).toBeNull();
    expect(screen.getByText('7 more')).toBeInTheDocument();
  });

  it('keeps an opened "N more" open when the limit is unchanged', () => {
    render(<AppLayout application={makeApplication(twelveFiles())} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('2 more'));
    act(() => writeFolderItemLimitChoice(10));

    expect(screen.getByText('Show less')).toBeInTheDocument();
  });
});

describe('Sidebar: the Default note location setting', () => {
  const metadata = {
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
  const folder = (id: string, name: string, parentId: string | null = null): Folder => ({
    id,
    name,
    path: `${ROOT}/${name}`,
    parentId,
    metadata,
  });

  async function makeApplicationWith(savedFolderId?: string) {
    const fileSystem = new InMemoryVaultFileSystem();
    const profile = await SpaceProfileStore.load(fileSystem, ROOT);
    if (savedFolderId !== undefined) {
      await profile.setDefaultNoteFolder(savedFolderId);
    }
    const vault = new Vault(
      ROOT,
      [],
      [folder('projects', 'Projects'), folder('inbox', 'Inbox')],
      [],
      [],
      [],
      new KnowledgeGraph([]),
      new VaultProjectionBuilder(),
      new Map(),
      []
    );
    const application = new Application(
      vault,
      fileSystem,
      { toLoadableUrl: (path: string) => path },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      profile
    );
    Reflect.set(application, 'rootPath', ROOT);
    application.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
    const openDraft = vi.spyOn(application.pageOperations, 'openDraft').mockResolvedValue('draft');
    return { application, openDraft };
  }

  it("the Notes sidebar's New row creates in the configured folder", async () => {
    const { application, openDraft } = await makeApplicationWith('projects');
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('New'));
    await act(async () => {});

    expect(openDraft).toHaveBeenCalledWith({ folderId: 'projects' });
  });

  it('creates in Inbox when no folder is configured', async () => {
    const { application, openDraft } = await makeApplicationWith();
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('New'));
    await act(async () => {});

    expect(openDraft).toHaveBeenCalledWith({ folderId: 'inbox' });
  });

  it('creates in Inbox when the configured folder is no longer a valid destination', async () => {
    const { application, openDraft } = await makeApplicationWith('gone');
    render(<AppLayout application={application} />);
    switchToNotesTab();

    fireEvent.click(screen.getByText('New'));
    await act(async () => {});

    expect(openDraft).toHaveBeenCalledWith({ folderId: 'inbox' });
    expect(application.spaceProfile?.defaultNoteFolderId).toBeUndefined();
  });
});


describe('Sidebar Tasks tab due-task dot', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 13, 12)); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  async function setupIndicator(markdown: string) {
    const application = makeApplication([]);
    Reflect.set(application, 'rootPath', ROOT);
    const id = await application.pageOperations.openDraft({ folderId: null, title: 'Task indicator' });
    application.pageOperations.commitEdit(id, markdown);
    render(<AppLayout application={application} />);
    const tab = () => screen.getByTestId('sidebar.tab.tasks');
    const edit = (next: string) => act(() => application.pageOperations.commitEdit(id, next));
    return { application, id, tab, edit };
  }

  it('keeps the icon and marks incomplete today/overdue tasks, even on another sidebar tab', async () => {
    const { tab } = await setupIndicator([
      '- [ ] Today @2026-11-13', '- [ ] Overdue @2026-11-12',
      '- [x] Done today @2026-11-13', '- [x] Done overdue @2026-11-12',
      '- [ ] Tomorrow @2026-11-14', '- [ ] Undated', '- [ ] Invalid @2026-13-45',
    ].join('\n'));
    expect(tab().querySelector('.tab__indicator')).toBeInTheDocument();
    expect(tab().querySelector('.app-icon')).not.toBeNull();
    expect(tab()).toHaveAccessibleName('Tasks, due today or overdue');
    fireEvent.click(tab());
    expect(tab()).toHaveClass('tab--active');
    expect(tab().querySelector('.tab__indicator')).toBeInTheDocument();
  });
  it('removes the dot immediately when nothing is due and updates again for unsaved edits', async () => {
    const { application, id, tab, edit } = await setupIndicator('- [ ] Today @2026-11-13');
    expect(tab().querySelector('.tab__indicator')).toBeInTheDocument();
    edit('- [x] Today @2026-11-13');
    expect(tab().querySelector('.tab__indicator')).toBeNull();
    expect(tab().querySelector('.app-icon')).not.toBeNull();
    expect(tab()).toHaveAccessibleName('Tasks');
    edit('- [ ] Rescheduled @2026-11-14');
    expect(tab().querySelector('.tab__indicator')).toBeNull();
    edit('- [ ] Overdue @2026-11-12\n- [ ] Today @2026-11-13');
    expect(tab().querySelector('.tab__indicator')).toBeInTheDocument();
    edit('Deleted all tasks');
    expect(tab().querySelector('.tab__indicator')).toBeNull();
    expect(application.vault.getPage(id)).toBeUndefined(); // No autosave/promotion was needed for any update.
  });
  it('shows the total incomplete count on the Tasks shortcut independently of the due-task dot', async () => {
    const { application, id, tab, edit } = await setupIndicator([
      '- [ ] Today @2026-11-13', '- [ ] Overdue @2026-11-12',
      '- [ ] Future @2026-11-14', '- [ ] Undated', '- [x] Done',
    ].join('\n'));
    fireEvent.click(tab());
    const badge = () => document.querySelector('.sidebar__navigation .count-badge--on-sidebar-hover');
    expect(badge()).toHaveTextContent('4');
    expect(tab().querySelector('.tab__indicator')).toBeInTheDocument();
    edit('- [x] Today @2026-11-13\n- [ ] Future @2026-11-14\n- [ ] Undated');
    expect(badge()).toHaveTextContent('2');
    expect(tab().querySelector('.tab__indicator')).toBeNull();
    edit('- [x] Future @2026-11-14\n- [x] Undated');
    expect(badge()).toBeNull();
    edit('- [ ] Reopened');
    expect(badge()).toHaveTextContent('1');
    expect(application.vault.getPage(id)).toBeUndefined();
  });

  it('shows just one dot for any number of due tasks', async () => {
    const { tab } = await setupIndicator(Array.from({ length: 105 }, (_, i) => `- [ ] Task ${i} @2026-11-13`).join('\n'));
    expect(tab().querySelectorAll('.tab__indicator')).toHaveLength(1);
    expect(tab().querySelector('.count-badge')).toBeNull();
    expect(tab()).toHaveAccessibleName('Tasks, due today or overdue');
  });
  it('marks tomorrow’s tasks at local midnight without a task edit', async () => {
    vi.setSystemTime(new Date(2026, 10, 13, 23, 59, 59, 900));
    const { tab } = await setupIndicator('- [ ] Tomorrow @2026-11-14');
    expect(tab().querySelector('.tab__indicator')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(102); });
    expect(tab().querySelector('.tab__indicator')).toBeInTheDocument();
  });
  it.each([false, true])('shows Unplanned in the real sidebar with legacy hidden preference = %s', async (legacyHidden) => {
    const application = makeApplication([]);
    Reflect.set(application, 'rootPath', ROOT);
    const id = await application.pageOperations.openDraft({ folderId: null, title: 'Unplanned visibility' });
    await application.pageOperations.save(id, '- [ ] Undated active task\n- [x] Undated completed task');
    application.pageOperations.close(id);
    if (legacyHidden) {
      application.tasksViewConfigStore.update({ hiddenGroups: ['unscheduled'] });
    }
    render(<AppLayout application={application} />);
    const tab = screen.getByTestId('sidebar.tab.tasks');
    fireEvent.click(tab);
    expect(screen.getByText('Unplanned')).toBeInTheDocument();
    expect(screen.getByText('Undated active task')).toBeInTheDocument();
    expect(screen.queryByText('Undated completed task')).toBeNull();
    expect(tab.querySelector('.tab__indicator')).toBeNull();
  });
  it('counts closed notes independently of view filters and reacts to task actions', async () => {
    const application = makeApplication([]);
    Reflect.set(application, 'rootPath', ROOT);
    const id = await application.pageOperations.openDraft({ folderId: null, title: 'Closed tasks' });
    await application.pageOperations.save(id, '- [ ] Due @2026-11-13\n- [x] Done @2026-11-13\n- [ ] Future @2026-11-14');
    application.pageOperations.close(id);
    application.tasksViewConfigStore.update({ showCompleted: true, hiddenGroups: ['overdue'], selectedTab: 'unscheduled' });
    render(<AppLayout application={application} />);
    const tab = screen.getByTestId('sidebar.tab.tasks');
    expect(tab.querySelector('.tab__indicator')).toBeInTheDocument();
    fireEvent.click(tab);
    expect(screen.getByText('Due')).toBeInTheDocument();
    expect(screen.queryByText('Done')).toBeNull();
    expect(document.querySelector('.sidebar__navigation .count-badge--on-sidebar-hover')).toHaveTextContent('2');
    const due = application.effectivePageState.getTasks().find((task) => !task.completed && task.dueDate === '2026-11-13')!;
    await act(async () => { await application.taskOperations.toggleComplete(due); });
    expect(screen.queryByText('Due')).toBeNull();
    expect(document.querySelector('.sidebar__navigation .count-badge--on-sidebar-hover')).toHaveTextContent('1');
    expect(tab.querySelector('.tab__indicator')).toBeNull();
    expect(tab.querySelector('.app-icon')).not.toBeNull();
  });
  it('uses current task occurrences for sidebar checkbox actions before autosave', async () => {
    const application = makeApplication([]);
    Reflect.set(application, 'rootPath', ROOT);
    const id = await application.pageOperations.openDraft({ folderId: null, title: 'Live tasks' });
    const original = '- [ ] Old title @2026-11-13';
    await application.pageOperations.save(id, original);
    render(<AppLayout application={application} />);
    fireEvent.click(screen.getByTestId('sidebar.tab.tasks'));

    // The persisted task no longer has the same raw line or source offset.
    // The visible row must use the live occurrence, not a stale durable one.
    const task = '- [ ] Share search design on Slack @2026-11-13';
    act(() => application.pageOperations.commitEdit(id, 'Preamble\n' + task));
    const row = document.querySelector('.task-title');
    expect(row).toHaveTextContent('Share search design on Slack');
    expect(screen.queryByText('Old title')).toBeNull();
    expect(application.vault.getPage(id)?.source.markdown).toBe(original);

    await act(async () => {
      fireEvent.click(within(row!.closest('.entry') as HTMLElement).getByRole('checkbox'));
    });
    expect(application.pageOperations.getSession(id)?.currentRevision.markdown)
      .toBe('Preamble\n- [x] Share search design on Slack @2026-11-13 @completed:2026-11-13');
    expect(document.querySelector('.task-title')).toBeNull();
    expect(screen.getByTestId('sidebar.tab.tasks').querySelector('.tab__indicator')).toBeNull();
    expect(application.vault.getPage(id)?.source.markdown).toBe(original);

    // Reopen in the editor's committed body, then complete again from the sidebar.
    act(() => application.pageOperations.commitEdit(id, 'Preamble\n' + task));
    const reopened = document.querySelector('.task-title');
    expect(reopened).toHaveTextContent('Share search design on Slack');
    await act(async () => {
      fireEvent.click(within(reopened!.closest('.entry') as HTMLElement).getByRole('checkbox'));
    });
    expect(application.pageOperations.getSession(id)?.currentRevision.markdown)
      .toContain('- [x] Share search design on Slack');
    expect(document.querySelector('.task-title')).toBeNull();
    expect(application.vault.getPage(id)?.source.markdown).toBe(original);
  });

  it('does not count tasks in template or archived draft destinations', async () => {
    const application = makeApplication([]);
    Reflect.set(application, 'rootPath', ROOT);
    for (const name of ['Templates', 'Archive']) {
      const folderId = await application.folderOperations.create(name, null);
      const id = await application.pageOperations.openDraft({ folderId, title: 'Excluded' });
      application.pageOperations.commitEdit(id, '- [ ] Not actionable @2026-11-13');
    }
    render(<AppLayout application={application} />);
    expect(screen.getByTestId('sidebar.tab.tasks').querySelector('.tab__indicator')).toBeNull();
  });
});

describe('Sidebar: shared New folder dialog', () => {
  function setupFolderDialog() {
    const application = makeApplication([]);
    render(<AppLayout application={application} />);
    switchToNotesTab();
    const header = screen.getByText('Folders').closest('.section-header')!;
    fireEvent.click(within(header as HTMLElement).getByRole('button', { name: 'New folder' }));
    const field = screen.getByPlaceholderText('New folder');
    return { application, field };
  }

  it('opens the dialog, creates at root with metadata, and opens its collection', async () => {
    const { application, field } = setupFolderDialog();
    const create = vi.spyOn(application.folderOperations, 'create');
    const update = vi.spyOn(application.folderOperations, 'updateMetadata');
    const open = vi.spyOn(application.folderOperations, 'open');
    expect(screen.getByPlaceholderText('Description')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose icon' })).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: '  Projects  ' } });
    fireEvent.change(screen.getByPlaceholderText('Description'), { target: { value: '  Client work  ' } });
    fireEvent.click(within(field.closest('form')!).getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(screen.queryByPlaceholderText('New folder')).not.toBeInTheDocument());
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith('Projects', null);
    const folder = application.vault.getFolderByPath(`${ROOT}/Projects`)!;
    expect(folder).toBeDefined();
    expect(update).toHaveBeenCalledWith(folder.id, { description: 'Client work' });
    expect(open).toHaveBeenCalledWith(folder.id);
    expect(application.workspace.activeFolderId).toBe(folder.id);
  });

  it('cancels through Escape without creating or opening a folder', async () => {
    const { application, field } = setupFolderDialog();
    const create = vi.spyOn(application.folderOperations, 'create');
    const open = vi.spyOn(application.folderOperations, 'open');
    fireEvent.change(field, { target: { value: 'Abandoned' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByPlaceholderText('New folder')).not.toBeInTheDocument());
    expect(create).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('rejects an invalid name before creating anything, and allows correction', async () => {
    const { application, field } = setupFolderDialog();
    const create = vi.spyOn(application.folderOperations, 'create');
    fireEvent.change(field, { target: { value: 'a/b' } });
    fireEvent.click(within(field.closest('form')!).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('can’t contain'));
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'Valid' } });
    fireEvent.click(within(field.closest('form')!).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.queryByPlaceholderText('New folder')).not.toBeInTheDocument());
    expect(create).toHaveBeenCalledWith('Valid', null);
  });
});


describe('Sidebar task drag to Today (real Application and task mutation)', () => {
  const rect = (left: number, top: number, width: number, height: number): DOMRect =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top } as DOMRect);
  const taskRows = (title: string) => Array.from(document.querySelectorAll<HTMLElement>('.view--content .task-title'))
    .filter(element => element.textContent === title)
    .map(element => element.closest<HTMLElement>('.entry')!);
  const todaySection = () => document.querySelector('[data-section="today"]')!.closest<HTMLElement>('.section')!;
  const feedback = () => document.querySelector('[data-drop-feedback="inside"]');
  const ghost = () => document.querySelector('.drag-snapshot');

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 13, 12));
    const realRect = Element.prototype.getBoundingClientRect;
    // jsdom has no layout. Give Today and the source their measured boxes,
    // inside the actual scroll container; exercise the real gesture/actions.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('.view--content')) return rect(10, 40, 250, 500);
      if (this.matches('.section') && this.querySelector('[data-section="today"]')) return rect(12, 130, 236, 80);
      if (this.matches('.entry') && this.querySelector('.task-title')) return rect(12, 300, 236, 28);
      return realRect.call(this);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  async function setup(markdown: string, close = true) {
    const application = makeApplication([]);
    Reflect.set(application, 'rootPath', ROOT);
    const id = await application.pageOperations.openDraft({ folderId: null, title: 'Drag source' });
    await application.pageOperations.save(id, markdown);
    if (close) {
      application.pageOperations.close(id);
      // A real active view must remain: Application opens today's Daily Note
      // on any Vault change if the workspace is empty. A closed source does
      // not imply an empty workspace. Keep that fallback policy intact.
      application.navigation.openWorkspace();
    }
    render(<AppLayout application={application} />);
    fireEvent.click(screen.getByTestId('sidebar.tab.tasks'));
    return { application, id };
  }

  function begin(row: HTMLElement, x = 60, y = 170) {
    fireEvent.pointerDown(row.querySelector('.task-title')!, {
      button: 0, pointerId: 1, isPrimary: true, clientX: 60, clientY: 314,
    });
    act(() => void fireEvent.pointerMove(document, { pointerId: 1, clientX: x, clientY: y }));
  }

  async function release(x = 60, y = 170, row?: HTMLElement) {
    await act(async () => {
      fireEvent.pointerUp(document, { pointerId: 1, clientX: x, clientY: y });
      if (row) fireEvent.click(row);
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }

  it.each([
    ['- [ ] Plan work', '- [ ] Plan work @2026-11-13'],
    ['- [ ] Plan work @2026-11-12', '- [ ] Plan work @2026-11-13'],
    ['- [ ] Plan work @2026-11-14', '- [ ] Plan work @2026-11-13'],
    ['- [ ] Plan work @due:2026-11-14', '- [ ] Plan work @due:2026-11-13'],
    ['- [ ] Plan work @2026-11-14T09:30', '- [ ] Plan work @2026-11-13T09:30'],
    ['- [ ] Plan work @2026-13-45', '- [ ] Plan work @2026-11-13'],
  ])('reschedules %s in its original closed note', async (original, expected) => {
    const before = 'Keep this paragraph\n' + original + '\n- [x] Done';
    const { application, id } = await setup(before);
    const page = application.vault.getPage(id)!;
    const activeBefore = application.workspace.activeView;
    expect(activeBefore).not.toBeNull();
    expect(application.pageOperations.getSession(id)).toBeUndefined();
    const open = vi.spyOn(application.pageOperations, 'open');
    expect(todaySection()).toHaveTextContent('You’re all clear for today');
    const row = taskRows('Plan work')[0]!;
    expect(row).toBeDefined();
    begin(row);
    expect(ghost()).not.toBeNull();
    expect(feedback()).not.toBeNull();
    expect(row).toHaveAttribute('data-drag-source');
    expect(application.vault.getPage(id)?.source.markdown).toBe(before);
    await release(60, 170, row);
    await waitFor(() => expect(application.vault.getPage(id)?.source.markdown).toBe('Keep this paragraph\n' + expected + '\n- [x] Done'));
    expect(application.vault.getPage(id)?.path).toBe(page.path);
    expect(application.workspace.activeView).toEqual(activeBefore);
    expect(application.pageOperations.getSession(id)).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
    expect(todaySection()).toContainElement(taskRows('Plan work')[0]!);
    expect(taskRows('Done')).toHaveLength(0);
    expect(screen.getByTestId('sidebar.tab.tasks').querySelector('.tab__indicator')).toBeInTheDocument();
    expect(ghost()).toBeNull();
    expect(feedback()).toBeNull();
  });

  it('uses the exact selected occurrence when two tasks have identical source text', async () => {
    const before = '- [ ] Same task\n- [ ] Same task';
    const { application, id } = await setup(before);
    const rows = taskRows('Same task');
    expect(rows).toHaveLength(2);
    begin(rows[1]!);
    await release();
    await waitFor(() => expect(application.vault.getPage(id)?.source.markdown).toBe('- [ ] Same task\n- [ ] Same task @2026-11-13'));
    expect(todaySection()).toContainElement(taskRows('Same task')[0]!);
  });

  it('composes onto the current dirty editor body without overwriting the saved source', async () => {
    const original = '- [ ] Old text';
    const { application, id } = await setup(original, false);
    act(() => application.pageOperations.commitEdit(id, 'Unsaved paragraph\n- [ ] Current task'));
    begin(taskRows('Current task')[0]!);
    await release();
    await waitFor(() => expect(application.pageOperations.getSession(id)?.currentRevision.markdown)
      .toBe('Unsaved paragraph\n- [ ] Current task @2026-11-13'));
    expect(todaySection()).toContainElement(taskRows('Current task')[0]!);
    expect(application.vault.getPage(id)?.source.markdown).toBe(original);
  });

  it('never retargets a different occurrence when the captured source changes mid-drag', async () => {
    const { application, id } = await setup('- [ ] Original task', false);
    begin(taskRows('Original task')[0]!);
    expect(feedback()).not.toBeNull();
    act(() => application.pageOperations.commitEdit(id, '- [ ] Replacement task'));
    await release();
    expect(application.pageOperations.getSession(id)?.currentRevision.markdown).toBe('- [ ] Replacement task');
    expect(todaySection()).toHaveTextContent('You’re all clear for today');
    expect(ghost()).toBeNull();
    expect(feedback()).toBeNull();
  });

  it.each(['outside', 'other section', 'escape', 'pointercancel', 'blur'] as const)('leaves the task unchanged on %s', async (ending) => {
    const before = '- [ ] Unplanned work';
    const { application, id } = await setup(before);
    const row = taskRows('Unplanned work')[0]!;
    const activeBefore = application.workspace.activeView;
    expect(activeBefore).not.toBeNull();
    begin(row);
    expect(feedback()).not.toBeNull();
    if (ending === 'outside' || ending === 'other section') {
      const x = ending === 'outside' ? 400 : 60;
      const y = ending === 'outside' ? 170 : 350;
      act(() => void fireEvent.pointerMove(document, { pointerId: 1, clientX: x, clientY: y }));
      expect(feedback()).toBeNull();
      await release(x, y, row);
    } else if (ending === 'escape') {
      fireEvent.keyDown(document, { key: 'Escape' });
      await release(60, 170, row);
    } else {
      act(() => {
        if (ending === 'pointercancel') fireEvent.pointerCancel(document, { pointerId: 1 });
        else fireEvent.blur(window);
        fireEvent.click(row);
      });
    }
    expect(application.vault.getPage(id)?.source.markdown).toBe(before);
    expect(application.workspace.activeView).toEqual(activeBefore);
    expect(ghost()).toBeNull();
    expect(feedback()).toBeNull();
    expect(row).not.toHaveAttribute('data-drag-source');
    expect(document.documentElement).not.toHaveAttribute('data-pointer-drag');
    expect(todaySection()).toHaveTextContent('You’re all clear for today');
  });

  it('does not start a drag from Today or a checkbox; ordinary row click still opens its note', async () => {
    const { application, id } = await setup('- [ ] Today work @2026-11-13\n- [ ] Unplanned work');
    begin(taskRows('Today work')[0]!);
    expect(ghost()).toBeNull();
    await release();
    const row = taskRows('Unplanned work')[0]!;
    fireEvent.pointerDown(within(row).getByRole('checkbox'), {
      button: 0, pointerId: 1, isPrimary: true, clientX: 60, clientY: 314,
    });
    act(() => void fireEvent.pointerMove(document, { pointerId: 1, clientX: 60, clientY: 170 }));
    expect(ghost()).toBeNull();
    await release();
    fireEvent.click(row);
    await waitFor(() => expect(application.workspace.activePageId).toBe(id));
    expect(application.vault.getPage(id)?.source.markdown).toBe('- [ ] Today work @2026-11-13\n- [ ] Unplanned work');
  });

  it('cleans up an interrupted drag on tab switch without a write', async () => {
    const before = '- [ ] Unplanned work';
    const { application, id } = await setup(before);
    begin(taskRows('Unplanned work')[0]!);
    expect(ghost()).not.toBeNull();
    fireEvent.click(screen.getByTestId('sidebar.tab.notes'));
    expect(ghost()).toBeNull();
    expect(feedback()).toBeNull();
    expect(document.documentElement).not.toHaveAttribute('data-pointer-drag');
    await release();
    expect(application.vault.getPage(id)?.source.markdown).toBe(before);
  });
});
