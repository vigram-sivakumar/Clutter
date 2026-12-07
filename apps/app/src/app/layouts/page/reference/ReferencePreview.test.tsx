// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { historyField } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  createReferencePreviewExtensions,
  createReferenceCellPreviewExtensions,
  ReferencePreview,
} from './ReferencePreview';

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverMock));
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const extensions = createReferencePreviewExtensions(() => ({}));
const viewOf = (root: ParentNode = document, index = 0): EditorView =>
  EditorView.findFromDOM(
    root.querySelectorAll<HTMLElement>('.cm-content')[index]!
  )!;

describe('ReferencePreview', () => {
  it("mounts inside .markdown__editor so the editor's own CSS applies", () => {
    render(
      <ReferencePreview markdown="Hello **world**" extensions={extensions} />
    );

    expect(
      document.querySelector('.reference-preview.markdown__editor .cm-editor')
    ).not.toBeNull();
  });

  it('is the entry body element itself, not a wrapper inside one', () => {
    render(<ReferencePreview markdown="Hello" extensions={extensions} />);

    expect(document.querySelector('.reference-preview')).toHaveClass(
      'reference-entry__body'
    );
  });

  it('refreshes a linked label without replacing a read-only preview or changing its source', () => {
    let label = 'Old label';
    const resolveWikiLink = () => ({ status: 'resolved' as const, pageId: 'target', displayLabel: label, activate: () => {}, icon: 'note' as const, emoji: null });
    const extensions = createReferencePreviewExtensions(() => ({ resolveWikiLink }));
    const markdown = 'see [[Target]] here';
    const { container, rerender } = render(<ReferencePreview markdown={markdown} extensions={extensions} presentationRevision={1} />);
    const view = viewOf(container);
    expect(container).toHaveTextContent('Old label');
    label = 'New label';
    rerender(<ReferencePreview markdown={markdown} extensions={extensions} presentationRevision={2} />);
    expect(container).toHaveTextContent('New label');
    expect(viewOf(container)).toBe(view);
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it("renders through the editor pipeline: inline styles come out as the editor's own tok-* classes", () => {
    render(
      <ReferencePreview
        markdown="Some **bold** and *italic* and ==marked== text"
        extensions={extensions}
      />
    );

    const content = document.querySelector('.cm-content')!;

    expect(content.querySelector('.tok-strong')?.textContent).toBe('bold');
    expect(content.querySelector('.tok-emphasis')?.textContent).toBe('italic');
    expect(content.querySelector('.tok-highlight')?.textContent).toBe('marked');
  });

  it('is permanently read-only: not editable, and a document change is dropped', () => {
    render(<ReferencePreview markdown="Original" extensions={extensions} />);

    const content = document.querySelector('.cm-content')!;
    const view = viewOf();

    expect(content).toHaveAttribute('contenteditable', 'false');
    expect(content).toHaveAttribute('aria-readonly', 'true');
    expect(view.state.readOnly).toBe(true);

    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: 'Changed' },
    });

    expect(view.state.doc.toString()).toBe('Original');
  });

  it('has no history and no folding, so nothing is kept per view and no fold toggle is drawn', () => {
    render(
      <ReferencePreview
        markdown={'# Heading\n\ntext'}
        extensions={extensions}
      />
    );

    expect(
      document.querySelector('.cm-fold-toggle, [class*="fold-toggle"]')
    ).toBeNull();
    expect(viewOf().state.field(historyField, false)).toBeUndefined();
  });

  it('adds no tab stop and no text-box semantics: its text belongs to the entry around it', () => {
    render(<ReferencePreview markdown="One\n\nTwo" extensions={extensions} />);

    const root = document.querySelector('.reference-preview')!;
    const tabbable = [
      ...root.querySelectorAll<HTMLElement>('[tabindex]'),
    ].filter((element) => element.tabIndex >= 0);

    expect(tabbable).toEqual([]);
    expect(root.querySelector('.cm-content')).toHaveAttribute(
      'role',
      'presentation'
    );
    expect(root.querySelector('[role="textbox"]')).toBeNull();
  });

  it("takes the editor's own buttons (a code block's Copy) out of the tab order, now and as the view updates", async () => {
    const { rerender } = render(
      <ReferencePreview
        markdown={'```ts\nconst a = 1;\n```'}
        extensions={extensions}
      />
    );
    const root = document.querySelector('.reference-preview')!;
    const tabbable = () =>
      [...root.querySelectorAll<HTMLElement>('button, [tabindex]')].filter(
        (el) => el.tabIndex >= 0
      );

    expect(root.querySelector('button')).not.toBeNull();
    expect(tabbable()).toEqual([]);

    rerender(
      <ReferencePreview
        markdown={'```js\nlet b = 2;\n```\n\n```ts\nconst c = 3;\n```'}
        extensions={extensions}
      />
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(root.querySelectorAll('button').length).toBeGreaterThan(1);
    expect(tabbable()).toEqual([]);
  });

  it('projects note, image and PDF embeds as WikiLinks without rendering embedded content or changing source', () => {
    const activate = vi.fn();
    const resolveWikiLink = vi.fn((path: string, alias: string | null) => ({
      status: 'resolved' as const, pageId: path, displayLabel: alias ?? path, activate,
      icon: 'note' as const, emoji: null,
    }));
    const shared = createReferencePreviewExtensions(() => ({ resolveWikiLink }));
    const markdown = 'Start ![[A|My alias]] ![[photo.png|300,fit]] ![[paper.pdf]]';
    const { container } = render(<ReferencePreview markdown={markdown} extensions={shared} />);
    expect(container.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect([...container.querySelectorAll('.tok-wikilink__title')].map(el => el.textContent)).toEqual(['My alias', 'photo.png', 'paper.pdf']);
    expect(resolveWikiLink).toHaveBeenCalledWith('A', 'My alias');
    expect(resolveWikiLink).toHaveBeenCalledWith('photo.png', null);
    expect(container.querySelector('.cm-note-embed')).toBeNull();
    expect(viewOf(container).state.doc.toString()).toBe(markdown);
    expect(activate).not.toHaveBeenCalled();
  });

  it('keeps unresolved and ambiguous embeds literal as WikiLinks and does not reinterpret code', () => {
    const resolveWikiLink = (path: string) => ({
      status: path === 'Ambiguous' ? 'ambiguous' as const : 'unresolved' as const,
      displayLabel: path, activate: () => {},
    });
    const shared = createReferencePreviewExtensions(() => ({ resolveWikiLink }));
    const markdown = 'see ![[Missing]] ![[Ambiguous]] `![[Literal]]`';
    const { container } = render(<ReferencePreview markdown={markdown} extensions={shared} />);
    expect(container.querySelector('[data-wikilink-status="unresolved"] .tok-wikilink__title')).toHaveTextContent('[[Missing]]');
    expect(container.querySelector('[data-wikilink-status="ambiguous"] .tok-wikilink__title')).toHaveTextContent('[[Ambiguous]]');
    expect(container.querySelectorAll('.tok-wikilink')).toHaveLength(2);
    expect(viewOf(container).state.doc.toString()).toBe(markdown);
  });

  it('keeps projected embeds inline without media separators, while ordinary images retain their spacing', () => {
    const markdown = 'before ![[A]] after ![[B]] end';
    const { container, rerender } = render(<ReferencePreview markdown={markdown} extensions={extensions} />);
    expect(container.querySelectorAll('.tok-wikilink')).toHaveLength(2);
    expect(container.querySelectorAll('.cm-block-separator')).toHaveLength(0);
    expect(viewOf(container).state.doc.toString()).toBe(markdown);
    rerender(<ReferencePreview markdown="before ![alt](https://example.com/a.png) after" extensions={extensions} />);
    expect(container.querySelectorAll('.cm-block-separator')).toHaveLength(2);
  });

  it('composes struck embed WikiLinks with a single strike owner', () => {
    const markdown = '~~before **![[A]]** after~~';
    const { container } = render(<ReferencePreview markdown={markdown} extensions={extensions} />);
    expect(container.querySelector('.tok-wikilink')).toHaveClass('tok-strike');
    expect(container.querySelector('.tok-strike .tok-strike')).toBeNull();
    expect(viewOf(container).state.doc.toString()).toBe(markdown);
  });

  it('projects embeds through the existing read-only table cell renderer', () => {
    const markdown = '| Ref | Other |\n| --- | --- |\n| ![[A]] | ~~![[B]]~~ |';
    const { container } = render(<ReferencePreview markdown={markdown} extensions={extensions} />);
    expect(container.querySelectorAll('.tok-wikilink')).toHaveLength(2);
    expect(container.querySelector('.tok-wikilink.tok-strike')).not.toBeNull();
    expect(container.querySelector('.tok-strike .tok-strike')).toBeNull();
    expect(viewOf(container).state.doc.toString()).toBe(markdown);
  });

  it("applies the editor's completed-task styling to a completed task, and recreates the view when that changes", () => {
    const { rerender } = render(
      <ReferencePreview
        markdown="finished"
        extensions={extensions}
        isCompleted
      />
    );

    expect(document.querySelector('.cm-content')).toHaveClass(
      'cm-task-completed'
    );

    const before = viewOf();
    rerender(
      <ReferencePreview
        markdown="finished"
        extensions={extensions}
        isCompleted={false}
      />
    );

    expect(document.querySelector('.cm-content')).not.toHaveClass(
      'cm-task-completed'
    );
    expect(viewOf()).not.toBe(before);
  });

  it('applies a changed document to the live view instead of rebuilding it', () => {
    const { rerender } = render(
      <ReferencePreview markdown="First text" extensions={extensions} />
    );
    const view = viewOf();

    rerender(
      <ReferencePreview
        markdown="Second text, **updated**"
        extensions={extensions}
      />
    );

    expect(viewOf()).toBe(view);
    expect(view.state.doc.toString()).toBe('Second text, **updated**');
    expect(document.querySelector('.tok-strong')?.textContent).toBe('updated');
  });

  it('does nothing when unrelated props re-render it', () => {
    const create = vi.spyOn(EditorView.prototype, 'destroy');
    const { rerender } = render(
      <ReferencePreview markdown="Stable" extensions={extensions} />
    );
    const view = viewOf();

    rerender(<ReferencePreview markdown="Stable" extensions={extensions} />);
    rerender(<ReferencePreview markdown="Stable" extensions={extensions} />);

    expect(viewOf()).toBe(view);
    expect(create).not.toHaveBeenCalled();
  });

  it('destroys its view on unmount', () => {
    const destroy = vi.spyOn(EditorView.prototype, 'destroy');
    const { unmount } = render(
      <ReferencePreview markdown="Bye" extensions={extensions} />
    );

    unmount();

    expect(destroy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.cm-editor')).toBeNull();
  });

  it('shares one extension list across views without sharing any state between them', () => {
    render(
      <>
        <ReferencePreview markdown="Alpha" extensions={extensions} />
        <ReferencePreview markdown="Beta" extensions={extensions} />
      </>
    );

    const first = viewOf(document, 0);
    const second = viewOf(document, 1);

    expect(first).not.toBe(second);

    // An external update to one never reaches the other, and neither view's selection follows the other's.
    first.dispatch({ selection: { anchor: 2 } });
    expect(second.state.selection.main.head).toBe('Beta'.length);

    render(
      <ReferencePreview markdown="Alpha, changed" extensions={extensions} />
    );
    expect(second.state.doc.toString()).toBe('Beta');
  });

  it('builds its extension list without calling the resolvers until something renders', () => {
    const getContext = vi.fn(() => ({}));

    createReferencePreviewExtensions(getContext);

    expect(getContext).not.toHaveBeenCalled();
  });
});

describe('Reference.css preview rules', () => {
  const css = readFileSync(join(__dirname, 'Reference.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    ''
  );
  const rule =
    css.match(/\.reference-preview\.markdown__editor\s*\{([^}]*)\}/)?.[1] ?? '';

  it('makes the preview inert, so every click lands on the entry around it', () => {
    expect(rule).toMatch(/pointer-events\s*:\s*none/);
  });

  it('undoes the page-column layout .markdown__editor brings, and clips the height', () => {
    expect(rule).toMatch(/flex\s*:\s*1/);
    expect(rule).toMatch(/min-width\s*:\s*0/);
    expect(rule).toMatch(/max-width\s*:\s*none/);
    expect(rule).toMatch(/max-height\s*:/);
    expect(rule).toMatch(/overflow\s*:\s*hidden/);
  });

  it('never puts a margin on an editor line or the preview (CLAUDE.md hard rule)', () => {
    expect(css).not.toMatch(/\.cm-line[^{]*\{[^}]*margin/);
    expect(rule).not.toMatch(/margin/);
  });
});


describe('reference cell preview', () => {
  it('uses inline table presentation for an escaped alias and unresolved embed, without another table', () => {
    const cellExtensions = createReferenceCellPreviewExtensions(() => ({}));
    const markdown = String.raw`See **bold** [[Target\|Alias]] and ![[Other]]`;
    const { container } = render(<ReferencePreview markdown={markdown} extensions={cellExtensions} />);
    const cell = container.querySelector('.reference-cell-preview')!;
    expect(cell).not.toBeNull();
    expect(cell.querySelectorAll('.tok-wikilink')).toHaveLength(2);
    expect(cell.textContent).toContain('Alias');
    expect(cell.textContent).toContain('[[Other]]');
    expect(cell.textContent).not.toContain('![[Other]]');
    expect(cell.textContent).not.toContain('Target\\|Alias');
    expect(container.querySelector('table')).toBeNull();
    expect(viewOf().state.readOnly).toBe(true);
  });
});
