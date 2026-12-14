// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppLayout } from '../app-layout/AppLayout';
import { Application } from '@core/application/Application';
import { collectionViewKeyForFolder } from '@core/application/collection/collectionViewKey';
import { CollectionViewConfigStore } from '@core/application/collection/CollectionViewConfigStore';
import { Vault } from '@core/vault/models/Vault';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { PageBuilder } from '@core/vault/ingest/PageBuilder';
import { FolderBuilder } from '@core/vault/ingest/FolderBuilder';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import type { Folder } from '@core/vault/models/Folder';
import type { Page } from '@core/vault/models/Page';

/**
 * CHARACTERIZATION of what each collection kind gets TODAY through the real AppLayout/PageHost
 * composition — written before the property-registry / collection-definition migration. It pins the
 * decisions that currently live as scattered conditionals in PageHost (header actions, create cards,
 * default layout) so a CollectionDefinition can replace them without silently changing any.
 *
 *  - "CURRENT BEHAVIOR" = must survive the migration unless a product decision changes it.
 *  - "KNOWN DEFECT:"    = confirmed wrong/inconsistent, deliberately not fixed yet; a tripwire that is
 *                         expected to be rewritten when the defect is fixed.
 *  - "FIXED BY …"       = was a known defect, fixed by the collection-definition migration; kept to
 *                         prove it stays fixed.
 *
 * Daily Notes collection pages are already characterized end-to-end by
 * PageHost.dailyNotesCollections.test.tsx (feature-flagged off by default) and are not repeated.
 */

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const ROOT = '/vault';
const folderBuilder = new FolderBuilder();

function folder(path: string, parentPath: string | null): Folder {
  // A folder's id is its path when it has no frontmatter id.
  return folderBuilder.build({ parentId: parentPath, directory: { path, parentPath, frontmatter: null } });
}

function pageIn(folderPath: string, id: string, name: string): Page {
  return new PageBuilder(ROOT).build({
    parentId: folderPath,
    page: {
      path: `${folderPath}/${name}.md`,
      directoryPath: folderPath,
      frontmatter: { id },
      frontmatterAnalysis: { aliases: [] },
      content: `${name} body`,
      analysis: { headings: [], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    },
  });
}

const PROJECTS = `${ROOT}/Projects`;
const INBOX = `${ROOT}/Inbox`;
const TEMPLATES = `${ROOT}/Templates`;
const ARCHIVE = `${ROOT}/Archive`;

function makeApplication(collectionViewConfigStore?: CollectionViewConfigStore): Application {
  const folders = [
    folder(PROJECTS, null),
    folder(INBOX, null),
    folder(TEMPLATES, null),
    folder(ARCHIVE, null),
    folder(`${PROJECTS}/Sub`, PROJECTS),
    folder(`${TEMPLATES}/Meetings`, TEMPLATES),
    folder(`${INBOX}/Triage`, INBOX),
  ];
  const pages = [
    pageIn(PROJECTS, 'plan', 'Plan'),
    pageIn(INBOX, 'captured', 'Captured'),
    pageIn(TEMPLATES, 'tpl', 'Meeting'),
    pageIn(ARCHIVE, 'old', 'Old note'),
  ];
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
    []
  );
  const application = new Application(
    vault,
    new InMemoryVaultFileSystem(),
    undefined,
    undefined,
    collectionViewConfigStore
  );
  application.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
  return application;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderFolder(path: string, persistedLayout?: 'list' | 'table' | 'card'): Promise<Application> {
  const application = makeApplication();
  if (persistedLayout) {
    application.collectionViewConfigStore.update(collectionViewKeyForFolder(path), { layout: persistedLayout });
  }
  await application.folderOperations.open(path);
  render(<AppLayout application={application} />);
  await flush();
  return application;
}

/** Opens a folder whose saved Configure state was written by an earlier build or the current one — raw, exactly as in workspace.json. */
async function renderFolderSavedAs(path: string, savedEntry: Record<string, unknown>): Promise<Application> {
  const fileSystem = new InMemoryVaultFileSystem({
    [`${ROOT}/.clutter/workspace.json`]: JSON.stringify({
      collectionViewConfig: { [collectionViewKeyForFolder(path)]: savedEntry },
    }),
  });
  const application = makeApplication(await CollectionViewConfigStore.load(fileSystem, ROOT));
  await application.folderOperations.open(path);
  render(<AppLayout application={application} />);
  await flush();
  return application;
}

const tableHeaders = () =>
  [...document.querySelectorAll('.collection-table__header-cell')].map((cell) => cell.textContent);

const hasCreateFolderCard = () => document.querySelector('.collection-grid--fixed-rows > .collection-card--empty') !== null;
const newButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="New"]');
const hasTable = () => document.querySelector('.collection-table') !== null;
// The notes in a List — not its trailing "New note" action row.
const noteRows = () => document.querySelectorAll('.collection-list .collection-entry:not(.collection-entry--new)').length;
const bodyHasText = (text: string) => (document.body.textContent ?? '').includes(text);

