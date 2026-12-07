import { describe, expect, it, vi } from 'vitest';

import { MarkdownAnalyzer } from '@core/vault/ingest/analysis/MarkdownAnalyzer';
import { PageAnalysisMapper } from '@core/vault/ingest/PageAnalysisMapper';
import { KnowledgeGraphBuilder } from '@core/vault/knowledge/KnowledgeGraphBuilder';
import { TagBuilder } from '@core/vault/knowledge/TagBuilder';
import { TaskBuilder } from '@core/vault/knowledge/TaskBuilder';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { Vault } from '@core/vault/models/Vault';
import type { Folder } from '@core/vault/models/Folder';
import type { Page } from '@core/vault/models/Page';

import { getPageReferences as projectReferences } from './getPageReferences';
import { referenceTestState } from '@core/application/page/testing/referenceTestSupport';
import { DocumentTransaction } from '@core/engine/DocumentTransaction';

const getPageReferences = (vault: Vault, pageId: string) =>
  projectReferences(vault, pageId, referenceTestState(vault).effective);

const ROOT = '/vault';
const analyzer = new MarkdownAnalyzer();
const mapper = new PageAnalysisMapper();

const pageMeta = {
  icon: null, cover: null, coverHidden: false, coverLayout: 'side' as const, coverPositionAbove: 50,
  coverPositionSide: 50, description: '', favorite: false, status: 'active' as const, archivedAt: null,
  originalParentId: null, originalPath: null, createdAt: null, updatedAt: null,
};
const folderMeta = {
  defaultTemplateId: null, icon: null, favorite: false, description: '', cover: null, coverHidden: false,
  coverLayout: 'side' as const, coverPositionAbove: 50, coverPositionSide: 50, status: 'active' as const,
  archivedAt: null, originalPath: null, originalParentId: null,
};

function page(id: string, relativePath: string, markdown = '', overrides: Partial<Page> = {}): Page {
  const scanned = analyzer.analyze(markdown);

  return {
    id,
    type: 'note',
    name: relativePath.split('/').pop()!.replace(/\.md$/, ''),
    path: `${ROOT}/${relativePath}`,
    parentId: null,
    metadata: pageMeta,
    source: { markdown },
    analysis: {
      headings: mapper.buildHeadings(scanned.headings), aliases: [], blockReferences: mapper.buildBlockReferences(scanned.blockReferences),
      tasks: mapper.buildTasks(id, scanned.tasks),
      tags: mapper.buildTags(id, scanned.tags),
      links: mapper.buildLinks(id, scanned.links),
      embeds: mapper.buildEmbeds(id, scanned.embeds),
    },
    ...overrides,
  } as Page;
}

const daily = (date: string, markdown: string) => page(`d-${date}`, `Daily Notes/${date}.md`, markdown, { type: 'daily-note' });

function makeVault(pages: Page[], folders: Folder[] = []): Vault {
  const builder = new KnowledgeGraphBuilder();

  return new Vault(
    ROOT,
    pages,
    folders,
    new TagBuilder().build(pages, new Map()),
    new TaskBuilder().build(pages),
    [],
    builder.build(pages, pages.flatMap((p) => p.analysis.links), pages.flatMap((p) => p.analysis.embeds), ROOT),
    new VaultProjectionBuilder(),
    new Map()
  );
}

const TARGET = page('target', 'Projects/Target.md');
const ids = (references: readonly { page: Page }[]) => references.map((reference) => reference.page.id);

