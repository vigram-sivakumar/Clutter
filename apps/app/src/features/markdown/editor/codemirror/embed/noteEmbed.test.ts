// @vitest-environment jsdom
import { toggleMediaSource } from '../media-presentation/mediaPresentationCommit';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo, isolateHistory } from '@codemirror/commands';
import { CompletionContext, completionStatus, currentCompletions, startCompletion, type CompletionResult } from '@codemirror/autocomplete';
import { semanticCompletionExtensions } from '../completion';
import { structuralBlockNormalization } from '../block-ownership/structuralNormalization';
import { embedCompletionSource } from './embedCompletionSource';
import { foldable, foldEffect, foldState, forceParsing } from '@codemirror/language';

import { markdownLanguageExtension } from '../markdownLanguage';
import { embedLivePreview } from './embedLivePreview';
import { blockRangeSelection } from '../blockRangeSelection';
import { embedObjectSelectionField } from './embedObjectSelection';
import type { ResolveEmbedImage } from './embedImageResolution';
import type { ResolveEmbedPdf } from '../pdf/embedPdfResolution';
import type { PageEmbedResolution, ResolvePageEmbed } from '../../../render/blocks/pageEmbedResolution';
import type { NoteEmbedAncestry } from './noteEmbedAncestry';
import { embedFolderPath, NoteEmbedWidget, trimEmptyEdgeLines, type OnOpenNoteEmbedMenu, type FoldStatePersistence } from './NoteEmbedWidget';
import { editorRevealHighlight, setRevealHighlight } from '../highlight/editorRevealHighlight';
import { refreshEditorPresentation } from '../highlight/refreshEditorPresentation';

/** Every fixture here targets a page (never a real Vault resource) — both resolvers always decline, matching real production wiring. */
const declineImage: ResolveEmbedImage = () => ({ status: 'unresolved', alt: '' });
const declinePdf: ResolveEmbedPdf = () => ({ status: 'non-pdf' });

// Real views keep parser/measure callbacks alive until destroy(), even if
// their fixture DOM is detached. Dispose every fixture before jsdom tears
// down its document; direct widget DOM has its own explicit lifecycle.
const mountedViews = new Set<EditorView>();
const directWidgets = new Map<HTMLElement, NoteEmbedWidget>();

function trackView(view: EditorView): EditorView {
  mountedViews.add(view);
  return view;
}

function destroyView(view: EditorView): void {
  mountedViews.delete(view);
  view.destroy();
}

function renderWidget(widget: NoteEmbedWidget, view: EditorView): HTMLElement {
  const dom = widget.toDOM(view);
  directWidgets.set(dom, widget);
  return dom;
}

afterEach(() => {
  for (const [dom, widget] of directWidgets) widget.destroy(dom);
  directWidgets.clear();
  for (const view of mountedViews) destroyView(view);
  document.body.replaceChildren();
});

function mountView(
  doc: string,
  resolvePageEmbed: ResolvePageEmbed,
  options: {
    onOpenPage?: (pageId: string, heading?: string) => void;
    onOpenNoteEmbedMenu?: OnOpenNoteEmbedMenu;
    ancestry?: NoteEmbedAncestry;
    maxEmbedDepth?: number;
    getFoldStateStore?: () => FoldStatePersistence | undefined;
    hostPageId?: string;
    extensions?: Extension[];
  } = {}
): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    extensions: [
      history(),
      markdownLanguageExtension(),
      ...(options.extensions ?? []),
      embedLivePreview({
        hostPageId: options.hostPageId ?? 'test-host-page',
        resolveEmbedImage: () => declineImage,
        onImageClick: () => undefined,
        onOpenImageMenu: () => undefined,
        resolveEmbedPdf: () => declinePdf,
        onPdfEmbedClick: () => undefined,
        onOpenPdfMenu: () => undefined,
        resolvePageEmbed: () => resolvePageEmbed,
        onOpenPage: () => options.onOpenPage,
        onOpenNoteEmbedMenu: () => options.onOpenNoteEmbedMenu,
        ancestry: options.ancestry,
        maxEmbedDepth: options.maxEmbedDepth,
        getFoldStateStore: options.getFoldStateStore,
      }),
    ],
  });
  return trackView(new EditorView({ state, parent }));
}

/**
 * A minimal, real `FoldStatePersistence` implementation — a plain
 * `Map<pageId, entry>`, the same shape `FoldStateStore`'s own in-memory
 * map already is (`core/application/editor/FoldStateStore.ts`). Tests
 * below construct one directly rather than importing the concrete
 * `FoldStateStore` class, matching this module's own boundary rule (no
 * `core/application` import inside `codemirror/embed/`).
 */
function createInMemoryFoldStatePersistence(): FoldStatePersistence {
  const entries = new Map<string, { readonly doc: string; readonly fold: readonly number[] }>();
  const embedCollapse = new Map<string, Map<string, boolean>>();
  return {
    get: (pageId) => entries.get(pageId),
    set: (pageId, entry) => entries.set(pageId, entry),
    getEmbedCollapse: (hostPageId, embeddedPageId) => embedCollapse.get(hostPageId)?.get(embeddedPageId),
    setEmbedCollapse: (hostPageId, embeddedPageId, collapsed) => {
      let hostMap = embedCollapse.get(hostPageId);
      if (!hostMap) {
        hostMap = new Map();
        embedCollapse.set(hostPageId, hostMap);
      }
      hostMap.set(embeddedPageId, collapsed);
    },
  };
}

/** A real, editable host editor for tests that call `toDOM` directly (it reads the host view's state). */
function hostView(): EditorView {
  return trackView(new EditorView({ state: EditorState.create({ doc: '' }) }));
}

function resolverFor(pages: Record<string, PageEmbedResolution>): ResolvePageEmbed {
  return (path) => pages[path] ?? { status: 'unresolved', displayLabel: path };
}

