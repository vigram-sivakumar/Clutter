// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppLayout } from '../app-layout/AppLayout';
import { ToastProvider } from '@components/toast/ToastProvider';
import { Application } from '@core/application/Application';
import { Vault } from '@core/vault/models/Vault';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { PageBuilder } from '@core/vault/ingest/PageBuilder';
import { FrontmatterSerializer } from '@core/vault/ingest/FrontmatterSerializer';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import type { Page } from '@core/vault/models/Page';
import type { Folder } from '@core/vault/models/Folder';
import type { VaultResource } from '@core/vault/models/VaultResource';
/** The Assets recovery action runs through the real application and persistence Gate. */

// Application's constructor and the image URL resolver reach Tauri IPC with no runtime to answer under vitest.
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
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

const ROOT = '/vault';

/**
 * Archived state is physical location: a fixture meant to be archived (`status: 'archived'`) is
 * placed inside Archive/, since status alone no longer archives anything.
 */
function archivedLocation(path: string): string {
  return path.startsWith(`${ROOT}/Archive/`) ? path : `${ROOT}/Archive/${path.slice(path.lastIndexOf('/') + 1)}`;
}

function buildPage(path: string, id: string, frontmatter: Record<string, unknown> = {}): Page {
  if (frontmatter.status === 'archived') path = archivedLocation(path);
  return new PageBuilder(ROOT).build({
    parentId: null,
    page: {
      path,
      directoryPath: path.slice(0, path.lastIndexOf('/')),
      frontmatter: { id, ...frontmatter },
      frontmatterAnalysis: { aliases: [] },
      content: '',
      analysis: { headings: [], blockReferences: [], tasks: [], tags: [], links: [], embeds: [] },
    },
  });
}

function makeApplication(pages: Page[] = [], folders: Folder[] = [], resources: VaultResource[] = []): Application {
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
  const fileSystem = new InMemoryVaultFileSystem();
  for (const page of pages) {
    fileSystem.seedFile(page.path, new FrontmatterSerializer().serializeDocument(page, page.source.markdown));
  }
  for (const resource of resources) {
    fileSystem.seedFile(resource.path, 'binary');
  }
  const application = new Application(vault, fileSystem);
  application.attachVault(vault, new PageCreator(new UuidGenerator(), new PageFactory()), new DailyNoteService());
  return application;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}


function buildFolder(id: string, path: string, status: 'active' | 'archived', favorite = false): Folder {
  return {
    id,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    parentId: null,
    metadata: {
      defaultTemplateId: null,
      icon: '📁',
      favorite,
      description: null,
      cover: null,
      coverHidden: false,
      coverLayout: 'side',
      coverPositionAbove: 50,
      coverPositionSide: 50,
      status,
      archivedAt: null,
      originalPath: null,
      originalParentId: null,
    },
  };
}

const notice = () => document.querySelector<HTMLElement>('.toast--bottom-right');
const moveButton = () => notice() ? within(notice()!).getByRole('button', { name: 'Move', exact: true }) : null;
const laterButton = () => notice() ? within(notice()!).getByRole('button', { name: 'Later' }) : null;
const renderLayout = (application: Application) => render(<ToastProvider><AppLayout application={application} /></ToastProvider>);

function fixture() {
  const assets = buildFolder('assets', ROOT + '/Assets', 'active');
  const images = { ...buildFolder('images', ROOT + '/Assets/Images', 'active'), parentId: assets.id };
  const icons = { ...buildFolder('icons', ROOT + '/Assets/Images/Icons', 'active'), parentId: images.id };
  const other = { ...buildFolder('other', ROOT + '/Assets/Other', 'active'), parentId: assets.id };
  const notes = [images, icons, other].map((folder, i) => ({
    ...buildPage(folder.path + '/Note.md', 'note-' + i),
    parentId: folder.id,
  }));
  const ordinary = buildPage(ROOT + '/Outside.md', 'outside');
  const application = makeApplication([...notes, ordinary], [assets, images, icons, other]);
  return { application, assets, images, icons, other, notes, ordinary };
}

describe('Assets misplaced note recovery', () => {
  it('moves the selected subtree only, creates Inbox lazily and resolves duplicate names without overwriting', async () => {
    const { application, images, notes, ordinary } = fixture();
    expect(application.membershipSelector.getInboxFolder()).toBeUndefined();
    await application.folderOperations.open(images.id);
    renderLayout(application);
    await flush();
    expect(notice()?.textContent).toContain('2 notes found in this folder');
    expect(within(notice()!).getByRole('button', { name: 'Move to: Inbox' })).toBeEnabled();
    expect(moveButton()?.textContent).toBe('Move');
    expect(moveButton()).toBeEnabled();
    fireEvent.click(moveButton()!);
    await waitFor(() => expect(notice()).toBeNull());
    const inbox = application.membershipSelector.getInboxFolder()!;
    const moved = notes.slice(0, 2).map(note => application.vault.getPage(note.id)!);
    expect(moved.map(note => note.parentId)).toEqual([inbox.id, inbox.id]);
    expect(new Set(moved.map(note => note.path)).size).toBe(2);
    expect(application.vault.getPage(notes[2]!.id)?.path).toBe(notes[2]!.path);
    expect(application.vault.getPage(ordinary.id)?.path).toBe(ordinary.path);
    expect(application.vault.getFolder(images.id)?.path).toBe(images.path);
  });

  it('continues after a failed move and keeps the remaining note available for retry', async () => {
    const { application, notes } = fixture();
    const originalMove = application.pageOperations.move.bind(application.pageOperations);
    const move = vi.spyOn(application.pageOperations, 'move').mockImplementation((id, destination) =>
      id === notes[0]!.id ? Promise.reject(new Error('test failure')) : originalMove(id, destination));
    application.navigation.openAssets();
    renderLayout(application);
    await flush();
    expect(notice()?.textContent).toContain('3 notes found in Assets');
    fireEvent.click(moveButton()!);
    await waitFor(() => {
      expect(notice()?.textContent).toContain('1 note found in Assets');
      expect(moveButton()).toBeEnabled();
    });
    expect(application.vault.getPage(notes[0]!.id)?.path).toBe(notes[0]!.path);
    move.mockRestore();
    fireEvent.click(moveButton()!);
    await waitFor(() => expect(notice()).toBeNull());
  });
});

