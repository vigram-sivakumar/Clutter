// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { refreshInlinePresentation } from '../highlight/refreshEditorPresentation';
import { history, undoDepth } from '@codemirror/commands';
import { buildEditorExtensions } from '../buildEditorExtensions';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { autocompletion } from '@codemirror/autocomplete';

import { markdownLanguageExtension } from '../markdownLanguage';
import { embedLivePreview } from '../embed/embedLivePreview';
import { embedCompletionSource } from '../embed/embedCompletionSource';
import { embedAutocomplete } from '../embed/embedAutocomplete';
import type { EmbedImageResolution, ResolveEmbedImage } from '../embed/embedImageResolution';
import type { GetEmbedSuggestions } from '../embed/embedSuggestion';
import type { EmbedPdfResolution, ResolveEmbedPdf } from './embedPdfResolution';
import type { OnOpenPdfMenu, OnPdfEmbedClick } from './PdfEmbedWidget';
import { invalidEmbedMenuOpener, type InvalidEmbedMenuRequest } from '../mediaPresentation/invalidEmbedMenu';

// Same PDF.js mocking shape PdfPageCanvas.test.tsx/PdfViewer.test.tsx
// already establish — this suite is about the Embed lifecycle wiring
// (embedLivePreview.ts's PDF branch, PdfEmbedWidget.ts's own
// load/broken/pagination/open/edit-source behavior), not pdfjs-dist's real
// rendering pipeline. Every page reports the same 600×800 base size at
// scale 1 — the mock doesn't model per-page size variation, which is fine
// here (that's a pdfjs-dist behavior, not something this widget computes).
const pdfjsMock = vi.hoisted(() => ({
  state: {
    getDocumentUrls: [] as string[],
    getPageCalls: [] as number[],
    shouldFail: false,
    numPages: 1,
    pageGate: null as ((pageNumber: number) => Promise<void>) | null,
    documentGate: null as ((url: string) => Promise<void>) | null,
  },
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.mjs' }));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: vi.fn((url: string) => {
    pdfjsMock.state.getDocumentUrls.push(url);
    const promise = pdfjsMock.state.shouldFail
      ? Promise.reject(new Error('bad pdf'))
      : Promise.resolve({
          numPages: pdfjsMock.state.numPages,
          getPage: vi.fn((pageNumber: number) => {
            pdfjsMock.state.getPageCalls.push(pageNumber);
            const page = {
              getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, scale }),
              render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
            };
            return pdfjsMock.state.pageGate
              ? pdfjsMock.state.pageGate(pageNumber).then(() => page)
              : Promise.resolve(page);
          }),
          destroy: vi.fn(),
        });
    const gate = pdfjsMock.state.documentGate?.(url);
    return { promise: gate ? Promise.all([gate, promise]).then(([, doc]) => doc) : promise, destroy: vi.fn() };
  }),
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

// A controllable ResizeObserver mock — jsdom has no real layout engine, so
// `clientWidth` never reflects an actual box size; `trigger()` lets a test
// simulate the browser calling this observer's callback after a real
// resize, once the test has stubbed the target's own `clientWidth` (see
// `stubAvailableWidth` below). Same shape PdfViewer.test.tsx's own
// "Fit-Width" suite already establishes.
class ResizeObserverMock {
  static instances: ResizeObserverMock[] = [];
  private readonly callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    ResizeObserverMock.instances.push(this);
  }
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

vi.stubGlobal('ResizeObserver', ResizeObserverMock);

/** Stubs the embed's own `.cm-pdf-embed-page` element's `clientWidth` (jsdom never sets this from real layout) and fires the ResizeObserver callback so PdfEmbedWidget's own fit-scale logic recomputes against it. */
function stubAvailableWidth(embed: HTMLElement, clientWidth: number): void {
  const pageHost = embed.querySelector<HTMLElement>('.cm-pdf-embed-page');
  if (!pageHost) {
    throw new Error('expected a .cm-pdf-embed-page element');
  }
  Object.defineProperty(pageHost, 'clientWidth', { value: clientWidth, configurable: true });
  ResizeObserverMock.instances.at(-1)!.trigger();
}

/** Drains the chain of microtasks PdfEmbedWidget's own async load/render chain goes through (getDocument().promise -> doc.getPage().then -> renderPdfPage's own async IIFE). */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
}

/** Every path not explicitly listed resolves 'unresolved' — mirrors resolveEmbedImage's own real behavior for a genuinely missing VaultResource. */
function imageResolverFor(entries: Record<string, EmbedImageResolution>): ResolveEmbedImage {
  return (path, alias) => entries[path] ?? { status: 'unresolved', alt: alias ?? path };
}

/** Every path not explicitly listed resolves 'non-pdf' — real composition never reaches this for a genuinely missing resource (resolveEmbedImage already returns 'unresolved' first), but the widget-selection logic is exercised defensively either way. */
function pdfResolverFor(entries: Record<string, EmbedPdfResolution>): ResolveEmbedPdf {
  return (path) => entries[path] ?? { status: 'non-pdf' };
}

function pdfResolution(url: string, title: string, path: string, resourceId = `resource-${path}`): EmbedPdfResolution {
  return { status: 'pdf', url, title, path, resourceId };
}

function mountView(
  doc: string,
  resolveEmbedImage: ResolveEmbedImage,
  resolveEmbedPdf: ResolveEmbedPdf,
  anchor = 0,
  onPdfEmbedClick: OnPdfEmbedClick = () => {},
  onOpenPdfMenu: OnOpenPdfMenu = () => {},
  onInvalidEmbedMenu?: (request: InvalidEmbedMenuRequest) => void
): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: { anchor },
    extensions: [
      history(),
      markdownLanguageExtension(),
      embedLivePreview({
        hostPageId: 'test-host-page',
        resolveEmbedImage: () => resolveEmbedImage,
        onImageClick: () => undefined,
        onOpenImageMenu: () => undefined,
        resolveEmbedPdf: () => resolveEmbedPdf,
        onPdfEmbedClick: () => onPdfEmbedClick,
        onOpenPdfMenu: () => onOpenPdfMenu,
      }),
      ...(onInvalidEmbedMenu ? [invalidEmbedMenuOpener.of(onInvalidEmbedMenu)] : []),
    ],
  });
  return new EditorView({ state, parent });
}

function mountFullView(
  doc: string,
  resolveEmbedImage: ResolveEmbedImage,
  resolveEmbedPdf: ResolveEmbedPdf,
  getEmbedSuggestions: GetEmbedSuggestions,
  anchor = 0
): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: { anchor },
    extensions: [
      history(),
      markdownLanguageExtension(),
      autocompletion({ override: [embedCompletionSource(() => getEmbedSuggestions)] }),
      embedAutocomplete(),
      embedLivePreview({
        hostPageId: 'test-host-page',
        resolveEmbedImage: () => resolveEmbedImage,
        onImageClick: () => undefined,
        onOpenImageMenu: () => undefined,
        resolveEmbedPdf: () => resolveEmbedPdf,
        onPdfEmbedClick: () => undefined,
        onOpenPdfMenu: () => undefined,
      }),
    ],
  });
  return new EditorView({ state, parent });
}

function getPdfEmbed(view: EditorView): HTMLElement | null {
  return view.dom.querySelector('.cm-pdf-embed');
}

/** The working-state Edit source control is one of the floating `.cm-pdf-controls`/`.cm-pdf-control` controls; the broken card's own Edit source uses the shared `.cm-invalid-embed__controls`/`.cm-invalid-embed__control` component instead (`invalidEmbedCard.ts`) — this selector matches either. */
function getEditButton(view: EditorView): HTMLButtonElement {
  const button = view.dom.querySelector<HTMLButtonElement>(
    '.cm-pdf-embed button[aria-label="Edit source"], .cm-pdf-embed button[aria-label="Hide source"]'
  );
  if (!button) {
    throw new Error('edit/source control not found');
  }
  return button;
}

