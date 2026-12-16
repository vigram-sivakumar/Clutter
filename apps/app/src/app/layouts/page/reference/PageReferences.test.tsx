// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { MarkdownAnalyzer } from '@core/vault/ingest/analysis/MarkdownAnalyzer';
import { PageAnalysisMapper } from '@core/vault/ingest/PageAnalysisMapper';
import { KnowledgeGraphBuilder } from '@core/vault/knowledge/KnowledgeGraphBuilder';
import { TagBuilder } from '@core/vault/knowledge/TagBuilder';
import { TaskBuilder } from '@core/vault/knowledge/TaskBuilder';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { TaskOperations } from '@core/application/task/TaskOperations';
import { ReferencesDisplayStore } from '@core/application/references/ReferencesDisplayStore';
import { writeShowReferencesAutomatically } from '@shared/preferences/showReferencesAutomaticallyPreference';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';

import * as buildEditorExtensionsModule from '@features/markdown/editor/codemirror/buildEditorExtensions';
import { EditorView } from '@codemirror/view';

import { useMemo } from 'react';
import { PageReferences as ReferenceSection } from './PageReferences';
import { getPageReferences } from './getPageReferences';
import { referenceTestState } from '@core/application/page/testing/referenceTestSupport';
import { countPageReferences, isReferencesDisplayed } from './referencesDisplay';
import { useReferencesDisplayStore } from '@app/hooks/useReferencesDisplayStore';
import { useShowReferencesAutomatically } from '@shared/preferences/showReferencesAutomaticallyPreference';

// Test host mirrors PageHost's projection and preference wiring. Existing tests
// continue to exercise the real section, graph invalidation and store callbacks.
function PageReferences({ pageId, vault, displayStore, ...props }: Omit<
  React.ComponentProps<typeof ReferenceSection>,
  'references' | 'vaultRoot' | 'count' | 'isVisible' | 'isExpanded' | 'onExpandToggle'
> & { pageId: string; vault: Vault; displayStore: ReferencesDisplayStore }) {
  useReferencesDisplayStore(displayStore);
  const enabled = useShowReferencesAutomatically();
  const effective = referenceTestState(vault).effective;
  const version = effective.getSnapshot();
  const references = useMemo(() => getPageReferences(vault, pageId, effective), [vault, effective, version, pageId]);
  const count = countPageReferences(references);
  const isExpanded = !displayStore.isCollapsed(pageId);
  return <ReferenceSection {...props}
    references={references} vaultRoot={vault.root} count={count}
    isVisible={isReferencesDisplayed(displayStore.getHidden(pageId), { enabled, count })}
    isExpanded={isExpanded}
    onExpandToggle={() => displayStore.setCollapsed(pageId, isExpanded)}
  />;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverMock));
afterAll(() => vi.unstubAllGlobals());
afterEach(() => cleanup());

const ROOT = '/vault';
const analyzer = new MarkdownAnalyzer();
const mapper = new PageAnalysisMapper();
const pageMeta = {
  icon: null,
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  description: '',
  favorite: false,
  status: 'active' as const,
  archivedAt: null,
  originalParentId: null,
  originalPath: null,
  createdAt: null,
  updatedAt: null,
};

function page(
  id: string,
  relativePath: string,
  markdown = '',
  type: Page['type'] = 'note'
): Page {
  const scanned = analyzer.analyze(markdown);

  return {
    id,
    type,
    name: relativePath.split('/').pop()!.replace(/\.md$/, ''),
    path: `${ROOT}/${relativePath}`,
    parentId: null,
    metadata: pageMeta,
    source: { markdown },
    analysis: {
      headings: [],
      aliases: [],
      blockReferences: [],
      tasks: mapper.buildTasks(id, scanned.tasks),
      tags: [],
      links: mapper.buildLinks(id, scanned.links),
      embeds: mapper.buildEmbeds(id, scanned.embeds),
    },
  } as Page;
}

function makeVault(pages: Page[]): Vault {
  return new Vault(
    ROOT,
    pages,
    [],
    new TagBuilder().build(pages, new Map()),
    new TaskBuilder().build(pages),
    [],
    new KnowledgeGraphBuilder().build(
      pages,
      pages.flatMap((p) => p.analysis.links),
      pages.flatMap((p) => p.analysis.embeds),
      ROOT
    ),
    new VaultProjectionBuilder(),
    new Map()
  );
}