/** Opens the header's Add menu (the caret beside "New") and returns its rows (empty when there is no caret: "New" is a single-action button). */
function newMenuRows(): string[] {
  const caret = document.querySelector<HTMLButtonElement>('button[aria-label="Add options"]');
  if (!caret) {
    return [];
  }
  fireEvent.click(caret);
  return [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim() ?? '');
}

describe('CURRENT BEHAVIOR — header actions and create affordances, by collection kind', () => {
  it('an ordinary folder: a New plus with a menu of New folder / From template, no create-folder card, Table by default', async () => {
    await renderFolder(PROJECTS);

    expect(newButton()).not.toBeNull();
    expect(newMenuRows()).toEqual(['New folder', 'From template', 'Select template']);
    expect(hasCreateFolderCard()).toBe(false);
    expect(hasTable()).toBe(true);
  });

  it('Inbox: a New plus with a menu of From template only — no New folder, no create-folder card, no folders section; Table by default', async () => {
    await renderFolder(INBOX);

    expect(newButton()).not.toBeNull();
    expect(newMenuRows()).toEqual(['From template']);
    expect(hasCreateFolderCard()).toBe(false);
    expect(hasTable()).toBe(true);
    expect(bodyHasText('Captured')).toBe(true);
    // Inbox lists only its notes: the subfolder that exists in the vault is not drawn.
    expect(bodyHasText('Triage')).toBe(false);
    expect(document.querySelectorAll('.collection-grid--fixed-rows')).toHaveLength(0);
  });

  it('Inbox\'s table ends with the contextual New note action', async () => {
    await renderFolder(INBOX);

    const rows = document.querySelectorAll('.collection-table-row--new-item');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.querySelector('.collection-entry__title')?.textContent).toBe('New note');
  });

  it('Templates: a New template button with a menu offering New folder — NO From template; Table by default', async () => {
    await renderFolder(TEMPLATES);

    expect(newButton()).toBeNull();
    expect(document.querySelector('button[aria-label="New template"]')).not.toBeNull();
    expect(newMenuRows()).toEqual(['New folder']);
    expect(hasCreateFolderCard()).toBe(false);
    expect(hasTable()).toBe(true);
  });

  it('Archive: NO header action, NO create-folder card, NO New note row (nothing is created in the Archive); Table by default', async () => {
    await renderFolder(ARCHIVE);

    expect(newButton()).toBeNull();
    expect(hasCreateFolderCard()).toBe(false);
    expect(bodyHasText('New note')).toBe(false);
    expect(hasTable()).toBe(true);
    expect(bodyHasText('Old note')).toBe(true);
  });

  it('a reserved folder has no editable title and no emoji / More-actions controls, while an ordinary folder is renameable', async () => {
    await renderFolder(INBOX);
    expect(document.querySelector('.page-title [contenteditable="true"], .page-title input')).toBeNull();
    cleanup();

    await renderFolder(PROJECTS);
    expect(document.querySelector('.page-title [contenteditable="true"], .page-title input, .page-title textarea')).not.toBeNull();
  });
});