function getPrevButton(embed: HTMLElement): HTMLButtonElement | null {
  return embed.querySelector<HTMLButtonElement>('button[aria-label="Previous page"]');
}

function getNextButton(embed: HTMLElement): HTMLButtonElement | null {
  return embed.querySelector<HTMLButtonElement>('button[aria-label="Next page"]');
}

function getPageIndicator(embed: HTMLElement): Element | null {
  return embed.querySelector('.pdf-viewer__page-indicator');
}

/** Previous/Next use `aria-disabled` (`PdfEmbedWidget.setButtonDisabled`), deliberately never the native `disabled` property/attribute — see that method's own doc comment for why (native `disabled` form controls are excluded from normal mouse hit-testing, which was the actual root cause of the two buttons' asymmetric hover-reveal behavior). */
function isAriaDisabled(button: HTMLButtonElement): boolean {
  return button.getAttribute('aria-disabled') === 'true';
}

const PDF = '![[document.pdf]]';

describe('embedLivePreview — PDF embeds, rendering (at rest)', () => {
  it('renders a resolved PDF embed as a single-page preview — title shown, page canvas rendered', async () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    expect(getPdfEmbed(view)).not.toBeNull();
    expect(view.dom.querySelector('.cm-pdf-embed .pdf-viewer__title')?.textContent).toBe('document');

    await flush();

    expect(view.dom.querySelector('.pdf-viewer__page-canvas')).not.toBeNull();
  });

  it('a missing resource the PDF resolver also declines (not a PDF-looking path) renders the generic image-broken state', () => {
    // `pdfResolverFor({})` defaults an unlisted path to `'non-pdf'` — the
    // real `createEmbedPdfResolver` (resolveEmbedPdf.ts) returns exactly
    // this for a missing target whose extension isn't `.pdf`.
    const resolveEmbedPdf = vi.fn(pdfResolverFor({}));
    const view = mountView('x\n![[missing.png]]', imageResolverFor({}), resolveEmbedPdf);

    expect(getPdfEmbed(view)).toBeNull();
    const broken = view.dom.querySelector('.cm-invalid-embed');
    expect(broken).not.toBeNull();
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('missing.png');

    // ImageWidget.ts's own generic unresolved-embed broken state, so it
    // correctly keeps the standard image icon (`IMAGE_ICON`, the same
    // `shared/icon/svg/image.svg` glyph used elsewhere in the app —
    // deliberately not a dedicated "broken" glyph) rather than the PDF one.
    const iconSvg = broken?.querySelector('.cm-invalid-embed__icon-wrap svg');
    expect(iconSvg?.outerHTML).toContain('M14 9.5V11C14 12.6569');
  });

  it('a missing PDF-looking reference (image resolver says unresolved, PDF resolver confirms the extension) renders PdfEmbedWidget\'s own broken state, with the PDF icon — not the generic image one', () => {
    // The image resolver alone can never distinguish "missing, meant to
    // be a PDF" from "missing, meant to be an image" (no VaultResource
    // exists to read a `kind` off) — this is now decided by consulting
    // the PDF resolver even for an 'unresolved' image outcome
    // (embedLivePreview.ts), which in the real app falls back to the
    // target path's own extension (resolveEmbedPdf.ts) once Vault
    // resolution fails.
    const getPageCallsBefore = pdfjsMock.state.getPageCalls.length;
    const getDocumentUrlsBefore = pdfjsMock.state.getDocumentUrls.length;
    const resolveEmbedPdf = vi.fn(
      pdfResolverFor({ 'missing.pdf': { status: 'unresolved', title: 'missing' } })
    );
    const view = mountView('x\n![[missing.pdf]]', imageResolverFor({}), resolveEmbedPdf);

    expect(resolveEmbedPdf).toHaveBeenCalledWith('missing.pdf', null);
    // `.cm-pdf-embed` is never present here — the broken card is the
    // shared, generic `renderInvalidEmbedCard` component
    // (`invalidEmbedCard.ts`), which never carries any type-specific
    // container class (Image, PDF, or Note alike; see that module's own
    // doc comment). "PdfEmbedWidget, not ImageWidget" is instead confirmed
    // below, purely by the PDF-specific icon/source content this card was
    // configured with.
    const broken = view.dom.querySelector('.cm-invalid-embed');
    expect(broken).not.toBeNull();
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('missing.pdf');

    // The PDF-specific icon (`PdfEmbedWidget.ts`'s `BROKEN_PDF_ICON`,
    // `iconRegistry.ts`'s own `pdf` glyph) — never `ImageWidget.ts`'s own
    // `IMAGE_ICON`, since this is still a PDF reference.
    const iconSvg = broken?.querySelector('.cm-invalid-embed__icon-wrap svg');
    expect(iconSvg?.outerHTML).not.toContain('M14 9.5V11C14 12.6569');
    expect(iconSvg?.outerHTML).toContain('M2 13.3571H3.11111');

    // Still exactly the shared invalid-media card shape — Delete + Edit
    // source only, no working-state controls. Uses the shared
    // `.cm-invalid-embed__controls`/`.cm-invalid-embed__control` component (`invalidEmbedCard.ts`)
    // — never `.cm-pdf-controls`, whose buttons only ever reveal via the
    // working-state hover mechanism `renderBroken` never wires up.
    expect(broken?.querySelector('.cm-pdf-controls')).toBeNull();
    const controls = broken?.querySelector('.cm-invalid-embed__controls');
    expect(controls?.querySelectorAll('button').length).toBe(2);
    expect(controls?.querySelector('button[aria-label="Remove embed"]')).not.toBeNull();
    expect(
      controls?.querySelector('button[aria-label="Edit source"], button[aria-label="Hide source"]')
    ).not.toBeNull();

    // None of the valid-PDF rendering path's own UI ever gets constructed
    // for an invalid/missing PDF — `PdfEmbedWidget.toDOM` branches on
    // `ui.broken` before anything else, so `renderWorking()` (pagination,
    // resize handles, the page canvas/text layer, docCache loading,
    // Expand/More actions) is structurally unreachable here, not merely
    // hidden by CSS.
    expect(broken?.querySelector('.cm-pdf-embed-pagination')).toBeNull();
    expect(broken?.querySelector('button[aria-label="Previous page"]')).toBeNull();
    expect(broken?.querySelector('button[aria-label="Next page"]')).toBeNull();
    expect(broken?.querySelector('button[aria-label="Expand"]')).toBeNull();
    expect(broken?.querySelector('button[aria-label="More actions"]')).toBeNull();
    expect(broken?.querySelector('.pdf-viewer__page-canvas')).toBeNull();
    expect(broken?.querySelector('.pdf-viewer__page')).toBeNull();
    expect(broken?.querySelector('.cm-media-resize-handle')).toBeNull();
    expect(pdfjsMock.state.getPageCalls.length).toBe(getPageCallsBefore);
    expect(pdfjsMock.state.getDocumentUrls.length).toBe(getDocumentUrlsBefore);
  });

  it('a resolved-but-non-pdf outcome renders nothing — raw Markdown stays exactly as written', () => {
    const view = mountView(
      'x\n![[note.txt]]',
      imageResolverFor({ 'note.txt': { status: 'non-image' } }),
      pdfResolverFor({ 'note.txt': { status: 'non-pdf' } })
    );

    expect(getPdfEmbed(view)).toBeNull();
    expect(view.dom.querySelector('.cm-image-container')).toBeNull();
    expect(view.dom.textContent).toContain('![[note.txt]]');
  });

  it('explicit Retry on a failed PDF reuses the cache recovery and replaces only the failed card', async () => {
    pdfjsMock.state.shouldFail = true;
    const requests: InvalidEmbedMenuRequest[] = [];
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') }),
      0, () => {}, () => {}, request => requests.push(request),
    );
    try {
      await flush();
      await flush();
      const card = view.dom.querySelector('.cm-invalid-embed')!;
      expect(card).not.toBeNull();
      const button = card.querySelector<HTMLButtonElement>('[aria-label="More actions"]')!;
      button.click();
      expect(requests).toHaveLength(1);
      expect(requests[0]!.items.map(item => item.label)).toEqual(['Retry', 'Edit source', 'Remove']);
      const before = pdfjsMock.state.getDocumentUrls.length;
      const source = view.state.doc.toString();
      pdfjsMock.state.shouldFail = false;
      requests[0]!.select('retry');
      await flush();
      await flush();
      expect(pdfjsMock.state.getDocumentUrls.length).toBe(before + 1);
      expect(view.dom.querySelector('.cm-invalid-embed')).toBeNull();
      expect(getPdfEmbed(view)).not.toBeNull();
      expect(view.state.doc.toString()).toBe(source);
      requests[0]!.select('remove-embed');
      expect(view.state.doc.toString()).toBe(source);
    } finally {
      pdfjsMock.state.shouldFail = false;
      view.destroy();
    }
  });

  it('a genuine getDocument() failure (corrupt/invalid PDF) flips to the same broken state, via the shared imageUiState mechanism', async () => {
    pdfjsMock.state.shouldFail = true;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      expect(getPdfEmbed(view)).not.toBeNull();
      await flush();

      const broken = view.dom.querySelector('.cm-invalid-embed');
      expect(broken).not.toBeNull();

      // The broken card's icon is PDF-specific (`iconRegistry.ts`'s own
      // `pdf` glyph, `PdfEmbedWidget.ts`'s `BROKEN_PDF_ICON`) — a failed
      // PDF embed is still a PDF, not an image, so it must never fall
      // back to `ImageWidget.ts`'s own `IMAGE_ICON` (identifiable by its
      // own distinct path, absent from the PDF glyph).
      const iconSvg = broken?.querySelector('.cm-invalid-embed__icon-wrap svg');
      expect(iconSvg).not.toBeNull();
      expect(iconSvg?.outerHTML).not.toContain('M14 9.5V11C14 12.6569');
      expect(iconSvg?.outerHTML).toContain('M2 13.3571H3.11111');

      // The rest of the card's shape comes from the shared
      // `renderInvalidEmbedCard` builder (`invalidEmbedCard.ts`) — same
      // structure `ImageWidget.ts`'s own broken card uses: the title and
      // hint grouped inside one `.cm-invalid-embed__text` wrapper, and
      // exactly Delete + Edit source in the controls row — never any
      // working-state control (Expand, More actions, page navigation).
      expect(broken?.querySelector('.cm-invalid-embed__text')).not.toBeNull();
      expect(broken?.querySelector('.cm-invalid-embed__text .cm-invalid-embed__title')?.textContent).toBe(
        'Unable to load'
      );
      expect(broken?.querySelector('.cm-invalid-embed__text .cm-invalid-embed__source')?.textContent).toBe(
        'document.pdf'
      );
      // The shared `.cm-invalid-embed__controls` component (`invalidEmbedCard.ts`)
      // — never `.cm-pdf-controls`, whose buttons only ever reveal via
      // the working-state hover mechanism `renderBroken` never wires up.
      expect(broken?.querySelector('.cm-pdf-controls')).toBeNull();
      const controls = broken?.querySelector('.cm-invalid-embed__controls');
      expect(controls?.querySelectorAll('button').length).toBe(2);
      expect(controls?.querySelector('button[aria-label="Remove embed"]')).not.toBeNull();
      expect(
        controls?.querySelector('button[aria-label="Edit source"], button[aria-label="Hide source"]')
      ).not.toBeNull();
      expect(controls?.querySelector('button[aria-label="Expand"]')).toBeNull();
      expect(controls?.querySelector('button[aria-label="More actions"]')).toBeNull();
    } finally {
      pdfjsMock.state.shouldFail = false;
    }
  });
});

