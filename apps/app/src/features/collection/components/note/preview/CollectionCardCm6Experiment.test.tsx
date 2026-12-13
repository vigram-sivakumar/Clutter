// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { historyField } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { useEffect, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildEditorExtensions } from '@features/markdown/editor/codemirror/buildEditorExtensions';
import { createEditorView, syncMarkdownIntoView } from '@features/markdown/editor/codemirror/createEditorView';
import { refreshEditorPresentation } from '@features/markdown/editor/codemirror/highlight/refreshEditorPresentation';
import type { ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';
import type { ResolveWikiLink } from '@features/markdown/editor/codemirror/wikilink/wikiLinkResolution';
import { ScaledCanvas } from '../../scale/ScaledCanvas';
import { NOTE_CANVAS_WIDTH, NotePageCanvas } from './NotePageCanvas';

// Isolated experiment only: not imported by any production component.
// Keep NotePageCanvas's accepted zero-EditorView contract and tests unchanged.
// This short complete fixture does not establish bounded large-document work.
const destination = 'https://example.com/projects/design/specifications?revision=123456789';
const fixture = [
  '# Project checklist',
  '',
  '- [ ] Review the [**design specification**](' + destination + ')',
  '- [x] Initial review',
  '',
  '| Task | Reference | Status |',
  '| :--- | :--- | ---: |',
  '| **Design** | [Specification](' + destination + ') | Pending |',
  '| Development | `buildEditor` | Done |',
  '',
  '> Review outstanding items.',
].join('\n');

type Context = {
  resolveWikiLink?: ResolveWikiLink;
  resolvePageEmbed?: ResolvePageEmbed;
};

const emptyContext: Context = {};
const noop = () => undefined;

// Follow ReferencePreview's lifecycle and the existing editor factory, but
// retain actual embeds rather than its References-only embedAsWikiLink policy.
function ExperimentBody({ markdown, pageId, context = emptyContext, revision }: {
  markdown: string;
  pageId: string;
  context?: Context;
  revision?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const current = useRef({ markdown, context });
  current.current = { markdown, context };

  useEffect(() => {
    if (!host.current) return;
    host.current.setAttribute('inert', '');
    const editor = createEditorView({
      doc: current.current.markdown,
      parent: host.current,
      readOnly: true,
      enableHistory: false,
      enableFolding: false,
      extensions: [
        ...buildEditorExtensions({
          readOnly: true,
          hostPageId: pageId,
          resolveWikiLink: () => current.current.context.resolveWikiLink,
          resolvePageEmbed: () => current.current.context.resolvePageEmbed,
          resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
          resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
          resolveImageSrc: noop,
          resolveDate: noop,
          resolveTag: noop,
          onImageClick: noop,
          onOpenImageMenu: noop,
          onPdfEmbedClick: noop,
          onOpenPdfMenu: noop,
        }),
        EditorView.contentAttributes.of({ role: 'presentation' }),
      ],
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [pageId]);

  useEffect(() => {
    if (view.current) syncMarkdownIntoView(view.current, markdown);
  }, [markdown]);
  useEffect(() => {
    if (view.current) refreshEditorPresentation(view.current);
  }, [revision]);

  return <div ref={host} className="markdown__editor" style={{ width: '100%', maxWidth: 'none' }} />;
}

function ExperimentCard(props: Parameters<typeof ExperimentBody>[0]) {
  return (
    <ScaledCanvas designWidth={NOTE_CANVAS_WIDTH}>
      <ExperimentBody {...props} />
    </ScaledCanvas>
  );
}

function rootView(container: ParentNode): EditorView {
  const content = container.querySelector<HTMLElement>('.cm-content');
  if (!content) throw new Error('Experiment did not mount a CM6 content element');
  const view = EditorView.findFromDOM(content);
  if (!view) throw new Error('Experiment did not mount an EditorView');
  return view;
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('collection card CM6 experiment — isolated feasibility probe', () => {
  it('compares the two actual pipelines for the same complete Markdown fixture', () => {
    const staticCard = render(<NotePageCanvas markdown={fixture} />);
    const cm6Card = render(<ExperimentCard pageId="experiment" markdown={fixture} />);
    const view = rootView(cm6Card.container);

    expect(staticCard.container.querySelector('.markdown-blocks__table')).not.toBeNull();
    expect(staticCard.container.querySelector('.cm-editor')).toBeNull();
    expect(cm6Card.container.querySelector('.cm-table-widget table')).not.toBeNull();
    expect(view.dom.querySelectorAll('.cm-table-widget tr')).toHaveLength(3);
    expect(view.dom.querySelector('.cm-table-widget [data-cell="1,1"]')?.textContent).toBe('Specification');
    expect(view.dom.querySelector('.cm-table-widget .cm-editor')).toBeNull();
    expect(view.dom.querySelector('.cm-table-selection-overlay')).toBeNull();
    expect(view.dom.querySelector('.tok-strong')?.textContent).toBe('design specification');
    expect(view.dom.textContent).not.toContain(destination);
    expect(view.state.doc.toString()).toBe(fixture);
    expect(cm6Card.container.querySelector('.scaled-canvas')).toHaveAttribute('aria-hidden', 'true');
    expect(cm6Card.container.querySelector('.markdown__editor')).toHaveAttribute('inert');
  });

  it('blocks edits, has no history, updates the existing view and destroys it on unmount', () => {
    const { container, rerender, unmount } = render(<ExperimentCard pageId="experiment" markdown="Original" />);
    const view = rootView(container);
    expect(view.state.readOnly).toBe(true);
    expect(view.contentDOM).toHaveAttribute('contenteditable', 'false');
    expect(view.state.field(historyField, false)).toBeUndefined();
    view.dispatch({ changes: { from: 0, insert: 'Forbidden ' } });
    expect(view.state.doc.toString()).toBe('Original');

    rerender(<ExperimentCard pageId="experiment" markdown="Updated **live**" />);
    expect(rootView(container)).toBe(view);
    expect(view.state.doc.toString()).toBe('Updated **live**');
    expect(view.dom.querySelector('.tok-strong')?.textContent).toBe('live');
    const destroy = vi.spyOn(view, 'destroy');
    unmount();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.cm-editor')).toBeNull();
  });

  it('refreshes resolver output independently of document changes', () => {
    let label = 'Old label';
    const resolveWikiLink: ResolveWikiLink = () => ({
      status: 'resolved', pageId: 'target', displayLabel: label,
      activate: () => {}, icon: 'note', emoji: null,
    });
    const markdown = 'See [[Target]]';
    const context = { resolveWikiLink };
    const { container, rerender } = render(<ExperimentCard pageId="experiment" markdown={markdown} context={context} revision={1} />);
    const view = rootView(container);
    expect(view.dom.querySelector('.tok-wikilink__title')?.textContent).toBe('Old label');
    label = 'New label';
    rerender(<ExperimentCard pageId="experiment" markdown={markdown} context={context} revision={2} />);
    expect(rootView(container)).toBe(view);
    expect(view.dom.querySelector('.tok-wikilink__title')?.textContent).toBe('New label');
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it('uses the actual note identity for the existing direct circular embed guard', () => {
    const markdown = '![[Self]]';
    const resolvePageEmbed: ResolvePageEmbed = () => ({
      status: 'resolved', pageId: 'self', title: 'Self', markdown, icon: 'note', emoji: null,
    });
    const { container } = render(<ExperimentCard pageId="self" markdown={markdown} context={{ resolvePageEmbed }} />);
    const view = rootView(container);
    expect(view.dom.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Self');
    expect(view.dom.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Circular embed');
    expect(view.dom.querySelector('.cm-note-embed')).toBeNull();
    expect(container.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it('does not construct the view before the existing canvas enters its preload margin', () => {
    const observers: IntersectionObserverCallback[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { observers.push(callback); }
      observe() {}
      disconnect() {}
    });
    const { container } = render(<ExperimentCard pageId="experiment" markdown="Lazy" />);
    expect(container.querySelector('.cm-editor')).toBeNull();
    act(() => observers[0]!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(rootView(container).state.doc.toString()).toBe('Lazy');
  });
});