describe('CURRENT BEHAVIOR — a persisted layout applies per folder, to Inbox like any other', () => {
  it('Inbox honours a persisted List layout (rows, no table)', async () => {
    await renderFolder(INBOX, 'list');

    expect(hasTable()).toBe(false);
    expect(noteRows()).toBe(1);
  });

  it('Inbox honours a persisted Card layout (a note card, no table)', async () => {
    await renderFolder(INBOX, 'card');

    expect(hasTable()).toBe(false);
    expect(document.querySelectorAll('.collection-card').length).toBeGreaterThan(0);
    expect(noteRows()).toBe(0);
  });
});

describe('FIXED BY THE COLLECTION DEFINITION — Templates lists the subfolders it lets you create', () => {
  // Before: PageHost emptied Templates' folders section (`folders=[]`) while still wiring the create-folder
  // card, so a folder created there never appeared. Templates is now an ordinary folder hierarchy that can
  // create notes and folders (and is not offered "From template").
  const folderCards = () =>
    document.querySelectorAll('.collection-grid--fixed-rows > .collection-card');

  it('Templates list their real subfolders without an Add card', async () => {
    await renderFolder(TEMPLATES);

    expect(hasCreateFolderCard()).toBe(false);
    expect(folderCards()).toHaveLength(1);
    expect(bodyHasText('Meetings')).toBe(true);
  });

  it('an ordinary folder lists its real subfolders, like Templates', async () => {
    await renderFolder(PROJECTS);

    expect(folderCards()).toHaveLength(1);
    expect(bodyHasText('Sub')).toBe(true);
  });

  it('Templates creates a folder through the same New folder dialog, directly under Templates', async () => {
    const application = await renderFolder(TEMPLATES);
    const create = vi.spyOn(application.folderOperations, 'create');
    newMenuRows();
    fireEvent.click([...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent === 'New folder')!);
    await flush();

    expect(document.querySelector('.new-folder__title')?.textContent).toBe('New folder');
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(document.querySelector<HTMLInputElement>('input[aria-label="Folder name"]')!, {
      target: { value: 'Standups' },
    });
    fireEvent.click(document.querySelector<HTMLElement>('.new-folder__create-button')!);
    await flush();

    expect(create).toHaveBeenCalledWith('Standups', TEMPLATES);
    expect(application.vault.getFolderByPathCaseInsensitive(`${TEMPLATES}/Standups`)).toBeDefined();
  });

  it('Templates offers New folder but no From template', async () => {
    await renderFolder(TEMPLATES);

    expect(document.querySelector('button[aria-label="New template"]')).not.toBeNull();
    expect(bodyHasText('From template')).toBe(false);
  });

  it('ordinary folders — including a nested one — offer New folder and From template beside the New plus', async () => {
    await renderFolder(PROJECTS);
    expect(newMenuRows()).toEqual(['New folder', 'From template', 'Select template']);
    cleanup();

    await renderFolder(`${PROJECTS}/Sub`);
    expect(newMenuRows()).toEqual(['New folder', 'From template', 'Select template']);
  });
});

describe('FIXED BY THE ARCHIVE MIGRATION — the Archive has no Card', () => {
  it('a persisted Card layout on the Archive resolves to its default, the Table', async () => {
    await renderFolder(ARCHIVE, 'card');

    expect(hasTable()).toBe(true);
    expect(bodyHasText('Old note')).toBe(true);
    expect(document.querySelectorAll('.collection-card')).toHaveLength(0);
  });

  it('a persisted List layout on the Archive is honoured', async () => {
    await renderFolder(ARCHIVE, 'list');

    expect(hasTable()).toBe(false);
    expect(noteRows()).toBe(1);
  });

  it('the same persisted Card layout on an ordinary folder DOES draw note cards (so the fallback is the Archive\'s alone)', async () => {
    await renderFolder(PROJECTS, 'card');

    expect(noteRows()).toBe(0);
    expect(document.querySelectorAll('.collection-card').length).toBeGreaterThan(0);
  });
});