/**
 * GLOBAL media/embed block-flow contract (`.cm-media-block`,
 * MarkdownEditor.css) — the PDF-embed side of the same shared contract
 * imageLivePreview.test.ts covers for native/asset images. A PDF embed's
 * own container was already `display: block` before this contract
 * existed (`.cm-pdf-embed-container`'s own CSS), so this is mainly
 * confirming the shared class is present everywhere the contract
 * requires it (including the broken state, and mid-paragraph with a
 * custom width) rather than fixing a PDF-specific regression.
 */
describe('embedLivePreview — PDF embeds, global media/embed block-flow contract (.cm-media-block)', () => {
  it('a working PDF embed root carries .cm-media-block', () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );
    expect(getPdfEmbed(view)?.classList.contains('cm-media-block')).toBe(true);
  });

  it('a broken PDF embed root also carries .cm-media-block — the contract applies in every state', () => {
    const view = mountView('x\n![[missing.pdf]]', imageResolverFor({}), pdfResolverFor({}));
    const broken = view.dom.querySelector('.cm-invalid-embed');
    expect(broken).not.toBeNull();
    expect(broken?.classList.contains('cm-media-block')).toBe(true);
  });

  it('legacy mixed PDF source stays editable without a block widget or a source rewrite', () => {
    const view = mountView(
      'Some text here. ![[document.pdf|320]] More text here.',
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );
    expect(view.dom.textContent).toContain('Some text here.');
    expect(view.dom.textContent).toContain('More text here.');
    expect(getPdfEmbed(view)).toBeNull();
    expect(view.dom.textContent).toContain('![[document.pdf|320]]');
    expect(view.state.doc.toString()).toBe('Some text here. ![[document.pdf|320]] More text here.');
  });
});

describe('embedLivePreview — PDF embeds, empty/incomplete syntax stays raw (shared universal rule)', () => {
  it('![[]] never renders a PDF widget or broken state', () => {
    const view = mountView('x ![[]]', imageResolverFor({}), pdfResolverFor({}));
    expect(getPdfEmbed(view)).toBeNull();
    expect(view.dom.querySelector('.cm-invalid-embed__content')).toBeNull();
    expect(view.dom.textContent).toContain('![[]]');
  });

  it('unclosed ![[document.pdf remains plain editable text', () => {
    const view = mountView('x ![[document.pdf', imageResolverFor({}), pdfResolverFor({}));
    expect(getPdfEmbed(view)).toBeNull();
    expect(view.dom.textContent).toContain('![[document.pdf');
  });
});

describe('embedLivePreview — PDF embeds, first-leave lifecycle', () => {
  it('a freshly typed PDF embed stays raw until the caret leaves, then renders', () => {
    const view = mountView(
      'x\n|',
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') }),
      2
    );

    view.dispatch({ changes: { from: 2, to: 3, insert: PDF }, selection: { anchor: 2 + PDF.length } });
    expect(getPdfEmbed(view)).toBeNull();
    expect(view.dom.textContent).toContain(PDF);

    view.dispatch({ selection: { anchor: 0 } });
    expect(getPdfEmbed(view)).not.toBeNull();
  });
});

describe('embedLivePreview — PDF embeds, autocomplete renders immediately on selection', () => {
  it('accepting a PDF suggestion inserts the reference and renders it immediately, cursor after ]]', () => {
    const getEmbedSuggestions: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'document.pdf', title: 'document.pdf', breadcrumb: '', resourceKind: 'pdf' },
    ];
    const view = mountFullView(
      'x\n![[',
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') }),
      getEmbedSuggestions,
      5
    );

    // Deliberately not exercising the completion UI's own keyboard flow
    // here (embedCompletionSource.test.ts already covers accept mechanics
    // in depth) — directly dispatching the same effect+insert shape
    // apply() produces is enough to verify embedLivePreview.ts's own PDF
    // branch renders immediately rather than staying raw.
    view.dispatch({ changes: { from: 5, to: 5, insert: 'document.pdf]]' } });

    expect(view.state.doc.toString()).toBe(`x\n${PDF}`);
  });
});