describe('getPageReferences', () => {
  it('is empty when nothing references the page', () => {
    const references = getPageReferences(makeVault([TARGET, page('x', 'X.md', 'unrelated')]), 'target');

    expect(references).toEqual({ tasks: [], notes: [], dailyNotes: [] });
  });

  it('puts tasks, notes and daily notes in their own groups; a daily note is never a note', () => {
    const vault = makeVault([
      TARGET,
      page('note', 'Note.md', 'Mentions [[Projects/Target]]'),
      page('task-note', 'TaskNote.md', '- [ ] Follow up [[Projects/Target]]'),
      daily('2026-10-10', 'Today: [[Projects/Target]]'),
    ]);
    const references = getPageReferences(vault, 'target');

    expect(references.tasks.map(({ task }) => task.text)).toEqual(['Follow up [[Projects/Target]]']);
    // The task-only note is represented by its task entry, not listed a second time.
    expect(ids(references.notes)).toEqual(['note']);
    expect(ids(references.dailyNotes)).toEqual(['d-2026-10-10']);
  });

  it('also lists a referenced task under the Daily Note matching its due date, while retaining it in Tasks', () => {
    const dueNote = page(
      'due-note',
      'Daily Notes/2026/November/2026-11-20.md',
      '',
      { type: 'daily-note' }
    );
    const source = page('planner', 'Planner.md', '- [ ] Follow up @2026-11-20 [[Projects/Target]]');
    const references = getPageReferences(makeVault([TARGET, dueNote, source]), 'target');

    expect(references.tasks.map(({ task }) => task.text)).toEqual([
      'Follow up @2026-11-20 [[Projects/Target]]',
    ]);
    expect(ids(references.dailyNotes)).toEqual(['due-note']);
    expect(references.dailyNotes[0]!.task?.text).toBe('Follow up @2026-11-20 [[Projects/Target]]');
    expect(references.dailyNotes[0]!.sourcePage?.id).toBe('planner');
    expect(references.tasks[0]!.task.snapshot.source).toBe(source.source);
    expect(references.dailyNotes[0]!.snapshot.source).toBe(source.source);
    expect(references.dailyNotes[0]!.task?.snapshot).toBe(references.tasks[0]!.task.snapshot);
  });

  it('does not add a task to its own Daily Note date group, but keeps it in Tasks', () => {
    const source = page(
      'same-day',
      'Daily Notes/2026/November/2026-11-20.md',
      '- [ ] Follow up @2026-11-20 [[Projects/Target]]',
      { type: 'daily-note' }
    );
    const references = getPageReferences(makeVault([TARGET, source]), 'target');

    expect(references.tasks).toHaveLength(1);
    expect(references.dailyNotes).toEqual([]);
  });

  it('associates a task from another Daily Note with its due-date Daily Note', () => {
    const dueNote = page(
      'due-note',
      'Daily Notes/2026/November/2026-11-20.md',
      '',
      { type: 'daily-note' }
    );
    const source = page(
      'other-day',
      'Daily Notes/2026/November/2026-11-19.md',
      '- [ ] Follow up @2026-11-20 [[Projects/Target]]',
      { type: 'daily-note' }
    );
    const references = getPageReferences(makeVault([TARGET, dueNote, source]), 'target');

    expect(references.tasks).toHaveLength(1);
    expect(ids(references.dailyNotes)).toEqual(['due-note']);
    expect(references.dailyNotes[0]!.sourcePage?.id).toBe('other-day');
  });

  it('lists only tasks whose own line references the page, not other tasks in a referencing note', () => {
    const vault = makeVault([
      TARGET,
      page('n', 'N.md', '- [ ] unrelated task\n- [ ] linked [[Projects/Target]]\nSee [[Projects/Target]] too'),
    ]);

    expect(getPageReferences(vault, 'target').tasks.map(({ task }) => task.text)).toEqual(['linked [[Projects/Target]]']);
  });

  it('counts an embedded task line the same as a linked one', () => {
    const vault = makeVault([TARGET, page('n', 'N.md', '- [ ] with embed ![[Projects/Target]]')]);

    expect(getPageReferences(vault, 'target').tasks).toHaveLength(1);
  });

  it('gives each task the page its line lives in, for the entry header', () => {
    const vault = makeVault([TARGET, page('t', 'Planner.md', '- [ ] Follow up [[Projects/Target]]')]);

    expect(getPageReferences(vault, 'target').tasks.map(({ page: source }) => source.id)).toEqual(['t']);
  });

  it('gives a note its referencing line as its excerpt, without the list or heading marker', () => {
    const vault = makeVault([
      TARGET,
      page('a', 'A.md', 'Intro line\nWe decided on [[Projects/Target]] today.'),
      page('c', 'C.md', '## Heading with ![[Projects/Target]]'),
      page('q', 'Q.md', '> Quoted [[Projects/Target]]'),
    ]);
    const excerpts = Object.fromEntries(
      getPageReferences(vault, 'target').notes.map(({ page: source, excerpt }) => [source.id, excerpt])
    );

    expect(excerpts).toEqual({
      a: 'We decided on [[Projects/Target]] today.',
      c: 'Heading with ![[Projects/Target]]',
      q: 'Quoted [[Projects/Target]]',
    });
  });

  it('gives a note only the referencing line, for the editor preview', () => {
    const vault = makeVault([
      TARGET,
      page('p', 'P.md', 'Intro\n\nA paragraph with **bold**\nand a [[Projects/Target]] link.\nlast line\n\nOutro'),
      page('l', 'L.md', '- top\n  - nested [[Projects/Target]]\n    - child'),
    ]);
    const lines = Object.fromEntries(
      getPageReferences(vault, 'target').notes.map(({ page: source, line }) => [source.id, line])
    );

    expect(lines).toEqual({
      p: 'and a [[Projects/Target]] link.',
      l: '- nested [[Projects/Target]]',
    });
  });

  it('has no line to preview when it is too long, leaving the compact excerpt as the fallback', () => {
    const vault = makeVault([TARGET, page('big', 'Big.md', `${'x'.repeat(1600)} [[Projects/Target]]`)]);
    const [note] = getPageReferences(vault, 'target').notes;

    expect(note!.line).toBeNull();
    expect(note!.excerpt).toContain('[[Projects/Target]]');
  });

  it('does not list a note again when every reference in it is on a task line', () => {
    const vault = makeVault([
      TARGET,
      page('only-tasks', 'OnlyTasks.md', '- [ ] one [[Projects/Target]]\n- [x] two ![[Projects/Target]]'),
      page('daily-only-tasks', 'Daily Notes/2026-10-10.md', '- [ ] today [[Projects/Target]]', { type: 'daily-note' }),
    ]);
    const references = getPageReferences(vault, 'target');

    expect(references.tasks).toHaveLength(3);
    expect(references.notes).toEqual([]);
    expect(references.dailyNotes).toEqual([]);
  });

  it('lists a note that references the page both on a task line and elsewhere — from the non-task reference only', () => {
    const markdown = '- [ ] task line [[Projects/Target]]\nPlain mention of [[Projects/Target]] here';
    const vault = makeVault([TARGET, page('mixed', 'Mixed.md', markdown)]);
    const references = getPageReferences(vault, 'target');
    const [note] = references.notes;

    expect(references.tasks).toHaveLength(1);
    expect(ids(references.notes)).toEqual(['mixed']);
    expect(note!.excerpt).toBe('Plain mention of [[Projects/Target]] here');
    // Its reveal covers the plain mention only; the task line is revealed by the task entry.
    expect(note!.ranges.map((range) => markdown.slice(range.from, range.to))).toEqual(['[[Projects/Target]]']);
    expect(note!.ranges[0]!.from).toBeGreaterThan(markdown.indexOf('\n'));
  });

  it('does the same for a daily note: a plain mention is listed, a task-only mention is not', () => {
    const vault = makeVault([
      TARGET,
      page('plain', 'Daily Notes/2026-10-11.md', 'Met about [[Projects/Target]]', { type: 'daily-note' }),
      page('tasks', 'Daily Notes/2026-10-10.md', '- [ ] [[Projects/Target]]', { type: 'daily-note' }),
    ]);

    expect(ids(getPageReferences(vault, 'target').dailyNotes)).toEqual(['plain']);
  });

  const modified = (modifiedAt: string | null): Partial<Page> => ({ fileTimes: { createdAt: null, modifiedAt } });
  const taskTexts = (vault: Vault) =>
    getPageReferences(vault, 'target').tasks.map(({ task }) => task.text.replace(' [[Projects/Target]]', ''));

  it('orders open tasks by due date ascending, undated after dated, ties going to the most recently modified note', () => {
    const vault = makeVault([
      TARGET,
      page('old', 'Old.md', '- [ ] dated old @2026-10-20 [[Projects/Target]]\n- [ ] undated old [[Projects/Target]]', modified('2026-01-01T00:00:00Z')),
      page('new', 'New.md', '- [ ] dated new @2026-10-20 [[Projects/Target]]\n- [ ] undated new [[Projects/Target]]', modified('2026-06-01T00:00:00Z')),
      page('soon', 'Soon.md', '- [ ] soonest @2026-10-12 [[Projects/Target]]', modified('2025-01-01T00:00:00Z')),
    ]);

    expect(taskTexts(vault)).toEqual([
      'soonest @2026-10-12',
      'dated new @2026-10-20',
      'dated old @2026-10-20',
      'undated new',
      'undated old',
    ]);
  });

  it('puts completed tasks after every open task, most recently completed first', () => {
    const vault = makeVault([
      TARGET,
      page(
        'a',
        'A.md',
        '- [x] done early @completed:2026-10-01 [[Projects/Target]]\n- [ ] open undated [[Projects/Target]]\n- [x] done late @completed:2026-10-09 [[Projects/Target]]\n- [ ] open dated @2026-12-01 [[Projects/Target]]'
      ),
    ]);

    expect(taskTexts(vault)).toEqual(['open dated @2026-12-01', 'open undated', 'done late', 'done early']);
  });

  it('orders completed tasks with no completion date after the dated completions, by due date', () => {
    const vault = makeVault([
      TARGET,
      page(
        'a',
        'A.md',
        '- [x] done no stamp undated [[Projects/Target]]\n- [x] done no stamp @2026-10-05 [[Projects/Target]]\n- [x] done stamped @completed:2026-09-01 [[Projects/Target]]'
      ),
    ]);

    expect(taskTexts(vault)).toEqual(['done stamped', 'done no stamp @2026-10-05', 'done no stamp undated']);
  });

  it('sorts notes by modified date newest first, then A–Z, with an unstamped note last', () => {
    const vault = makeVault([
      TARGET,
      page('z', 'zebra.md', '[[Projects/Target]]', modified('2026-05-01T00:00:00Z')),
      page('a', 'Apple.md', '[[Projects/Target]]', modified('2026-05-01T00:00:00Z')),
      page('fresh', 'Mango.md', '[[Projects/Target]]', modified('2026-09-01T00:00:00Z')),
      page('none', 'Banana.md', '[[Projects/Target]]', modified(null)),
    ]);

    expect(ids(getPageReferences(vault, 'target').notes)).toEqual(['fresh', 'a', 'z', 'none']);
  });

  it('sorts daily notes newest first', () => {
    const vault = makeVault([
      TARGET,
      daily('2026-10-01', '[[Projects/Target]]'),
      daily('2026-10-09', '[[Projects/Target]]'),
      daily('2026-09-30', '[[Projects/Target]]'),
    ]);

    expect(ids(getPageReferences(vault, 'target').dailyNotes)).toEqual([
      'd-2026-10-09',
      'd-2026-10-01',
      'd-2026-09-30',
    ]);
  });

  it('shows a line once even when it links and embeds the page several times, with every range to reveal', () => {
    const markdown = 'other\n[[Projects/Target]] ![[Projects/Target]] again [[Projects/Target]]\nmore';
    const vault = makeVault([TARGET, page('n', 'N.md', markdown)]);
    const [reference] = getPageReferences(vault, 'target').notes;

    expect(getPageReferences(vault, 'target').notes).toHaveLength(1);
    expect(reference!.ranges.map((range) => markdown.slice(range.from, range.to))).toEqual([
      '[[Projects/Target]]',
      '![[Projects/Target]]',
      '[[Projects/Target]]',
    ]);
  });

  it('shows all tasks due on the open Daily Note date, including Tasks Inbox tasks without a link', () => {
    const today = daily('2026-11-20', '');
    const inbox = page(
      'task-inbox',
      'Inbox/Tasks.md',
      '- [ ] Inbox task @2026-11-20\n- [x] Completed inbox task @2026-11-20',
      { parentId: 'inbox-folder' }
    );
    const regular = page('planner', 'Planner.md', '- [ ] Planning task @2026-11-20');
    const folders: Folder[] = [
      { id: 'inbox-folder', name: 'Inbox', path: `${ROOT}/Inbox`, parentId: null, metadata: folderMeta },
    ];
    const references = getPageReferences(makeVault([today, inbox, regular], folders), today.id);

    expect(references.tasks.map(({ task }) => task.text)).toEqual([
      'Inbox task @2026-11-20',
      'Planning task @2026-11-20',
      'Completed inbox task @2026-11-20',
    ]);
    expect(references.tasks.map(({ page: source }) => source.id)).toEqual([
      'task-inbox',
      'planner',
      'task-inbox',
    ]);
  });

  it('deduplicates a linked due task but retains same-offset tasks in different source notes', () => {
    const today = daily('2026-11-20', '');
    const a = page('a', 'A.md', '- [ ] Linked @2026-11-20 [[Daily Notes/2026-11-20]]\n- [ ] Another @2026-11-20');
    const b = page('b', 'B.md', '- [ ] Separate @2026-11-20');
    const references = getPageReferences(makeVault([today, a, b]), today.id);
    expect(references.tasks.map(({ task }) => [task.sourcePageId, task.text])).toEqual([
      ['a', 'Linked @2026-11-20 [[Daily Notes/2026-11-20]]'],
      ['a', 'Another @2026-11-20'],
      ['b', 'Separate @2026-11-20'],
    ]);
  });

  it('does not repeat tasks already written in the open Daily Note', () => {
    const today = daily('2026-11-20', '- [ ] Already here @2026-11-20');
    const references = getPageReferences(makeVault([today]), today.id);

    expect(references.tasks).toEqual([]);
  });
  it('works for a daily note as the open page', () => {
    const today = daily('2026-10-11', '');
    const vault = makeVault([today, page('n', 'N.md', 'On [[Daily Notes/2026-10-11]] I decided')]);

    expect(ids(getPageReferences(vault, today.id).notes)).toEqual(['n']);
  });

  it('ignores a self-reference', () => {
    const self = page('self', 'Self.md', 'I mention [[Self]]');

    expect(getPageReferences(makeVault([self]), 'self')).toEqual({ tasks: [], notes: [], dailyNotes: [] });
  });

  it('leaves out sources in Templates and in Archive', () => {
    const folders: Folder[] = [
      { id: 'f-templates', name: 'Templates', path: `${ROOT}/Templates`, parentId: null, metadata: folderMeta },
      { id: 'f-archive', name: 'Archive', path: `${ROOT}/Archive`, parentId: null, metadata: folderMeta },
    ];
    const vault = makeVault(
      [
        TARGET,
        page('tpl', 'Templates/Tpl.md', '- [ ] [[Projects/Target]]', { parentId: 'f-templates' }),
        page('old', 'Archive/Old.md', '- [ ] [[Projects/Target]]', { parentId: 'f-archive' }),
        page('live', 'Live.md', '[[Projects/Target]]'),
      ],
      folders
    );
    const references = getPageReferences(vault, 'target');

    expect(ids(references.notes)).toEqual(['live']);
    expect(references.tasks).toEqual([]);
  });

  it('identifies sources by page id, so renaming the source or the target changes nothing', () => {
    const vault = makeVault([TARGET, page('n', 'Renamed/Elsewhere.md', '[[Projects/Target]]')]);

    expect(ids(getPageReferences(vault, 'target').notes)).toEqual(['n']);
  });

  it('reads the graph without scanning vault-wide pages or tasks for an ordinary note', () => {
    const vault = makeVault([TARGET, page('n', 'N.md', '- [ ] [[Projects/Target]]')]);
    const pages = vi.spyOn(vault, 'pages');
    const tasks = vi.spyOn(vault, 'tasks');

    getPageReferences(vault, 'target');
    getPageReferences(vault, 'target');

    expect(pages).not.toHaveBeenCalled();
    expect(tasks).not.toHaveBeenCalled();
  });

  it('follows edits: a reference added, then removed, from the source note', () => {
    const vault = makeVault([TARGET, page('n', 'N.md', 'nothing')]);

    expect(getPageReferences(vault, 'target').notes).toEqual([]);

    vault.replacePage(page('n', 'N.md', 'now [[Projects/Target]]'));
    expect(ids(getPageReferences(vault, 'target').notes)).toEqual(['n']);

    vault.replacePage(page('n', 'N.md', 'gone'));
    expect(getPageReferences(vault, 'target').notes).toEqual([]);
  });

  it('drops a source that is deleted', () => {
    const vault = makeVault([TARGET, page('n', 'N.md', '[[Projects/Target]]')]);

    vault.removePage('n');

    expect(getPageReferences(vault, 'target').notes).toEqual([]);
  });
  describe('one entry per referencing line, direct references only', () => {
    const T = '[[Projects/Target]]';
    const refs = (markdown: string, type: Page['type'] = 'note') =>
      getPageReferences(
        makeVault([
          TARGET,
          type === 'daily-note' ? daily('2026-10-10', markdown) : page('n', 'N.md', markdown),
        ]),
        'target'
      );

    it('lists a page that links the target, not a page that only embeds that page (no transitive references)', () => {
      const noteB = page('b', 'B.md', 'B');
      const noteA = page('a', 'A.md', 'A mentions [[B]]');
      const noteC = page('c', 'C.md', '![[A]]');
      const vault = makeVault([noteB, noteA, noteC]);

      // C embeds A, and A's own link to B is not C's.
      expect(ids(getPageReferences(vault, 'b').notes)).toEqual(['a']);
      // An embed is a direct reference to the page it embeds.
      expect(ids(getPageReferences(vault, 'a').notes)).toEqual(['c']);
    });

    it('shows only the referencing line between two adjacent non-empty lines, with no blank lines needed', () => {
      const markdown = `Another line Above that\nThis is here as well ${T}\nAnother line below that`;
      const { notes } = refs(markdown);

      expect(notes.map((entry) => entry.line)).toEqual([`This is here as well ${T}`]);
      expect(notes[0]!.excerpt).toBe(`This is here as well ${T}`);
      expect(markdown.slice(notes[0]!.ranges[0]!.from, notes[0]!.ranges[0]!.to)).toBe(T);
    });

    it('shows only the referencing line of a daily note', () => {
      const { dailyNotes } = refs(`This is here ${T}\n\nAnother line below that`, 'daily-note');

      expect(dailyNotes.map((entry) => entry.line)).toEqual([`This is here ${T}`]);
    });

    it('shows one entry for several mentions on one line', () => {
      const { notes } = refs(`${T} and ${T} and ${T}\nnext line`);

      expect(notes).toHaveLength(1);
      expect(notes[0]!.ranges).toHaveLength(3);
      expect(notes[0]!.line).toBe(`${T} and ${T} and ${T}`);
    });

    it('gives each referencing line its own entry, even inside one paragraph, list, quote or heading block', () => {
      const markdown = [
        `First ${T}`,
        `second line of the paragraph ${T}`,
        'unrelated line',
        '',
        `- item ${T}`,
        '- other item',
        `- another ${T}`,
        '',
        `> quote ${T}`,
        `> quote again ${T}`,
        '',
        `## Heading ${T}`,
      ].join('\n');
      const { notes } = refs(markdown);

      expect(notes.map((entry) => entry.line)).toEqual([
        `First ${T}`,
        `second line of the paragraph ${T}`,
        `- item ${T}`,
        `- another ${T}`,
        `> quote ${T}`,
        `> quote again ${T}`,
        `## Heading ${T}`,
      ]);
      for (const entry of notes) {
        expect(entry.ranges).toHaveLength(1);
        expect(markdown.slice(entry.ranges[0]!.from, entry.ranges[0]!.to)).toBe(T);
      }
      expect(new Set(notes.map((entry) => entry.lineFrom)).size).toBe(7);
    });

    it('keeps inline formatting on the line and drops only its indentation', () => {
      const { notes } = refs(`- top\n    - nested **bold** and ${T} ~~old~~`);

      expect(notes.map((entry) => entry.line)).toEqual([`- nested **bold** and ${T} ~~old~~`]);
    });

    it('passes embed source unchanged to the read-only reference renderer', () => {
      const { notes } = refs(`before\nsee ![[Projects/Target]] now\nafter`);

      expect(notes).toHaveLength(1);
      expect(notes[0]!.line).toBe('see ![[Projects/Target]] now');
      expect(notes[0]!.excerpt).toBe('see ![[Projects/Target]] now');
    });

    it('keeps tasks separate from note entries of the same page', () => {
      const references = refs(`Prose ${T}\n- [ ] task ${T}\nmore prose`);

      expect(references.tasks.map(({ task }) => task.text)).toEqual([`task ${T}`]);
      expect(references.notes.map((entry) => entry.line)).toEqual([`Prose ${T}`]);
    });

    it('lists both a parent list item and its child task when each references the page', () => {
      const references = refs(`- parent ${T}\n  - [ ] child ${T}`);

      expect(references.tasks).toHaveLength(1);
      expect(references.notes.map((entry) => entry.line)).toEqual([`- parent ${T}`]);
    });

    it('ignores links and embeds written inside fenced or inline code', () => {
      const markdown = [
        '```',
        T,
        '![[Projects/Target]]',
        '```',
        '',
        `~~~md\n${T}\n~~~`,
        '',
        `Inline \`${T}\` and \`![[Projects/Target]]\` only`,
      ].join('\n');

      expect(refs(markdown)).toEqual({ tasks: [], notes: [], dailyNotes: [] });
    });

    it('still counts a reference next to code', () => {
      const { notes } = refs(`\`code\` then ${T}\n\n\`\`\`\n${T}\n\`\`\``);

      expect(notes.map((entry) => entry.line)).toEqual([`\`code\` then ${T}`]);
    });
  });
});


