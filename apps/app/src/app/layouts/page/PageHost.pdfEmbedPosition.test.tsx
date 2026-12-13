// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppLayout } from '../app-layout/AppLayout';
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
import { FrontmatterSerializer } from '@core/vault/ingest/FrontmatterSerializer';
import { inSemanticBlockMode } from '@features/markdown/editor/codemirror/semanticBlockSelection/semanticBlockMode';

/**
 * The inline PDF embed's More actions menu: its Position section (Left / Center) rewrites
 * only the embed's own Markdown, through the real AppLayout -> PageHost -> MarkdownEditor ->
 * PdfEmbedWidget -> PdfEmbedMoreActions chain.
 */

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  isTauri: vi.fn().mockReturnValue(false),
  convertFileSrc: (path: string) => `app://${path}`,
}));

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

function buildNotePage(markdown: string, pathSegment = 'Note.md'): Page {
  const builder = new PageBuilder(ROOT);
  return builder.build({
    parentId: null,
    page: {
      path: `${ROOT}/${pathSegment}`,
      directoryPath: ROOT,
      frontmatter: { id: 'page-1' },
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

function makeApplication(page: Page, resources: VaultResource[], folders: Folder[] = [], fileSystem = new InMemoryVaultFileSystem()): Application {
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
  const application = new Application(vault, fileSystem);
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


function openMoreActions(): void {
  const button = document.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="More actions"]');
  expect(button).not.toBeNull();
  fireEvent.mouseDown(button!);
  fireEvent.click(button!);
}

function menuRows(): string[] {
  const menu = document.querySelector('.overlay__surface .menu');
  return Array.from(menu?.children ?? []).map((el) =>
    el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')
  );
}

function menuItem(label: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((el) => el.querySelector('.entry__content')?.textContent === label) ??
    null
  );
}

async function renderPdfNote(markdown: string): Promise<EditorView> {
  const page = buildNotePage(markdown);
  const application = makeApplication(page, [makeResource()]);
  await application.pageOperations.open(page.id);
  render(<AppLayout application={application} />);
  await flush();
  const editor = document.querySelector<HTMLElement>('.cm-editor');
  expect(editor).not.toBeNull();
  return EditorView.findFromDOM(editor!.parentElement as HTMLElement)!;
}

describe('PageHost: inline PDF embed More actions — Position', () => {
  it('opens with Position first (title, Left, Center), a divider, then the resource actions, then Remove', async () => {
    await renderPdfNote('Body text\n\n![[document.pdf]]\n');
    openMoreActions();

    const rows = menuRows();
    expect(rows.slice(0, 4)).toEqual(['PositionLeft', '---', 'Move to…', '---']);
    expect(rows.slice(-4)).toEqual(['---', 'Move to archive', '---', 'Remove']);
    expect(menuItem('Move to archive')).not.toBeNull();
    fireEvent.click(menuItem('Position')!);
    expect(menuItem('Right')).toBeNull();
    expect(menuItem('Left')?.classList.contains('entry-selected')).toBe(true);
  });

  it.each([
    ['button', true], ['pointer', true], ['button', false], ['pointer', false],
  ] as const)('dispatches inline PDF archive from a %s menu only for a live occurrence (%s)', async (trigger, live) => {
    const page = buildNotePage('![[document.pdf]]');
    const resource = makeResource();
    const application = makeApplication(page, [resource]);
    const archive = vi.spyOn(application.resourceOperations, 'archiveResource').mockResolvedValue(undefined);
    await application.pageOperations.open(page.id);
    render(<AppLayout application={application} />);
    await flush();
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    expect(card).not.toBeNull();
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    if (trigger === 'button') openMoreActions();
    else fireEvent.contextMenu(card, { clientX: 124, clientY: 96 });
    const item = menuItem('Move to archive')!;
    expect(item).not.toBeNull();
    if (!live) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Replacement' } });
    }
    fireEvent.click(item);
    await flush();
    if (live) {
      expect(archive).toHaveBeenCalledExactlyOnceWith(resource.id);
      expect(view.state.doc.toString()).toBe('![[document.pdf]]');
    } else {
      expect(archive).not.toHaveBeenCalled();
      expect(view.state.doc.toString()).toBe('Replacement');
      expect(application.vault.getResource(resource.id)).toEqual(resource);
    }
    expect(menuItem('Move to archive')).toBeNull();
  });

  it('an expanded PDF opened from an embed has file actions but no occurrence removal or asset archive', async () => {
    const view = await renderPdfNote('Body text\n\n![[document.pdf]]\n');
    const original = view.state.doc.toString();
    const expand = document.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="Expand"]')!;
    expect(expand).not.toBeNull();
    fireEvent.click(expand);
    await flush();
    const more = document.querySelector<HTMLButtonElement>('.pdf-viewer button[aria-label="More actions"]')!;
    expect(more).not.toBeNull();
    fireEvent.click(more);
    expect(menuItem('Download')).not.toBeNull();
    expect(menuItem('Move to archive')).toBeNull();
    expect(menuItem('Remove')).toBeNull();
    expect(menuItem('Position')).toBeNull();
    expect(view.state.doc.toString()).toBe(original);
  });

  it('Center rewrites the embed with the alignment, moves it, and Left clears it again — the PDF itself is untouched', async () => {
    const view = await renderPdfNote('Body text\n\n![[document.pdf]]\n');

    openMoreActions();
    fireEvent.click(menuItem('Position')!);
    fireEvent.click(menuItem('Center')!);
    await flush();
    expect(view.state.doc.toString()).toMatch(/!\[\[document\.pdf\|[^\]]*center[^\]]*\]\]/);
    expect(view.state.doc.toString()).toContain('Body text');
    expect(document.querySelector<HTMLElement>('.cm-pdf-embed-container')?.dataset.align).toBe('center');

    openMoreActions();
    fireEvent.click(menuItem('Position')!);
    expect(menuItem('Center')?.classList.contains('entry-selected')).toBe(true);
    expect(menuItem('Left')?.classList.contains('entry-selected')).toBe(false);

    fireEvent.click(menuItem('Left')!);
    await flush();
    expect(view.state.doc.toString()).toContain('![[document.pdf]]');
    expect(document.querySelector<HTMLElement>('.cm-pdf-embed-container')?.dataset.align).toBeUndefined();
  });

  it('keeps the width when the position changes', async () => {
    const view = await renderPdfNote('![[document.pdf|20]]\n');

    openMoreActions();
    fireEvent.click(menuItem('Position')!);
    fireEvent.click(menuItem('Center')!);
    await flush();

    expect(view.state.doc.toString()).toMatch(/!\[\[document\.pdf\|20,center\]\]/);
  });
});