describe('note embeds (embedLivePreview + NoteEmbedWidget)', () => {
  beforeEach(() => {
    class NoopResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders and selects a newly completed note immediately above an existing embed without an extra line', () => {
    const before = '[[Text]] ![[Oth';
    const doc = before + '\n![[Existing]]';
    const view = mountView(doc, resolverFor({
      'Other Note': { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      Existing: { status: 'resolved', pageId: 'existing', title: 'Existing', markdown: 'Existing body.', icon: 'note', emoji: null },
    }));
    view.dispatch({ selection: { anchor: before.length } });
    const source = embedCompletionSource(() => () => [{ kind: 'page', path: 'Other Note', title: 'Other Note', breadcrumb: null }]);
    const result = source(new CompletionContext(view.state, before.length, false)) as CompletionResult;
    const option = result.options[0]!;
    if (typeof option.apply !== 'function') throw new Error('Expected an embed completion apply function');
    option.apply(view, option, result.from, result.to ?? before.length);

    const from = '[[Text]]\n'.length;
    const to = from + '![[Other Note]]'.length;
    expect(view.state.doc.toString()).toBe('[[Text]]\n![[Other Note]]\n![[Existing]]');
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from, to });
    const cards = Array.from(view.dom.querySelectorAll<HTMLElement>('[data-embed-from]'));
    expect(cards).toHaveLength(2);
    expect(cards[0]?.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(cards[1]?.classList.contains('cm-embed-object-selected')).toBe(false);

    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: to + 1, to: view.state.doc.length });
    expect(view.state.doc.toString()).toBe('[[Text]]\n![[Other Note]]\n![[Existing]]');
    undo(view);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it.each([
    ['Tab', ''], ['Enter', ''],
    ['Tab', '- [x] Task\n'], ['Enter', '- [ ] Task\n'],
  ] as const)('separates a heading embed between a heading WikiLink and prose on %s acceptance (prefix %j)', async (key, prefix) => {
    const wiki = '[[Backlog/Bugs#Heading 3]]';
    const partial = '![[Backlog/Bugs#Head]]';
    const embed = '![[Backlog/Bugs#Heading 3]]';
    const source = prefix + wiki + ' ' + partial + ' This is here';
    const view = mountView(source, resolverFor({
      'Backlog/Bugs#Heading 3': { status: 'resolved', pageId: 'bugs', title: 'Bugs', markdown: '### Heading 3\nBody.', icon: 'note', emoji: null },
    }), { extensions: [
      structuralBlockNormalization(),
      semanticCompletionExtensions({
        getEmbedSuggestions: () => () => [],
        getHeadingSuggestions: () => () => [{ kind: 'heading', heading: 'Heading 3', level: 3 }],
      }),
    ] });
    view.dispatch({ selection: { anchor: prefix.length + wiki.length + 1 + partial.length - 2 } });
    startCompletion(view);
    await vi.waitFor(() => {
      expect(completionStatus(view.state)).toBe('active');
      expect(currentCompletions(view.state).map(c => c.label)).toEqual(['Heading 3']);
    }, { timeout: 2000 });
    await new Promise<void>(resolve => setTimeout(resolve, 100));
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(view.state.doc.toString()).toBe(prefix + wiki + '\n' + embed + '\nThis is here');
    const from = prefix.length + wiki.length + 1;
    const to = from + embed.length;
    if (key === 'Tab') {
      expect(view.state.selection.main.head).toBe(to - 2);
      expect(view.dom.querySelector('[data-embed-from]')).toBeNull();
      expect(view.state.field(embedObjectSelectionField)).toBeNull();
      // Leaving the real source is still selection-only, and renders the
      // standalone heading without an additional newline or source edit.
      view.dispatch({ selection: { anchor: to + 1 } });
      expect(view.dom.querySelector('[data-embed-from]')).not.toBeNull();
      expect(view.state.doc.toString()).toBe(prefix + wiki + '\n' + embed + '\nThis is here');
    } else {
      expect(view.state.field(embedObjectSelectionField)).toEqual({ from, to });
      expect(view.dom.querySelector('[data-embed-from]')?.classList.contains('cm-embed-object-selected')).toBe(true);
      expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
    }
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });

  it('Tab keeps the completed note raw, then Enter on a heading renders and selects the actual card', async () => {
    const view = mountView('![[Oth', resolverFor({
      'Other Note': { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      'Other Note#Setup': { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: '## Setup\nBody.', icon: 'note', emoji: null },
    }), { extensions: [semanticCompletionExtensions({
      getEmbedSuggestions: () => () => [{ kind: 'page', path: 'Other Note', title: 'Other Note', breadcrumb: null }],
      getHeadingSuggestions: () => () => [{ kind: 'heading', heading: 'Setup', level: 2 }],
    })] });
    const press = (key: string) => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    async function ready(label: string) {
      await vi.waitFor(() => {
        expect(completionStatus(view.state)).toBe('active');
        expect(currentCompletions(view.state).map(c => c.label)).toContain(label);
      }, { timeout: 2000 });
      await new Promise<void>(resolve => setTimeout(resolve, 100));
    }
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    startCompletion(view);
    await ready('Other Note');
    press('Tab');
    expect(view.state.doc.toString()).toBe('![[Other Note]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length - 2);
    expect(view.dom.querySelector('[data-embed-from]')).toBeNull();
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    view.dispatch({ ...view.state.replaceSelection('#'), userEvent: 'input.type', annotations: isolateHistory.of('full') });
    await ready('Setup');
    press('Enter');
    expect(view.state.doc.toString()).toBe('![[Other Note#Setup]]');
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
    expect(view.dom.querySelector('[data-embed-from]')?.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('![[Other Note#]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length - 2);
    expect(view.dom.querySelector('[data-embed-from]')).toBeNull();
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('![[Other Note#Setup]]');
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
    await vi.waitFor(() => {
      expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
      expect(view.dom.querySelector('[data-embed-from]')?.classList.contains('cm-embed-object-selected')).toBe(true);
    });
  });

  it.each(['Backspace', 'Delete'])('%s deletes only the selected embed after a task, and undo/redo preserve both neighbours', key => {
    const prefix = '- [x] Task\n[[Leading]]\n';
    const embed = '![[Other Note]]';
    const suffix = '\nTrailing text';
    const doc = prefix + embed + suffix;
    const view = mountView(doc, resolverFor({
      'Other Note': { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
    }));
    const from = prefix.length;
    const to = from + embed.length;
    view.dispatch({ selection: { anchor: key === 'Backspace' ? to + 1 : from - 1 } });
    const press = () => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press();
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from, to });
    press();
    expect(view.state.doc.toString()).toBe(prefix + suffix);
    expect(view.dom.querySelector('[data-embed-from]')).toBeNull();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix + suffix);
  });

  it.each(['Backspace', 'Delete'])('%s removes only the intervening empty line and highlights the actual note widget', key => {
    const first = '![[Other Note]]';
    const second = '![[Existing]]';
    const doc = '[[Text]]\n' + first + '\n\n' + second;
    const view = mountView(doc, resolverFor({
      'Other Note': { status: 'resolved', pageId: 'other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      Existing: { status: 'resolved', pageId: 'existing', title: 'Existing', markdown: 'Existing body.', icon: 'note', emoji: null },
    }));
    const firstFrom = '[[Text]]\n'.length;
    const firstTo = firstFrom + first.length;
    view.dispatch({ selection: { anchor: firstTo + 1 } });
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

    const expected = '[[Text]]\n' + first + '\n' + second;
    expect(view.state.doc.toString()).toBe(expected);
    const selected = key === 'Backspace'
      ? { from: firstFrom, to: firstTo }
      : { from: firstTo + 1, to: expected.length };
    expect(view.state.field(embedObjectSelectionField)).toEqual(selected);
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
    const cards = Array.from(view.dom.querySelectorAll<HTMLElement>('[data-embed-from]'));
    expect(cards).toHaveLength(2);
    expect(cards[0]?.classList.contains('cm-embed-object-selected')).toBe(key === 'Backspace');
    expect(cards[1]?.classList.contains('cm-embed-object-selected')).toBe(key === 'Delete');

    // A subsequent deletion removes the selected object, not its neighbour.
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(view.state.doc.toString()).toBe(key === 'Backspace'
      ? '[[Text]]\n\n' + second
      : '[[Text]]\n' + first + '\n');
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
  });

  it('highlights a note embed during a host document range selection without rebuilding its nested editor', () => {
    const doc = 'Before.\n\n![[Other Note]]\n\nAfter.';
    const view = mountView(doc, resolverFor({
      'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
    }), { extensions: [blockRangeSelection()] });
    const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    const nested = card.querySelector('.cm-editor');
    expect(nested).not.toBeNull();
    expect(card.classList.contains('cm-block-range-selected')).toBe(false);
    view.dispatch({ selection: { anchor: 0, head: doc.length } });
    expect(card.classList.contains('cm-block-range-selected')).toBe(true);
    expect(card.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(card.querySelector('.cm-editor')).toBe(nested);
    view.dispatch({ selection: { anchor: doc.length } });
    expect(card.classList.contains('cm-block-range-selected')).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
    destroyView(view);
  });

  it('renders a resolved page target as a note embed card with the source note title and its content', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: '# Heading\n\nBody text.', icon: 'note', emoji: null },
      })
    );

    const card = view.dom.querySelector('.cm-note-embed');
    expect(card).not.toBeNull();
    // The title is plain, non-interactive text — never a button, never
    // clickable, no navigation behavior of its own.
    const title = card?.querySelector('.cm-note-embed__title');
    expect(title?.textContent).toBe('Other Note');
    expect(title?.tagName).toBe('SPAN');
    // Rendered through a real nested EditorView, not a hand-built DOM copy
    // — the embedded note's own content lives inside `.cm-content`.
    expect(card?.querySelector('.cm-content')?.textContent).toContain('Body text.');
  });

  it("shows the note's folder path beside the title, without the note's own name, in the header's title-and-path group", () => {
    const view = mountView(
      '![[Projects/Weekly/Other Note]]',
      resolverFor({
        'Projects/Weekly/Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      })
    );

    const header = view.dom.querySelector('.cm-note-embed__header')!;
    const group = header.querySelector('.cm-note-embed__text')!;
    const title = group.querySelector('.cm-note-embed__title');
    const path = group.querySelector<HTMLElement>('.cm-note-embed__path');
    expect(title?.textContent).toBe('Other Note');
    expect(path?.textContent).toBe('Projects › Weekly');
    expect(path?.tagName).toBe('SPAN');
    // The path follows the title in the same group, and the controls stay a sibling of the group, at the row's end.
    expect(title?.nextElementSibling).toBe(path);
    expect(group.nextElementSibling).toBe(header.querySelector('.cm-note-embed__controls'));
    // Full text is available when it is truncated.
    expect(path?.title).toBe('Projects › Weekly');
  });

  it('shows no path when the target has no folder: the title already says the note', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      })
    );

    const group = view.dom.querySelector('.cm-note-embed__text')!;
    expect(group.querySelector('.cm-note-embed__title')?.textContent).toBe('Other Note');
    expect(group.querySelector('.cm-note-embed__path')).toBeNull();
  });

  it('a heading target shows the folder of its note, not the heading', () => {
    const view = mountView(
      '![[Notes/Other Note#Details]]',
      resolverFor({
        'Notes/Other Note#Details': { status: 'resolved', pageId: 'page-other', title: 'Other Note › Details', markdown: 'Body.', icon: 'note', emoji: null },
      })
    );

    expect(view.dom.querySelector('.cm-note-embed__title')?.textContent).toBe('Other Note › Details');
    expect(view.dom.querySelector('.cm-note-embed__path')?.textContent).toBe('Notes');
  });

  it('the path selects the whole embed without navigating', () => {
    const onOpenPage = vi.fn();
    const view = mountView(
      '![[Folder/Other Note]]',
      resolverFor({
        'Folder/Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      }),
      { onOpenPage }
    );

    view.dom.querySelector<HTMLElement>('.cm-note-embed__path')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));

    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
    expect(onOpenPage).not.toHaveBeenCalled();
  });

  it('a nested embed shows its own folder path in its own header too', () => {
    const view = mountView(
      '![[Top/Outer]]',
      resolverFor({
        'Top/Outer': { status: 'resolved', pageId: 'outer', title: 'Outer', markdown: '![[Deep/Down/Inner]]', icon: 'note', emoji: null },
        'Deep/Down/Inner': { status: 'resolved', pageId: 'inner', title: 'Inner', markdown: 'Inner body.', icon: 'note', emoji: null },
      })
    );

    const paths = [...view.dom.querySelectorAll('.cm-note-embed__path')].map((el) => el.textContent);
    expect(paths).toEqual(['Top', 'Deep › Down']);
  });

  it('the title selects the whole embed without navigating', () => {
    const onOpenPage = vi.fn();
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      }),
      { onOpenPage }
    );

    const title = view.dom.querySelector<HTMLElement>('.cm-note-embed__title')!;
    title.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));

    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
    expect(onOpenPage).not.toHaveBeenCalled();
  });

  it('Double-click opens the source note via the existing page-navigation mechanism', () => {
    const onOpenPage = vi.fn();
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      }),
      { onOpenPage }
    );

    expect(view.dom.querySelector('.cm-note-embed [aria-label="Expand"]')).toBeNull();
    view.dom.querySelector('.cm-note-embed')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));

    expect(onOpenPage).toHaveBeenCalledWith('page-other');
  });

  describe('opening the source of an embed that names a heading', () => {
    const resolved = (title: string) => ({ status: 'resolved' as const, pageId: 'page-other', title, markdown: 'Body.', icon: 'note' as const, emoji: null });

    it.each([
      ['![[Other Note#Decisions]]', 'Other Note#Decisions', ['page-other', 'Decisions']],
      ['![[Other Note# Decisions |x]]', 'Other Note# Decisions ', ['page-other', 'Decisions']],
      ['![[Other Note]]', 'Other Note', ['page-other']],
      ['![[Other Note#^decision-1]]', 'Other Note#^decision-1', ['page-other']],
    ])('%s: double-clicking the content opens the source with %j', (doc, target, expected) => {
      const onOpenPage = vi.fn();
      const view = mountView(doc, resolverFor({ [target]: resolved('Other Note') }), { onOpenPage });

      view.dom.querySelector<HTMLElement>('.cm-note-embed__content')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));

      expect(onOpenPage.mock.calls).toEqual([expected]);
    });
  });

  describe('the embed is a selectable card with explicit source navigation', () => {
    const mount = (onOpenPage: (pageId: string, heading?: string) => void) =>
      mountView('![[Other Note]]', resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body #tag', icon: 'note', emoji: null },
      }), { onOpenPage });
    const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    it('a primary press anywhere on the card selects it without navigation: wrapper, header, title, content, editor, text', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;

      for (const selector of [null, '.cm-note-embed__header', '.cm-note-embed__title', '.cm-note-embed__content', '.cm-editor', '.cm-content', '.cm-line']) {
        onOpenPage.mockClear();
        const target = selector === null ? card : card.querySelector(selector)!;
        target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
        click(target);
        expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
        expect(onOpenPage).not.toHaveBeenCalled();
      }
    });

    it('double-clicking any non-control area opens the source exactly once, including collapsed cards', () => {
      const onOpenPage = vi.fn();
      const view = mountView('![[Folder/Other Note]]', resolverFor({
        'Folder/Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      }), { onOpenPage });
      const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
      for (const selector of [null, '.cm-note-embed__header', '.cm-note-embed__icon-wrap', '.cm-note-embed__title', '.cm-note-embed__path', '.cm-note-embed__content', '.cm-editor', '.cm-line']) {
        onOpenPage.mockClear();
        const target = selector === null ? card : card.querySelector(selector)!;
        target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
        expect(onOpenPage.mock.calls).toEqual([['page-other']]);
      }

      click(card.querySelector('.cm-fold-toggle')!);
      expect(card.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
      onOpenPage.mockClear();
      card.querySelector('.cm-note-embed__title')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
      expect(onOpenPage.mock.calls).toEqual([['page-other']]);
    });

    it('double-click navigation excludes own header controls and non-primary buttons', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
      for (const button of card.querySelectorAll('.cm-note-embed__header button')) {
        (button.querySelector('svg') ?? button).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
      }
      card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 2 }));
      expect(onOpenPage).not.toHaveBeenCalled();
    });

    it('header More actions and the caret do not open the note; double-click opens it once', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const button = (label: string) =>
        view.dom.querySelector<HTMLButtonElement>(`.cm-note-embed__header [aria-label="${label}"]`)!;

      for (const label of ['More actions', 'Collapse note']) {
        click(button(label));
      }
      expect(onOpenPage).not.toHaveBeenCalled();

      view.dom.querySelector('.cm-note-embed')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
      expect(onOpenPage.mock.calls).toEqual([['page-other']]);
    });

    it('links and inputs inside the document keep their own behavior and do not open the note', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const line = view.dom.querySelector<HTMLElement>('.cm-note-embed .cm-line')!;

      for (const tag of ['a', 'input']) {
        const element = document.createElement(tag);
        line.appendChild(element);
        click(element);
      }

      expect(onOpenPage).not.toHaveBeenCalled();
    });

    it('semantic tokens (link, WikiLink, tag, date) act on mousedown and keep their own behavior: a click on one does not navigate', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const line = view.dom.querySelector<HTMLElement>('.cm-note-embed .cm-line')!;

      for (const token of ['tok-link', 'tok-wikilink', 'tok-tag', 'tok-date']) {
        const span = document.createElement('span');
        span.className = token;
        line.appendChild(span);
        click(span);
      }

      expect(onOpenPage).not.toHaveBeenCalled();
    });

    it('a media block inside the document (an image, a PDF) keeps its own behavior and does not navigate the card', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const line = view.dom.querySelector<HTMLElement>('.cm-note-embed .cm-line')!;
      const media = document.createElement('div');
      media.className = 'cm-media-block';
      line.appendChild(media);

      click(media);

      expect(onOpenPage).not.toHaveBeenCalled();
    });

    it('a click that ends a text selection does not navigate', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);
      const selection = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => 'Bod' } as Selection);

      click(view.dom.querySelector('.cm-note-embed .cm-line')!);
      selection.mockRestore();

      expect(onOpenPage).not.toHaveBeenCalled();
    });

    it('a collapsed card is still selectable and double-click opens its source', () => {
      const onOpenPage = vi.fn();
      const view = mount(onOpenPage);

      click(view.dom.querySelector('.cm-fold-toggle')!);
      expect(view.dom.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
      expect(onOpenPage).not.toHaveBeenCalled();

      view.dom.querySelector('.cm-note-embed')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
      expect(onOpenPage).not.toHaveBeenCalled();
      view.dom.querySelector('.cm-note-embed')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
      expect(onOpenPage).toHaveBeenCalledTimes(1);
      expect(onOpenPage).toHaveBeenCalledWith('page-other');
    });

    it('the pointer cursor covers the resolved card, while missing notes keep the default body cursor', () => {
      const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const rules = [...css.matchAll(/([^{}]+)\{([^}]*cursor\s*:\s*(\w+)[^}]*)\}/g)].map((m) => [m[1]!.replace(/\s+/g, ' ').trim(), m[3]!]);

      expect(rules).toEqual([
        ['.cm-note-embed, .cm-note-embed .cm-editor, .cm-note-embed .cm-line', 'pointer'],
        ['.cm-note-embed--missing', 'default'],
      ]);
    });
  });

  it('Edit source reveals the raw ![[Note]] Markdown alongside the rendered card, and Hide source collapses it again', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      })
    );

    expect(view.dom.textContent).not.toContain('![[Other Note]]');

    expect(toggleMediaSource(view, view.dom.querySelector<HTMLElement>('.cm-note-embed'))).toBe(true);

    expect(view.dom.textContent).toContain('![[Other Note]]');
    expect(view.dom.querySelector('.cm-note-embed')).not.toBeNull();

    expect(toggleMediaSource(view, view.dom.querySelector<HTMLElement>('.cm-note-embed'))).toBe(true);

    expect(view.dom.textContent).not.toContain('![[Other Note]]');
  });

  it('More actions invokes the injected callback with this button as the anchor and the embed’s own node position', () => {
    const onOpenNoteEmbedMenu = vi.fn();
    const view = mountView(
      'x\n![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
      }),
      { onOpenNoteEmbedMenu }
    );

    const moreActionsButton = view.dom.querySelector<HTMLButtonElement>(
      '.cm-note-embed [aria-label="More actions"]'
    );
    expect(moreActionsButton).not.toBeNull();
    moreActionsButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onOpenNoteEmbedMenu).toHaveBeenCalledWith({ anchor: moreActionsButton, pos: 2, to: 17, pageId: 'page-other', point: undefined });
  });

  it('nested embeds are inert inside the outer embed: a press selects the outer card and a double-click opens its source', () => {
    const onOpenPage = vi.fn();
    const view = mountView(
      '![[Outer]]',
      resolverFor({
        Outer: { status: 'resolved', pageId: 'page-outer', title: 'Outer', markdown: '![[Inner]]', icon: 'note', emoji: null },
        Inner: { status: 'resolved', pageId: 'page-inner', title: 'Inner', markdown: 'Inner body.', icon: 'note', emoji: null },
      }),
      { onOpenPage }
    );
    const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const inner = view.dom.querySelector<HTMLElement>('.cm-note-embed__content .cm-note-embed')!;

    // The outer content capture handler owns interaction, including nested widgets.
    for (const target of [inner, inner.querySelector('.cm-line')!]) {
      onOpenPage.mockClear();
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      click(target);
      expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
      expect(onOpenPage).not.toHaveBeenCalled();
      target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
      expect(onOpenPage.mock.calls).toEqual([['page-outer']]);
    }

    expect(inner.querySelector('[aria-label="Expand"]')).toBeNull();
    onOpenPage.mockClear();
    inner.querySelector<HTMLButtonElement>('[aria-label="More actions"]')!.click();
    expect(onOpenPage).not.toHaveBeenCalled();
    view.dom.querySelector('.cm-note-embed')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
    expect(onOpenPage.mock.calls).toEqual([['page-outer']]);
  });

  it('nested read-only note embeds expose no direct edit or navigation buttons and no locked menu grant', () => {
    const view = mountView(
      '![[Outer]]',
      resolverFor({
        Outer: { status: 'resolved', pageId: 'page-outer', title: 'Outer', markdown: '![[Inner]]', icon: 'note', emoji: null },
        Inner: { status: 'resolved', pageId: 'page-inner', title: 'Inner', markdown: 'Inner body.', icon: 'note', emoji: null },
      })
    );

    const outerCard = view.dom.querySelector('.cm-note-embed')!;
    const innerCard = outerCard.querySelector('.cm-note-embed')!;
    expect(innerCard).not.toBeNull();

    expect(innerCard.querySelector('[aria-label="Expand"]')).toBeNull();
    expect(innerCard.querySelector('[aria-label="Edit source"]')).toBeNull();
    expect(innerCard.querySelector<HTMLElement>('[aria-label="More actions"]')?.dataset.lockedMediaMenu).toBe('false');

    const innerContent = innerCard.querySelector('.cm-content');
    expect(innerContent?.getAttribute('contenteditable')).toBe('false');
  });

  it('scopes passive control chrome to embedded bodies at every depth, not to the outer header or read-only pages', () => {
    const view = mountView(
      '![[Outer]]',
      resolverFor({
        Outer: { status: 'resolved', pageId: 'page-outer', title: 'Outer', markdown: '![[Inner]]', icon: 'note', emoji: null },
        Inner: { status: 'resolved', pageId: 'page-inner', title: 'Inner', markdown: 'Inner body.', icon: 'note', emoji: null },
      })
    );
    const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    const body = card.querySelector<HTMLElement>(':scope > .cm-note-embed__content')!;
    const header = card.querySelector<HTMLElement>(':scope > .cm-note-embed__header')!;
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/(\.cm-editor \.cm-note-embed__content :is\([\s\S]*?\))\s*\{\s*display:\s*none;\s*\}/);
    expect(rule).not.toBeNull();
    const selector = rule![1]!;
    const nestedControls = body.querySelector('.cm-note-embed__controls')!;
    expect(nestedControls.matches(selector)).toBe(true);
    expect(header.querySelector('.cm-note-embed__controls')!.matches(selector)).toBe(false);
    const shared = readFileSync(join(__dirname, '../media-presentation/MediaFloatingControls.css'), 'utf8');
    expect(shared).toContain(".cm-note-embed:is(:hover, :focus-within, [data-menu-open='true']) > .cm-note-embed__header > .cm-embed-controls");
    expect(header.querySelector('.cm-note-embed__controls')!.classList.contains('cm-embed-controls')).toBe(true);

    // The selector contract is tested independently of jsdom's incomplete
    // stylesheet/layout support; the real nested widget is exercised above.
    const classes = [
      'cm-media-controls', 'cm-media-resize-handle', 'cm-invalid-embed__controls',
      'cm-pdf-controls', 'cm-pdf-embed-pagination', 'cm-code-block-copy',
      'cm-code-block-actions', 'cm-table-quick-add-track',
      'cm-table-column-handle', 'cm-table-row-handle',
    ];
    const standalone = document.createElement('div');
    standalone.className = 'cm-editor';
    const standaloneContent = standalone.appendChild(document.createElement('div'));
    standaloneContent.className = 'cm-content';
    standaloneContent.setAttribute('contenteditable', 'false');
    for (const className of classes) {
      const control = document.createElement('div');
      control.className = className;
      body.appendChild(control);
      expect(control.matches(selector), className).toBe(true);
      control.remove();
      standaloneContent.appendChild(control);
      expect(control.matches(selector), className).toBe(false);
    }
    const editorCss = readFileSync(join(__dirname, '../../MarkdownEditor.css'), 'utf8');
    expect(editorCss).toContain('.cm-code-block-line:has(.cm-code-block-copy):not(.cm-note-embed__content *)');
  });

  it('never renders an editable embed — the nested view is permanently read-only', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Original content.', icon: 'note', emoji: null },
      })
    );

    const nestedContent = view.dom.querySelector<HTMLElement>('.cm-note-embed .cm-content');
    expect(nestedContent?.getAttribute('contenteditable')).toBe('false');

    // Reach into the nested view directly (CM6 exposes it via the DOM
    // node) and confirm a doc-changing transaction is actually blocked,
    // not merely hidden from the mouse/keyboard.
    const nestedEditorDom = view.dom.querySelector('.cm-note-embed .cm-editor');
    const nestedView = nestedEditorDom ? EditorView.findFromDOM(nestedEditorDom as HTMLElement) : null;
    expect(nestedView).not.toBeNull();
    nestedView?.dispatch({ changes: { from: 0, to: 0, insert: 'x' } });
    expect(nestedView?.state.doc.toString()).toBe('Original content.');
  });

  it('does not render a note embed for a direct self-embed — caught by ancestry, falls back to the shared broken-embed card (NoteEmbedWidget\'s own renderBroken, not the working header/nested-view structure)', () => {
    const view = mountView(
      '![[This Note]]',
      resolverFor({
        'This Note': { status: 'resolved', pageId: 'page-self', title: 'This Note', markdown: '![[This Note]]', icon: 'note', emoji: null },
      }),
      { ancestry: { ancestryPageIds: new Set(['page-self']), depth: 0 } }
    );

    // `.cm-note-embed` itself is never present on a broken embed — only
    // NoteEmbedWidget's own working-state branch adds it (see
    // `invalidEmbedCard.ts`'s own doc comment for why the shared broken
    // card never claims a type-specific container identity).
    expect(view.dom.querySelector('.cm-note-embed')).toBeNull();
    expect(view.dom.querySelector('.cm-note-embed__header')).toBeNull();
    expect(view.dom.querySelector('.cm-invalid-embed')).not.toBeNull();
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('This Note');
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Circular embed');
    expect(view.state.doc.toString()).toBe('![[This Note]]');
  });

  it('never reveals raw Markdown syntax when the nested view\'s own selection lands inside a construct', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': {
          status: 'resolved',
          pageId: 'page-other',
          title: 'Other Note',
          markdown: '# Heading\n\nSome **bold** text.',
          icon: 'note', emoji: null,
        },
      })
    );

    const nestedEditorDom = view.dom.querySelector('.cm-note-embed .cm-editor');
    const nestedView = nestedEditorDom ? EditorView.findFromDOM(nestedEditorDom as HTMLElement) : null;
    expect(nestedView).not.toBeNull();
    if (!nestedView) {
      return;
    }

    // At rest: the heading's `# ` marker and the bold word's `**` markers
    // are both collapsed (Decoration.replace) — neither raw marker
    // appears in the rendered text.
    expect(nestedView.dom.textContent).not.toContain('# Heading');
    expect(nestedView.dom.textContent).not.toContain('**bold**');

    // A click landing inside "bold" would dispatch exactly this kind of
    // selection-only transaction against the nested view's own state —
    // confirmed in the prior investigation that this happens even though
    // DOM focus never moves into the nested view. Simulate it directly.
    const boldFrom = nestedView.state.doc.toString().indexOf('bold');
    nestedView.dispatch({ selection: { anchor: boldFrom + 2 } });

    // Still never reveals — `isTokenEngaged`'s `state.readOnly` guard
    // means this nested, permanently read-only view can never enter an
    // engaged/revealed state, regardless of where its selection sits.
    expect(nestedView.dom.textContent).not.toContain('**bold**');

    // Same check for the heading marker, engaging its own line.
    const headingFrom = nestedView.state.doc.toString().indexOf('Heading');
    nestedView.dispatch({ selection: { anchor: headingFrom } });
    expect(nestedView.dom.textContent).not.toContain('# Heading');
  });

  it('does not render a note embed once an indirect cycle is detected deeper in the chain', () => {
    const resolvePageEmbed = resolverFor({
      'Note B': { status: 'resolved', pageId: 'page-b', title: 'Note B', markdown: '![[Note A]]', icon: 'note', emoji: null },
      'Note A': { status: 'resolved', pageId: 'page-a', title: 'Note A', markdown: '![[Note B]]', icon: 'note', emoji: null },
    });

    const view = mountView('![[Note B]]', resolvePageEmbed);

    // Top-level embed (B) renders fine — the cycle is one level deeper.
    const topCard = view.dom.querySelector('.cm-note-embed');
    expect(topCard).not.toBeNull();

    // Inside B's own nested view, embedding A back in renders fine too
    // (A hasn't been seen yet)...
    const nestedCard = topCard?.querySelector('.cm-note-embed') ?? null;
    expect(nestedCard).not.toBeNull();

    // ...but A's own attempt to re-embed B is the cycle, caught and
    // rendered as a broken embed instead of recursing forever. `cycleCard`
    // (the note-embed B-again, nested inside A) is found via
    // `.cm-invalid-embed`, not `.cm-note-embed` — NoteEmbedWidget's own
    // broken state never carries the latter at all (the shared
    // `renderInvalidEmbedCard` component never claims a type-specific
    // container identity; see `invalidEmbedCard.ts`'s own doc comment).
    const cycleCard = nestedCard?.querySelector('.cm-invalid-embed') ?? null;
    expect(cycleCard).not.toBeNull();
    expect(cycleCard?.classList.contains('cm-note-embed')).toBe(false);
    expect(cycleCard?.querySelector('.cm-note-embed__header')).toBeNull();
    expect(cycleCard?.querySelector('.cm-editor')).toBeNull();
    expect(cycleCard?.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Note B');
    expect(cycleCard?.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Circular embed');
  });
});