function setup(
  pages: Page[],
  pageId = 'target',
  extraProps: Partial<React.ComponentProps<typeof PageReferences>> = {}
) {
  const vault = makeVault(pages);
  const pageOperations = { open: vi.fn() } as unknown as PageOperations;
  const taskOperations = {
    toggleComplete: vi.fn(),
    setDate: vi.fn(),
    clearDate: vi.fn(),
    duplicate: vi.fn(),
    delete: vi.fn(),
  } as unknown as TaskOperations;
  const onRequestReveal = vi.fn();
  const displayStore = ReferencesDisplayStore.empty(new InMemoryVaultFileSystem(), ROOT);
  // Most rendering tests exercise visible, expanded references explicitly.
  displayStore.setHidden(pageId, false);
  displayStore.setCollapsed(pageId, false);

  const view = render(
    <PageReferences
      pageId={pageId}
      vault={vault}
      pageOperations={pageOperations}
          displayStore={displayStore}
      taskOperations={taskOperations}
      onRequestReveal={onRequestReveal}
      {...extraProps}
    />
  );

  return { vault, pageOperations, displayStore, taskOperations, onRequestReveal, ...view };
}

const TARGET = page('target', 'Target.md');

describe('PageReferences', () => {
  const entries = (list: number) =>
    [
      ...(document
        .querySelectorAll('.reference__list')
        [list]?.querySelectorAll('.reference__entry') ?? []),
    ] as HTMLElement[];

  it('keeps same-offset tasks from different source notes distinct under their due-date Daily Note', () => {
    const due = page('due', 'Daily Notes/2026/November/2026-11-20.md', '', 'daily-note');
    const a = page('a', 'A.md', '- [ ] First @2026-11-20 [[Target]]');
    const b = page('b', 'B.md', '- [ ] Second @2026-11-20 [[Target]]');
    const { vault, rerender, displayStore, pageOperations, taskOperations, onRequestReveal } = setup([TARGET, due, a, b]);
    const props = { pageId: 'target', vault, displayStore, pageOperations, taskOperations, onRequestReveal };
    expect(entries(1)).toHaveLength(2);
    fireEvent.click(entries(1).find(row => row.textContent?.includes('First'))!);
    fireEvent.click(entries(1).find(row => row.textContent?.includes('Second'))!);
    expect(pageOperations.open).toHaveBeenNthCalledWith(1, 'a');
    expect(pageOperations.open).toHaveBeenNthCalledWith(2, 'b');
    vault.replacePage(page('a', 'A.md', 'No reference'));
    rerender(<PageReferences {...props} />);
    expect(entries(1)).toHaveLength(1);
    expect(entries(1)[0]).toHaveTextContent('Second');
    fireEvent.click(entries(1)[0]!);
    expect(pageOperations.open).toHaveBeenLastCalledWith('b');
  });

  it('renders nothing for a page with no references and no saved Show', () => {
    const { container, displayStore } = setup([TARGET, page('x', 'X.md', 'unrelated')]);

    act(() => displayStore.clear('target'));

    expect(container).toBeEmptyDOMElement();
  });

  it('shows only the list that has results, under one divider', () => {
    setup([TARGET, page('n', 'Alpha.md', 'see [[Target]]')]);

    expect(document.querySelectorAll('.reference__list')).toHaveLength(1);
    expect(document.querySelectorAll('.reference__divider')).toHaveLength(1);
  });

  it('puts tasks in one list and notes, then daily notes, in the other, each under a divider', () => {
    setup([
      TARGET,
      page('t', 'Planner.md', '- [ ] Follow up [[Target]]'),
      page('n', 'Alpha.md', 'see [[Target]]'),
      page('d', 'Daily Notes/2026-10-10.md', 'Today: [[Target]]', 'daily-note'),
    ]);

    expect(document.querySelectorAll('.reference__divider')).toHaveLength(2);
    expect(entries(0).map((row) => row.textContent)).toEqual([
      expect.stringContaining('Follow up'),
    ]);
    // Notes first, then the daily note. Planner is not listed again — its only reference is the task above.
    expect(headings(1).map((heading) => heading.textContent)).toEqual([
      'Alpha',
      expect.any(String),
    ]);
    expect(entries(1)[0]!.textContent).toContain('see Target');
    expect(entries(1)[1]!.textContent).toContain('Today:');
  });

  const headings = (list: number) =>
    [
      ...(document
        .querySelectorAll('.reference__list')
        [list]?.querySelectorAll('.reference__heading') ?? []),
    ] as HTMLElement[];

  it("a task's source note is its group heading, above the task", () => {
    setup([TARGET, page('t', 'Planner.md', '- [ ] Follow up [[Target]]')]);

    expect(headings(0)).toHaveLength(1);
    expect(headings(0)[0]!.textContent).toBe('Planner');
    expect(
      headings(0)[0]!.nextElementSibling!.querySelectorAll('.reference__entry')
    ).toHaveLength(1);
  });

  describe('source-note heading text', () => {
    const titles = () =>
      [...document.querySelectorAll('.reference__heading')].map(
        (heading) => heading.textContent
      );

    it('is the title alone for a unique title', () => {
      setup([TARGET, page('a', 'Work/Ideas.md', 'x [[Target]]')]);

      expect(titles()).toEqual(['Ideas']);
    });

    it('adds the parent folder only to notes that share a title, never the root', () => {
      setup([
        TARGET,
        page('a', 'Ideas.md', 'x [[Target]]'),
        page('b', 'Design/Ideas.md', 'y [[Target]]'),
        page('c', 'Research/Ideas.md', 'z [[Target]]'),
        page('d', 'Other.md', 'w [[Target]]'),
      ]);

      expect(titles().sort()).toEqual([
        'Design / Ideas',
        'Ideas',
        'Other',
        'Research / Ideas',
      ]);
    });

    it('uses the full folder path when title and parent folder match', () => {
      setup([
        TARGET,
        page('a', 'Work/Design/Ideas.md', 'x [[Target]]'),
        page('b', 'Home/Design/Ideas.md', 'y [[Target]]'),
      ]);

      expect(titles().sort()).toEqual([
        'Home / Design / Ideas',
        'Work / Design / Ideas',
      ]);
    });

    it('stays one heading when a note is referenced several times, and does not clash with itself', () => {
      setup([TARGET, page('a', 'Work/Ideas.md', 'x [[Target]]\ny [[Target]]')]);

      expect(titles()).toEqual(['Ideas']);
      expect(entries(0)).toHaveLength(2);
    });

    it('compares the notes in the section across both lists', () => {
      setup([
        TARGET,
        page('a', 'Design/Ideas.md', '- [ ] task [[Target]]'),
        page('b', 'Research/Ideas.md', 'plain [[Target]]'),
      ]);

      expect(titles().sort()).toEqual(['Design / Ideas', 'Research / Ideas']);
    });

    it('follows a rename or a move, keeping the heading clickable for the same page', () => {
      const {
        vault,
        rerender,
        pageOperations,
        displayStore,
        taskOperations,
        onRequestReveal,
      } = setup([
        TARGET,
        page('a', 'Design/Ideas.md', 'x [[Target]]'),
        page('b', 'Research/Ideas.md', 'y [[Target]]'),
      ]);
      const props = {
        pageId: 'target',
        vault,
        pageOperations,
        displayStore,
        taskOperations,
        onRequestReveal,
      };
      expect(titles().sort()).toEqual(['Design / Ideas', 'Research / Ideas']);

      vault.replacePage(page('a', 'Design/Plans.md', 'x [[Target]]'));
      rerender(<PageReferences {...props} />);
      expect(titles().sort()).toEqual(['Ideas', 'Plans']);

      vault.replacePage(page('a', 'Work/Research/Ideas.md', 'x [[Target]]'));
      rerender(<PageReferences {...props} />);
      expect(titles().sort()).toEqual([
        'Research / Ideas',
        'Work / Research / Ideas',
      ]);

      fireEvent.click(document.querySelector('.reference__heading')!);
      expect(pageOperations.open).toHaveBeenCalledTimes(1);
    });
  });

  describe('grouped by source note', () => {
    const md = 'one [[Target]]\nmiddle\ntwo [[Target]]\n![[Target]] three';

    it('lists a note once, with every occurrence as its own item beneath its heading', () => {
      setup([TARGET, page('n', 'Alpha.md', md)]);

      expect(headings(0)).toHaveLength(1);
      expect(headings(0)[0]!.textContent).toBe('Alpha');
      expect(entries(0)).toHaveLength(3);
      expect(
        headings(0)[0]!.parentElement!.querySelectorAll(
          '.reference__occurrences > .reference__entry'
        )
      ).toHaveLength(3);
    });

    it('keeps different notes as separate groups, in the existing order, grouped by page id not title', () => {
      setup([
        TARGET,
        page('a1', 'Alpha.md', 'x [[Target]]\ny [[Target]]'),
        // Same title as another page, different id: its own group.
        page('a2', 'Other/Alpha.md', 'z [[Target]]'),
        page('b', 'Beta.md', 'w [[Target]]'),
      ]);

      expect(headings(0)).toHaveLength(3);
      expect(entries(0)).toHaveLength(4);
      const sizes = [...document.querySelectorAll('.reference__group')].map(
        (group) => group.querySelectorAll('.reference__entry').length
      );
      expect(sizes.sort()).toEqual([1, 1, 2]);
    });

    it('does not deduplicate occurrences at different locations in one note', () => {
      setup([
        TARGET,
        page('n', 'Alpha.md', 'same [[Target]]\nsame [[Target]]'),
      ]);

      expect(entries(0)).toHaveLength(2);
    });

    it('opens the clicked occurrence at its own range, and only that one', () => {
      const { vault, pageOperations, onRequestReveal } = setup([
        TARGET,
        page('n', 'Alpha.md', md),
      ]);

      fireEvent.click(entries(0)[1]!);

      expect(pageOperations.open).toHaveBeenCalledTimes(1);
      expect(pageOperations.open).toHaveBeenCalledWith('n');
      expect(onRequestReveal).toHaveBeenCalledTimes(1);
      expect(onRequestReveal).toHaveBeenCalledWith({
        pageId: 'n',
        snapshot: { pageId: 'n', source: vault.getPage('n')!.source, markdown: vault.getPage('n')!.source.markdown },
        ranges: [{ from: 26, to: 36 }],
      });
    });

    it('opens the page from its heading without revealing any occurrence', () => {
      const { pageOperations, onRequestReveal } = setup([
        TARGET,
        page('n', 'Alpha.md', md),
      ]);

      fireEvent.click(headings(0)[0]!);

      expect(pageOperations.open).toHaveBeenCalledWith('n');
      expect(onRequestReveal).not.toHaveBeenCalled();
    });

    it('keeps tasks and notes of one page in their own lists, each under its own heading', () => {
      setup([
        TARGET,
        page('n', 'Alpha.md', 'plain [[Target]]\n- [ ] task [[Target]]'),
      ]);

      expect(headings(0)).toHaveLength(1);
      expect(headings(1)).toHaveLength(1);
      expect(entries(0)).toHaveLength(1);
      expect(entries(1)).toHaveLength(1);
    });
  });

  it('opens a note and reveals every reference range in it', () => {
    const markdown = '[[Target]] and ![[Target]]';
    const { vault, pageOperations, onRequestReveal } = setup([
      TARGET,
      page('n', 'Alpha.md', markdown),
    ]);

    fireEvent.click(entries(0)[0]!);

    expect(pageOperations.open).toHaveBeenCalledWith('n');
    expect(onRequestReveal).toHaveBeenCalledWith({
      pageId: 'n',
      snapshot: { pageId: 'n', source: vault.getPage('n')!.source, markdown: vault.getPage('n')!.source.markdown },
      ranges: [
        { from: 0, to: 10 },
        { from: 15, to: 26 },
      ],
    });
  });

  it("reveals only the clicked entry's own line, even between adjacent lines of one paragraph", () => {
    const markdown =
      'First [[Target]]\nSecond [[Target]] and ![[Target]]\nthird';
    const { vault, onRequestReveal } = setup([
      TARGET,
      page('n', 'Alpha.md', markdown),
    ]);

    expect(entries(0)).toHaveLength(2);

    fireEvent.click(entries(0)[1]!);

    expect(onRequestReveal).toHaveBeenCalledTimes(1);
    expect(onRequestReveal).toHaveBeenCalledWith({
      pageId: 'n',
      snapshot: { pageId: 'n', source: vault.getPage('n')!.source, markdown: vault.getPage('n')!.source.markdown },
      ranges: [
        { from: 24, to: 34 },
        { from: 39, to: 50 },
      ],
    });

    fireEvent.click(entries(0)[0]!);

    expect(onRequestReveal).toHaveBeenLastCalledWith({
      pageId: 'n',
      snapshot: { pageId: 'n', source: vault.getPage('n')!.source, markdown: vault.getPage('n')!.source.markdown },
      ranges: [{ from: 6, to: 16 }],
    });
  });

  it("opens a task's source note and reveals the task's own line", () => {
    const markdown = '- [ ] unrelated\n- [ ] Follow up [[Target]]';
    const { vault, pageOperations, onRequestReveal } = setup([
      TARGET,
      page('t', 'Planner.md', markdown),
    ]);

    fireEvent.click(entries(0)[0]!);

    const line = '- [ ] Follow up [[Target]]';
    const from = markdown.indexOf(line);

    expect(pageOperations.open).toHaveBeenCalledWith('t');
    expect(onRequestReveal).toHaveBeenCalledWith({
      pageId: 't',
      snapshot: { pageId: 't', source: vault.getPage('t')!.source, markdown: vault.getPage('t')!.source.markdown },
      ranges: [{ from, to: from + line.length }],
    });
  });

  it('toggles a task from its checkbox without opening the note', () => {
    const { pageOperations, taskOperations } = setup([
      TARGET,
      page('t', 'Planner.md', '- [ ] Follow up [[Target]]'),
    ]);

    fireEvent.click(screen.getByRole('checkbox'));

    expect(taskOperations.toggleComplete).toHaveBeenCalledTimes(1);
    expect(pageOperations.open).not.toHaveBeenCalled();
  });

  it('opens a daily note and reveals the reference in it', () => {
    const { vault, pageOperations, onRequestReveal } = setup([
      TARGET,
      page('d', 'Daily Notes/2026-10-10.md', 'Met [[Target]]', 'daily-note'),
    ]);

    fireEvent.click(entries(0)[0]!);

    expect(pageOperations.open).toHaveBeenCalledWith('d');
    expect(onRequestReveal).toHaveBeenCalledWith({
      pageId: 'd',
      snapshot: { pageId: 'd', source: vault.getPage('d')!.source, markdown: vault.getPage('d')!.source.markdown },
      ranges: [{ from: 4, to: 14 }],
    });
  });

  describe('header count', () => {
    const title = () =>
      document.querySelector('.section-header__title')?.textContent;

    it('counts every occurrence — tasks, notes and daily notes — not source notes', () => {
      setup([
        TARGET,
        page('a', 'Alpha.md', 'one [[Target]]\ntwo [[Target]]'),
        page('t', 'Planner.md', '- [ ] task [[Target]]'),
        page('d', 'Daily Notes/2026-10-10.md', 'day [[Target]]', 'daily-note'),
      ]);

      expect(title()).toBe('4 References');
    });

    it('is singular for one reference', () => {
      setup([TARGET, page('a', 'Alpha.md', 'one [[Target]]')]);

      expect(title()).toBe('1 Reference');
    });

    it('follows edits to the references', () => {
      const {
        vault,
        rerender,
        pageOperations,
        displayStore,
        taskOperations,
        onRequestReveal,
      } = setup([TARGET, page('a', 'Alpha.md', 'one [[Target]]')]);

      vault.replacePage(
        page('a', 'Alpha.md', 'one [[Target]]\ntwo [[Target]]')
      );
      rerender(
        <PageReferences
          pageId="target"
          vault={vault}
          pageOperations={pageOperations}
          displayStore={displayStore}
          taskOperations={taskOperations}
          onRequestReveal={onRequestReveal}
        />
      );

      expect(title()).toBe('2 References');
    });
  });

  it('collapses the whole section from its header', () => {
    setup([TARGET, page('n', 'Alpha.md', 'see [[Target]]')]);

    fireEvent.click(screen.getByRole('button', { name: /References?$/ }));

    expect(document.querySelectorAll('.reference__entry')).toHaveLength(0);
  });

  it('updates when the underlying content changes', () => {
    const { vault, rerender, pageOperations, displayStore, taskOperations, onRequestReveal } =
      setup([TARGET, page('n', 'Alpha.md', 'nothing yet')]);
    const props = {
      pageId: 'target',
      vault,
      pageOperations,
      displayStore,
      taskOperations,
      onRequestReveal,
    };

    expect(screen.queryByText('Alpha')).toBeNull();

    vault.replacePage(page('n', 'Alpha.md', 'now [[Target]]'));
    rerender(<PageReferences {...props} />);
    expect(screen.getByText('Alpha')).toBeInTheDocument();

    vault.replacePage(page('n', 'Alpha.md', 'gone again'));
    rerender(<PageReferences {...props} />);
    expect(screen.queryByText('Alpha')).toBeNull();
  });

  it('recomputes only when the vault changes, not on every render', () => {
    const { vault, rerender, pageOperations, displayStore, taskOperations, onRequestReveal } =
      setup([TARGET, page('n', 'Alpha.md', '[[Target]]')]);
    const lookups = vi.spyOn(vault, 'getPage');
    const props = {
      pageId: 'target',
      vault,
      pageOperations,
      displayStore,
      taskOperations,
      onRequestReveal,
    };

    rerender(<PageReferences {...props} />);
    rerender(<PageReferences {...props} />);

    expect(lookups).not.toHaveBeenCalled();
  });
});

