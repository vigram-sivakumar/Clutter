// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { historyField } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SnapshotRenderSurface, type SnapshotResolvers } from './SnapshotRenderSurface';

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
    expect(parent.querySelector<HTMLElement>('.markdown__editor')?.style.width).toBe('360px');
    expect(parent.querySelector('.markdown__editor')).toHaveAttribute('inert');
    expect(parent.querySelector('.markdown__editor')).toHaveAttribute('aria-hidden', 'true');
    expect(view.state.readOnly).toBe(true);
    expect(view.contentDOM).toHaveAttribute('contenteditable', 'false');
    expect(view.state.field(historyField, false)).toBeUndefined();
    expect(view.dom.querySelector('.tok-strong')?.textContent).toBe('Design');
    expect(view.dom.querySelector('.cm-table-widget table')).not.toBeNull();
    expect(view.dom.querySelector('.cm-table-widget .cm-editor')).toBeNull();
    expect(view.dom.querySelector('.cm-table-selection-overlay')).toBeNull();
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
    expect(rootView().dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Circular embed');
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
    const destroy = vi.spyOn(oldView, 'destroy');
    surface.mount({ pageId: 'a', markdown, resolvers: withLabel('New label') });
    expect(destroy).toHaveBeenCalledOnce();
    expect(parent.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(rootView().dom.querySelector('.tok-wikilink__title')?.textContent).toBe('New label');
    expect(rootView().state.doc.toString()).toBe(markdown);
  });

  it('renders an inert image reference without loading, probing or mutating source', () => {
    const markdown = 'Before\n\n![Photo](https://example.com/photo.png)\n\nAfter';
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