/**
 * Regression coverage for a real, confirmed misclassification bug:
 * `![[statue.pngs]]` (a typo'd image extension) used to fall all the way
 * through `embedLivePreview.ts`'s own image → PDF → page resolution chain
 * unclassified, landing on "Note not found" simply because every other
 * resolver happened to decline it — a *failed resolution* was silently
 * deciding the *type*. `embedTargetKind.ts`'s own doc comment has the full
 * account; these tests establish the deterministic classification rule
 * directly, target by target, with every resolver wired to decline (the
 * worst case for misclassification — nothing "helps" by actually
 * resolving anything).
 *
 * Unlike `mountView` above (whose image/PDF resolvers are always the
 * fixed `declineImage`/`declinePdf` constants), these tests need a real,
 * extension-aware PDF resolver stub for the `.pdf` case — mounted
 * directly rather than reusing that shared helper.
 */
describe('embed target classification — extension decides type, never a failed resolution', () => {
  function mountClassificationView(doc: string, resolveEmbedPdf: ResolveEmbedPdf = declinePdf): EditorView {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const state = EditorState.create({
      doc,
      extensions: [
        history(),
        markdownLanguageExtension(),
        embedLivePreview({
          hostPageId: 'test-host-page',
          resolveEmbedImage: () => declineImage,
          onImageClick: () => undefined,
          onOpenImageMenu: () => undefined,
          resolveEmbedPdf: () => resolveEmbedPdf,
          onPdfEmbedClick: () => undefined,
          onOpenPdfMenu: () => undefined,
          resolvePageEmbed: () => resolverFor({}),
          onOpenPage: () => undefined,
          onOpenNoteEmbedMenu: () => undefined,
        }),
      ],
    });
    return trackView(new EditorView({ state, parent }));
  }

  it('![[statue.png]] (recognized image extension, file missing): renders a broken Image, never a Note', () => {
    const view = mountClassificationView('![[statue.png]]');

    const card = view.dom.querySelector('.cm-invalid-embed');
    expect(card).not.toBeNull();
    expect(card?.classList.contains('cm-note-embed')).toBe(false);
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Unable to load');
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('statue.png');
  });

  it('![[statue.pngs]] (malformed/unrecognized extension): renders the generic unsupported-file card, never a Note or an Image', () => {
    const view = mountClassificationView('![[statue.pngs]]');

    const card = view.dom.querySelector('.cm-invalid-embed');
    expect(card).not.toBeNull();
    expect(card?.classList.contains('cm-note-embed')).toBe(false);
    expect(card?.classList.contains('cm-image-container')).toBe(false);
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Unsupported file');
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('statue.pngs');
  });

  it('![[Assets/Reports/notes.docx]] (a real, well-known extension this editor still doesn\'t render): also the generic unsupported-file card, not a Note', () => {
    const view = mountClassificationView('![[Assets/Reports/notes.docx]]');

    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Assets › Reports › notes.docx');
    expect(view.state.doc.toString()).toBe('![[Assets/Reports/notes.docx]]');
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Unsupported file');
    expect(view.dom.querySelector('.cm-note-embed')).toBeNull();
  });

  it('![[Missing Note]] (no extension at all): the only shape resolved as a page — renders "Note not found"', () => {
    const view = mountClassificationView('![[Missing Note]]');

    const card = view.dom.querySelector('.cm-invalid-embed');
    expect(card).not.toBeNull();
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Note not found');
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Missing Note');
  });

  it('![[missing.pdf]] (recognized PDF extension, file missing) still classifies as PDF even with resolvePageEmbed wired in — PDF\'s own extension fallback runs before page resolution is ever consulted', () => {
    const pdfAware: ResolveEmbedPdf = (path) =>
      path === 'missing.pdf' ? { status: 'unresolved', title: 'missing' } : { status: 'non-pdf' };
    const view = mountClassificationView('![[missing.pdf]]', pdfAware);

    const card = view.dom.querySelector('.cm-invalid-embed');
    expect(card).not.toBeNull();
    expect(card?.classList.contains('cm-note-embed')).toBe(false);
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Unable to load');
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('missing.pdf');
  });
});