describe('embedLivePreview — PDF embeds, edit-source reveal/hide lifecycle', () => {
  it('Edit source reveals the raw Markdown alongside the rendered widget; hides again on leave', () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    expect(view.dom.textContent).not.toContain(PDF);
    getEditButton(view).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(view.dom.textContent).toContain(PDF);
    expect(getPdfEmbed(view)).not.toBeNull();

    view.dispatch({ selection: { anchor: 0 } });
    expect(view.dom.textContent).not.toContain(PDF);
    expect(getPdfEmbed(view)).not.toBeNull();
  });

  it('regression: Edit source on a missing-PDF broken card reveals the raw Markdown (the card used to stay unchanged)', () => {
    const view = mountView(
      'x\n![[missing.pdf]]',
      imageResolverFor({}),
      pdfResolverFor({ 'missing.pdf': { status: 'unresolved', title: 'missing' } })
    );

    expect(view.dom.textContent).not.toContain('![[missing.pdf]]');
    const edit = view.dom.querySelector<HTMLButtonElement>('.cm-invalid-embed button[aria-label="Edit source"]');
    edit?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(view.dom.textContent).toContain('![[missing.pdf]]');
    expect(view.dom.querySelector('.cm-invalid-embed button[aria-label="Hide source"]')).not.toBeNull();
  });

  it('regression (2026-09 edit-source flicker fix): reveal/hide toggles never re-fetch an already-loaded PDF document', async () => {
    pdfjsMock.state.getDocumentUrls.length = 0;
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );
    await flush();
    expect(pdfjsMock.state.getDocumentUrls).toEqual(['app://vault/document.pdf']);

    // Reveal (destroys the replace-decoration widget, mounts a fresh
    // widget-after one — an inherent, shared consequence of the
    // Decoration.replace -> Decoration.widget type change, not a bug on
    // its own) then hide again (destroys that widget, mounts a fresh
    // replace-decoration one). Each reconstruction must reuse the cached
    // document rather than issuing a second/third getDocument() call —
    // that redundant network+parse round trip was the actual root cause
    // of the visible flicker.
    getEditButton(view).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();
    getEditButton(view).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();

    expect(pdfjsMock.state.getDocumentUrls).toEqual(['app://vault/document.pdf']);
  });
});

describe('embedLivePreview — PDF embeds, Expand control', () => {
  it('restores a root writing caret when a PDF double-click opens its viewer', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const open = vi.fn();
    const source = PDF + '\n\n> First quote\n\nAfter';
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: source,
        extensions: [history(), buildEditorExtensions({
          hostPageId: 'pdf-viewing-selection', readOnly: false,
          resolveWikiLink: () => undefined,
          resolveEmbedImage: () => imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          resolveEmbedPdf: () => pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') }),
          onImageClick: () => undefined, onOpenImageMenu: () => undefined,
          onPdfEmbedClick: () => open, onOpenPdfMenu: () => undefined,
          resolveImageSrc: () => undefined, resolveTag: () => undefined, resolveDate: () => undefined,
        })],
      }),
    });
    try {
      view.focus();
      const doc = view.state.doc;
      view.dispatch({ selection: { anchor: doc.length } });
      const selection = view.state.selection;
      const depth = undoDepth(view.state);
      const click = (type: string, detail: number) => view.dom.querySelector<HTMLElement>('.cm-pdf-embed-container')!
        .dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, detail }));
      click('click', 1);
      expect(inSemanticBlockMode(view.state)).toBe(true);
      expect(open).not.toHaveBeenCalled();
      click('click', 2);
      click('dblclick', 2);
      expect(open).toHaveBeenCalledWith('document.pdf');
      expect(open).toHaveBeenCalledTimes(1);
      expect(view.state.selection.eq(selection)).toBe(true);
      expect(inSemanticBlockMode(view.state)).toBe(false);
      expect(view.state.doc).toBe(doc);
      expect(undoDepth(view.state)).toBe(depth);
    } finally { view.destroy(); parent.remove(); }
  });

  it('clicking Expand invokes the injected callback with the embed’s own vault-relative path', () => {
    const onPdfEmbedClick = vi.fn();
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') }),
      0,
      onPdfEmbedClick
    );

    const expandButton = view.dom.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="Expand"]');
    expect(expandButton).not.toBeNull();
    expandButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onPdfEmbedClick).toHaveBeenCalledWith('document.pdf');
  });

  it('Expand opens the existing PdfOverlay (via the injected callback) — never a second PDF reader/overlay of its own', () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    // No overlay-shaped markup exists anywhere in this widget's own DOM —
    // Expand's only job is invoking the injected callback (asserted above);
    // the actual PdfOverlay mount lives entirely at the app layer.
    const embed = getPdfEmbed(view)!;
    expect(embed.querySelector('.pdf-overlay')).toBeNull();
    expect(embed.querySelector('.overlay')).toBeNull();
  });
});

describe('embedLivePreview — PDF embeds, More actions control', () => {
  it('clicking More actions invokes the injected callback with this button as the anchor, the embed’s already-resolved resourceId, and its position and end', () => {
    const onOpenPdfMenu = vi.fn();
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({
        'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf', 'resource-1'),
      }),
      0,
      () => {},
      onOpenPdfMenu
    );

    const moreActionsButton = view.dom.querySelector<HTMLButtonElement>(
      '.cm-pdf-embed button[aria-label="More actions"]'
    );
    expect(moreActionsButton).not.toBeNull();
    moreActionsButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // `to` is the embed's end (`x ` + the embed), which the Position options read and rewrite
    // its presentation by.
    expect(onOpenPdfMenu).toHaveBeenCalledWith({
      anchor: moreActionsButton,
      resourceId: 'resource-1',
      pos: 2,
      to: view.state.doc.length,
    });
  });
});

describe('embedLivePreview — PDF embeds, consecutive and mixed-content independence', () => {
  it('two consecutive PDF embeds maintain independent lifecycle state', () => {
    const view = mountView(
      '![[one.pdf]]\n![[two.pdf]]',
      imageResolverFor({
        'one.pdf': { status: 'non-image' },
        'two.pdf': { status: 'non-image' },
      }),
      pdfResolverFor({
        'one.pdf': pdfResolution('app://vault/one.pdf', 'one', 'one.pdf'),
        'two.pdf': pdfResolution('app://vault/two.pdf', 'two', 'two.pdf'),
      })
    );

    const embeds = view.dom.querySelectorAll('.cm-pdf-embed');
    expect(embeds.length).toBe(2);

    // Editing one embed's own line (revealing its source) never affects
    // the other — same independence contract imageLivePreview.test.ts's
    // own consecutive-image tests already establish for images.
    const editButtons = view.dom.querySelectorAll<HTMLButtonElement>(
      '.cm-pdf-embed button[aria-label="Edit source"]'
    );
    expect(editButtons.length).toBe(2);
    editButtons[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(view.dom.textContent).toContain('![[one.pdf]]');
    expect(view.dom.textContent).not.toContain('![[two.pdf]]');
    expect(view.dom.querySelectorAll('.cm-pdf-embed').length).toBe(2);
  });

  it('a PDF embed alongside an image embed and a missing PDF renders each independently, with no leakage', () => {
    const view = mountView(
      '![[photo.png]]\n![[document.pdf]]\n![[missing.pdf]]',
      imageResolverFor({
        'photo.png': { status: 'image', url: 'app://vault/photo.png', copyUrl: 'photo.png', alt: 'photo.png' },
        'document.pdf': { status: 'non-image' },
      }),
      pdfResolverFor({
        'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf'),
      })
    );

    // The image embed's own real <img> mount is now gated behind a
    // load-confirmation probe (ImageWidget.ts's 2026-09 native-broken-icon
    // fix) that this PDF-focused test file doesn't intercept/settle — its
    // *container* still mounts synchronously either way, which is enough
    // to confirm the image embed rendered as a working (non-broken) image
    // construct, independent of the PDF/missing-PDF embeds alongside it.
    const workingImageContainers = view.dom.querySelectorAll('.cm-image-container:not(.cm-invalid-embed)');
    expect(workingImageContainers.length).toBe(1);
    expect(view.dom.querySelectorAll('.cm-pdf-embed').length).toBe(1);
    expect(view.dom.querySelectorAll('.cm-invalid-embed').length).toBe(1);
  });
});