describe('CURRENT BEHAVIOR — saved Configure state, resolved through the real composition', () => {
  it('a saved property override hides that property\'s column — and only that one', async () => {
    await renderFolderSavedAs(PROJECTS, { layout: 'table', propertyOverrides: { cover: false } });

    expect(tableHeaders()).toEqual(['Name', 'Last edited']);
  });

  it('with nothing saved, a note collection shows every default property it offers', async () => {
    await renderFolder(PROJECTS);

    // (Cover image is a column only when the host can change covers — a note collection can.)
    expect(tableHeaders()).toEqual(['Name', 'Cover image', 'Last edited']);
  });

  it('an entry saved before the property registry (the full snapshot) is converted: what the user had hidden stays hidden', async () => {
    await renderFolderSavedAs(PROJECTS, {
      layout: 'table',
      properties: { description: true, created: false, updated: true, archived: true, cover: true, preview: true, title: true, size: true },
    });

    expect(tableHeaders()).toEqual(['Name', 'Cover image', 'Last edited']);
  });

  it('an old snapshot of nothing but defaults changes nothing — including the properties a note collection never offers', async () => {
    await renderFolderSavedAs(PROJECTS, {
      properties: { description: true, created: true, updated: true, archived: true, cover: true, preview: true, title: true, size: true },
    });

    expect(tableHeaders()).toEqual(['Name', 'Cover image', 'Created', 'Last edited']);
  });

  it('the Archive\'s old snapshot hides its Archived column when the user had hidden it', async () => {
    await renderFolderSavedAs(ARCHIVE, {
      layout: 'table',
      properties: { description: true, created: true, updated: true, archived: false, cover: true, preview: true, title: true, size: true },
    });

    // The snapshot hid the archive date: a real choice. Its other choices (Created, Last edited, File size) are ignored — the Archive no longer offers them.
    expect(tableHeaders()).toEqual(['Name']);
  });

  it('the Archive shows its Archived column by default', async () => {
    await renderFolder(ARCHIVE);

    // Name, then its visible properties in registry order — Type is available but off until turned on.
    expect(tableHeaders()).toEqual(['Name', 'Archived date']);
  });

  it('a saved `name: false` cannot hide the Name column — Name is required in a table', async () => {
    await renderFolderSavedAs(PROJECTS, { layout: 'table', propertyOverrides: { name: false } });

    expect(tableHeaders()[0]).toBe('Name');
  });

  it('an old snapshot\'s `title: false` (the Asset card\'s name toggle) cannot hide a note collection\'s name either', async () => {
    await renderFolderSavedAs(PROJECTS, {
      layout: 'table',
      properties: { description: true, created: true, updated: true, archived: true, cover: true, preview: true, title: false, size: true },
    });

    expect(tableHeaders()[0]).toBe('Name');
  });

  it('a saved sort by a property this collection does not offer falls back to its default sort (Name, A→Z)', async () => {
    await renderFolderSavedAs(INBOX, { layout: 'list', sort: { property: 'size', direction: 'up' } });

    expect(noteRows()).toBe(1);
    expect(bodyHasText('Captured')).toBe(true);
  });

  it('Configure shows Name ticked and locked, and the same properties in every layout', async () => {
    await renderFolder(PROJECTS);
    fireEvent.click(document.querySelector('button[aria-label="View options"][aria-haspopup="menu"]')!);
    fireEvent.click([...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === 'Properties')!);

    const rows = [...document.querySelectorAll('[role="menuitem"]')];
    expect(rows.map((row) => row.textContent)).toEqual(['Name', 'Description', 'Cover image', 'Created', 'Last edited']);
    expect(rows[0]).toHaveAttribute('aria-disabled', 'true');
    expect(rows[1]).not.toHaveAttribute('aria-disabled');
  });
});