describe('trimEmptyEdgeLines — display-only leading/trailing blank-line trim', () => {
  it('strips leading blank/whitespace-only lines', () => {
    expect(trimEmptyEdgeLines('\n\n  \nHello\nWorld')).toBe('Hello\nWorld');
  });

  it('strips trailing blank/whitespace-only lines', () => {
    expect(trimEmptyEdgeLines('Hello\nWorld\n  \n\n')).toBe('Hello\nWorld');
  });

  it('strips both edges at once, a real "100 blank lines before and after" shape', () => {
    const padding = Array.from({ length: 100 }, () => '').join('\n');
    expect(trimEmptyEdgeLines(`${padding}\nHello\nWorld\n${padding}`)).toBe('Hello\nWorld');
  });

  it('never touches blank lines between real content', () => {
    expect(trimEmptyEdgeLines('\nFirst\n\n\nSecond\n')).toBe('First\n\n\nSecond');
  });

  it('a fully blank/whitespace-only document trims to an empty string', () => {
    expect(trimEmptyEdgeLines('\n  \n\t\n')).toBe('');
  });

  it('a document with no leading/trailing blank lines is returned unchanged', () => {
    expect(trimEmptyEdgeLines('First\n\nSecond')).toBe('First\n\nSecond');
  });

  it('treats a whitespace-only line (spaces/tabs, no newline content) as blank, not as real content', () => {
    expect(trimEmptyEdgeLines('   \nHello\n\t\t')).toBe('Hello');
  });
});

describe('note embed rendering trims leading/trailing blank lines, never internal ones, without touching the source document', () => {
  it('the nested view never renders leading/trailing blank lines the source note has', () => {
    const view = mountView(
      '![[Padded Note]]',
      resolverFor({
        'Padded Note': {
          status: 'resolved',
          pageId: 'page-padded',
          title: 'Padded Note',
          markdown: '\n\n\nFirst line\n\nSecond line\n\n\n',
          icon: 'note', emoji: null,
        },
      })
    );

    const nestedEditorDom = view.dom.querySelector('.cm-note-embed .cm-editor');
    const nestedView = nestedEditorDom ? EditorView.findFromDOM(nestedEditorDom as HTMLElement) : null;
    expect(nestedView).not.toBeNull();

    // Trimmed at both edges, but the blank line *between* the two real
    // lines survives untouched.
    expect(nestedView?.state.doc.toString()).toBe('First line\n\nSecond line');
  });

  it('trims at every nesting depth automatically, with no depth-specific logic — a note embedded inside a note embedded inside a note', () => {
    const view = mountView(
      '![[Outer]]',
      resolverFor({
        Outer: {
          status: 'resolved',
          pageId: 'page-outer',
          title: 'Outer',
          markdown: '\n\nOuter first\n\n![[Inner]]\n\nOuter last\n\n',
          icon: 'note', emoji: null,
        },
        Inner: {
          status: 'resolved',
          pageId: 'page-inner',
          title: 'Inner',
          markdown: '\n\n\nInner content\n\n\n',
          icon: 'note', emoji: null,
        },
      })
    );

    const outerEditorDom = view.dom.querySelector('.cm-note-embed .cm-editor');
    const outerNestedView = outerEditorDom ? EditorView.findFromDOM(outerEditorDom as HTMLElement) : null;
    expect(outerNestedView).not.toBeNull();
    expect(outerNestedView?.state.doc.toString()).toBe('Outer first\n\n![[Inner]]\n\nOuter last');

    const innerEditorDom = outerNestedView?.dom.querySelector('.cm-note-embed .cm-editor') ?? null;
    const innerNestedView = innerEditorDom ? EditorView.findFromDOM(innerEditorDom as HTMLElement) : null;
    expect(innerNestedView).not.toBeNull();
    expect(innerNestedView?.state.doc.toString()).toBe('Inner content');
  });

  it('never mutates the resolved page\'s own source markdown — the trim is a rendering-only transform', () => {
    const sourceMarkdown = '\n\nUntouched\n\n';
    const resolution: PageEmbedResolution = {
      status: 'resolved',
      pageId: 'page-source',
      title: 'Source Note',
      markdown: sourceMarkdown,
      icon: 'note', emoji: null,
    };
    mountView('![[Source Note]]', resolverFor({ 'Source Note': resolution }));

    // The resolution object handed in by the resolver is never mutated —
    // the widget only ever reads `resolution.markdown` to derive a
    // trimmed *copy* for the nested view's own `doc`.
    expect(resolution.markdown).toBe(sourceMarkdown);
  });
});