describe('PageHost: PDF Move handoff', () => {
  const folder = (id: string, name: string, parent: Folder | null = null): Folder => ({
    id, name, path: `${parent?.path ?? ROOT}/${name}`, parentId: parent?.id ?? null,
    metadata: {
      defaultTemplateId: null, icon: null, favorite: false, description: '',
      cover: null, coverHidden: false, coverLayout: 'side', coverPositionAbove: 50,
      coverPositionSide: 50, status: 'active', archivedAt: null, originalPath: null,
      originalParentId: null,
    },
  });

  it.each(['inline', 'viewer'] as const)('lazily offers Assets for an attachment from the %s without creating it on cancel', async surface => {
    const attachments = folder('attachments', 'Attachments');
    const resource = makeResource({ path: `${attachments.path}/document.pdf`, parentId: attachments.id });
    const page = buildNotePage('![[Attachments/document.pdf]]');
    const fileSystem = new InMemoryVaultFileSystem();
    await fileSystem.createDirectory(attachments.path);
    fileSystem.seedFile(page.path, new FrontmatterSerializer().serializeDocument(page, page.source.markdown));
    fileSystem.seedFile(resource.path, 'attachment-pdf');
    const application = makeApplication(page, [resource], [attachments], fileSystem);
    Reflect.set(application, 'rootPath', ROOT);
    await application.pageOperations.open(page.id);
    render(<AppLayout application={application} />);
    await flush();
    if (surface === 'viewer') {
      const expand = document.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="Expand"]')!;
      expect(expand).not.toBeNull();
      fireEvent.click(expand);
      await flush();
    }
    const open = () => {
      if (surface === 'viewer') {
        const more = document.querySelector<HTMLButtonElement>('.pdf-viewer button[aria-label="More actions"]')!;
        expect(more).not.toBeNull();
        fireEvent.click(more);
      } else {
        openMoreActions();
      }
      expect(menuItem('Move to…')).not.toBeNull();
      fireEvent.click(menuItem('Move to…')!);
      const row = Array.from(document.querySelectorAll<HTMLElement>('.picker-list__item'))
        .find(item => item.querySelector('.picker-list__title')?.textContent === 'Assets');
      expect(row).toBeDefined();
      return row!;
    };
    expect(application.membershipSelector.getAssetsStorageFolder()).toBeUndefined();
    open();
    const input = document.querySelector<HTMLInputElement>('input[placeholder="Search folders"]')!;
    expect(input).not.toBeNull();
    fireEvent.keyDown(input, { key: 'Escape' });
    await flush();
    expect(document.querySelector('[aria-label="Move to"]')).toBeNull();
    expect(application.membershipSelector.getAssetsStorageFolder()).toBeUndefined();
    expect(await fileSystem.exists(`${ROOT}/Assets`)).toBe(false);
    expect(await fileSystem.readFile(resource.path)).toBe('attachment-pdf');
    fireEvent.click(open());
    await waitFor(() => expect(application.vault.getResource(resource.id)?.path).toBe(`${ROOT}/Assets/document.pdf`));
    expect(await fileSystem.readFile(`${ROOT}/Assets/document.pdf`)).toBe('attachment-pdf');
    expect(await fileSystem.exists(resource.path)).toBe(false);
    expect(application.membershipSelector.getAssetsStorageFolder()).toBeDefined();
  });

  it.each(['button', 'pointer'] as const)('retains the selected resource after the %s menu closes, including cancellation and retry', async (trigger) => {
    const assets = folder('assets', 'Assets');
    const destination = folder('target', 'Target', assets);
    const first = makeResource({ path: `${assets.path}/document.pdf`, parentId: assets.id });
    const second = makeResource({ id: 'resource-pdf-2', name: 'other.pdf', path: `${assets.path}/other.pdf`, parentId: assets.id });
    const markdown = '![[Assets/document.pdf]]\n\n![[Assets/other.pdf]]\n';
    const page = buildNotePage(markdown);
    const fileSystem = new InMemoryVaultFileSystem();
    await fileSystem.createDirectory(assets.path);
    await fileSystem.createDirectory(destination.path);
    fileSystem.seedFile(page.path, new FrontmatterSerializer().serializeDocument(page, page.source.markdown));
    fileSystem.seedFile(first.path, 'first-pdf');
    fileSystem.seedFile(second.path, 'second-pdf');
    const application = makeApplication(page, [first, second], [assets, destination], fileSystem);
    Reflect.set(application, 'rootPath', ROOT);
    await application.pageOperations.open(page.id);
    render(<AppLayout application={application} />);
    await flush();
    const cards = document.querySelectorAll<HTMLElement>('.cm-pdf-embed-container');
    expect(cards).toHaveLength(2);
    const view = EditorView.findFromDOM(cards[0]!.closest<HTMLElement>('.cm-editor')!)!;
    const before = view.state.doc.toString();
    const open = (index: number) => {
      const card = document.querySelectorAll<HTMLElement>('.cm-pdf-embed-container')[index];
      if (!card) throw new Error(`Expected PDF embed at index ${index}`);
      if (trigger === 'pointer') {
        fireEvent.contextMenu(card, { clientX: 124, clientY: 96 });
        expect(inSemanticBlockMode(view.state)).toBe(true);
      } else {
        const button = card.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!;
        fireEvent.mouseDown(button);
        fireEvent.click(button);
      }
      expect(menuItem('Move to…')).not.toBeNull();
      fireEvent.click(menuItem('Move to…')!);
      expect(menuItem('Move to…')).toBeNull();
      expect(document.querySelector('[aria-label="Move to"]')).not.toBeNull();
      if (trigger === 'pointer') {
        const point = document.querySelector<HTMLElement>('[data-menu-point]')!;
        expect(point.style.left).toBe('124px');
        expect(point.style.top).toBe('96px');
        expect(inSemanticBlockMode(view.state)).toBe(true);
      }
    };
    open(0);
    const input = document.querySelector<HTMLInputElement>('input[placeholder="Search folders"]')!;
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: 'Escape' });
    await flush();
    expect(document.querySelector('[aria-label="Move to"]')).toBeNull();
    if (trigger === 'pointer') expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(await fileSystem.readFile(first.path)).toBe('first-pdf');
    expect(view.state.doc.toString()).toBe(before);
    open(1);
    const row = Array.from(document.querySelectorAll<HTMLElement>('.picker-list__item'))
      .find(item => item.querySelector('.picker-list__title')?.textContent === 'Target');
    expect(row).toBeDefined();
    fireEvent.click(row!);
    await waitFor(() => expect(application.vault.getResource(second.id)?.path).toBe(`${destination.path}/other.pdf`));
    expect(await fileSystem.readFile(`${destination.path}/other.pdf`)).toBe('second-pdf');
    expect(await fileSystem.readFile(first.path)).toBe('first-pdf');
    expect(await fileSystem.exists(second.path)).toBe(false);
    expect(document.querySelector('[aria-label="Move to"]')).toBeNull();
  });
});

// These interaction fixtures exercise the already-loaded PDF runtime; the cold
// module admission and cancellation path has its own dedicated tests.
beforeAll(async () => { await (await import('@features/pdf/pdfWorker')).loadPdfRuntime(); });