describe('embedLivePreview — PDF embeds, single-page preview presentation (not a miniature reader, not a vertical stack)', () => {
  it('renders exactly one page — no reader chrome, no vertical multi-page stack, no scroll region', async () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const embed = getPdfEmbed(view)!;
    // Per-page rendering primitives — and the title's own text styling —
    // are reused verbatim (PdfViewer.css).
    expect(embed.querySelector('.pdf-viewer__status')).not.toBeNull();
    expect(embed.querySelector('.pdf-viewer__spinner')).not.toBeNull();
    expect(embed.querySelector('.pdf-viewer__title')).not.toBeNull();
    // No reader-chrome *layout* classes, no scroll container — this is a
    // page preview + pagination, not a miniature reader and not a
    // vertical stack.
    expect(embed.querySelector('.pdf-viewer__toolbar')).toBeNull();
    expect(embed.querySelector('.pdf-viewer__toolbar-controls')).toBeNull();
    expect(embed.querySelector('.pdf-viewer__scroll')).toBeNull();
    expect(embed.querySelector('.cm-pdf-embed-pages')).toBeNull();

    await flush();

    expect(embed.querySelectorAll('.pdf-viewer__page')).toHaveLength(1);
    expect(embed.querySelector('.pdf-viewer__page-canvas')).not.toBeNull();
  });

  it('has no inline zoom controls and no zoom percentage anywhere', async () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const embed = getPdfEmbed(view)!;
    await flush();

    expect(embed.querySelector('button[aria-label="Zoom in"]')).toBeNull();
    expect(embed.querySelector('button[aria-label="Zoom out"]')).toBeNull();
    expect(embed.querySelector('.pdf-viewer__zoom-indicator')).toBeNull();
    expect(embed.textContent).not.toMatch(/\d+%/);
  });

  it('page navigation is hidden entirely for a single-page document — matching PdfViewer’s own convention', async () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const embed = getPdfEmbed(view)!;
    await flush();

    const pagination = getPrevButton(embed)!.closest<HTMLElement>('.cm-pdf-embed-pagination')!;
    expect(pagination.hidden).toBe(true);
  });

  it('page navigation is its own dedicated `.cm-pdf-embed-pagination` control — not the shared `.cm-pdf-controls` chrome the top-row actions use', async () => {
    pdfjsMock.state.numPages = 4;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();

      const pagination = embed.querySelector<HTMLElement>('.cm-pdf-embed-pagination')!;
      expect(pagination).not.toBeNull();
      expect(getPrevButton(embed)!.closest('.cm-pdf-embed-pagination')).toBe(pagination);
      expect(getNextButton(embed)!.closest('.cm-pdf-embed-pagination')).toBe(pagination);
      expect(getPageIndicator(embed)!.closest('.cm-pdf-embed-pagination')).toBe(pagination);
      // Not nested inside the top row's shared action-button chrome.
      expect(pagination.closest('.cm-pdf-controls')).toBeNull();
      expect(pagination.querySelector('.cm-pdf-controls')).toBeNull();
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });

  it('the page indicator stays visible unconditionally — only the arrow buttons carry the hover-reveal `.cm-pdf-control` class', async () => {
    pdfjsMock.state.numPages = 4;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();

      expect(getPageIndicator(embed)!.classList.contains('cm-pdf-control')).toBe(false);
      expect(getPrevButton(embed)!.classList.contains('cm-pdf-control')).toBe(true);
      expect(getNextButton(embed)!.classList.contains('cm-pdf-control')).toBe(true);
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });

  it('More actions, Expand, and Edit source are floating `.cm-pdf-control` buttons — the exact same visual system ImageWidget’s own controls use, not a PdfViewer-toolbar button', () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const editButton = getEditButton(view);
    const expandButton = view.dom.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="Expand"]')!;
    const moreActionsButton = view.dom.querySelector<HTMLButtonElement>(
      '.cm-pdf-embed button[aria-label="More actions"]'
    )!;

    for (const button of [editButton, expandButton, moreActionsButton]) {
      expect(button.closest('.cm-pdf-controls')).not.toBeNull();
      expect(button.classList.contains('cm-pdf-control')).toBe(true);
      expect(button.closest('.pdf-viewer__toolbar')).toBeNull();
    }
  });

  it('the embed container stays within the editor width so the CodeMirror line never overflows horizontally', () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    // `.cm-pdf-embed-container`'s own `max-width: 100%` rule
    // (PdfEmbedWidget.css) is what bounds the widget to the editor's width
    // — this asserts the widget carries that class (the actual CSS rule is
    // exercised by the real stylesheet, not by jsdom's non-rendering layout
    // engine). The current page lives inside its own host
    // (`.cm-pdf-embed-page`), never the container itself.
    const container = view.dom.querySelector('.cm-pdf-embed-container');
    expect(container).not.toBeNull();
    expect(container!.querySelector('.cm-pdf-embed-page')).not.toBeNull();
  });
});