describe('CURRENT BEHAVIOR — one Create capability per collection (header and body share the handler)', () => {
  it('Inbox: the table\'s Create row and the header\'s "New note" both run the same note creation in Inbox', async () => {
    const application = makeApplication();
    const openDraft = vi.spyOn(application.pageOperations, 'openDraft').mockResolvedValue(undefined as never);
    await application.folderOperations.open(INBOX);
    render(<AppLayout application={application} />);
    await flush();

    fireEvent.click(document.querySelector('.collection-table-row--new-item')!);
    expect(openDraft).toHaveBeenCalledTimes(1);
    expect(openDraft).toHaveBeenLastCalledWith({ folderId: INBOX });

    // The header's plus creates the note straight away.
    fireEvent.click(newButton()!);
    expect(openDraft).toHaveBeenCalledTimes(2);
    expect(openDraft).toHaveBeenLastCalledWith({ folderId: INBOX });
  });

  it('List and Table retain Create rows, Card uses the header only', async () => {
    for (const layout of ['list', 'table', 'card'] as const) {
      await renderFolder(PROJECTS, layout);

      const found =
        layout === 'list'
          ? document.querySelector('.collection-list > .collection-entry--new')
          : layout === 'table'
            ? document.querySelector('.collection-table-row--new-item')
            : document.querySelector('.collection-grid:not(.collection-grid--fixed-rows) > .collection-card--empty');
      if (layout === 'card') expect(found).toBeNull();
      else expect(found, layout).not.toBeNull();
      expect(newButton()).not.toBeNull();
      cleanup();
    }
  });

  it('a completely empty collection shows the empty state and no Create row (the header "+" is the way in)', async () => {
    await renderFolder(`${PROJECTS}/Sub`);

    expect(document.querySelector('[role="status"]')).not.toBeNull();
    expect(document.querySelector('.collection-table-row--new-item')).toBeNull();
    expect(newButton()).not.toBeNull();
  });
});