describe('the embedded document has no fold toggles; the header caret is the only collapse control', () => {
  const doc = '![[Other Note]]';
  const resolve = (markdown: string) =>
    resolverFor({
      'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown, icon: 'note', emoji: null },
    });

  /** A fold toggle sitting directly in a document line: where the fold decorations are placed. */
  const foldToggleInDocument = (container: ParentNode) => container.querySelector('.cm-note-embed__content .cm-line > .cm-fold-toggle');

  it('hides document fold toggles by a rule scoped to toggles that are direct children of a line', () => {
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

    expect(css).toMatch(/\.cm-note-embed__content \.cm-line > \.cm-fold-toggle\s*\{\s*display\s*:\s*none/);
  });

  it('the rule hits the heading\'s fold toggle but never the header caret, which is not a direct child of a line', () => {
    const view = mountView(doc, resolve('# Heading\n\nBody'));
    const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    forceParsing(EditorView.findFromDOM(card.querySelector<HTMLElement>('.cm-note-embed__content > .cm-editor')!)!);

    expect(foldToggleInDocument(card)).not.toBeNull();
    const caret = card.querySelector<HTMLElement>('.cm-note-embed__header > .cm-fold-toggle')!;
    expect(caret).not.toBeNull();
    expect(caret.matches('.cm-note-embed__content .cm-line > .cm-fold-toggle')).toBe(false);
  });

  it('the header caret still collapses and expands the whole embed', () => {
    const view = mountView(doc, resolve('# Heading\n\nBody'));
    const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    const caret = card.querySelector<HTMLElement>('.cm-note-embed__header > .cm-fold-toggle')!;
    const content = card.querySelector<HTMLElement>('.cm-note-embed__content')!;

    caret.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(content.hidden).toBe(true);
    caret.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(content.hidden).toBe(false);
  });

  it('the heading still renders normally', () => {
    const view = mountView(doc, resolve('# Heading\n\nBody'));

    expect(view.dom.querySelector('.cm-note-embed__content')!.textContent).toContain('Heading');
  });

  it('does not restore the source note\'s saved folds into the embed', () => {
    const get = vi.fn(() => ({ doc: '# Heading\n\nBody', fold: [9, 15] }));
    const view = mountView(doc, resolve('# Heading\n\nBody'), {
      getFoldStateStore: () => ({ ...createInMemoryFoldStatePersistence(), get }),
    });
    const nested = EditorView.findFromDOM(view.dom.querySelector<HTMLElement>('.cm-note-embed__content > .cm-editor')!)!;
    forceParsing(nested);

    expect(get).not.toHaveBeenCalled();
    expect(nested.state.field(foldState).size).toBe(0);
  });

  it('never overwrites the source note\'s saved folds when the embed is destroyed', () => {
    const store = createInMemoryFoldStatePersistence();
    const set = vi.spyOn(store, 'set');
    const view = mountView(doc, resolve('# Heading\n\nBody'), { getFoldStateStore: () => store });

    destroyView(view);

    expect(set).not.toHaveBeenCalled();
  });
});

describe("a note embed's own extra content indent applies only when it's nested inside another note embed, never at the top level", () => {
  // jsdom applies no real CSS from imported stylesheets — reading the rule
  // text directly, the same convention `imageLivePreview.test.ts`'s own
  // CSS tripwires already establish for this codebase, rather than a
  // `getComputedStyle` check that would silently pass against jsdom's own
  // unstyled defaults regardless of what the real rule says.
  it("the .cm-note-embed__content base rule carries the content inset for every embed; the .cm-note-embed--nested rule only resets it for a nested embed", () => {
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8');
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    const bareMatch = cssWithoutComments.match(/^\.cm-note-embed__content\s*\{([^}]*)\}/m);
    expect(bareMatch, 'bare .cm-note-embed__content rule not found').not.toBeNull();
    // The header owns the top gap; the body owns 8px sides and 12px bottom.
    expect(bareMatch![1]).toMatch(/padding-inline\s*:\s*var\(--space-8\);/);
    expect(bareMatch![1]).toMatch(/padding-block\s*:\s*0 var\(--space-12\);/);

    const match = cssWithoutComments.match(/\.cm-note-embed--nested\s*>\s*\.cm-note-embed__content\s*\{([^}]*)\}/);
    expect(match, 'scoped .cm-note-embed--nested > .cm-note-embed__content rule not found').not.toBeNull();
    expect(match![1]).toMatch(/padding\s*:\s*0/);
  });

  it("a top-level embed's own .cm-note-embed__content never matches that scoped selector — it has no [contenteditable='false'] ancestor, only the main document's own editable .cm-content", () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body', icon: 'note', emoji: null },
      })
    );

    const content = view.dom.querySelector<HTMLElement>('.cm-note-embed__content')!;
    expect(content.closest("[contenteditable='false']")).toBeNull();
  });

  it("a note embedded inside another note embed's own content does have a [contenteditable='false'] ancestor — the outer embed's own top-level content does not", () => {
    const view = mountView(
      '![[Outer]]',
      resolverFor({
        Outer: { status: 'resolved', pageId: 'page-outer', title: 'Outer', markdown: '![[Inner]]', icon: 'note', emoji: null },
        Inner: { status: 'resolved', pageId: 'page-inner', title: 'Inner', markdown: 'Inner body', icon: 'note', emoji: null },
      })
    );

    const outerCard = view.dom.querySelector('.cm-note-embed')!;
    const outerContent = outerCard.querySelector<HTMLElement>(':scope > .cm-note-embed__content')!;
    expect(outerContent.closest("[contenteditable='false']")).toBeNull();

    const innerCard = outerCard.querySelector('.cm-note-embed')!;
    const innerContent = innerCard.querySelector<HTMLElement>('.cm-note-embed__content')!;
    expect(innerContent.closest("[contenteditable='false']")).not.toBeNull();
  });
});

describe('hover presentation stays separate from collapsed/expanded title typography (regression: hover jitter)', () => {
  // jsdom applies no real CSS — same rule-text convention the padding-left
  // tripwire above already establishes. The font-size transition on the
  // outer `.cm-media-block.cm-note-embed` container was dead weight (that
  // element never itself carries a `font-size` declaration — only
  // `.cm-note-embed__title` does, for its own collapsed/expanded sizing)
  // and, because `:hover` re-triggers a style recalc on this element (it's
  // the anchor for `:hover::before`/`:hover .cm-note-embed__controls`/
  // `:hover .cm-fold-toggle`), declaring `transition: font-size` here made
  // every hover pay for a font-size re-evaluation it never needed —
  // observed as icon/title jitter. Only the title's own transition, scoped
  // to itself, should exist.
  it('the outer .cm-media-block.cm-note-embed rule never transitions font-size', () => {
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8');
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    const outerMatch = cssWithoutComments.match(/\.cm-media-block\.cm-note-embed\s*\{([^}]*)\}/);
    expect(outerMatch, '.cm-media-block.cm-note-embed rule not found').not.toBeNull();
    expect(outerMatch![1]).not.toMatch(/transition\s*:[^;]*font-size/);
  });

  it("only .cm-note-embed__title transitions font-size, for its own collapsed/expanded sizing", () => {
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8');
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    const titleMatch = cssWithoutComments.match(/(?:^|\s)\.cm-note-embed__title\s*\{([^}]*)\}/);
    expect(titleMatch, '.cm-note-embed__title rule not found').not.toBeNull();
    expect(titleMatch![1]).toMatch(/transition\s*:[^;]*font-size/);
  });

  // `.cm-note-embed__controls` fades in a *group* of three buttons on
  // hover — animating `opacity` on an element with overlapping/stacked
  // descendants forces the browser to composite that whole subtree as one
  // layer for the transition's duration. That layer sits directly against
  // `.cm-note-embed__title`'s right edge (only the header's own `gap`
  // between them); recompositing that shared boundary every animation
  // frame is the same "layer squeezed against unpromoted content" jitter
  // `::before` had, just relocated to the controls row. Dropping the
  // transition (an instant show/hide) removes the per-frame boundary
  // recomposite entirely, the same fix that resolved `::before`'s jitter.
  it('.cm-note-embed__controls never transitions opacity (instant reveal, no group-opacity layer churn against the title)', () => {
    const css = readFileSync(join(__dirname, '../media-presentation/MediaFloatingControls.css'), 'utf8');
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    const controlsMatch = cssWithoutComments.match(/\.cm-embed-controls\s*\{([^}]*)\}/);
    expect(controlsMatch, 'shared controls rule not found').not.toBeNull();
    expect(controlsMatch![1]).not.toMatch(/transition\s*:/);
    const visibility = cssWithoutComments.match(/\.cm-embed-controls:not\(\.cm-embed-controls--always-visible\)\s*\{([^}]*)\}/);
    expect(visibility).not.toBeNull();
    expect(visibility![1]).not.toMatch(/transition\s*:/);
  });

  // Each individual button inside the controls row never has its own
  // `opacity` value changed by any rule — only `background`/`color` do,
  // on the button's own `:hover`. A `transition: opacity` declared here
  // regardless made each button independently eligible for its own nested
  // layer promotion inside the already-promoted `.cm-note-embed__controls`
  // group layer — dead weight stacked on top of the group-opacity jitter,
  // the same category of unused-transition bug the outer container's own
  // `font-size` transition was.
  it('.cm-media-control/.cm-invalid-embed__control never transition opacity — only background/color actually change on hover', () => {
    const css = readFileSync(
      join(__dirname, '../media-presentation/MediaFloatingControls.css'),
      'utf8'
    );
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    const controlMatch = cssWithoutComments.match(
      /\.cm-media-control,\s*\n\.cm-invalid-embed__control,\s*\n\.cm-pdf-control\s*\{([^}]*)\}/
    );
    expect(controlMatch).not.toBeNull();
    expect(controlMatch![1]).not.toMatch(/transition\s*:/);
    const buttonCss = readFileSync(join(__dirname, '../../../../../components/button/Button.css'), 'utf8');
    const buttonMatch = buttonCss.match(/\.button\s*\{([^}]*)\}/);
    expect(buttonMatch).not.toBeNull();
    expect(buttonMatch![1]).not.toMatch(/transition\s*:[\s\S]*?opacity/);
    expect(buttonMatch![1]).toMatch(/transition\s*:[\s\S]*?background-color/);
  });
});

/**
 * Phase 2: embedded-note collapse. Deliberately independent of CM6's own
 * fold state (`codemirror/fold/foldToggleDecoration.ts`) — a note embed's
 * body is DOM synthesized by `NoteEmbedWidget.toDOM()`, not a range of the
 * *outer* document, so there is nothing for `foldService`/`foldEffect`/
 * `findFold()` to act on here at all. See `ImageUiState.collapsed`'s and
 * `NoteEmbedWidget`'s own "Collapse/expand" doc comments for why this is
 * widget-level DOM state, not a decoration/`eq()`-driven rebuild.
 */