describe('Misplaced workspace asset recovery', () => {
  it('moves only the opened subtree, creates Assets lazily, leaves notes and attachments alone', async () => {
    const docs = buildFolder('docs', ROOT + '/Docs', 'active');
    const nested = { ...buildFolder('nested', ROOT + '/Docs/Nested', 'active'), parentId: docs.id };
    const other = buildFolder('other', ROOT + '/Other', 'active');
    const attachments = buildFolder('attachments', ROOT + '/Attachments', 'active');
    const resources: VaultResource[] = [docs, nested, other, attachments].map(folder => ({
      id: folder.id + '-asset', kind: 'image', name: 'Image.png',
      path: folder.path + '/Image.png', parentId: folder.id,
    }));
    const note = { ...buildPage(docs.path + '/Note.md', 'note'), parentId: docs.id };
    const application = makeApplication([note], [docs, nested, other, attachments], resources);
    expect(application.membershipSelector.getAssetsStorageFolder()).toBeUndefined();
    await application.folderOperations.open(docs.id);
    renderLayout(application);
    await flush();
    expect(notice()?.textContent).toContain('2 assets found in this folder');
    expect(within(notice()!).getByRole('button', { name: 'Move to: Assets' })).toBeEnabled();
    expect(moveButton()?.textContent).toBe('Move');
    fireEvent.click(moveButton()!);
    await waitFor(() => expect(notice()).toBeNull());
    const assets = application.membershipSelector.getAssetsStorageFolder()!;
    const moved = resources.slice(0, 2).map(resource => application.vault.getResource(resource.id)!);
    expect(moved.map(resource => resource.parentId)).toEqual([assets.id, assets.id]);
    expect(new Set(moved.map(resource => resource.path)).size).toBe(2);
    expect(application.vault.getResource('other-asset')?.path).toBe(resources[2]!.path);
    expect(application.vault.getResource('attachments-asset')?.path).toBe(resources[3]!.path);
    expect(application.vault.getPage(note.id)?.path).toBe(note.path);
  });
});

describe('Contextual recovery destination and deferral', () => {
  it('moves notes to an explicitly chosen ordinary folder instead of creating Inbox', async () => {
    const assets = buildFolder('custom-assets', ROOT + '/Assets', 'active');
    const projects = buildFolder('custom-projects', ROOT + '/Projects', 'active');
    const page = { ...buildPage(assets.path + '/Custom.md', 'custom-note'), parentId: assets.id };
    const application = makeApplication([page], [assets, projects]);
    application.navigation.openAssets();
    renderLayout(application);
    await flush();
    const field = within(notice()!).getByRole('button', { name: 'Move to: Inbox' });
    fireEvent.click(field);
    await waitFor(() => expect(document.querySelector('.move-destination-picker--above-toast')).not.toBeNull());
    const picker = document.querySelector<HTMLElement>('.move-destination-picker--above-toast')!;
    fireEvent.click(within(picker).getByText('Projects', { exact: true }));
    await waitFor(() => expect(within(notice()!).getByRole('button', { name: 'Move to: Projects' })).toBeEnabled());
    fireEvent.click(moveButton()!);
    await waitFor(() => expect(notice()).toBeNull());
    expect(application.vault.getPage(page.id)?.parentId).toBe(projects.id);
    expect(application.membershipSelector.getInboxFolder()).toBeUndefined();
  });

  it('defers one folder for the session without hiding a different affected folder', async () => {
    const assets = buildFolder('later-assets', ROOT + '/Assets', 'active');
    const first = { ...buildFolder('later-first', assets.path + '/First', 'active'), parentId: assets.id };
    const second = { ...buildFolder('later-second', assets.path + '/Second', 'active'), parentId: assets.id };
    const notes = [first, second].map((folder, i) => ({ ...buildPage(folder.path + '/Later.md', 'later-note-' + i), parentId: folder.id }));
    const application = makeApplication(notes, [assets, first, second]);
    await application.folderOperations.open(first.id);
    renderLayout(application);
    await flush();
    expect(notice()).not.toBeNull();
    fireEvent.click(laterButton()!);
    await waitFor(() => expect(notice()).toBeNull());
    await act(async () => application.folderOperations.open(second.id));
    await waitFor(() => expect(notice()).not.toBeNull());
    await act(async () => application.folderOperations.open(first.id));
    await waitFor(() => expect(notice()).toBeNull());
    expect(application.vault.getPage(notes[0]!.id)?.parentId).toBe(first.id);
  });
});