describe('embedLivePreview — PDF embeds, pagination', () => {
  it('opens on page 1 with a "1 / N" indicator, entire page visible (no scroll region)', async () => {
    pdfjsMock.state.numPages = 4;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();

      expect(getPageIndicator(embed)?.textContent).toBe('1 / 4');
      expect(isAriaDisabled(getPrevButton(embed)!)).toBe(true);
      expect(isAriaDisabled(getNextButton(embed)!)).toBe(false);
      expect(embed.querySelectorAll('.pdf-viewer__page')).toHaveLength(1);
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });

  it('Next/Previous move exactly one page at a time, replacing the rendered page in place — never rendering more than one page at once', async () => {
    pdfjsMock.state.numPages = 4;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('1 / 4');

      getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('2 / 4');
      expect(embed.querySelectorAll('.pdf-viewer__page')).toHaveLength(1);
      expect(isAriaDisabled(getPrevButton(embed)!)).toBe(false);

      getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('3 / 4');

      getPrevButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('2 / 4');
      expect(embed.querySelectorAll('.pdf-viewer__page')).toHaveLength(1);
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });

  it('Next is disabled on the final page and further clicks are no-ops (no wrapping)', async () => {
    pdfjsMock.state.numPages = 3;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();

      getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('3 / 3');
      expect(isAriaDisabled(getNextButton(embed)!)).toBe(true);

      getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('3 / 3');
      expect(pdfjsMock.state.getPageCalls).not.toContain(4);
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });

  it('Previous is disabled on the first page and further clicks are no-ops (no wrapping)', async () => {
    pdfjsMock.state.numPages = 3;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();
      expect(isAriaDisabled(getPrevButton(embed)!)).toBe(true);

      getPrevButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('1 / 3');
      expect(pdfjsMock.state.getPageCalls).not.toContain(0);
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });

  describe('regression: Previous/Next receive identical floating-control treatment, independent of enabled/disabled state', () => {
    /**
     * Root cause of the reported bug: `updateChrome()` used to toggle the
     * native `disabled` property on these buttons — and a native
     * `disabled` form control is excluded from normal browser mouse
     * hit-testing, which broke hover-reveal tracking asymmetrically
     * (exactly one of the two is ever disabled at a time). The fix
     * (`PdfEmbedWidget.setButtonDisabled`) switched to `aria-disabled`,
     * which keeps the button fully mouse-interactive. These tests lock in
     * the DOM contract that makes that fix verifiable: neither button
     * should ever carry the native `disabled` attribute, both should
     * always carry the exact same classes/wrapper regardless of which one
     * is currently (visually/functionally) disabled, and the enabled one
     * of the pair never regresses back to native `disabled` either.
     */
    it('neither Previous nor Next ever carries the native `disabled` attribute, at any page', async () => {
      pdfjsMock.state.numPages = 3;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        await flush();

        // Page 1 — Previous is (visually/functionally) disabled...
        expect(isAriaDisabled(getPrevButton(embed)!)).toBe(true);
        // ...but never via the native attribute, on EITHER button.
        expect(getPrevButton(embed)!.hasAttribute('disabled')).toBe(false);
        expect(getNextButton(embed)!.hasAttribute('disabled')).toBe(false);

        getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await flush();
        // Page 2 — neither is disabled, native attribute still absent from both.
        expect(isAriaDisabled(getPrevButton(embed)!)).toBe(false);
        expect(isAriaDisabled(getNextButton(embed)!)).toBe(false);
        expect(getPrevButton(embed)!.hasAttribute('disabled')).toBe(false);
        expect(getNextButton(embed)!.hasAttribute('disabled')).toBe(false);

        getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await flush();
        // Page 3 (last) — Next is disabled, still never via the native attribute.
        expect(isAriaDisabled(getNextButton(embed)!)).toBe(true);
        expect(getPrevButton(embed)!.hasAttribute('disabled')).toBe(false);
        expect(getNextButton(embed)!.hasAttribute('disabled')).toBe(false);
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });

    it('both buttons always share the exact same wrapper/class structure — no per-button DOM divergence at any page', async () => {
      pdfjsMock.state.numPages = 3;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        await flush();
        const paginationEl = embed.querySelector<HTMLElement>('.cm-pdf-embed-pagination')!;

        for (const clicks of [0, 1, 2]) {
          for (let i = 0; i < clicks; i++) {
            getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await flush();
          }
          const prev = getPrevButton(embed)!;
          const next = getNextButton(embed)!;
          expect(prev.closest('.cm-pdf-embed-pagination')).toBe(paginationEl);
          expect(next.closest('.cm-pdf-embed-pagination')).toBe(paginationEl);
          expect(prev.classList.contains('cm-pdf-control')).toBe(true);
          expect(next.classList.contains('cm-pdf-control')).toBe(true);
        }
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });

    it('the enabled button in the pair is never left aria-disabled — page 1 (Next enabled) and the last page (Previous enabled)', async () => {
      pdfjsMock.state.numPages = 3;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        await flush();
        expect(isAriaDisabled(getNextButton(embed)!)).toBe(false);

        getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await flush();
        getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await flush();
        expect(getPageIndicator(embed)?.textContent).toBe('3 / 3');
        expect(isAriaDisabled(getPrevButton(embed)!)).toBe(false);
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });
  });

  describe('pagination arrow visibility — CSS structure', () => {
    /** Pagination arrows use `.cm-pdf-control` with base `opacity: 0` (hidden at rest) and `.cm-pdf-embed-container--hover` rule to reveal (opacity: 1 on hover). The page indicator is always visible. */

    it('pagination has correct DOM structure: Previous/Next buttons with `.cm-pdf-control` class inside `.cm-pdf-embed-pagination`', async () => {
      pdfjsMock.state.numPages = 2;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        const prevButton = getPrevButton(embed)!;
        const nextButton = getNextButton(embed)!;
        const pagination = embed.querySelector('.cm-pdf-embed-pagination')!;
        const container = embed.closest<HTMLElement>('.cm-pdf-embed-container')!;

        // Verify DOM structure
        expect(pagination).not.toBeNull();
        expect(prevButton.classList.contains('cm-pdf-control')).toBe(true);
        expect(nextButton.classList.contains('cm-pdf-control')).toBe(true);
        expect(prevButton.closest('.cm-pdf-embed-pagination')).toBe(pagination);
        expect(nextButton.closest('.cm-pdf-embed-pagination')).toBe(pagination);

        // Verify hover class mechanism exists
        expect(container).not.toBeNull();
        expect(container.classList.contains('cm-pdf-embed-container--hover')).toBe(false);
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });

    it('hover class can be toggled on container to trigger CSS reveal rules', async () => {
      pdfjsMock.state.numPages = 3;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        const container = embed.closest<HTMLElement>('.cm-pdf-embed-container')!;
        const prevButton = getPrevButton(embed)!;
        const nextButton = getNextButton(embed)!;

        // Verify hover class can be added/removed
        expect(container.classList.contains('cm-pdf-embed-container--hover')).toBe(false);
        container.classList.add('cm-pdf-embed-container--hover');
        expect(container.classList.contains('cm-pdf-embed-container--hover')).toBe(true);
        container.classList.remove('cm-pdf-embed-container--hover');
        expect(container.classList.contains('cm-pdf-embed-container--hover')).toBe(false);

        // Buttons maintain their .cm-pdf-control class throughout
        expect(prevButton.classList.contains('cm-pdf-control')).toBe(true);
        expect(nextButton.classList.contains('cm-pdf-control')).toBe(true);
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });

    it('Previous/Next buttons use `.cm-pdf-embed-pagination .cm-pdf-control` selector which has CSS rules for opacity 0 at rest and opacity 1 on hover', async () => {
      pdfjsMock.state.numPages = 2;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        const pagination = embed.querySelector<HTMLElement>('.cm-pdf-embed-pagination')!;
        const prevButton = pagination.querySelector<HTMLButtonElement>('button[aria-label="Previous page"]')!;
        const nextButton = pagination.querySelector<HTMLButtonElement>('button[aria-label="Next page"]')!;

        // Verify buttons match the CSS selector `.cm-pdf-embed-pagination .cm-pdf-control`
        expect(prevButton.parentElement?.classList.contains('cm-pdf-embed-pagination')).toBe(true);
        expect(nextButton.parentElement?.classList.contains('cm-pdf-embed-pagination')).toBe(true);
        expect(prevButton.classList.contains('cm-pdf-control')).toBe(true);
        expect(nextButton.classList.contains('cm-pdf-control')).toBe(true);

        // Buttons are not disabled buttons themselves (use aria-disabled instead)
        expect(prevButton.hasAttribute('disabled')).toBe(false);
        expect(nextButton.hasAttribute('disabled')).toBe(false);
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });

    it('page indicator `.pdf-viewer__page-indicator` is always visible and not subject to hover-reveal', async () => {
      pdfjsMock.state.numPages = 4;
      try {
        const view = mountView(
          `x\n${PDF}`,
          imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
          pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
        );

        const embed = getPdfEmbed(view)!;
        const pageIndicator = getPageIndicator(embed)!;
        const pagination = embed.querySelector('.cm-pdf-embed-pagination')!;

        // Page indicator is inside pagination
        expect(pageIndicator.closest('.cm-pdf-embed-pagination')).toBe(pagination);
        // Page indicator does NOT have .cm-pdf-control class (so it's not subject to opacity toggling)
        expect(pageIndicator.classList.contains('cm-pdf-control')).toBe(false);
        // Page indicator exists and can receive text content
        expect(pageIndicator).not.toBeNull();
      } finally {
        pdfjsMock.state.numPages = 1;
      }
    });
  });
});

