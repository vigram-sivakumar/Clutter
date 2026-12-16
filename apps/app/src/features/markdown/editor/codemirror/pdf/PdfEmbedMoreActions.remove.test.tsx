// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { getImageUiState } from '../image/imageUiState';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { undoDepth } from '@codemirror/commands';
import { copyWithFeedback } from '@shared/clipboard/copyWithFeedback';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkdownEditor } from '../../MarkdownEditor';
import type { ResolveEmbedImage } from '../embed/embedImageResolution';
import type { EmbedPdfResolution, ResolveEmbedPdf } from './embedPdfResolution';

// Same PDF.js mocking shape embedLivePreview.pdf.test.ts already
// establishes — this suite is about the "More actions" menu's own
// occurrence Remove and file access separation (product rule: embed-level actions
// never touch the source resource), not pdfjs-dist's real rendering
// pipeline.
vi.mock('@shared/clipboard/copyWithFeedback', () => ({ copyWithFeedback: vi.fn().mockResolvedValue(undefined) }));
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
  vi.mocked(copyWithFeedback).mockClear();
});

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
});

describe('PDF embed "More actions" — occurrence Remove and file access separation', () => {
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
        onRevealResourceInFinder={vi.fn()}
      />
    );
    openMoreActionsMenu();

    const menu = document.querySelector('[role="menu"]')!;
    const labels = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(
      (el) => el.querySelector('.entry__content')?.textContent
    );
    expect(labels).toEqual(['Position', 'Move to…', 'Reveal in Finder', 'Copy path', 'Download', 'Edit source', 'Remove']);

    // The divider sits immediately before Remove. Position and the canonical resource groups
    // retain their independent boundaries.
    const children = Array.from(menu.children);
    const removeIndex = children.findIndex((el) => el.textContent === 'Remove');
    expect(children[removeIndex - 1]?.getAttribute('role')).toBe('separator');
    const rows = children.map((el) => (el.getAttribute('role') === 'separator' ? '---' : (el.textContent ?? '')));
    expect(rows).toEqual(['PositionLeft', '---', 'Move to…', '---', 'Reveal in Finder', 'Copy path', 'Download', '---', 'Edit source', '---', 'Remove']);
    expect(findMenuItem('Copy path')?.hasAttribute('aria-haspopup')).toBe(false);
    expect(findMenuItem('Move to archive')).toBeNull();
  });

  it('Remove only edits the current note\'s Markdown — never calls a file operation', () => {
    const onEdit = vi.fn();
    const onDownloadPdfResource = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`Before\n\n${PDF_MD}\n\nAfter`}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={resolvePdf}
        onEdit={onEdit}
        onDownloadPdfResource={onDownloadPdfResource}
      />
    );
    openMoreActionsMenu();

    fireEvent.click(findMenuItem('Remove')!);

    expect(onEdit).toHaveBeenCalledWith('Before\n\nAfter');
    expect(onDownloadPdfResource).not.toHaveBeenCalled();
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

  it.each(['button', 'pointer'] as const)('Escape from the %s PDF menu dismisses without selecting or focusing the editor', async trigger => {
    render(<MarkdownEditor pageId="escape-pdf-menu" markdown={'Before\n\n' + PDF_MD + '\n\nAfter'}
      resolveEmbedImage={declineImage} resolveEmbedPdf={resolvePdf} />);
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    const source = view.state.doc.toString(), history = undoDepth(view.state);
    if (trigger === 'button') openMoreActionsMenu();
    else fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    fireEvent.keyDown(document.querySelector('[role="menu"]')!, { key: 'Escape' });
    await Promise.resolve();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(document.activeElement).not.toBe(view.contentDOM);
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

    fireEvent.click(findMenuItem('Download')!);

    expect(onDownloadPdfResource).toHaveBeenCalledWith('resource-1');
  });

  it('refuses a captured Download after its occurrence is replaced', () => {
    const onDownloadPdfResource = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown={PDF_MD} resolveEmbedImage={declineImage}
      resolveEmbedPdf={resolvePdf} onDownloadPdfResource={onDownloadPdfResource} />);
    openMoreActionsMenu();
    const download = findMenuItem('Download')!;
    expect(download).not.toBeNull();
    const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Replacement' } });
    fireEvent.click(download);
    expect(onDownloadPdfResource).not.toHaveBeenCalled();
  });

  it.each([['button', true], ['pointer', true], ['button', false], ['pointer', false]] as const)('copies the stored path directly from %s only when the occurrence is live (%s)', (trigger, live) => {
    render(<MarkdownEditor pageId="pdf-copy-path" markdown={PDF_MD} resolveEmbedImage={declineImage} resolveEmbedPdf={resolvePdf} />);
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    if (trigger === 'pointer') fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    else openMoreActionsMenu();
    const copy = findMenuItem('Copy path')!;
    expect(copy).not.toBeNull();
    if (!live) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Replacement' } });
    fireEvent.click(copy);
    if (live) {
      expect(copyWithFeedback).toHaveBeenCalledTimes(1);
      expect(vi.mocked(copyWithFeedback).mock.calls[0]?.slice(0, 2)).toEqual(['document.pdf', 'Path copied']);
      expect(document.querySelector('[role="menu"]')).toBeNull();
      expect(view.state.doc.toString()).toBe(PDF_MD);
    } else {
      expect(copyWithFeedback).not.toHaveBeenCalled();
      expect(view.state.doc.toString()).toBe('Replacement');
    }
  });

  it.each(['button', 'pointer'])('does not expose asset lifecycle actions from the %s menu', trigger => {
    render(<MarkdownEditor pageId="test-page" markdown={PDF_MD} resolveEmbedImage={declineImage} resolveEmbedPdf={resolvePdf} />);
    const card = document.querySelector<HTMLElement>('.cm-pdf-embed-container')!;
    if (trigger === 'pointer') fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    else openMoreActionsMenu();
    expect(findMenuItem('Remove')).not.toBeNull();
    for (const label of ['Move to archive', 'Restore', 'Delete', 'Rename']) expect(findMenuItem(label)).toBeNull();
  });
});
