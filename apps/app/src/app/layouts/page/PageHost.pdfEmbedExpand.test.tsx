// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { EditorView } from '@codemirror/view';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppLayout } from '../app-layout/AppLayout';
import { downloadResource } from '@shared/helpers/downloadResource';
import { Application } from '@core/application/Application';
import { Vault } from '@core/vault/models/Vault';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { PageBuilder } from '@core/vault/ingest/PageBuilder';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import type { VaultResource } from '@core/vault/models/VaultResource';
import type { Page } from '@core/vault/models/Page';
import type { Folder } from '@core/vault/models/Folder';
import { writeShowAssetsInFolders, readShowAssetsInFolders } from '@shared/helpers/showAssetsInFoldersPreference';

/**
 * End-to-end regression coverage for the Expand → PdfOverlay wiring bug:
 * the inline embed's own unit tests (embedLivePreview.pdf.test.ts) mount
 * only the CodeMirror widget in isolation and confirm the injected
 * `onPdfEmbedClick` callback is *called* — that passed even while the real
 * app showed no overlay, because the break was one layer up, in how
 * PageHost's own `resourceOverlay` state and `<PdfOverlay>` render were
 * wired together (see PageHost.tsx's own `openResourceOverlay`/
 * `resourceOverlay` state and the two `<PdfOverlay resource={...}>` call
 * sites). This suite renders the real `PageHost` composition — the same
 * one Sidebar.test.tsx's "opening a local resource pdf" suite already
 * exercises for the Sidebar entry point — so a break anywhere in the full
 * chain (PdfEmbedWidget → MarkdownEditor → PageHost → resourceOverlay →
 * PdfOverlay) fails a test, not just the widget's own callback-was-invoked
 * check.
 */

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
  convertFileSrc: (path: string) => `app://${path}`,
}));

vi.mock('@shared/helpers/downloadResource', () => ({ downloadResource: vi.fn(async () => {}) }));

// Same PDF.js mocking shape embedLivePreview.pdf.test.ts/PdfViewer.test.tsx
// already establish — this suite is about the Expand→PdfOverlay wiring,
// not pdf.js's real rendering pipeline.
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.mjs' }));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 1,
      getPage: vi.fn(() =>
        Promise.resolve({
          getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, scale }),
          render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
        })
      ),
      destroy: vi.fn(),
    }),
    destroy: vi.fn(),
  })),
  OutputScale: class {
    sx = 1;
    sy = 1;
    get scaled() {
      return false;
    }
  },
}));

vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => {
  class FakeTextLayerBuilder {
    div: HTMLDivElement;
    constructor() {
      this.div = document.createElement('div');
      this.div.className = 'textLayer';
    }
    async render() {}
    cancel() {}
  }
  return { TextLayerBuilder: FakeTextLayerBuilder };
});

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