describe('live reference sources (ADR-081)', () => {
  it('overlays unsaved additions, shifts, task reclassification and removals, without changing the durable graph', () => {
    const source = page('n', 'N.md', 'plain [[Projects/Target]]');
    const vault = makeVault([TARGET, source]);
    const { registry, workspace, effective } = referenceTestState(vault);
    const savedGraph = vault.knowledgeGraph();
    const session = registry.open(source.id, source.source.markdown);
    workspace.openPage(source.id);

    const original = getPageReferences(vault, TARGET.id);
    expect(original.notes[0]?.snapshot.source).toBe(session.currentRevision);
    session.commit(new DocumentTransaction('prefix\n- [ ] Follow [[Projects/Target]] and ![[Projects/Target]]'));
    const updated = getPageReferences(vault, TARGET.id);
    expect(updated.notes).toEqual([]);
    expect(updated.tasks).toHaveLength(1);
    const task = updated.tasks[0]!.task;
    expect(task.snapshot.source).toBe(session.currentRevision);
    expect(task.snapshot.markdown.slice(task.startOffset, task.endOffset)).toBe('- [ ] Follow [[Projects/Target]] and ![[Projects/Target]]');
    expect(effective.getTasks()[0]?.snapshot.source).toBe(task.snapshot.source);
    expect(effective.isBodySnapshotCurrent(original.notes[0]!.snapshot)).toBe(false);
    expect(vault.knowledgeGraph()).toBe(savedGraph);
    expect(savedGraph.incomingEdges(TARGET.id)).toHaveLength(1);
    session.commit(new DocumentTransaction('no reference'));
    expect(getPageReferences(vault, TARGET.id).tasks).toEqual([]);
    expect(getPageReferences(vault, TARGET.id).notes).toEqual([]);
    registry.close(source.id);
    workspace.closePage(source.id);
    expect(getPageReferences(vault, TARGET.id).notes[0]?.snapshot.source).toBe(source.source);
  });

  it('reconsiders saved links and embeds to headings added and removed in a live target', () => {
    const source = page('n', 'N.md', '[[Projects/Target#Detail]] and ![[Projects/Target#Detail]]');
    const vault = makeVault([TARGET, source]);
    const { registry, workspace } = referenceTestState(vault);
    const savedGraph = vault.knowledgeGraph();
    expect(savedGraph.incomingEdges(TARGET.id)).toEqual([]);
    expect(getPageReferences(vault, TARGET.id).notes).toEqual([]);
    const session = registry.open(TARGET.id, '');
    workspace.openPage(TARGET.id);
    session.commit(new DocumentTransaction('# Detail\ntext'));
    const live = getPageReferences(vault, TARGET.id);
    expect(live.notes).toHaveLength(1);
    expect(live.notes[0]?.ranges).toHaveLength(2);
    expect(live.notes[0]?.snapshot.source).toBe(source.source);
    expect(savedGraph.incomingEdges(TARGET.id)).toEqual([]);
    session.commit(new DocumentTransaction('# Different'));
    expect(getPageReferences(vault, TARGET.id).notes).toEqual([]);
    session.commit(new DocumentTransaction('# Detail'));
    expect(getPageReferences(vault, TARGET.id).notes).toHaveLength(1);
    registry.close(TARGET.id);
    workspace.closePage(TARGET.id);
    expect(getPageReferences(vault, TARGET.id).notes).toEqual([]);
  });

  it('removes a saved valid block reference as its current target fragment disappears and restores it on undo', () => {
    const target = page('target', 'Projects/Target.md', 'Body\n^detail');
    const source = page('n', 'N.md', '[[Projects/Target#^detail]]');
    const vault = makeVault([target, source]);
    const { registry, workspace } = referenceTestState(vault);
    expect(vault.knowledgeGraph().incomingEdges(target.id)).toHaveLength(1);
    const session = registry.open(target.id, target.source.markdown);
    workspace.openPage(target.id);
    session.commit(new DocumentTransaction('Body'));
    expect(getPageReferences(vault, target.id).notes).toEqual([]);
    session.commit(new DocumentTransaction(target.source.markdown));
    expect(getPageReferences(vault, target.id).notes).toHaveLength(1);
    expect(vault.knowledgeGraph().incomingEdges(target.id)).toHaveLength(1);
  });

  it('uses current due dates, excludes unpersisted drafts, and deduplicates a linked due task', () => {
    const target = daily('2026-10-10', '');
    const source = page('n', 'N.md', '- [ ] Old @2026-10-11');
    const vault = makeVault([target, source]);
    const { registry, workspace } = referenceTestState(vault);
    const session = registry.open(source.id, source.source.markdown);
    workspace.openPage(source.id);
    session.commit(new DocumentTransaction('- [ ] New @2026-10-10 [[Daily Notes/2026-10-10]]'));
    const references = getPageReferences(vault, target.id);
    expect(references.tasks).toHaveLength(1);
    expect(references.tasks[0]?.task.snapshot.source).toBe(session.currentRevision);
    expect(references.tasks[0]?.task.dueDate).toBe('2026-10-10');
    session.commit(new DocumentTransaction('- [ ] New @2026-10-11'));
    expect(getPageReferences(vault, target.id).tasks).toEqual([]);
    registry.open('unpersisted', '[[Daily Notes/2026-10-10]]');
    workspace.openPage('unpersisted');
    expect(getPageReferences(vault, target.id).notes).toEqual([]);
  });

  it('does not rescan saved pages or rebuild the durable graph for each live keystroke', () => {
    const source = page('n', 'N.md', 'none');
    const vault = makeVault([TARGET, source]);
    const { registry, workspace } = referenceTestState(vault);
    const graph = vault.knowledgeGraph();
    const pages = vi.spyOn(vault, 'pages');
    const tasks = vi.spyOn(vault, 'tasks');
    const session = registry.open(source.id, source.source.markdown);
    workspace.openPage(source.id);
    session.commit(new DocumentTransaction('first [[Projects/Target]]'));
    expect(getPageReferences(vault, TARGET.id).notes).toHaveLength(1);
    expect(pages).not.toHaveBeenCalled();
    session.commit(new DocumentTransaction('second [[Projects/Target]]'));
    expect(getPageReferences(vault, TARGET.id).notes[0]?.excerpt).toBe('second [[Projects/Target]]');
    expect(getPageReferences(vault, TARGET.id).notes).toHaveLength(1);
    expect(pages).not.toHaveBeenCalled();
    expect(tasks).not.toHaveBeenCalled();
    expect(vault.knowledgeGraph()).toBe(graph);
  });

  it('keeps retained non-view session task/backlink sources coherent with the existing task eligibility rule', () => {
    const target = daily('2026-10-10', '');
    const source = page('n', 'N.md', '- [ ] Saved @2026-10-10 [[Daily Notes/2026-10-10]]');
    const vault = makeVault([target, source]);
    const { registry, workspace, effective } = referenceTestState(vault);
    const session = registry.open(source.id, source.source.markdown);
    session.commit(new DocumentTransaction('- [ ] Changed @2026-10-11'));
    const saved = getPageReferences(vault, target.id);
    expect(saved.tasks).toHaveLength(1);
    expect(saved.tasks[0]?.task.snapshot.source).toBe(source.source);
    expect(effective.getTasks()[0]?.snapshot.source).toBe(source.source);
    workspace.openPage(source.id);
    expect(getPageReferences(vault, target.id).tasks).toEqual([]);
    expect(effective.getTasks()[0]?.snapshot.source).toBe(session.currentRevision);
  });

  it('reconciles a live contribution after its save and close, and replaces it on a subsequent external change', () => {
    const source = page('n', 'N.md', 'none');
    const vault = makeVault([TARGET, source]);
    const { registry, workspace, effective } = referenceTestState(vault);
    const initialGraph = vault.knowledgeGraph();
    const session = registry.open(source.id, source.source.markdown);
    workspace.openPage(source.id);
    session.commit(new DocumentTransaction('Saved soon [[Projects/Target]]'));
    const live = getPageReferences(vault, TARGET.id).notes[0]!;
    expect(live.snapshot.source).toBe(session.currentRevision);

    const persisted = page(source.id, 'N.md', session.currentRevision.markdown);
    vault.replacePage(persisted);
    expect(getPageReferences(vault, TARGET.id).notes).toHaveLength(1);
    expect(vault.knowledgeGraph()).not.toBe(initialGraph);
    registry.close(source.id);
    workspace.closePage(source.id);
    expect(getPageReferences(vault, TARGET.id).notes[0]?.snapshot.source).toBe(persisted.source);
    expect(effective.isBodySnapshotCurrent(live.snapshot)).toBe(false);

    vault.replacePage(page(source.id, 'N.md', 'external removal'));
    expect(getPageReferences(vault, TARGET.id).notes).toEqual([]);
  });

  it('invalidates the live resolution cache when durable alias ambiguity changes', () => {
    const target = { ...TARGET, analysis: { ...TARGET.analysis, aliases: [{ value: 'Nickname' }] } };
    const other = page('other', 'Other.md');
    const source = page('n', 'N.md', 'none');
    const vault = makeVault([target, other, source]);
    const { registry, workspace } = referenceTestState(vault);
    const session = registry.open(source.id, source.source.markdown);
    workspace.openPage(source.id);
    session.commit(new DocumentTransaction('[[Nickname]]'));
    const revision = session.currentRevision;
    expect(getPageReferences(vault, target.id).notes).toHaveLength(1);
    vault.replacePage({ ...other, analysis: { ...other.analysis, aliases: [{ value: 'Nickname' }] } });
    expect(getPageReferences(vault, target.id).notes).toEqual([]);
    expect(getPageReferences(vault, other.id).notes).toEqual([]);
    expect(session.currentRevision).toBe(revision);
    vault.replacePage(other);
    expect(getPageReferences(vault, target.id).notes).toHaveLength(1);
  });

  it('uses current labels and still resolves only persisted paths and aliases', () => {
    const source = page('n', 'N.md', '[[Projects/Target]]');
    const vault = makeVault([TARGET, source]);
    const { titles, registry, workspace } = referenceTestState(vault);
    titles.set(source.id, 'New title');
    expect(getPageReferences(vault, TARGET.id).notes[0]?.title).toBe('New title');
    titles.set(TARGET.id, 'Renamed target');
    const session = registry.open(source.id, source.source.markdown);
    workspace.openPage(source.id);
    session.commit(new DocumentTransaction('[[Renamed target]]'));
    expect(getPageReferences(vault, TARGET.id).notes).toEqual([]);
    session.commit(new DocumentTransaction('[[Projects/Target]]'));
    expect(getPageReferences(vault, TARGET.id).notes).toHaveLength(1);
  });
});


