// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { historyField } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SnapshotRenderSurface, snapshotMediaReadiness, inspectSnapshotMedia, snapshotExpectsForeground, type SnapshotResolvers } from './SnapshotRenderSurface';

const noop = () => undefined;
const resolvers: SnapshotResolvers = {
  resolveWikiLink: noop,
  resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
  resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
  resolveImageSrc: noop,
  resolveTag: noop,
  resolveDate: noop,
};

describe('SnapshotRenderSurface — shared editor body lifecycle', () => {
  let parent: HTMLDivElement;
  let surface: SnapshotRenderSurface;

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    parent = document.createElement('div');
    document.body.appendChild(parent);
    surface = new SnapshotRenderSurface(parent);
  });

  afterEach(() => {
    surface.dispose();
    parent.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function rootView(): EditorView {
    const content = parent.querySelector<HTMLElement>('.cm-content');
    if (!content) throw new Error('Missing editor content');
    const view = EditorView.findFromDOM(content);
    if (!view) throw new Error('Missing editor view');
    return view;
  }

  it('mounts the actual shared renderer, inert and read-only with no history or document changes', () => {
    const markdown = '# Heading\n\n- [ ] [**Design**](https://example.com/spec)\n\n| A | B |\n| --- | --- |\n| one | two |';
    const focus = vi.spyOn(EditorView.prototype, 'focus');
    surface.mount({ pageId: 'note', markdown, resolvers });
    const view = rootView();
    expect(parent.querySelector<HTMLElement>('.markdown__editor')?.style.width).toBe('420px');
    expect(parent.querySelector('.markdown__editor')).toHaveAttribute('inert');
    expect(parent.querySelector('.markdown__editor')).toHaveAttribute('aria-hidden', 'true');
    expect(view.state.readOnly).toBe(true);
    expect(view.contentDOM).toHaveAttribute('contenteditable', 'false');
    expect(view.state.field(historyField, false)).toBeUndefined();
    expect(view.dom.querySelector('.tok-strong')?.textContent).toBe('Design');
    expect(view.dom.querySelector('.cm-table-widget table')).not.toBeNull();
    expect(view.dom.querySelector('.cm-table-widget .cm-editor')).toBeNull();
    expect(view.dom.querySelector('.cm-table-selection-overlay')).toBeNull();
    expect(inspectSnapshotMedia(parent)).toEqual({ status: 'ready' });
    view.dispatch({ changes: { from: 0, insert: 'Forbidden ' } });
    view.dispatch({ changes: { from: 0, insert: 'Also forbidden ' }, filter: false });
    expect(view.state.doc.toString()).toBe(markdown);
    expect(focus).not.toHaveBeenCalled();
  });

  it('uses the existing embed ancestry and semantic resolution rather than a separate painter', () => {
    const markdown = '![[Self]]';
    surface.mount({ pageId: 'self', markdown, resolvers: {
      ...resolvers,
      resolvePageEmbed: () => () => ({
        status: 'resolved', pageId: 'self', title: 'Self', markdown, icon: 'note', emoji: null,
      }),
    } });
    expect(rootView().dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Self');
    expect(rootView().dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Circular embed');
    expect(parent.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(rootView().state.doc.toString()).toBe(markdown);
  });

  it('uses current injected resolver data on each mount and destroys the previous view first', () => {
    const markdown = 'See [[Target]]';
    const withLabel = (displayLabel: string): SnapshotResolvers => ({
      ...resolvers,
      resolveWikiLink: () => () => ({
        status: 'resolved', pageId: 'target', displayLabel, activate: noop, icon: 'note', emoji: null,
      }),
    });
    surface.mount({ pageId: 'a', markdown, resolvers: withLabel('Old label') });
    const oldView = rootView();
    expect(oldView.dom.querySelector('.tok-wikilink__title')?.textContent).toBe('Old label');
    expect(inspectSnapshotMedia(parent)).toEqual({ status: 'ready' });
    const destroy = vi.spyOn(oldView, 'destroy');
    surface.mount({ pageId: 'a', markdown, resolvers: withLabel('New label') });
    expect(destroy).toHaveBeenCalledOnce();
    expect(parent.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(rootView().dom.querySelector('.tok-wikilink__title')?.textContent).toBe('New label');
    expect(inspectSnapshotMedia(parent)).toEqual({ status: 'ready' });
    expect(rootView().state.doc.toString()).toBe(markdown);
  });

  it('renders an inert image reference without loading, probing or mutating source', () => {
    const markdown = 'Before\n\n![Photo](https://images.unsplash.com/photo-a?ixid=1&w=4800)\n\nAfter';
    const image = vi.fn();
    vi.stubGlobal('Image', image);
    surface.mount({ pageId: 'note', markdown, resolvers: {
      ...resolvers,
      resolveImageSrc: () => () => ({ status: 'reference-only' }),
    } });
    const view = rootView();
    const card = view.dom.querySelector('[data-image-reference="true"]');
    expect(card?.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Image');
    expect(card?.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Photo');
    expect(card?.querySelector('img, button')).toBeNull();
    expect(view.dom.querySelector('.cm-image-container')).toBeNull();
    expect(image).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe(markdown);
    expect(view.contentDOM.textContent).toContain('Before');
    expect(view.contentDOM.textContent).toContain('After');
  });

  it('reports missing layout before a job and after clearing it', () => {
    expect(surface.prepareLayout()).toBe('layout-no-root');
    surface.mount({ pageId: 'a', markdown: 'Body', resolvers });
    surface.clear();
    expect(surface.prepareLayout()).toBe('layout-no-root');
  });

  it('clears each capture, permits reuse and permanently removes its host on disposal', () => {
    surface.mount({ pageId: 'a', markdown: 'Body', resolvers });
    const destroy = vi.spyOn(rootView(), 'destroy');
    surface.clear();
    surface.clear();
    expect(destroy).toHaveBeenCalledOnce();
    expect(parent.querySelector('.cm-editor')).toBeNull();
    expect(() => surface.measure()).toThrow('No mounted snapshot body');
    surface.mount({ pageId: 'b', markdown: 'Next body', resolvers });
    const nextDestroy = vi.spyOn(rootView(), 'destroy');
    surface.dispose();
    surface.dispose();
    expect(nextDestroy).toHaveBeenCalledOnce();
    expect(parent.childElementCount).toBe(0);
    expect(() => surface.mount({ pageId: 'c', markdown: 'Late', resolvers })).toThrow('disposed');
  });
});

describe('Snapshot capture admission', () => {
  it('rejects broken resolved image and PDF widgets but accepts reference-only and invalid note cards', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="cm-invalid-embed"></div><div class="cm-invalid-embed" data-image-source-revealed="false" data-image-reference="true"></div>';
    expect(snapshotMediaReadiness(host)).toBe('ready');
    const failure = document.createElement('div');
    failure.className = 'cm-invalid-embed';
    failure.dataset.imageSourceRevealed = 'false';
    host.append(failure);
    expect(snapshotMediaReadiness(host)).toBe('failed');
    delete failure.dataset.imageSourceRevealed;
    failure.dataset.sourceRevealed = 'false';
    expect(snapshotMediaReadiness(host)).toBe('failed');
    failure.hidden = true;
    expect(snapshotMediaReadiness(host)).toBe('ready');
  });

  it('waits for image decoding, thumbnail fallback and a painted PDF canvas', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="cm-image-container"><img class="tok-image"></div><div class="cm-pdf-embed"><canvas></canvas></div><img class="app-thumbnail__image">';
    const images = host.querySelectorAll('img');
    const image = images[0]!;
    const thumbnail = images[1]!;
    Object.defineProperties(image, { complete: { value: false, configurable: true }, naturalWidth: { value: 0, configurable: true } });
    expect(snapshotMediaReadiness(host)).toBe('pending');
    Object.defineProperty(image, 'complete', { value: true });
    expect(snapshotMediaReadiness(host)).toBe('failed');
    Object.defineProperty(image, 'naturalWidth', { value: 20 });
    expect(snapshotMediaReadiness(host)).toBe('pending');
    host.querySelector('canvas')!.dataset.pdfPainted = 'true';
    Object.defineProperties(thumbnail, { complete: { value: true }, naturalWidth: { value: 0 } });
    expect(snapshotMediaReadiness(host)).toBe('pending');
    thumbnail.remove(); // existing WikiLink error path swaps to its icon
    expect(snapshotMediaReadiness(host)).toBe('ready');
  });

  it('does not wait for source-less CodeMirror cursor buffers, but still requires genuine image pixels', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="cm-content"><img class="cm-widgetBuffer" aria-hidden="true"><span contenteditable="false">Target</span><img class="cm-widgetBuffer" aria-hidden="true"></div>';
    const content = host.querySelector('.cm-content')!;
    const buffer = content.querySelector('img')!;
    expect(buffer.naturalWidth).toBe(0);
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
    const image = document.createElement('img');
    image.setAttribute('aria-hidden', 'true');
    content.append(image);
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'other-image' });
    image.remove();
    // A lookalike carrying a real image resource is not a cursor buffer.
    buffer.setAttribute('src', 'data:image/png;base64,broken');
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'other-image' });
    buffer.removeAttribute('src');
    buffer.setAttribute('srcset', 'data:image/png;base64,broken 1x');
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'other-image' });
    buffer.removeAttribute('srcset');
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
    const outside = buffer.cloneNode(true);
    host.append(outside);
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'other-image' });
    host.removeChild(outside);
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
  });

  it('identifies pending image probes, PDF document loading, canvas painting and thumbnails without admitting partial pixels', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="cm-image-container"></div><div class="cm-pdf-embed"></div>';
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'image-probe' });
    host.querySelector('.cm-image-container')!.remove();
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'pdf-document' });
    const canvas = document.createElement('canvas');
    host.querySelector('.cm-pdf-embed')!.append(canvas);
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'pdf-paint' });
    canvas.dataset.pdfPainted = 'true';
    const thumbnail = document.createElement('img');
    thumbnail.className = 'app-thumbnail__image';
    host.append(thumbnail);
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'thumbnail' });
    thumbnail.remove();
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
  });

  it('requires foreground evidence only for text wholly within the captured bounds', () => {
    const parent = document.createElement('div');
    parent.innerHTML = '<div class="markdown__editor" style="background-color: rgb(255, 255, 255)"><div class="cm-content"><span style="color: rgb(0, 0, 0); visibility: visible">Body</span></div></div>';
    document.body.append(parent);
    const range = { selectNodeContents: vi.fn(), getBoundingClientRect: () => new DOMRect(8, 12, 40, 16) };
    const spy = vi.spyOn(document, 'createRange').mockReturnValue(range as unknown as Range);
    try {
      expect(snapshotExpectsForeground(parent, new DOMRect(0, 0, 360, 450))).toBe(true);
      expect(snapshotExpectsForeground(parent, new DOMRect(0, 0, 360, 10))).toBe(false);
      parent.querySelector('span')!.hidden = true;
      expect(snapshotExpectsForeground(parent, new DOMRect(0, 0, 360, 450))).toBe(false);
    } finally {
      spy.mockRestore();
      parent.remove();
    }
  });
});