describe('Default template — the folder Add menu section, by collection kind', () => {
  const rowTitles = () =>
    [...document.querySelectorAll<HTMLElement>('.picker-card [role="menuitem"]')].map((row) => row.textContent ?? '');
  const openSetDefault = () => {
    newMenuRows();
    fireEvent.click(
      [...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent === 'Select template')!
    );
  };

  it('an ordinary folder (and a nested one) shows the section after From template, under a non-interactive heading', async () => {
    await renderFolder(PROJECTS);

    expect(newMenuRows()).toEqual(['New folder', 'From template', 'Select template']);
    expect(bodyHasText('Default template')).toBe(true);
    expect([...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent)).not.toContain('Default template');
    cleanup();

    await renderFolder(`${PROJECTS}/Sub`);
    expect(newMenuRows()).toContain('Select template');
  });

  it('Inbox, Templates and the Archive never show it', async () => {
    await renderFolder(INBOX);
    expect(newMenuRows()).toEqual(['From template']);
    expect(bodyHasText('Default template')).toBe(false);
    cleanup();

    await renderFolder(TEMPLATES);
    expect(newMenuRows()).toEqual(['New folder']);
    expect(bodyHasText('Default template')).toBe(false);
    cleanup();

    await renderFolder(`${TEMPLATES}/Meetings`);
    expect(newMenuRows()).toEqual(['New folder']);
    cleanup();

    await renderFolder(ARCHIVE);
    expect(newMenuRows()).toEqual([]);
    expect(bodyHasText('Default template')).toBe(false);
  });

  const menuRowsNow = () => [...document.querySelectorAll('.menu [role="menuitem"]')].map((i) => i.textContent?.trim() ?? '');
  const menuItem = (text: string) =>
    [...document.querySelectorAll<HTMLElement>('.menu [role="menuitem"]')].find((i) => i.textContent === text)!;

  it('Select template stores the page id and the menu then shows the template with Default, Edit template and Remove; Edit changes it; Remove restores Select template', async () => {
    const application = await renderFolder(PROJECTS);
    const stored = () => application.vault.getFolder(PROJECTS)!.metadata.defaultTemplateId;

    openSetDefault();
    expect(rowTitles()).toEqual(['New template', 'Meeting']);
    fireEvent.click(document.querySelectorAll<HTMLElement>('.picker-card [role="menuitem"]')[1]!);
    await flush();
    expect(stored()).toBe('tpl');
    expect(document.querySelector('.picker-card')).toBeNull();

    // Back in the still-open create menu, with the chosen template (and its Default pill) already shown.
    expect(menuRowsNow()).toEqual(['New folder', 'From template', 'MeetingDefault', 'Edit template', 'Remove']);

    expect(document.querySelector('.menu .pill.pill--small')?.textContent).toBe('Default');
    // No divider above From template or above Edit template: only the one ahead of the section.
    expect(document.querySelectorAll('.menu [role="separator"]')).toHaveLength(1);

    // Clicking the selected template's row opens the same picker, the current default marked with the Default pill.
    fireEvent.click([...document.querySelectorAll<HTMLElement>('.menu [role="menuitem"]')].find((i) => i.textContent?.includes('Meeting'))!);
    expect(rowTitles()).toEqual(['New template', 'MeetingDefault']);
    expect(document.querySelector('.picker-card .pill.pill--small')?.textContent).toBe('Default');
    fireEvent.click(document.querySelectorAll<HTMLElement>('.picker-card [role="menuitem"]')[1]!);
    await flush();
    expect(stored()).toBe('tpl');

    fireEvent.click(menuItem('Remove'));
    await flush();
    expect(stored()).toBeNull();
    // The menu stays open and shows Select template again.
    expect(menuRowsNow()).toEqual(['New folder', 'From template', 'Select template']);
  });

  it('a stored id that is no longer a template is treated as unavailable: nothing marked, nothing substituted', async () => {
    const application = await renderFolder(PROJECTS);
    await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'deleted-template' });
    await flush();

    openSetDefault();

    expect(rowTitles()).toEqual(['New template', 'Meeting']);
    expect(application.vault.getFolder(PROJECTS)!.metadata.defaultTemplateId).toBe('deleted-template');
  });

  const withSpies = (application: Application) => ({
    openDraft: vi.spyOn(application.pageOperations, 'openDraft'),
    mutateBody: vi.spyOn(application.pageOperations, 'mutateBody'),
    open: vi.spyOn(application.pageOperations, 'open'),
  });
  const plus = () => document.querySelector<HTMLButtonElement>('button[aria-label="New"]')!;

  it('the + button without a default template creates a blank note in the folder', async () => {
    const application = await renderFolder(PROJECTS);
    const spies = withSpies(application);

    fireEvent.click(plus());
    await flush();

    expect(spies.openDraft).toHaveBeenCalledWith({ folderId: PROJECTS });
    expect(spies.mutateBody).not.toHaveBeenCalled();
  });

  it('the + button with a valid default creates the note straight from that template, in the folder, without the picker', async () => {
    const application = await renderFolder(PROJECTS);
    await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'tpl' });
    await flush();
    const spies = withSpies(application);

    fireEvent.click(plus());
    await flush();

    expect(spies.openDraft).toHaveBeenCalledWith({ folderId: PROJECTS });
    expect(spies.mutateBody).toHaveBeenCalledTimes(1);
    expect(spies.mutateBody.mock.calls[0]![1]('', { markdown: '' })).toBe('Meeting body');
    expect(document.querySelector('.picker-card')).toBeNull();
    expect(document.querySelector('.menu')).toBeNull();
  });

  it('the + button falls back to a blank note when the default no longer resolves to a template', async () => {
    const application = await renderFolder(PROJECTS);
    await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'deleted-template' });
    await flush();
    const spies = withSpies(application);

    fireEvent.click(plus());
    await flush();

    expect(spies.openDraft).toHaveBeenCalledWith({ folderId: PROJECTS });
    expect(spies.mutateBody).not.toHaveBeenCalled();
  });

  it('the dropdown\'s From template still creates from the chosen template, whatever the default is', async () => {
    const application = await renderFolder(PROJECTS);
    const spies = withSpies(application);

    newMenuRows();
    fireEvent.click(menuItem('From template'));
    // Rows: "New template", then Meeting.
    fireEvent.click(document.querySelectorAll<HTMLElement>('.picker-card [role="menuitem"]')[1]!);
    await flush();

    expect(spies.openDraft).toHaveBeenCalledWith({ folderId: PROJECTS });
    expect(spies.mutateBody).toHaveBeenCalledTimes(1);
    expect(application.vault.getFolder(PROJECTS)!.metadata.defaultTemplateId).toBeNull();
  });

  it('+ with a default and From template inherit the same metadata from the template (one shared creation)', async () => {
    const inheritedBy = async (create: (application: Application) => void): Promise<unknown> => {
      const application = await renderFolder(PROJECTS);
      await application.pageOperations.updateMetadata('tpl', { icon: '🧾', description: 'About', tags: ['meeting'] });
      await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'tpl' });
      await flush();
      const updateMetadata = vi.spyOn(application.pageOperations, 'updateMetadata');

      create(application);
      await flush();

      expect(updateMetadata).toHaveBeenCalledTimes(1);
      const patch = updateMetadata.mock.calls[0]![1];
      cleanup();
      return patch;
    };

    const viaPlus = await inheritedBy(() => fireEvent.click(plus()));
    const viaMenu = await inheritedBy(() => {
      newMenuRows();
      fireEvent.click(menuItem('From template'));
      fireEvent.click(document.querySelectorAll<HTMLElement>('.picker-card [role="menuitem"]')[1]!);
    });

    expect(viaPlus).toEqual({ icon: '🧾', description: 'About', tags: ['meeting'] });
    expect(viaMenu).toEqual(viaPlus);
  });

  it('clicking the selected template row opens the picker; choosing another template updates the persisted default', async () => {
    const application = await renderFolder(PROJECTS);
    await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'tpl' });
    await flush();

    newMenuRows();
    fireEvent.click([...document.querySelectorAll<HTMLElement>('.menu [role="menuitem"]')].find((i) => i.textContent?.includes('Meeting'))!);
    expect(rowTitles()).toEqual(['New template', 'MeetingDefault']);
    fireEvent.click(document.querySelectorAll<HTMLElement>('.picker-card [role="menuitem"]')[1]!);
    await flush();

    expect(application.vault.getFolder(PROJECTS)!.metadata.defaultTemplateId).toBe('tpl');
  });

  it('Edit template opens the actual template for editing (no picker, no copy); Remove clears the default and keeps the template', async () => {
    const application = await renderFolder(PROJECTS);
    await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'tpl' });
    await flush();
    const spies = withSpies(application);

    newMenuRows();
    fireEvent.click(menuItem('Edit template'));
    await flush();

    expect(spies.open).toHaveBeenCalledWith('tpl');
    expect(spies.openDraft).not.toHaveBeenCalled();
    expect(document.querySelector('.picker-card')).toBeNull();
  });

  it('Remove clears the persisted default and leaves the template itself untouched', async () => {
    const application = await renderFolder(PROJECTS);
    await application.folderOperations.updateMetadata(PROJECTS, { defaultTemplateId: 'tpl' });
    await flush();
    const before = application.vault.getPage('tpl')!;

    newMenuRows();
    fireEvent.click(menuItem('Remove'));
    await flush();

    expect(application.vault.getFolder(PROJECTS)!.metadata.defaultTemplateId).toBeNull();
    expect(application.vault.getPage('tpl')).toBe(before);
    expect(document.querySelector('.menu')!.textContent).toContain('Select template');
  });
});

