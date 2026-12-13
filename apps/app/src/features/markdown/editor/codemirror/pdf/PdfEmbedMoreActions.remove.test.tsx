// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { getImageUiState } from '../image/imageUiState';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { undoDepth } from '@codemirror/commands';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkdownEditor } from '../../MarkdownEditor';
import type { ResolveEmbedImage } from '../embed/embedImageResolution';
import type { EmbedPdfResolution, ResolveEmbedPdf } from './embedPdfResolution';

// Same PDF.js mocking shape embedLivePreview.pdf.test.ts already
// establishes — this suite is about the "More actions" menu's own
// Remove/Download/Archive separation (product rule: embed-level actions
// never touch the source resource), not pdfjs-dist's real rendering
// pipeline.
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

const declineImage: ResolveEmbedImage = () => ({ status: 'unresolved', alt: '' });
const resolvePdf: ResolveEmbedPdf = (path): EmbedPdfResolution =>
  path === 'document.pdf'
    ? { status: 'pdf', url: 'app://vault/document.pdf', title: 'document', path: 'document.pdf', resourceId: 'resource-1' }
    : { status: 'non-pdf' };

const PDF_MD = '![[document.pdf]]';

function findMenuItem(label: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (el) => el.querySelector('.entry__content')?.textContent === label
    ) ?? null
  );
}

function openMoreActionsMenu() {
  const button = document.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="More actions"]')!;
  fireEvent.mouseDown(button);
  fireEvent.click(button);
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
});