describe('snapshot PDF page failure admission', () => {
  it('classifies an explicit page failure as failed, not a never-ending loading state', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="cm-pdf-embed" data-pdf-page-failed="true"><div class="pdf-viewer__status">Unable to load PDF page</div></div>';
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'failed', reason: 'pdf-failed' });
    const media = host.querySelector<HTMLElement>('.cm-pdf-embed')!;
    media.hidden = true;
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
    media.hidden = false;
    delete media.dataset.pdfPageFailed;
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'pdf-document' });
    const canvas = document.createElement('canvas');
    media.replaceChildren(canvas);
    canvas.dataset.pdfPainted = 'true';
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
  });
});


describe('snapshot readiness during replacement page acquisition', () => {
  it('does not admit retained pixels from a superseded page or scale', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="cm-pdf-embed"><canvas data-pdf-painted="true"></canvas></div>';
    const media = host.querySelector<HTMLElement>('.cm-pdf-embed')!;
    const oldCanvas = media.querySelector('canvas')!;
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
    media.dataset.pdfPagePending = 'true';
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'pdf-document' });
    // Even if an old paint completes again, it is not current evidence.
    oldCanvas.dataset.pdfPainted = 'true';
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'pdf-document' });
    const replacement = document.createElement('canvas');
    oldCanvas.replaceWith(replacement);
    delete media.dataset.pdfPagePending;
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'pending', reason: 'pdf-paint' });
    replacement.dataset.pdfPainted = 'true';
    expect(inspectSnapshotMedia(host)).toEqual({ status: 'ready' });
  });
});