describe('table-cell reference context', () => {
  it('groups repeats in one cell but separates adjacent and identical cells, including header cells', () => {
    const link = '[[Projects/Target]]';
    const markdown = ['| Header ' + link + ' | Other |', '| --- | --- |',
      '| A ' + link + ' and ' + link + ' | B ' + link + ' |',
      '| ' + link + ' | ' + link + ' |'].join('\n');
    const notes = getPageReferences(makeVault([TARGET, page('table', 'Table.md', markdown)]), 'target').notes;
    expect(notes.map(note => note.line)).toEqual(['Header ' + link, 'A ' + link + ' and ' + link, 'B ' + link, link, link]);
    expect(notes.map(note => note.ranges.length)).toEqual([1, 2, 1, 1, 1]);
    expect(notes.every(note => note.cell)).toBe(true);
    expect(new Set(notes.map(note => note.lineFrom)).size).toBe(5);
    expect(notes.flatMap(note => note.ranges).every(range => markdown.slice(range.from, range.to) === link)).toBe(true);
  });

  it('does not treat an ordinary pipe-delimited paragraph as a table', () => {
    const markdown = 'before | [[Projects/Target]] | after';
    const [note] = getPageReferences(makeVault([TARGET, page('n', 'N.md', markdown)]), 'target').notes;
    expect(note!.line).toBe(markdown);
    expect(note!.cell).toBeUndefined();
  });
});