describe('PDF embed "More actions" — Remove/Download/Archive separation', () => {
  it('lists Position first, then the canonical PDF file actions, then Remove last — with a divider directly above Remove', () => {
    const onDownloadPdfResource = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={PDF_MD}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={resolvePdf}
        onDownloadPdfResource={onDownloadPdfResource}
        onMoveResource={vi.fn()}
        resourceMoveDestinations={[{ id: 'assets', title: 'Assets', level: 0, parentId: null }]}
        onArchiveResource={vi.fn()}
        onRevealResourceInFinder={vi.fn()}
        onCopyResourcePath={vi.fn()}
      />
    );
    openMoreActionsMenu();

    const menu = document.querySelector('[role="menu"]')!;
    const labels = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(
      (el) => el.querySelector('.entry__content')?.textContent
    );
    expect(labels).toEqual(['Position', 'File', 'Edit source', 'Remove']);

    // The divider sits immediately before Remove. Position and the canonical resource groups
    // retain their independent boundaries.
    const children = Array.from(menu.children);
    const removeIndex = children.findIndex((el) => el.textContent === 'Remove');
    expect(children[removeIndex - 1]?.getAttribute('role')).toBe('separator');
    const rows = children.map((el) => (el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')));
    expect(rows).toEqual(['PositionLeft', '---', 'File', '---', 'Edit source', '---', 'Remove']);
    fireEvent.click(findMenuItem('File')!);
    const fileMenu = document.querySelector('[role="menu"]')!;
    expect(Array.from(fileMenu.querySelectorAll('[role="menuitem"]')).map(el => el.textContent)).toEqual([
      'Move to…', 'Reveal in Finder', 'Copy path', 'Download', 'Move to archive',
    ]);
    expect(fileMenu.querySelectorAll('[role="separator"]')).toHaveLength(3);
    fireEvent.click(findMenuItem('Copy path')!);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(2);
  });

  it('Remove only edits the current note\'s Markdown — never calls onArchiveResource or any other resource action', () => {
    const onEdit = vi.fn();
    const onArchiveResource = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`Before\n\n${PDF_MD}\n\nAfter`}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={resolvePdf}
        onEdit={onEdit}
        onArchiveResource={onArchiveResource}
      />
    );
    openMoreActionsMenu();

    fireEvent.click(findMenuItem('Remove')!);

    expect(onEdit).toHaveBeenCalledWith('Before\n\nAfter');
    expect(onArchiveResource).not.toHaveBeenCalled();
  });

  it.each(['button', 'pointer'])('retains Expand and reveals/hides the current PDF source via %s', trigger => {
    const onEdit = vi.fn();
    render(<MarkdownEditor pageId="pdf-source-menu" markdown={PDF_MD} resolveEmbedImage={declineImage} resolveEmbedPdf={resolvePdf} onEdit={onEdit} />);
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect([...card.querySelectorAll('.cm-pdf-controls button')].map(button => button.getAttribute('aria-label'))).toEqual(['Expand', 'More actions']);
    if (trigger === 'pointer') fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    else openMoreActionsMenu();
    fireEvent.click(findMenuItem('Edit source')!);
    expect(getImageUiState(view.state, 0, PDF_MD.length).revealed).toBe(true);
    expect(view.state.selection.main.head).toBe(PDF_MD.length);
    openMoreActionsMenu();
    fireEvent.click(findMenuItem('Hide source')!);
    expect(getImageUiState(view.state, 0, PDF_MD.length).revealed).toBe(false);
    expect(view.state.doc.toString()).toBe(PDF_MD);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it.each(['button', 'pointer'] as const)('Escape from the %s PDF menu selects its occurrence', async trigger => {
    render(<MarkdownEditor pageId="escape-pdf-menu" markdown={'Before\n\n' + PDF_MD + '\n\nAfter'}
      resolveEmbedImage={declineImage} resolveEmbedPdf={resolvePdf} />);
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    const source = view.state.doc.toString(), from = source.indexOf(PDF_MD), history = undoDepth(view.state);
    if (trigger === 'button') openMoreActionsMenu();
    else fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    fireEvent.keyDown(document.querySelector('[role="menu"]')!, { key: 'Escape' });
    await Promise.resolve();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(view.state.selection.main.from).toBe(from);
    expect(view.state.selection.main.to).toBe(from + PDF_MD.length);
    expect(view.state.doc.toString()).toBe(source);
    expect(undoDepth(view.state)).toBe(history);
  });

  it('omits Download when onDownloadPdfResource is not supplied', () => {
    render(<MarkdownEditor pageId="test-page" markdown={PDF_MD} resolveEmbedImage={declineImage} resolveEmbedPdf={resolvePdf} />);
    openMoreActionsMenu();

    expect(findMenuItem('Download')).toBeNull();
  });

  it('Download forwards the embed\'s already-resolved resourceId when supplied', () => {
    const onDownloadPdfResource = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={PDF_MD}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={resolvePdf}
        onDownloadPdfResource={onDownloadPdfResource}
      />
    );
    openMoreActionsMenu();

    fireEvent.click(findMenuItem('File')!);
    fireEvent.click(findMenuItem('Download')!);

    expect(onDownloadPdfResource).toHaveBeenCalledWith('resource-1');
  });

  it('refuses a captured Download after its occurrence is replaced', () => {
    const onDownloadPdfResource = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={PDF_MD} resolveEmbedImage={declineImage}
      resolveEmbedPdf={resolvePdf} onDownloadPdfResource={onDownloadPdfResource} />);
    openMoreActionsMenu();
    fireEvent.click(findMenuItem('File')!);
    const download = findMenuItem('Download')!;
    expect(download).not.toBeNull();
    const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Replacement' } });
    fireEvent.click(download);
    expect(onDownloadPdfResource).not.toHaveBeenCalled();
  });

  it('Archive is unchanged — still a real source-resource operation, still calls onArchiveResource', () => {
    const onArchiveResource = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={PDF_MD}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={resolvePdf}
        onArchiveResource={onArchiveResource}
      />
    );
    openMoreActionsMenu();

    fireEvent.click(findMenuItem('File')!);
    fireEvent.click(findMenuItem('Move to archive')!);

    expect(onArchiveResource).toHaveBeenCalledWith('resource-1');
  });
});