describe('PageHost — Reset view', () => {
  const openViewOptions = () => fireEvent.click(document.querySelector('button[aria-label="View options"]')!);
  const resetRow = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    .find(row => row.querySelector('.menu__item-label')?.textContent === 'Reset view')!;

  it('restores all layout preferences and the shared default sort, retaining manual order and other collections', async () => {
    const order = ['n:plan', 'f:' + PROJECTS + '/Sub'];
    const application = await renderFolderSavedAs(PROJECTS, {
      layout: 'list', propertyOverrides: { updated: false, description: false },
      listPropertyOverrides: { created: true },
      layoutPropertyOverrides: { card: { cover: false } },
      sort: { property: 'created', direction: 'up' },
      sidebarSort: { key: 'manual', direction: 'down' }, sidebarOrder: order,
    });
    const store = application.collectionViewConfigStore;
    const key = collectionViewKeyForFolder(PROJECTS);
    act(() => store.update(collectionViewKeyForFolder(INBOX), { layout: 'list' }));
    expect(hasTable()).toBe(false);
    openViewOptions();
    expect(resetRow()).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(resetRow());
    await flush();
    expect(hasTable()).toBe(true);
    // Description is drawn inside the Name cell, never as a separate column.
    expect(tableHeaders()).toEqual(['Name', 'Cover image', 'Last edited']);
    expect(store.get(key)).toEqual({ sidebarOrder: order });
    expect(document.querySelector('.collection-table__header-cell--sorted')).toBeNull();
    expect(store.get(collectionViewKeyForFolder(INBOX))).toEqual({ layout: 'list' });
    openViewOptions();
    expect(resetRow()).toHaveAttribute('aria-disabled', 'true');
    const menuRow = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find(row => row.querySelector('.menu__item-label')?.textContent === label)!;
    fireEvent.click(menuRow('Properties'));
    expect(menuRow('Description').querySelector('[data-icon="tick"]')).toBeInTheDocument();
    fireEvent.click(document.querySelector('button[aria-label="Back to configure"]')!);
    fireEvent.click(menuRow('Sort by'));
    expect(menuRow('Name').querySelector('[data-icon="tick"]')).toBeInTheDocument();
    for (const label of ['Created', 'Last edited', 'Manual']) {
      expect(menuRow(label).querySelector('[data-icon="tick"]')).toBeNull();
    }
    fireEvent.click(menuRow('Name'));
    await flush();
    expect(store.get(key)).toEqual({ sidebarSort: { key: 'name', direction: 'up' }, sidebarOrder: order });
    expect(menuRow('Name').querySelector('[data-icon="tick"]')).toBeInTheDocument();
    expect(document.querySelector('.collection-table__header-cell--sorted')?.textContent).toBe('Name');
    fireEvent.click(document.querySelector('button[aria-label="Back to configure"]')!);
    expect(resetRow()).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(resetRow());
    await flush();
    expect(store.get(key)).toEqual({ sidebarOrder: order });
    expect(document.querySelector('.collection-table__header-cell--sorted')).toBeNull();
    openViewOptions();
    fireEvent.click(menuRow('Sort by'));
    const manualRow = menuRow('Manual');
    expect(manualRow).toBeInTheDocument();
    fireEvent.click(manualRow);
    await flush();
    expect(store.get(key)).toEqual({ sidebarSort: { key: 'manual', direction: 'down' }, sidebarOrder: order });
  });

  it('clears a legacy visibility snapshot rather than retaining a hidden column', async () => {
    const application = await renderFolderSavedAs(ARCHIVE, {
      properties: { description: false, created: false, updated: false, archived: false },
    });
    expect(tableHeaders()).toEqual(['Name']);
    openViewOptions();
    fireEvent.click(resetRow());
    await flush();
    expect(tableHeaders()).toEqual(['Name', 'Archived date']);
    expect(application.collectionViewConfigStore.get(collectionViewKeyForFolder(ARCHIVE))).toBeUndefined();
  });
});