describe('note embed collapse/expand (Phase 2)', () => {
  beforeEach(() => {
    class NoopResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function collapseButtonOf(card: Element): HTMLButtonElement {
    return card.querySelector('[aria-label="Collapse note"], [aria-label="Expand note"]') as HTMLButtonElement;
  }

  it('renders expanded by default: content visible and header present, button reads "Collapse note"', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
      })
    );

    const card = view.dom.querySelector('.cm-note-embed')!;
    const content = card.querySelector<HTMLElement>('.cm-note-embed__content')!;
    expect(content.hidden).toBe(false);
    expect(content.textContent).toContain('Body text.');
    expect(card.classList.contains('cm-note-embed--collapsed')).toBe(false);
    expect(card.querySelector('.cm-note-embed__title')?.textContent).toBe('Other Note');
    expect(collapseButtonOf(card).getAttribute('aria-label')).toBe('Collapse note');
  });

  it('clicking Collapse hides the body; header/title stay visible', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
      })
    );

    const card = view.dom.querySelector('.cm-note-embed')!;
    collapseButtonOf(card).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const content = card.querySelector<HTMLElement>('.cm-note-embed__content')!;
    expect(content.hidden).toBe(true);
    expect(card.classList.contains('cm-note-embed--collapsed')).toBe(true);
    // Header/title/icon are separate DOM elements from
    // `.cm-note-embed__content` — hiding it must not remove or hide them.
    expect(card.querySelector('.cm-note-embed__header')).not.toBeNull();
    expect(card.querySelector('.cm-note-embed__title')?.textContent).toBe('Other Note');
    expect(card.querySelector('.cm-note-embed__icon-wrap')).not.toBeNull();
    expect(collapseButtonOf(card).getAttribute('aria-label')).toBe('Expand note');
  });

  it('clicking Expand after Collapse restores the content exactly as it was, and removes cm-note-embed--collapsed again', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
      })
    );

    const card = view.dom.querySelector('.cm-note-embed')!;
    collapseButtonOf(card).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    collapseButtonOf(card).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const content = card.querySelector<HTMLElement>('.cm-note-embed__content')!;
    expect(content.hidden).toBe(false);
    expect(content.textContent).toContain('Body text.');
    expect(card.classList.contains('cm-note-embed--collapsed')).toBe(false);
    expect(collapseButtonOf(card).getAttribute('aria-label')).toBe('Collapse note');
  });

  it('collapsing never changes the document text — this is a display-only toggle', () => {
    const doc = '![[Other Note]]';
    const view = mountView(
      doc,
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
      })
    );

    const card = view.dom.querySelector('.cm-note-embed')!;
    collapseButtonOf(card).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(view.state.doc.toString()).toBe(doc);
  });

  it('collapsing does not tear down and recreate the nested EditorView — the same nested .cm-content DOM node survives the toggle', () => {
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
      })
    );

    const card = view.dom.querySelector('.cm-note-embed')!;
    const nestedContentBefore = card.querySelector('.cm-note-embed__content .cm-content');
    expect(nestedContentBefore).not.toBeNull();

    collapseButtonOf(card).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // Same DOM node identity, not merely an equivalent-looking new one —
    // proves the collapse toggle never went through `toDOM()` again.
    const nestedContentAfter = card.querySelector('.cm-note-embed__content .cm-content');
    expect(nestedContentAfter).toBe(nestedContentBefore);
  });

  it('More actions remains present after collapsing', () => {
    const onOpenPage = vi.fn();
    const view = mountView(
      '![[Other Note]]',
      resolverFor({
        'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body text.', icon: 'note', emoji: null },
      }),
      { onOpenPage }
    );

    const card = view.dom.querySelector('.cm-note-embed')!;
    collapseButtonOf(card).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const menu = card.querySelector<HTMLButtonElement>('[aria-label="More actions"]')!;
    expect(menu).not.toBeNull();
    menu.click();
    expect(onOpenPage).not.toHaveBeenCalled();
    expect(card.querySelector('[aria-label="Expand"]')).toBeNull();
    expect(card.querySelector('[aria-label="Edit source"]')).toBeNull();
  });

  it('multiple embeds in the same document maintain independent collapsed states', () => {
    const view = mountView(
      '![[First]]\n\n![[Second]]',
      resolverFor({
        First: { status: 'resolved', pageId: 'page-first', title: 'First', markdown: 'First body.', icon: 'note', emoji: null },
        Second: { status: 'resolved', pageId: 'page-second', title: 'Second', markdown: 'Second body.', icon: 'note', emoji: null },
      })
    );

    const cards = Array.from(view.dom.querySelectorAll('.cm-note-embed'));
    expect(cards).toHaveLength(2);
    const [firstCard, secondCard] = cards;

    collapseButtonOf(firstCard!).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(firstCard!.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
    expect(secondCard!.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(secondCard!.querySelector<HTMLElement>('.cm-note-embed__content')?.textContent).toContain('Second body.');
  });

  const nestedDoc = {
    Outer: { status: 'resolved' as const, pageId: 'page-outer', title: 'Outer', markdown: '# Heading\n\nbody\n\n![[Inner]]', icon: 'note' as const, emoji: null },
    Inner: { status: 'resolved' as const, pageId: 'page-inner', title: 'Inner', markdown: 'Inner body', icon: 'note' as const, emoji: null },
  };

  it('a top-level embed has a collapse caret; a nested embed has none and its content stays visible', () => {
    const view = mountView('![[Outer]]', resolverFor(nestedDoc));
    const outerCard = view.dom.querySelector('.cm-note-embed')!;
    const innerCard = outerCard.querySelector('.cm-note-embed')!;

    expect(collapseButtonOf(outerCard)).not.toBeNull();
    expect(innerCard.querySelector('[aria-label="Collapse note"], [aria-label="Expand note"]')).toBeNull();
    expect(innerCard.querySelector('.cm-fold-toggle')).toBeNull();
    expect(innerCard.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(innerCard.textContent).toContain('Inner body');
  });

  it('a nested embed ignores a saved collapse and stays expanded; the saved state is left alone', () => {
    const store = createInMemoryFoldStatePersistence();
    store.setEmbedCollapse('page-outer', 'page-inner', true);
    const set = vi.spyOn(store, 'setEmbedCollapse');

    const view = mountView('![[Outer]]', resolverFor(nestedDoc), { getFoldStateStore: () => store });
    const innerCard = view.dom.querySelector('.cm-note-embed .cm-note-embed')!;

    expect(innerCard.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(innerCard.classList.contains('cm-note-embed--collapsed')).toBe(false);
    expect(set).not.toHaveBeenCalled();
    expect(store.getEmbedCollapse('page-outer', 'page-inner')).toBe(true);
  });

  it('the top-level embed still collapses and expands, hiding and showing the nested embed with it', () => {
    const view = mountView('![[Outer]]', resolverFor(nestedDoc));
    const outerCard = view.dom.querySelector('.cm-note-embed')!;
    const outerContent = outerCard.querySelector<HTMLElement>(':scope > .cm-note-embed__content')!;

    collapseButtonOf(outerCard).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(outerContent.hidden).toBe(true);

    collapseButtonOf(outerCard).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(outerContent.hidden).toBe(false);
    expect(outerContent.querySelector('.cm-note-embed')).not.toBeNull();
  });
});

/**
 * Regression coverage for ADR-033's second amendment — the *outer*
 * "collapse this whole embedded note card" toggle (`ImageUiState.
 * collapsed`, a completely different mechanism from CM6 `foldState`; see
 * that amendment's own investigation finding). Persisted independently of
 * — and must never conflict with — the *inner* CM6 fold state the first
 * amendment (tested above) already covers.
 */
describe("note-embed OUTER collapse persistence (ADR-033's second amendment)", () => {
  function collapseButtonOf(card: Element): HTMLButtonElement {
    return card.querySelector('[aria-label="Collapse note"], [aria-label="Expand note"]') as HTMLButtonElement;
  }

  const singleEmbedDoc = '![[Other Note]]';
  const singleEmbedResolver = () =>
    resolverFor({
      'Other Note': {
        status: 'resolved',
        pageId: 'page-other',
        title: 'Other Note',
        markdown: '# Heading\ncontent',
        icon: 'note',
        emoji: null,
      },
    });

  it('outer embed collapsed, then close/reopen the host note — the embed reopens still collapsed', () => {
    const store = createInMemoryFoldStatePersistence();

    const before = mountView(singleEmbedDoc, singleEmbedResolver(), { getFoldStateStore: () => store });
    const cardBefore = before.dom.querySelector('.cm-note-embed')!;
    collapseButtonOf(cardBefore).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(cardBefore.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
    destroyView(before);

    const after = mountView(singleEmbedDoc, singleEmbedResolver(), { getFoldStateStore: () => store });
    const cardAfter = after.dom.querySelector('.cm-note-embed')!;
    expect(cardAfter.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
    expect(collapseButtonOf(cardAfter).getAttribute('aria-label')).toBe('Expand note');
    expect(cardAfter.querySelector('.cm-note-embed__content > .cm-editor')).toBeNull();

    collapseButtonOf(cardAfter).click();
    const nested = cardAfter.querySelector('.cm-note-embed__content > .cm-editor');
    expect(nested).not.toBeNull();
    expect(nested?.textContent).toContain('content');
    collapseButtonOf(cardAfter).click();
    expect(cardAfter.querySelector('.cm-note-embed__content > .cm-editor')).toBe(nested);
    collapseButtonOf(cardAfter).click();
    expect(cardAfter.querySelector('.cm-note-embed__content > .cm-editor')).toBe(nested);
    destroyView(after);
  });

  it('outer embed left expanded (never toggled), then close/reopen — remains expanded, the ordinary default', () => {
    const store = createInMemoryFoldStatePersistence();

    const before = mountView(singleEmbedDoc, singleEmbedResolver(), { getFoldStateStore: () => store });
    destroyView(before);

    const after = mountView(singleEmbedDoc, singleEmbedResolver(), { getFoldStateStore: () => store });
    const cardAfter = after.dom.querySelector('.cm-note-embed')!;
    expect(cardAfter.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(collapseButtonOf(cardAfter).getAttribute('aria-label')).toBe('Collapse note');
  });

  it('two different host notes embedding the same note do not share outer-collapse state — collapsing it in one host leaves the other host\'s own occurrence expanded', () => {
    const store = createInMemoryFoldStatePersistence();

    const hostA = mountView(singleEmbedDoc, singleEmbedResolver(), {
      getFoldStateStore: () => store,
      hostPageId: 'host-a',
    });
    collapseButtonOf(hostA.dom.querySelector('.cm-note-embed')!).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    destroyView(hostA);

    // A different host note, embedding the exact same page, never toggled
    // in this session at all.
    const hostB = mountView(singleEmbedDoc, singleEmbedResolver(), {
      getFoldStateStore: () => store,
      hostPageId: 'host-b',
    });
    const cardB = hostB.dom.querySelector('.cm-note-embed')!;
    expect(cardB.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(collapseButtonOf(cardB).getAttribute('aria-label')).toBe('Collapse note');
    destroyView(hostB);

    // Reopening host A still shows its own collapsed state, independent of
    // host B ever having been opened in between.
    const hostAReopened = mountView(singleEmbedDoc, singleEmbedResolver(), {
      getFoldStateStore: () => store,
      hostPageId: 'host-a',
    });
    const cardAReopened = hostAReopened.dom.querySelector('.cm-note-embed')!;
    expect(cardAReopened.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
  });

});

describe('embedFolderPath', () => {
  it.each([
    ['Projects/Weekly/Note', 'Projects/Weekly'],
    ['Folder/Note', 'Folder'],
    ['Note', ''],
    ['Folder/Note#Heading', 'Folder'],
    ['Note#Heading', ''],
    ['Note#Head/ing', ''],
    ['A/B/Note#One/Two', 'A/B'],
    ['  Folder / Note ', 'Folder'],
    ['/Note', ''],
    ['', ''],
  ])('%j -> %j', (target, expected) => {
    expect(embedFolderPath(target)).toBe(expected);
  });
});

describe('note embed lifecycle: each nested view belongs to the DOM it was rendered into', () => {
  beforeEach(() => {
    class NoopResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const OTHER: Record<string, PageEmbedResolution> = {
    'Other Note': {
      status: 'resolved',
      pageId: 'page-other',
      title: 'Other Note',
      markdown: '# Heading\n\nBody text.',
      icon: 'note',
      emoji: null,
    },
  };

  const ui = { revealed: false, collapsed: false, broken: false } as unknown as ConstructorParameters<typeof NoteEmbedWidget>[3];

  function widgetWith(store: FoldStatePersistence) {
    return new NoteEmbedWidget(
      OTHER['Other Note'] as Extract<PageEmbedResolution, { status: 'resolved' }>,
      'Other Note',
      [markdownLanguageExtension()],
      ui,
      0,
      15,
      () => undefined,
      () => undefined,
      () => store,
      'host'
    );
  }

  const nestedOf = (dom: HTMLElement) =>
    EditorView.findFromDOM(dom.querySelector<HTMLElement>('.cm-note-embed__content > .cm-editor')!)!;

  it('derives the outer preview fade from live overflow and disposes its own observer', () => {
    const observers: PreviewResizeObserver[] = [];
    class PreviewResizeObserver {
      readonly targets: Element[] = [];
      readonly disconnect = vi.fn();
      constructor(readonly callback: ResizeObserverCallback) { observers.push(this); }
      observe(target: Element) { this.targets.push(target); }
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', PreviewResizeObserver);
    const widget = widgetWith(createInMemoryFoldStatePersistence());
    const dom = renderWidget(widget, hostView());
    const content = dom.querySelector<HTMLElement>('.cm-note-embed__content')!;
    const nested = nestedOf(dom);
    const observer = observers.find(item => item.targets.includes(content))!;
    expect(observer.targets).toEqual([content, nested.dom]);
    let visibleHeight = 200;
    let renderedHeight = 200;
    Object.defineProperties(content, {
      clientHeight: { get: () => visibleHeight },
      scrollHeight: { get: () => renderedHeight },
    });
    const refresh = () => observer.callback([], observer as unknown as ResizeObserver);
    refresh();
    expect(content.hasAttribute('data-preview-clipped')).toBe(false);
    visibleHeight = 320;
    renderedHeight = 320;
    refresh();
    expect(content.hasAttribute('data-preview-clipped')).toBe(false);
    renderedHeight = 780;
    refresh();
    expect(content.hasAttribute('data-preview-clipped')).toBe(true);
    expect(nested.state.doc.toString()).toBe('# Heading\n\nBody text.');
    content.hidden = true;
    refresh();
    expect(content.hasAttribute('data-preview-clipped')).toBe(false);
    content.hidden = false;
    refresh();
    expect(content.hasAttribute('data-preview-clipped')).toBe(true);
    renderedHeight = 240;
    visibleHeight = 240;
    refresh();
    expect(content.hasAttribute('data-preview-clipped')).toBe(false);
    widget.destroy(dom);
    widget.destroy(dom);
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  it('keeps preview clipping at the outer content boundary without a scroll container', () => {
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8');
    expect(css).toMatch(/\.cm-note-embed:not\(\.cm-note-embed--nested\) > \.cm-note-embed__content\s*\{[^}]*max-height:\s*var\(--note-embed-preview-max-height\)[^}]*overflow-y:\s*clip/);
    expect(css).toMatch(/\.cm-note-embed__content\[data-preview-clipped\]\s*\{[^}]*mask-image:\s*linear-gradient/);
  });

  it('does not construct extensions for an initially collapsed DOM that is destroyed before expansion', () => {
    const extensions = vi.fn(() => [markdownLanguageExtension()]);
    const widget = new NoteEmbedWidget(
      OTHER['Other Note'] as Extract<PageEmbedResolution, { status: 'resolved' }>,
      'Other Note',
      extensions,
      { ...ui, collapsed: true },
      0,
      15,
      () => undefined,
      () => undefined,
      () => createInMemoryFoldStatePersistence(),
      'host'
    );
    const outer = hostView();
    const dom = renderWidget(widget, outer);
    expect(dom.querySelector('.cm-note-embed__content > .cm-editor')).toBeNull();
    expect(extensions).not.toHaveBeenCalled();
    widget.destroy(dom);
    widget.destroy(dom);
    expect(extensions).not.toHaveBeenCalled();
  });

  it('rendering the same widget instance twice, then dropping the first DOM, keeps the visible editor alive', () => {
    const widget = widgetWith(createInMemoryFoldStatePersistence());
    const outer = hostView();
    const first = renderWidget(widget, outer);
    const second = renderWidget(widget, outer);

    widget.destroy(first);

    expect(first.querySelector('.cm-editor')).toBeNull();
    expect(second.querySelector('.cm-note-embed__content > .cm-editor')).not.toBeNull();
    expect(second.textContent).toContain('Body text.');
  });

  it('an equal widget instance that never rendered a DOM still cleans up the editor in the DOM it is handed', () => {
    const store = createInMemoryFoldStatePersistence();
    const dom = renderWidget(widgetWith(store), hostView());

    widgetWith(store).destroy(dom);

    expect(dom.querySelector('.cm-editor')).toBeNull();
  });

  it('destroying a DOM leaves no editor behind and a second destroy of it is a no-op', () => {
    const widget = widgetWith(createInMemoryFoldStatePersistence());
    const dom = renderWidget(widget, hostView());
    const nested = nestedOf(dom);
    const destroy = vi.spyOn(nested, 'destroy');

    widget.destroy(dom);
    widget.destroy(dom);

    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("destroys the editor in the DOM being removed and records no fold state for the embedded note", () => {
    const store = createInMemoryFoldStatePersistence();
    const widget = widgetWith(store);
    const outer = hostView();
    const first = renderWidget(widget, outer);
    const second = renderWidget(widget, outer);
    const secondView = nestedOf(second);
    forceParsing(secondView);
    const heading = secondView.state.doc.line(1);
    secondView.dispatch({ effects: foldEffect.of(foldable(secondView.state, heading.from, heading.to)!) });

    widget.destroy(first);
    widget.destroy(second);

    expect(store.get('page-other')).toBeUndefined();
  });
});

describe('note embed in a host editor: reveal updates and navigation highlighting', () => {
  beforeEach(() => {
    class NoopResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const resolver = resolverFor({
    'Other Note': {
      status: 'resolved',
      pageId: 'page-other',
      title: 'Other Note',
      markdown: '# Heading\n\nBody text.',
      icon: 'note',
      emoji: null,
    },
  });
  const DOC = 'Before\n\n![[Other Note]]\n\nAfter';
  const embedLine = DOC.indexOf('![[');

  const nestedEditors = (view: EditorView) => view.dom.querySelectorAll('.cm-note-embed__content .cm-editor');

  it('keeps the embedded content through every reveal update on the embed line, repeated', () => {
    const view = mountView(DOC, resolver, { extensions: [editorRevealHighlight()] });

    for (let i = 0; i < 3; i++) {
      view.dispatch({ effects: setRevealHighlight.of([{ from: embedLine, to: embedLine + 15 }]) });

      expect(nestedEditors(view)).toHaveLength(1);
      expect(view.dom.querySelector('.cm-note-embed__content')?.textContent).toContain('Body text.');
    }
  });

  it('leaves an expanded embed expanded through reveal updates', () => {
    const view = mountView(DOC, resolver, { extensions: [editorRevealHighlight()] });

    view.dispatch({ effects: setRevealHighlight.of([{ from: embedLine, to: embedLine + 15 }]) });
    const card = view.dom.querySelector('.cm-note-embed')!;

    expect(card.classList.contains('cm-note-embed--collapsed')).toBe(false);
    expect(card.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(card.querySelector('.cm-fold-toggle')?.getAttribute('aria-label')).toBe('Collapse note');
  });

  it("respects the user's own collapse through reveal updates", () => {
    const view = mountView(DOC, resolver, { extensions: [editorRevealHighlight()] });
    view.dom.querySelector<HTMLButtonElement>('[aria-label="Collapse note"]')!.click();

    view.dispatch({ effects: setRevealHighlight.of([{ from: embedLine, to: embedLine + 15 }]) });
    const card = view.dom.querySelector('.cm-note-embed')!;

    expect(card.classList.contains('cm-note-embed--collapsed')).toBe(true);
    expect(card.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
  });

  it("reveals the host's embed line only: the embed wrapper is the revealed line's child and the nested editor gets no reveal class", () => {
    const view = mountView(DOC, resolver, { extensions: [editorRevealHighlight()] });

    view.dispatch({ effects: setRevealHighlight.of([{ from: embedLine, to: embedLine + 15 }]) });

    const revealed = view.dom.querySelectorAll('.cm-reveal-line--visible');
    expect(revealed).toHaveLength(1);
    expect(revealed[0]!.querySelector(':scope > .cm-note-embed')).not.toBeNull();
    expect(view.dom.querySelector('.cm-note-embed__content .cm-reveal-line')).toBeNull();
  });
});

describe('embed highlight CSS: only the outer wrapper is ever highlighted', () => {
  const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('paints nothing on the embedded content on hover', () => {
    expect(css).not.toMatch(/:hover\s*>\s*\.cm-note-embed__content/);
    expect(css).not.toMatch(/\.cm-note-embed__content\s*\{[^}]*--surface-selected-accent/);
    expect(css).not.toMatch(/\.cm-note-embed__content[^{]*:hover[^{]*\{[^}]*background/);
  });

  it('moves the reveal flash from the revealed line onto the embed wrapper, with the reveal colour token', () => {
    const lineRule = css.match(/\.cm-reveal-line--visible:has\(>\s*\.cm-note-embed\)\s*\{([^}]*)\}/)?.[1] ?? '';
    const wrapperRule = css.match(/\.cm-reveal-line--visible\s*>\s*\.cm-note-embed::before\s*\{([^}]*)\}/)?.[1] ?? '';

    expect(lineRule).toMatch(/background-color\s*:\s*transparent/);
    expect(wrapperRule).toMatch(/background-color\s*:\s*var\(--surface-selected-accent\)/);
  });
});

describe('note embed presentation: nested is decided by ancestry, never by whether the page is editable', () => {
  const resolve = resolverFor({
    Outer: { status: 'resolved', pageId: 'page-outer', title: 'Outer', markdown: '![[Inner]]', icon: 'note', emoji: null },
    Inner: { status: 'resolved', pageId: 'page-inner', title: 'Inner', markdown: 'Inner body.', icon: 'note', emoji: null },
  });
  const readOnlyHost = { extensions: [EditorView.editable.of(false)] };

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a top-level embed in an editable page is a card, not nested', () => {
    const card = mountView('![[Outer]]', resolve).dom.querySelector('.cm-note-embed')!;

    expect(card.classList.contains('cm-note-embed--nested')).toBe(false);
  });

  it('a top-level embed in a read-only page gets the same card styling classes (not nested)', () => {
    const card = mountView('![[Outer]]', resolve, readOnlyHost).dom.querySelector('.cm-note-embed')!;

    expect(card.classList.contains('cm-note-embed--nested')).toBe(false);
  });

  it('a read-only top-level embed stays expanded with no collapse caret', () => {
    const card = mountView('![[Outer]]', resolve, readOnlyHost).dom.querySelector<HTMLElement>('.cm-note-embed')!;

    expect(card.querySelector('.cm-note-embed__header > .cm-fold-toggle')).toBeNull();
    expect(card.classList.contains('cm-note-embed--collapsed')).toBe(false);
    expect(card.querySelector<HTMLElement>(':scope > .cm-note-embed__content')!.hidden).toBe(false);
  });

  it('a read-only top-level embed has no direct edit button and no locked menu grant', () => {
    const card = mountView('![[Outer]]', resolve, readOnlyHost).dom.querySelector('.cm-note-embed')!;

    expect(card.querySelector('[aria-label="Edit source"]')).toBeNull();
    expect(card.querySelector<HTMLElement>('[aria-label="More actions"]')?.dataset.lockedMediaMenu).toBe('false');
    expect(card.querySelector('[aria-label="Expand"]')).toBeNull();
  });

  it.each([
    ['editable', {}],
    ['read-only', readOnlyHost],
  ])('an embed inside another embed is nested, in an %s page', (_name, options) => {
    const outer = mountView('![[Outer]]', resolve, options).dom.querySelector('.cm-note-embed')!;
    const inner = outer.querySelector('.cm-note-embed')!;

    expect(outer.classList.contains('cm-note-embed--nested')).toBe(false);
    expect(inner.classList.contains('cm-note-embed--nested')).toBe(true);
    expect(inner.querySelector('.cm-note-embed__header > .cm-fold-toggle')).toBeNull();
  });

  it('the flat presentation rules target the nested class, never the editability attribute', () => {
    const css = readFileSync(join(__dirname, 'NoteEmbedWidget.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

    expect(css).not.toContain('contenteditable');
    expect(css).toMatch(/\.cm-note-embed\.cm-note-embed--nested\s*\{[^}]*box-shadow\s*:\s*none/);
    expect(css).toMatch(/\.cm-note-embed--nested\s*>\s*\.cm-note-embed__header\s*\{[^}]*padding\s*:\s*0/);
    expect(css).toMatch(/\.cm-note-embed--nested\.cm-note-embed--collapsed\s*\{[^}]*box-shadow\s*:\s*none/);
  });
});


describe('external note embed presentation refresh', () => {
  it('updates a nested target without recreating its unchanged parent or editing the root', () => {
    let childTitle = 'Old child';
    let childBody = 'old content';
    const resolve: ResolvePageEmbed = path => path === 'Parent'
      ? { status: 'resolved', pageId: 'parent', title: 'Parent', markdown: '![[Child]]', icon: 'note', emoji: null }
      : path === 'Child'
        ? { status: 'resolved', pageId: 'child', title: childTitle, markdown: childBody, icon: 'note', emoji: null }
        : { status: 'unresolved', displayLabel: path };
    const view = mountView('before\n\n![[Parent]]', resolve);
    const parent = view.dom.querySelector('.cm-note-embed')!;
    expect(parent.textContent).toContain('Old child');
    expect(parent.textContent).toContain('old content');
    const selection = view.state.selection;
    childTitle = 'New child';
    childBody = 'new content';
    refreshEditorPresentation(view);
    expect(view.dom.querySelector('.cm-note-embed')).toBe(parent);
    expect(parent.textContent).toContain('New child');
    expect(parent.textContent).toContain('new content');
    expect(view.state.doc.toString()).toBe('before\n\n![[Parent]]');
    expect(view.state.selection.eq(selection)).toBe(true);
  });
});


describe('note embed rejection reasons and host identity', () => {
  it.each([['Alias', 'Alias'], ['Folder/Note#Heading', 'Folder › Note › Heading']])('rejects self by identity without explicit ancestry: %s', (target, label) => {
    const doc = '![[' + target + ']]';
    const view = mountView(doc, resolverFor({
      [target]: { status: 'resolved', pageId: 'host', title: 'Note', markdown: 'Body.', icon: 'note', emoji: null },
    }), { hostPageId: 'host' });
    const card = view.dom.querySelector('.cm-invalid-embed');
    expect(card?.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Circular embed');
    expect(card?.querySelector('.cm-invalid-embed__title')?.textContent).toBe(label);
    expect(card?.querySelector('.cm-invalid-embed__icon path')?.getAttribute('stroke')).toBe('currentColor');
    expect(card?.querySelector('.cm-editor')).toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('preserves valid parent embeds and stops only the return to the host', () => {
    const doc = '![[B]]';
    const view = mountView(doc, resolverFor({
      A: { status: 'resolved', pageId: 'a', title: 'A', markdown: doc, icon: 'note', emoji: null },
      B: { status: 'resolved', pageId: 'b', title: 'B', markdown: '![[A]]', icon: 'note', emoji: null },
    }), { hostPageId: 'a' });
    expect(view.dom.querySelectorAll('.cm-note-embed')).toHaveLength(1);
    expect(view.dom.querySelector('.cm-note-embed .cm-invalid-embed__title')?.textContent).toBe('A');
    expect(view.dom.querySelector('.cm-note-embed .cm-invalid-embed__source')?.textContent).toBe('Circular embed');
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('distinguishes depth exhaustion from a missing note or cycle', () => {
    const view = mountView('![[B]]', resolverFor({
      B: { status: 'resolved', pageId: 'b', title: 'B', markdown: '![[C]]', icon: 'note', emoji: null },
      C: { status: 'resolved', pageId: 'c', title: 'C', markdown: 'Body.', icon: 'note', emoji: null },
    }), { hostPageId: 'a', maxEmbedDepth: 1 });
    expect(view.dom.querySelectorAll('.cm-note-embed')).toHaveLength(1);
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('C');
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Embed depth limit reached');
  });

  it('does not treat independent sibling occurrences as recursion', () => {
    const doc = '![[B]]\n\n![[B]]';
    const view = mountView(doc, resolverFor({
      B: { status: 'resolved', pageId: 'b', title: 'B', markdown: 'Body.', icon: 'note', emoji: null },
    }), { hostPageId: 'a' });
    expect(view.dom.querySelectorAll('.cm-note-embed')).toHaveLength(2);
    expect(view.dom.querySelector('.cm-invalid-embed')).toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
  });
});

it('keeps the existing emoji when a note embed image identity loads or fails without changing Markdown', () => {
  const doc = '![[Other Note]]';
  const view = mountView(doc, resolverFor({
    'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: '🚀', iconUrl: 'asset://logo.png' },
  }));
  const frame = view.dom.querySelector('.cm-note-embed__icon-wrap .app-thumbnail')!;
  expect(frame.querySelector('.cm-note-embed__icon-wrap--emoji')?.textContent).toBe('🚀');
  expect(frame.querySelector('svg')).toBeNull();
  frame.querySelector('img')!.dispatchEvent(new Event('error'));
  expect(frame.querySelector('.cm-note-embed__icon-wrap--emoji')?.textContent).toBe('🚀');
  expect(frame.querySelector('img')).toBeNull();
  expect(view.state.doc.toString()).toBe(doc);
});


it('renders a creatable missing note in the shared single-row card, creates only on click, and hides the action in read-only views', () => {
  const create = vi.fn(async () => {});
  const resolve: ResolvePageEmbed = () => ({ status: 'unresolved', displayLabel: 'Plan', creatable: true, create });
  const view = mountView('![[New/Plan]]', resolve);
  const card = view.dom.querySelector('.cm-note-embed--missing')!;
  expect(card).not.toBeNull();
  expect(card.classList.contains('cm-invalid-embed')).toBe(true);
  expect(card.classList.contains('cm-media-block')).toBe(true);
  expect(card.classList.contains('cm-note-embed')).toBe(false);
  expect(card.hasAttribute('data-image-source-revealed')).toBe(false);
  expect(card.hasAttribute('data-source-revealed')).toBe(false);
  expect(card.children).toHaveLength(1);
  const row = card.querySelector('.cm-invalid-embed__row')!;
  expect(row.querySelector('.cm-invalid-embed__title')?.textContent).toBe('New › Plan');
  expect(row.querySelector('.cm-invalid-embed__title')?.getAttribute('title')).toBe('New › Plan');
  expect(row.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Note doesn’t exist yet');
  expect(row.textContent).not.toContain('New/Plan');
  expect(row.textContent).not.toContain('· New');
  expect(create).not.toHaveBeenCalled();
  const button = card.querySelector<HTMLButtonElement>('.cm-invalid-embed__row > .cm-embed-controls--always-visible > button[aria-label="Create note"]')!;
  expect(button.classList.contains('button--small')).toBe(true);
  expect(button.classList.contains('button--ghost')).toBe(true);
  expect(button.classList.contains('button--outline')).toBe(false);
  expect(button.querySelector('.button__content')?.textContent).toBe('Create');
  expect(card.querySelector('.cm-note-embed__header, .cm-note-embed__content, .cm-note-embed__missing-body')).toBeNull();
  const controls = card.querySelector<HTMLElement>('.cm-invalid-embed__row > .cm-invalid-embed__controls.cm-embed-controls--always-visible')!;
  expect(controls).not.toBeNull();
  expect(controls.classList.contains('cm-embed-controls')).toBe(true);
  expect(controls.classList.contains('button-group--raised')).toBe(true);
  expect(controls.firstElementChild).toBe(button);
  expect(controls.contentEditable).toBe('false');
  expect(card.querySelectorAll('button')).toHaveLength(1);
  row.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
  expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
  expect(create).not.toHaveBeenCalled();
  const currentButton = view.dom.querySelector<HTMLButtonElement>('.cm-note-embed--missing button[aria-label="Create note"]')!;
  currentButton.click();
  expect(create).toHaveBeenCalledTimes(1);
  expect(view.state.doc.toString()).toBe('![[New/Plan]]');
  const readonlyView = mountView('![[New/Plan]]', resolve, { extensions: [EditorState.readOnly.of(true), EditorView.editable.of(false)] });
  const readonlyCard = readonlyView.dom.querySelector('.cm-note-embed--missing.cm-invalid-embed')!;
  expect(readonlyCard).not.toBeNull();
  expect(readonlyCard.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Note doesn’t exist yet');
  expect(readonlyCard.querySelector('.cm-invalid-embed__title')?.getAttribute('title')).toBe('New › Plan');
  expect(readonlyCard.querySelector('.cm-embed-controls, button')).toBeNull();
});


it('keeps a nested missing note in the shared unavailable layout without an independent action or editor', () => {
  const create = vi.fn(async () => {});
  const doc = '![[Outer]]';
  const view = mountView(doc, resolverFor({
    Outer: { status: 'resolved', pageId: 'outer', title: 'Outer', markdown: '![[Missing]]', icon: 'note', emoji: null },
    Missing: { status: 'unresolved', displayLabel: 'Missing', creatable: true, create },
  }));
  const card = view.dom.querySelector('.cm-note-embed__content .cm-note-embed--missing.cm-invalid-embed')!;
  expect(card).not.toBeNull();
  expect(card.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Note doesn’t exist yet');
  expect(card.querySelector('.cm-embed-controls, button, .cm-editor')).toBeNull();
  expect(view.state.doc.toString()).toBe(doc);
  expect(create).not.toHaveBeenCalled();
});

describe('collapsed note presentation admission', () => {
  it('defers repeated external refreshes until expansion, preserving the retained view and root document', () => {
    let title = 'Original child';
    let markdown = 'original content';
    const resolve: ResolvePageEmbed = path => path === 'Parent'
      ? { status: 'resolved', pageId: 'parent', title: 'Parent', markdown: '![[Child]]', icon: 'note', emoji: null }
      : path === 'Child'
        ? { status: 'resolved', pageId: 'child', title, markdown, icon: 'note', emoji: null }
        : { status: 'unresolved', displayLabel: path };
    const doc = 'before\n\n![[Parent]]';
    const view = mountView(doc, resolve);
    const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    const content = card.querySelector<HTMLElement>(':scope > .cm-note-embed__content')!;
    const nestedDom = content.querySelector<HTMLElement>(':scope > .cm-editor')!;
    const child = EditorView.findFromDOM(nestedDom)!;
    const dispatch = vi.spyOn(child, 'dispatch');
    card.querySelector<HTMLButtonElement>('[aria-label="Collapse note"]')!.click();
    expect(content.hidden).toBe(true);
    const afterCollapse = dispatch.mock.calls.length;
    const selection = view.state.selection;
    title = 'Intermediate child';
    markdown = 'intermediate content';
    refreshEditorPresentation(view);
    title = 'Latest child';
    markdown = 'latest content';
    refreshEditorPresentation(view);
    expect(dispatch).toHaveBeenCalledTimes(afterCollapse);
    expect(content.textContent).toContain('Original child');
    expect(view.state.selection.eq(selection)).toBe(true);
    card.querySelector<HTMLButtonElement>('[aria-label="Expand note"]')!.click();
    expect(content.hidden).toBe(false);
    expect(view.dom.querySelector('.cm-note-embed')).toBe(card);
    expect(content.querySelector(':scope > .cm-editor')).toBe(nestedDom);
    expect(dispatch).toHaveBeenCalledTimes(afterCollapse + 1);
    expect(content.textContent).toContain('Latest child');
    expect(content.textContent).toContain('latest content');
    expect(content.textContent).not.toContain('intermediate content');
    expect(view.state.doc.toString()).toBe(doc);
    dispatch.mockRestore();
  });

  it('does not mount an initially collapsed note just to refresh it', () => {
    const store = createInMemoryFoldStatePersistence();
    store.setEmbedCollapse('test-host-page', 'parent', true);
    const resolve = resolverFor({
      Parent: { status: 'resolved', pageId: 'parent', title: 'Parent', markdown: 'Body.', icon: 'note', emoji: null },
    });
    const view = mountView('![[Parent]]', resolve, { getFoldStateStore: () => store });
    const card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    expect(card.querySelector('.cm-editor')).toBeNull();
    refreshEditorPresentation(view);
    expect(view.dom.querySelector('.cm-note-embed')).toBe(card);
    expect(card.querySelector('.cm-editor')).toBeNull();
    card.querySelector<HTMLButtonElement>('[aria-label="Expand note"]')!.click();
    expect(card.querySelector('.cm-editor')).not.toBeNull();
    expect(card.textContent).toContain('Body.');
  });
});


describe('note embed host mode transitions', () => {
  it('forces expansion in read-only mode and restores the saved collapse on return to edit mode', () => {
    const mode = new Compartment();
    const store = createInMemoryFoldStatePersistence();
    const doc = '![[Parent]]';
    const view = mountView(doc, resolverFor({
      Parent: { status: 'resolved', pageId: 'parent', title: 'Parent', markdown: 'Body.', icon: 'note', emoji: null },
    }), { extensions: [mode.of([EditorState.readOnly.of(false), EditorView.editable.of(true)])],
      getFoldStateStore: () => store });
    let card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    const oldButton = card.querySelector<HTMLButtonElement>('[aria-label="Collapse note"]')!;
    oldButton.click();
    expect(card.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
    expect(store.getEmbedCollapse('test-host-page', 'parent')).toBe(true);
    view.dispatch({ effects: mode.reconfigure([EditorState.readOnly.of(true), EditorView.editable.of(false)]) });
    card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    expect(card.querySelector('.cm-fold-toggle')).toBeNull();
    expect(card.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(false);
    expect(card.textContent).toContain('Body.');
    oldButton.click();
    expect(store.getEmbedCollapse('test-host-page', 'parent')).toBe(true);
    view.dispatch({ effects: mode.reconfigure([EditorState.readOnly.of(false), EditorView.editable.of(true)]) });
    card = view.dom.querySelector<HTMLElement>('.cm-note-embed')!;
    expect(card.querySelector('[aria-label="Expand note"]')).not.toBeNull();
    expect(card.querySelector<HTMLElement>('.cm-note-embed__content')!.hidden).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(store.getEmbedCollapse('test-host-page', 'parent')).toBe(true);
  });
});