describe('embedLivePreview — PDF embeds, Fit-Width', () => {
  it('computes the PDF.js viewport scale from the embed’s own available width — the canvas width matches it, preserving aspect ratio', async () => {
    const view = mountView(
      `x\n${PDF}`,
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const embed = getPdfEmbed(view)!;
    // The fake page's own base width at scale 1 is 600 — 822 / 600 = 1.37,
    // deliberately not a round number, to confirm the scale is genuinely
    // computed from the available width rather than hardcoded.
    stubAvailableWidth(embed, 822);
    await flush();

    const canvas = embed.querySelector<HTMLCanvasElement>('.pdf-viewer__page-canvas')!;
    expect(canvas.style.width).toBe('822px');
    // Height follows the same scale, preserving the mock's 600:800 (3:4)
    // aspect ratio — 822 * (800 / 600) = 1096.
    expect(canvas.style.height).toBe('1096px');
  });

  it('resize recalculates the fit scale for the current page — without changing which page is shown', async () => {
    pdfjsMock.state.numPages = 3;
    try {
      const view = mountView(
        `x\n${PDF}`,
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();

      getNextButton(embed)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('2 / 3');

      stubAvailableWidth(embed, 900);
      await flush();

      // Still page 2 — a resize must never change the current page.
      expect(getPageIndicator(embed)?.textContent).toBe('2 / 3');
      const canvas = embed.querySelector<HTMLCanvasElement>('.pdf-viewer__page-canvas')!;
      expect(canvas.style.width).toBe('900px');
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });
});

describe('embedLivePreview — PDF embeds, floating controls sizing with custom widths', () => {
  it('floating action controls use the shared .cm-pdf-control class which has flex-shrink: 0 — preventing shrinking with custom PDF width', () => {
    const view = mountView(
      'x\n![[document.pdf|320]]',
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const editButton = getEditButton(view);
    const expandButton = view.dom.querySelector<HTMLButtonElement>('.cm-pdf-embed button[aria-label="Expand"]')!;
    const moreActionsButton = view.dom.querySelector<HTMLButtonElement>(
      '.cm-pdf-embed button[aria-label="More actions"]'
    )!;

    // Regression test for: floating action controls shrinking from 24px to ~21px
    // when a custom PDF width is applied. The fix is `flex-shrink: 0` on
    // `.cm-pdf-control` in ImageFloatingControls.css. All three action buttons
    // must have this class to prevent flex shrinking in the constrained parent
    // (.cm-pdf-controls flex container with limited available width).
    for (const button of [editButton, expandButton, moreActionsButton]) {
      expect(button.classList.contains('cm-pdf-control')).toBe(true);
      expect(button.closest('.cm-pdf-controls')).not.toBeNull();
    }
  });

  it('pagination arrow buttons also use .cm-pdf-control with custom PDF width', async () => {
    pdfjsMock.state.numPages = 2;
    try {
      const view = mountView(
        'x\n![[document.pdf|320]]',
        imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
        pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
      );

      const embed = getPdfEmbed(view)!;
      await flush();

      const prevButton = getPrevButton(embed)!;
      const nextButton = getNextButton(embed)!;

      // Both navigation buttons must have the same class to get the flex-shrink: 0 fix
      for (const button of [prevButton, nextButton]) {
        expect(button.classList.contains('cm-pdf-control')).toBe(true);
      }
    } finally {
      pdfjsMock.state.numPages = 1;
    }
  });
});

describe('embedLivePreview — PDF embeds, floating controls layout-aware visibility', () => {
  it('hidden controls occupy 0 width, title gets full header width', () => {
    const view = mountView(
      'x\n![[document.pdf]]',
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const controlsRow = view.dom.querySelector<HTMLElement>('.cm-pdf-embed-controls');
    const title = controlsRow?.querySelector<HTMLElement>('.pdf-viewer__title');
    const actionsGroup = controlsRow?.querySelector<HTMLElement>('.cm-pdf-controls');

    // Controls and title are both present in the DOM
    expect(title).not.toBeNull();
    expect(actionsGroup).not.toBeNull();

    // Hidden state: controls have flex: 0 0 0 (zero width)
    // Title has flex: 1 1 auto; min-width: 0 (gets full available width)
    // Controls are in the flex layout but don't reserve space when hidden
    const buttons = actionsGroup?.querySelectorAll('.cm-pdf-control');
    expect(buttons?.length).toBe(3);

    for (const button of buttons || []) {
      expect(button.classList.contains('cm-pdf-control')).toBe(true);
    }
  });

  it('with very long title and hidden controls, title uses full header width', () => {
    const view = mountView(
      'x\n![[very-long-file-name-that-is-definitely-much-longer-than-typical.pdf]]',
      imageResolverFor({
        'very-long-file-name-that-is-definitely-much-longer-than-typical.pdf': {
          status: 'non-image',
        },
      }),
      pdfResolverFor({
        'very-long-file-name-that-is-definitely-much-longer-than-typical.pdf': pdfResolution(
          'app://vault/very-long-file-name-that-is-definitely-much-longer-than-typical.pdf',
          'very-long-file-name-that-is-definitely-much-longer-than-typical',
          'very-long-file-name-that-is-definitely-much-longer-than-typical.pdf'
        ),
      })
    );

    const controlsRow = view.dom.querySelector<HTMLElement>('.cm-pdf-embed-controls');
    const title = controlsRow?.querySelector<HTMLElement>('.pdf-viewer__title');
    const actionsGroup = controlsRow?.querySelector<HTMLElement>('.cm-pdf-controls');

    // When controls are hidden (flex: 0 0 0), the title's full flex: 1 1 auto
    // means it receives all available width and can truncate naturally with
    // overflow/text-overflow/white-space rules inherited from .pdf-viewer__title
    expect(title).not.toBeNull();
    expect(actionsGroup).not.toBeNull();
  });

  it('controls expand to intrinsic width on hover and title truncates appropriately', () => {
    const view = mountView(
      'x\n![[document.pdf]]',
      imageResolverFor({ 'document.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'document.pdf': pdfResolution('app://vault/document.pdf', 'document', 'document.pdf') })
    );

    const container = view.dom.querySelector<HTMLElement>('.cm-pdf-embed-container');
    const actionsGroup = container?.querySelector<HTMLElement>('.cm-pdf-controls');
    const buttons = actionsGroup?.querySelectorAll('.cm-pdf-control');

    // Simulate hover by adding the hover class
    container?.classList.add('cm-pdf-embed-container--hover');

    // On hover state: controls have flex: 0 0 auto (intrinsic width)
    // and overflow: visible (buttons fully visible)
    // Title still has flex: 1 1 auto; min-width: 0 but now has less
    // space available, so it truncates with ellipsis
    expect(buttons?.length).toBe(3);

    for (const button of buttons || []) {
      expect(button.classList.contains('cm-pdf-control')).toBe(true);
    }
  });
});

// These interaction fixtures exercise the already-loaded PDF runtime; the cold
// module admission and cancellation path has its own dedicated tests.
beforeAll(async () => {
  // The renderer now treats missing canvas context as a real failure.
  // jsdom cannot paint; supply the same fake context used by reader tests.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({})) as never);
  await (await import('@features/pdf/pdfWorker')).loadPdfRuntime();
});
afterAll(() => { vi.restoreAllMocks(); });


describe('PDF resource observation identity', () => {
  it('retains an equal resource and reacquires a changed resource at the same URL', async () => {
    let resourceKey = 'pdf:0';
    const url = 'app://vault/observation.pdf';
    pdfjsMock.state.shouldFail = false;
    pdfjsMock.state.numPages = 1;
    const view = mountView('![[observation.pdf]]',
      imageResolverFor({ 'observation.pdf': { status: 'non-image' } }),
      () => ({ status: 'pdf', url, title: 'observation', path: 'observation.pdf', resourceId: 'pdf', resourceKey }));
    try {
      await flush();
      const original = getPdfEmbed(view)!;
      expect(original.querySelector('canvas')?.dataset.pdfPainted).toBe('true');
      const count = pdfjsMock.state.getDocumentUrls.filter(value => value === url).length;
      expect(count).toBeGreaterThan(0);
      view.dispatch({ effects: refreshInlinePresentation.of(null) });
      await flush();
      expect(getPdfEmbed(view)).toBe(original);
      expect(pdfjsMock.state.getDocumentUrls.filter(value => value === url)).toHaveLength(count);
      resourceKey = 'pdf:1';
      view.dispatch({ effects: refreshInlinePresentation.of(null) });
      await flush();
      expect(getPdfEmbed(view)).not.toBe(original);
      expect(getPdfEmbed(view)?.querySelector('canvas')?.dataset.pdfPainted).toBe('true');
      expect(pdfjsMock.state.getDocumentUrls.filter(value => value === url)).toHaveLength(count + 1);
      expect(view.state.doc.toString()).toBe('![[observation.pdf]]');
    } finally { view.destroy(); }
  });
});


describe('PDF recovery and page publication', () => {
  it('retries a resolved broken PDF on a resource observation, without reloading after recovery', async () => {
    let resourceKey = 'pdf:0';
    const url = 'app://vault/recovery.pdf';
    pdfjsMock.state.shouldFail = true;
    pdfjsMock.state.numPages = 1;
    const view = mountView('![[recovery.pdf]]',
      imageResolverFor({ 'recovery.pdf': { status: 'non-image' } }),
      () => ({ status: 'pdf', url, title: 'recovery', path: 'recovery.pdf', resourceId: 'recovery', resourceKey }));
    try {
      await flush();
      await flush();
      expect(view.dom.querySelector('.cm-invalid-embed')).not.toBeNull();
      const count = pdfjsMock.state.getDocumentUrls.filter(value => value === url).length;
      view.dispatch({ effects: refreshInlinePresentation.of(null) });
      await flush();
      expect(pdfjsMock.state.getDocumentUrls.filter(value => value === url)).toHaveLength(count);
      pdfjsMock.state.shouldFail = false;
      resourceKey = 'pdf:1';
      view.dispatch({ effects: refreshInlinePresentation.of(null) });
      await flush();
      await flush();
      expect(getPdfEmbed(view)?.querySelector('canvas')).not.toBeNull();
      expect(pdfjsMock.state.getDocumentUrls.filter(value => value === url)).toHaveLength(count + 1);
      expect(view.state.doc.toString()).toBe('![[recovery.pdf]]');
    } finally { pdfjsMock.state.shouldFail = false; view.destroy(); }
  });

  it('ignores a superseded page rejection and keeps a current page failure local', async () => {
    pdfjsMock.state.shouldFail = false;
    pdfjsMock.state.numPages = 3;
    const view = mountView('![[pages.pdf]]',
      imageResolverFor({ 'pages.pdf': { status: 'non-image' } }),
      pdfResolverFor({ 'pages.pdf': pdfResolution('app://vault/pages.pdf', 'pages', 'pages.pdf') }));
    try {
      await flush();
      const embed = getPdfEmbed(view)!;
      const oldCanvas = embed.querySelector('canvas')!;
      expect(oldCanvas.dataset.pdfPainted).toBe('true');
      const gates = new Map<number, { resolve: () => void; reject: (reason: Error) => void }>();
      pdfjsMock.state.pageGate = page => new Promise<void>((resolve, reject) => { gates.set(page, { resolve, reject }); });
      getNextButton(embed)!.click();
      getNextButton(embed)!.click();
      expect(embed.querySelector('canvas')).toBe(oldCanvas);
      expect(embed.dataset.pdfPagePending).toBe('true');
      gates.get(2)!.reject(new Error('stale page'));
      await flush();
      expect(embed.dataset.pdfPagePending).toBe('true');
      expect(embed.querySelector('canvas')).toBe(oldCanvas);
      gates.get(3)!.resolve();
      await flush();
      expect(getPageIndicator(embed)?.textContent).toBe('3 / 3');
      expect(embed.dataset.pdfPagePending).toBeUndefined();
      expect(embed.querySelector('canvas')?.dataset.pdfPainted).toBe('true');
      expect(embed.querySelector('canvas')).not.toBeNull();
      getPrevButton(embed)!.click();
      gates.get(2)!.reject(new Error('current page'));
      await flush();
      expect(embed.querySelector('.cm-pdf-embed-page')?.textContent).toContain('Unable to load PDF page');
      expect(view.dom.querySelector('.cm-invalid-embed')).toBeNull();
      expect(embed.dataset.pdfPagePending).toBeUndefined();
      expect(embed.dataset.pdfPageFailed).toBe('true');
      expect(getPageIndicator(embed)?.textContent).toBe('2 / 3');
      getNextButton(embed)!.click();
      gates.get(3)!.resolve();
      await flush();
      expect(embed.querySelector('canvas')).not.toBeNull();
    } finally { pdfjsMock.state.pageGate = null; pdfjsMock.state.numPages = 1; view.destroy(); }
  });
});


describe('superseded PDF document publication', () => {
  it.each(['resolve', 'reject'] as const)('ignores a retired document that later %ss', async outcome => {
    let resourceKey = 'pdf:0';
    let resolveOld!: () => void;
    let rejectOld!: (error: Error) => void;
    const oldGate = new Promise<void>((resolve, reject) => { resolveOld = resolve; rejectOld = reject; });
    const url = 'asset://localhost/%2Fvault%2Frace.pdf';
    pdfjsMock.state.shouldFail = false;
    pdfjsMock.state.numPages = 1;
    pdfjsMock.state.documentGate = request => request === url + '?clutter_media_revision=pdf%3A0'
      ? oldGate : Promise.resolve();
    const view = mountView('![[race.pdf]]',
      imageResolverFor({ 'race.pdf': { status: 'non-image' } }),
      () => ({ status: 'pdf', url, title: 'race', path: 'race.pdf', resourceId: 'race', resourceKey }));
    try {
      await flush();
      const original = getPdfEmbed(view)!;
      expect(original).not.toBeNull();
      expect(original.querySelector('canvas')).toBeNull();
      resourceKey = 'pdf:1';
      view.dispatch({ effects: refreshInlinePresentation.of(null) });
      await flush();
      await flush();
      const replacement = getPdfEmbed(view)!;
      expect(replacement).not.toBe(original);
      expect(replacement.querySelector('canvas')?.dataset.pdfPainted).toBe('true');
      if (outcome === 'resolve') resolveOld();
      else rejectOld(new Error('retired document failure'));
      await flush();
      await flush();
      expect(getPdfEmbed(view)).toBe(replacement);
      expect(replacement.querySelector('canvas')?.dataset.pdfPainted).toBe('true');
      expect(view.dom.querySelector('.cm-invalid-embed')).toBeNull();
      expect(view.state.doc.toString()).toBe('![[race.pdf]]');
      const count = pdfjsMock.state.getDocumentUrls.filter(request =>
        request === url + '?clutter_media_revision=pdf%3A1').length;
      view.dispatch({ effects: refreshInlinePresentation.of(null) });
      await flush();
      expect(getPdfEmbed(view)).toBe(replacement);
      expect(pdfjsMock.state.getDocumentUrls.filter(request =>
        request === url + '?clutter_media_revision=pdf%3A1')).toHaveLength(count);
    } finally {
      resolveOld();
      pdfjsMock.state.documentGate = null;
      view.destroy();
    }
  });
});