// PdfPageCanvas.tsx observes page visibility for its current-page-indicator
// via a real IntersectionObserver — same stub shape PdfViewer.test.tsx's own
// beforeAll already establishes.
class IntersectionObserverMock {
  callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom has no real 2D canvas context — PdfPageCanvas only needs a
  // truthy object to pass to the (mocked) page.render() call.
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as never;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const ROOT = '/vault';

function buildNotePage(markdown: string, pathSegment = 'Note.md', locked = false): Page {
  const builder = new PageBuilder(ROOT);
  return builder.build({
    parentId: null,
    page: {
      path: `${ROOT}/${pathSegment}`,
      directoryPath: ROOT,
      frontmatter: { id: 'page-1', locked },
      frontmatterAnalysis: { aliases: [] },
      content: markdown,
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
    id: 'resource-pdf-1',
    kind: 'pdf',
    name: 'document.pdf',
    path: `${ROOT}/document.pdf`,
    parentId: null,
    ...overrides,
  };
}

function makeApplication(page: Page, resources: VaultResource[], folders: Folder[] = []): Application {
  const vault = new Vault(
    ROOT,
    [page],
    folders,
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

/** Drains the CM6/pdf.js load microtask chain the same way embedLivePreview.pdf.test.ts's own `flush()` does. */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe('PageHost: inline PDF embed Expand control opens the real PdfOverlay', () => {
  it('clicking Expand on a rendered ![[document.pdf]] embed opens PdfOverlay showing the same resource', async () => {
    const page = buildNotePage('Body text\n\n![[document.pdf]]\n');
    const resource = makeResource();
    const application = makeApplication(page, [resource]);
    await application.pageOperations.open(page.id);

    render(<AppLayout application={application} />);
    await flush();

    // Before Expand: the inline embed rendered, no overlay yet.
    expect(document.querySelector('.cm-pdf-embed')).not.toBeNull();
    expect(document.querySelector('.pdf-overlay .pdf-viewer')).toBeNull();

    const expandButton = document.querySelector<HTMLButtonElement>(
      '.cm-pdf-embed button[aria-label="Expand"]'
    );
    expect(expandButton).not.toBeNull();

    const editor = document.querySelector<HTMLElement>('.cm-editor .cm-content')!;
    const editorView = EditorView.findFromDOM(editor.closest<HTMLElement>('.cm-editor')!)!;
    expect(editorView).not.toBeNull();
    editor.focus();
    const original = editorView.state.doc.toString();
    fireEvent.click(expandButton!);

    // The actual bug this regression guards: the widget-level callback
    // firing is not proof the overlay opened — assert the rendered
    // PdfOverlay/PdfViewer DOM itself, showing the exact same resource.
    await waitFor(() => {
      expect(document.querySelector('.pdf-overlay .pdf-viewer')).not.toBeNull();
    });
    expect(document.querySelector('.pdf-overlay .pdf-viewer__title')?.textContent).toBe('document.pdf');
    const surface = document.querySelector<HTMLElement>('.pdf-overlay')!.closest<HTMLElement>('[data-overlay-modal]')!;
    expect(surface.contains(document.activeElement)).toBe(true);
    expect(editor.closest('[inert]')).not.toBeNull();
    const delivered = vi.fn();
    editor.addEventListener('keydown', delivered);
    editor.addEventListener('beforeinput', delivered);
    for (const key of ['Enter', 'Backspace', 'Delete', 'a']) {
      expect(fireEvent.keyDown(editor, { key })).toBe(false);
    }
    for (const inputType of ['insertText', 'insertParagraph', 'deleteContentBackward', 'historyUndo']) {
      expect(editor.dispatchEvent(new InputEvent('beforeinput', {
        bubbles: true, cancelable: true, inputType, data: 'a',
      }))).toBe(false);
    }
    expect(delivered).not.toHaveBeenCalled();
    expect(editorView.state.doc.toString()).toBe(original);
    editor.removeEventListener('keydown', delivered);
    editor.removeEventListener('beforeinput', delivered);
    fireEvent.keyDown(surface, { key: 'Escape' });
    expect(document.querySelector('.pdf-overlay')).toBeNull();
    expect(editor.closest('[inert]')).toBeNull();
    expect(editorView.state.doc.toString()).toBe(original);
  });

  it.each(['button', 'pointer', 'viewer'] as const)('exports the same original PDF through the %s menu, without editing the source', async trigger => {
    vi.mocked(downloadResource).mockClear();
    const page = buildNotePage('Body text\n\n![[Meeting Notes.pdf]]\n');
    const resource = makeResource({ name: 'Meeting Notes.pdf', path: `${ROOT}/Meeting Notes.pdf` });
    const application = makeApplication(page, [resource]);
    await application.pageOperations.open(page.id);
    render(<AppLayout application={application} />);
    await flush();
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    const original = view.state.doc.toString();
    if (trigger === 'viewer') {
      fireEvent.click(card.querySelector('[aria-label="Expand"]')!);
      await flush();
      fireEvent.click(document.querySelector('.pdf-viewer button[aria-label="More actions"]')!);
    } else if (trigger === 'pointer') {
      fireEvent.contextMenu(card, { clientX: 72, clientY: 84 });
    } else {
      const button = card.querySelector('[aria-label="More actions"]')!;
      fireEvent.mouseDown(button);
      fireEvent.click(button);
    }
    const menu = document.querySelector('[role="menu"]')!;
    const labels = Array.from(menu.querySelectorAll('[role="menuitem"]')).map(item => item.textContent);
    // Inline owns presentation and occurrence actions. The embedded
    // viewer intentionally has no Archive or Remove grant.
    expect(labels).toEqual(trigger === 'viewer'
      ? ['Move to…', 'Reveal in Clutter', 'Reveal in Finder', 'Copy path', 'Download']
      : ['PositionLeft', 'Move to…', 'Reveal in Clutter', 'Reveal in Finder', 'Copy path', 'Download', 'Edit source', 'Move to archive', 'Remove']);
    fireEvent.click(Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(item => item.textContent === 'Download')!);
    expect(downloadResource).toHaveBeenCalledTimes(1);
    expect(downloadResource).toHaveBeenCalledWith(resource.path, resource.name);
    expect(view.state.doc.toString()).toBe(original);
    expect(application.vault.getResource(resource.id)).toEqual(resource);
  });

  it.each(['button', 'pointer', 'viewer'] as const)('reveals the same local PDF row from the %s without navigating away', async trigger => {
    const page = buildNotePage('Body text\n\n![[document.pdf]]\n');
    const resource = makeResource();
    const application = makeApplication(page, [resource]);
    await application.pageOperations.open(page.id);
    application.workspace.setActiveSidebarTab('tasks');
    render(<AppLayout application={application} />);
    await flush();
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    if (trigger === 'viewer') {
      fireEvent.click(card.querySelector('[aria-label="Expand"]')!);
      await flush();
      fireEvent.click(document.querySelector('.pdf-viewer button[aria-label="More actions"]')!);
    } else if (trigger === 'pointer') {
      fireEvent.contextMenu(card, { clientX: 72, clientY: 84 });
    } else {
      const button = card.querySelector('[aria-label="More actions"]')!;
      fireEvent.mouseDown(button);
      fireEvent.click(button);
    }
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Reveal in Clutter');
    expect(item).toBeDefined();
    fireEvent.click(item!);
    await flush();
    expect(application.workspace.activeSidebarTab).toBe('notes');
    const row = document.querySelector(`[data-sidebar-reveal-id="asset:${resource.id}"]`);
    expect(row?.getAttribute('data-reveal-highlight')).toBe('visible');
    expect(application.workspace.activePageId).toBe(page.id);
    expect(application.vault.getResource(resource.id)).toEqual(resource);
    expect(document.querySelector('.pdf-viewer')).toBeNull();
  });

  it.each([
    ['library-root', 'pointer'], ['library-subfolder', 'pointer'],
    ['library-root', 'viewer'], ['library-subfolder', 'viewer'],
    ['attachments', 'pointer'], ['attachments', 'viewer'],
    ['hidden-ordinary', 'pointer'], ['hidden-library-folder', 'pointer'],
  ] as const)('routes or omits Reveal in Clutter for %s from %s according to real membership', async (location, trigger) => {
    const folder = (id: string, name: string, parent: Folder | null = null): Folder => ({
      id, name, path: `${parent?.path ?? ROOT}/${name}`, parentId: parent?.id ?? null,
      metadata: {
        defaultTemplateId: null, icon: null, favorite: false, description: '',
        cover: null, coverHidden: false, coverLayout: 'side', coverPositionAbove: 50,
        coverPositionSide: 50, status: 'active', archivedAt: null, originalPath: null, originalParentId: null,
      },
    });
    const assets = folder('library', 'Assets');
    const nested = folder('library-subfolder', 'Documents', assets);
    const attachments = folder('attachments', 'Attachments');
    const ordinary = folder('ordinary', 'Projects');
    const hiddenLibrary = folder('hidden-library', '.Hidden', assets);
    const parent = location === 'library-root' ? assets : location === 'library-subfolder' ? nested :
      location === 'attachments' ? attachments : location === 'hidden-library-folder' ? hiddenLibrary : ordinary;
    const reference = parent.path.slice(ROOT.length + 1) + '/document.pdf';
    const page = buildNotePage(`![[${reference}]]`);
    const resource = makeResource({ parentId: parent.id, path: `${parent.path}/document.pdf` });
    const application = makeApplication(page, [resource], [assets, nested, attachments, ordinary, hiddenLibrary]);
    const previousPreference = readShowAssetsInFolders();
    try {
      if (location === 'hidden-ordinary') writeShowAssetsInFolders(false);
      await application.pageOperations.open(page.id);
      render(<AppLayout application={application} />);
      await flush();
      const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
      if (trigger === 'viewer') {
        fireEvent.click(card.querySelector('[aria-label="Expand"]')!);
        await flush();
        fireEvent.click(document.querySelector('.pdf-viewer button[aria-label="More actions"]')!);
      } else fireEvent.contextMenu(card, { clientX: 72, clientY: 84 });
      const menu = document.querySelector('[role="menu"]')!;
      const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      expect(items.some(item => item.textContent === 'Reveal in Finder')).toBe(true);
      const reveal = items.find(item => item.textContent === 'Reveal in Clutter');
      if (location === 'attachments' || location === 'hidden-ordinary' || location === 'hidden-library-folder') {
        expect(reveal).toBeUndefined();
        expect(application.workspace.activePageId).toBe(page.id);
      } else {
        expect(reveal).toBeDefined();
        fireEvent.click(reveal!);
        await flush();
        expect(application.workspace.activeView).toEqual(location === 'library-root'
          ? { type: 'filtered-view', view: { kind: 'assets' } }
          : { type: 'folder', id: parent.id });
        expect(document.querySelector(`.collection__content [data-resource-id="${resource.id}"]`)).toHaveAttribute('data-reveal-highlight', 'visible');
        expect(document.querySelector('.pdf-viewer')).toBeNull();
        expect(application.workspace.canNavigateBack).toBe(true);
        application.navigation.back();
        await flush();
        expect(application.workspace.activePageId).toBe(page.id);
      }
      expect(application.vault.getResource(resource.id)).toEqual(resource);
    } finally {
      cleanup();
      writeShowAssetsInFolders(previousPreference);
    }
  });

  it.each(['button', 'pointer'] as const)('a locked note grants only safe inline PDF actions through the %s trigger', async trigger => {
    const page = buildNotePage('![[document.pdf]]', 'Note.md', true);
    const resource = makeResource();
    const application = makeApplication(page, [resource]);
    await application.pageOperations.open(page.id);
    render(<AppLayout application={application} />);
    await flush();
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed')!;
    const more = card.querySelector<HTMLElement>('button[aria-label="More actions"]')!;
    expect(more.dataset.lockedMediaMenu).toBe('true');
    if (trigger === 'button') fireEvent.click(more);
    else fireEvent.contextMenu(card, { clientX: 72, clientY: 84 });
    const labels = [...document.querySelectorAll('[role="menuitem"]')].map(item => item.textContent);
    expect(labels.filter(label => label !== 'Reveal in Clutter')).toEqual(['Reveal in Finder', 'Copy path', 'Download']);
    vi.mocked(downloadResource).mockClear();
    fireEvent.click([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Download')!);
    expect(downloadResource).toHaveBeenCalledWith(resource.path, resource.name);
    expect(application.vault.getPage(page.id)?.metadata.locked).toBe(true);
    expect(application.vault.getPage(page.id)?.source.markdown).toBe(page.source.markdown);
    expect(application.vault.getResource(resource.id)).toEqual(resource);
    expect(card.querySelector('button[aria-label="Edit source"]')).toBeNull();
  });

  it('a locked note grants only existing PDF access/export actions in the viewer', async () => {
    const page = buildNotePage('![[document.pdf]]', 'Note.md', true);
    const resource = makeResource();
    const application = makeApplication(page, [resource]);
    await application.pageOperations.open(page.id);
    render(<AppLayout application={application} />);
    await flush();
    fireEvent.click(document.querySelector('.cm-pdf-embed button[aria-label="Expand"]')!);
    await flush();
    fireEvent.click(document.querySelector('.pdf-viewer button[aria-label="More actions"]')!);
    expect([...document.querySelectorAll('[role="menuitem"]')].map(item => item.textContent)).toEqual(
      ['Reveal in Clutter', 'Reveal in Finder', 'Copy path', 'Download']
    );
    vi.mocked(downloadResource).mockClear();
    fireEvent.click([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Download')!);
    expect(downloadResource).toHaveBeenCalledWith(resource.path, resource.name);
    expect(application.vault.getPage(page.id)?.metadata.locked).toBe(true);
    expect(application.vault.getResource(resource.id)).toEqual(resource);
  });

  it('works for a PDF whose filename contains spaces', async () => {
    const page = buildNotePage('![[Meeting Notes.pdf]]\n');
    const resource = makeResource({
      id: 'resource-pdf-spaces',
      name: 'Meeting Notes.pdf',
      path: `${ROOT}/Meeting Notes.pdf`,
    });
    const application = makeApplication(page, [resource]);
    await application.pageOperations.open(page.id);

    render(<AppLayout application={application} />);
    await flush();

    const expandButton = document.querySelector<HTMLButtonElement>(
      '.cm-pdf-embed button[aria-label="Expand"]'
    );
    expect(expandButton).not.toBeNull();

    fireEvent.click(expandButton!);

    await waitFor(() => {
      expect(document.querySelector('.pdf-overlay .pdf-viewer')).not.toBeNull();
    });
    expect(document.querySelector('.pdf-overlay .pdf-viewer__title')?.textContent).toBe('Meeting Notes.pdf');
  });
});

// These interaction fixtures exercise the already-loaded PDF runtime; the cold
// module admission and cancellation path has its own dedicated tests.
beforeAll(async () => { await (await import('@features/pdf/pdfWorker')).loadPdfRuntime(); });