describe('PageReferences: editor previews', () => {
  const previews = () => [
    ...document.querySelectorAll<HTMLElement>(
      '.reference__entry .reference-preview .cm-content'
    ),
  ];

  it('shows only the referencing line in a read-only editor view, with its inline formatting', () => {
    setup([
      TARGET,
      page(
        'n',
        'Alpha.md',
        'Another line above that\nA line with **bold** and a [[Target]] link\nAnother line below that'
      ),
    ]);

    expect(previews()).toHaveLength(1);

    const [content] = previews();
    const view = EditorView.findFromDOM(content!)!;

    expect(view.state.doc.toString()).toBe(
      'A line with **bold** and a [[Target]] link'
    );
    expect(content!.querySelector('.tok-strong')?.textContent).toBe('bold');
    expect(view.state.readOnly).toBe(true);
  });

  it('gives each referencing line of one paragraph its own preview', () => {
    setup([
      TARGET,
      page('n', 'Alpha.md', 'a [[Target]]\nmiddle\nb [[Target]]'),
    ]);

    expect(
      previews().map((content) =>
        EditorView.findFromDOM(content)!.state.doc.toString()
      )
    ).toEqual(['a [[Target]]', 'b [[Target]]']);
  });

  it("keeps a list item's marker but not its parent or sub-items, dedented", () => {
    setup([
      TARGET,
      page('n', 'Alpha.md', '- top\n  - nested [[Target]]\n    - child'),
    ]);

    expect(EditorView.findFromDOM(previews()[0]!)!.state.doc.toString()).toBe(
      '- nested [[Target]]'
    );
  });

  it('shows an embed through read-only WikiLink presentation, never embedded content', () => {
    setup([TARGET, page('n', 'Alpha.md', 'above\nsee ![[Target]] here\nbelow')], 'target', {
      resolveWikiLink: () => ({
        status: 'resolved', pageId: 'target', displayLabel: 'Target',
        activate: () => {}, icon: 'note', emoji: null,
      }),
    });
    expect(previews()).toHaveLength(1);
    expect(document.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(document.querySelector('.cm-note-embed')).toBeNull();
    const body = document.querySelector('.reference-preview')!;
    expect(body.querySelector('.tok-wikilink .tok-wikilink__icon-wrap')).not.toBeNull();
    expect(body.querySelector('.tok-wikilink__title')).toHaveTextContent('Target');
    expect(body.textContent).toContain('see');
    expect(body.textContent).not.toContain('above');
    expect(body.textContent).not.toContain('below');
    expect(EditorView.findFromDOM(previews()[0]!)!.state.doc.toString()).toBe('see ![[Target]] here');
  });

  it('shows a task embed through the same read-only preview', () => {
    setup([TARGET, page('t', 'Planner.md', '- [ ] open ![[Target]]')]);
    expect(previews()).toHaveLength(1);
    expect(document.querySelector('.cm-note-embed')).toBeNull();
    expect(document.querySelector('.reference-preview .tok-wikilink')).not.toBeNull();
  });

  it('previews a task through the same view, with completed styling when it is done', () => {
    setup([
      TARGET,
      page(
        't',
        'Planner.md',
        '- [ ] open [[Target]]\n- [x] finished [[Target]]'
      ),
    ]);

    const [open, done] = previews();

    expect(open!).not.toHaveClass('cm-task-completed');
    expect(done!).toHaveClass('cm-task-completed');
  });

  it('falls back to plain text when the line is too long to preview', () => {
    const text = `${'x'.repeat(1600)} [[Target]]`;
    setup([TARGET, page('big', 'Big.md', text), page('task', 'Task.md', '- [ ] ' + text)]);
    expect(previews()).toHaveLength(0);
    const bodies = document.querySelectorAll('.reference-entry__body.line-clamp-3');
    expect(bodies).toHaveLength(2);
    for (const body of bodies) {
      expect(body.textContent).toBe(text);
      expect(body.querySelector('.tok-wikilink')).toBeNull();
    }
  });

  it('builds the extension list once for every entry in the section', () => {
    const build = vi.spyOn(
      buildEditorExtensionsModule,
      'buildEditorExtensions'
    );
    setup([
      TARGET,
      page('a', 'A.md', 'one [[Target]]'),
      page('b', 'B.md', 'two [[Target]]'),
      page('c', 'C.md', '- [ ] three [[Target]]'),
    ]);

    expect(previews()).toHaveLength(3);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('destroys every preview view when the section unmounts', () => {
    const destroy = vi.spyOn(EditorView.prototype, 'destroy');
    const { unmount } = setup([
      TARGET,
      page('a', 'A.md', 'one [[Target]]'),
      page('b', 'B.md', 'two [[Target]]'),
    ]);

    expect(previews()).toHaveLength(2);
    unmount();

    expect(destroy).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.cm-editor')).toBeNull();
  });

  it('updates a preview in place when its source note changes', () => {
    const { vault, rerender, pageOperations, displayStore, taskOperations, onRequestReveal } =
      setup([TARGET, page('n', 'Alpha.md', 'before [[Target]]')]);
    const view = EditorView.findFromDOM(previews()[0]!)!;

    vault.replacePage(page('n', 'Alpha.md', 'after, with **more** [[Target]]'));
    rerender(
      <PageReferences
        pageId="target"
        vault={vault}
        pageOperations={pageOperations}
          displayStore={displayStore}
        taskOperations={taskOperations}
        onRequestReveal={onRequestReveal}
      />
    );

    expect(EditorView.findFromDOM(previews()[0]!)).toBe(view);
    expect(view.state.doc.toString()).toBe('after, with **more** [[Target]]');
  });

  it('opens the source note when the entry is clicked from inside its preview', () => {
    const { pageOperations } = setup([
      TARGET,
      page('n', 'Alpha.md', 'see [[Target]]'),
    ]);

    // A click on content inside the preview bubbles to the entry (pointer-events: none makes that the real target).
    fireEvent.click(previews()[0]!);

    expect(pageOperations.open).toHaveBeenCalledWith('n');
  });
});

describe('PageReferences: saved display preferences (ADR-052)', () => {
  const heading = () => screen.queryByText(/^\d+ References?$/);
  const withReference = [TARGET, page('a', 'Alpha.md', 'one [[Target]]')];

  it('with no saved choice and Show references automatically off: nothing is rendered, even with references', () => {
    localStorage.setItem('clutter-show-references-automatically', 'false');
    const { displayStore } = setup(withReference);

    act(() => displayStore.clear('target'));

    expect(heading()).toBeNull();
    expect(document.querySelector('.reference')).toBeNull();
  });

  it('an explicit Hide renders nothing, even with references', () => {
    const { displayStore } = setup(withReference);

    act(() => displayStore.setHidden('target', true));

    expect(document.querySelector('.reference')).toBeNull();
  });

  it('an explicit Show keeps an empty section visible', () => {
    const { displayStore } = setup([TARGET]);

    expect(heading()).toHaveTextContent('0 References');
    expect(displayStore.getHidden('other')).toBeUndefined();
  });

  it('starts collapsed by default and restores explicit expansion on mount', () => {
    const { displayStore } = setup(withReference);
    act(() => displayStore.setCollapsed('target', true));
    expect(heading()).toHaveTextContent('1 Reference');
    expect(document.querySelectorAll('.reference__entry')).toHaveLength(0);

    fireEvent.click(heading()!);

    expect(displayStore.isCollapsed('target')).toBe(false);
    expect(document.querySelectorAll('.reference__entry')).toHaveLength(1);

    cleanup();
    // A later mount of the same note (a note switch, or a restart that reloaded the store).
    const vault = makeVault(withReference);
    render(
      <PageReferences
        pageId="target"
        vault={vault}
        pageOperations={{ open: vi.fn() } as unknown as PageOperations}
        displayStore={displayStore}
        taskOperations={{} as unknown as TaskOperations}
        onRequestReveal={vi.fn()}
      />
    );
    expect(document.querySelectorAll('.reference__entry')).toHaveLength(1);
    expect(heading()).toHaveTextContent('1 Reference');
  });

  it('hiding and showing again restores the previous collapsed state', () => {
    const { displayStore } = setup(withReference);

    fireEvent.click(heading()!);
    act(() => displayStore.setHidden('target', true));
    expect(document.querySelector('.reference')).toBeNull();

    act(() => displayStore.setHidden('target', false));

    expect(heading()).toHaveTextContent('1 Reference');
    expect(document.querySelectorAll('.reference__entry')).toHaveLength(0);
    expect(displayStore.isCollapsed('target')).toBe(true);
  });

  it('one note\'s choices do not affect another note', () => {
    const { displayStore } = setup(withReference);

    act(() => displayStore.setHidden('other', true));
    act(() => displayStore.setCollapsed('other', true));

    expect(heading()).toHaveTextContent('1 Reference');
    expect(document.querySelectorAll('.reference__entry')).toHaveLength(1);
  });
});

describe('PageReferences: Show references automatically', () => {
  const heading = () => screen.queryByText(/^\d+ References?$/);
  const withReference = [TARGET, page('a', 'Alpha.md', 'one [[Target]]')];
  const AUTO_KEY = 'clutter-show-references-automatically';

  beforeEach(() => localStorage.clear());

  it('is on by default: a page with a reference and no saved choice shows the section', () => {
    const { displayStore } = setup(withReference);

    act(() => displayStore.clear('target'));

    expect(localStorage.getItem(AUTO_KEY)).toBeNull();
    expect(heading()).toHaveTextContent('1 Reference');
    expect(document.querySelectorAll('.reference__entry')).toHaveLength(0);
  });

  it('does not show a page with no references automatically', () => {
    const { displayStore } = setup([TARGET]);

    act(() => displayStore.clear('target'));

    expect(heading()).toBeNull();
  });

  it('a manual Hide while it is on hides the section, and it is stored as an explicit Hide', () => {
    const { displayStore } = setup(withReference);
    act(() => displayStore.clear('target'));
    expect(heading()).not.toBeNull();

    act(() => displayStore.setHidden('target', true));

    expect(heading()).toBeNull();
    expect(displayStore.getHidden('target')).toBe(true);
  });

  it('a manually hidden section does not reopen as references change or the page re-renders', () => {
    const { vault, rerender, pageOperations, displayStore, taskOperations, onRequestReveal } = setup(withReference);
    const props = { pageId: 'target', vault, pageOperations, displayStore, taskOperations, onRequestReveal };
    act(() => displayStore.setHidden('target', true));

    vault.replacePage(page('a', 'Alpha.md', 'one [[Target]] and again [[Target]]'));
    rerender(<PageReferences {...props} />);
    vault.replacePage(page('a', 'Alpha.md', 'no longer references it'));
    rerender(<PageReferences {...props} />);
    vault.replacePage(page('a', 'Alpha.md', 'references it once more [[Target]]'));
    rerender(<PageReferences {...props} />);
    rerender(<PageReferences {...props} />);

    expect(heading()).toBeNull();
    expect(displayStore.getHidden('target')).toBe(true);
  });

  it('turning it off mid-session hides an automatically shown section, and turning it on shows it again', () => {
    const { displayStore } = setup(withReference);
    act(() => displayStore.clear('target'));
    expect(heading()).not.toBeNull();

    act(() => writeShowReferencesAutomatically(false));
    expect(heading()).toBeNull();

    act(() => writeShowReferencesAutomatically(true));
    expect(heading()).not.toBeNull();
  });

  it('an explicit Show still shows the section while it is off, and turning it off never changes a saved choice', () => {
    localStorage.setItem(AUTO_KEY, 'false');
    const { displayStore } = setup(withReference);
    act(() => displayStore.setHidden('target', false));
    expect(heading()).not.toBeNull();

    act(() => writeShowReferencesAutomatically(true));
    act(() => writeShowReferencesAutomatically(false));

    expect(displayStore.getHidden('target')).toBe(false);
    expect(heading()).not.toBeNull();
  });
});