describe('PageHost — shared navigation viewport', () => {
  it('starts every distinct destination at the top, including returning through history', async () => {
    const application = await renderFolder(PROJECTS);
    const scrollport = () => document.querySelector<HTMLElement>('.page__content')!;
    const navigate = async (open: () => unknown) => {
      scrollport().scrollTop = 350;
      scrollport().scrollLeft = 25;
      await act(async () => { await open(); });
      await flush();
      expect(scrollport()).not.toBeNull();
      expect(scrollport().scrollTop).toBe(0);
      expect(scrollport().scrollLeft).toBe(0);
    };
    await navigate(() => application.folderOperations.open(INBOX));
    await navigate(() => application.pageOperations.open('plan'));
    await navigate(() => application.pageOperations.open('captured'));
    await navigate(() => application.navigation.back());
    await navigate(() => application.navigation.forward());
    await navigate(() => application.navigation.openWorkspace());
    await navigate(() => application.navigation.openFavorites());
    await navigate(() => application.navigation.openAssets());
    await navigate(() => application.navigation.openAllTasks());
    await navigate(() => application.navigation.openTasksUnplanned());
    await navigate(() => application.navigation.openTaskInbox());
    await navigate(() => application.folderOperations.open(ARCHIVE));
    await navigate(() => application.folderOperations.open(PROJECTS));
    scrollport().scrollTop = 222;
    await act(async () => { application.collectionViewConfigStore.update(collectionViewKeyForFolder(PROJECTS), { layout: 'table' }); });
    await flush();
    expect(scrollport().scrollTop).toBe(222);
  });
});
