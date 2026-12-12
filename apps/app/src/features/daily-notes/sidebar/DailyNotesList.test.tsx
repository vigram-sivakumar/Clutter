// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DailyNotesList } from './DailyNotesList';
import { DailyNotesSidebarState } from '@core/application/daily-notes/DailyNotesSidebarState';
import { useWorkspace } from '@app/hooks/useWorkspace';
import { EffectivePageState } from '@core/application/page/EffectivePageState';
import { MembershipSelector } from '@core/application/membership/MembershipSelector';
import { PageOperations } from '@core/application/page/PageOperations';
import { PagePersistenceCoordinator } from '@core/vault/persistence/PagePersistenceCoordinator';
import { DocumentRegistry } from '@core/engine/DocumentRegistry';
import { SaveCoordinator } from '@core/engine/SaveCoordinator';
import { FrontmatterSerializer } from '@core/vault/ingest/FrontmatterSerializer';
import { FrontmatterParser } from '@core/vault/ingest/FrontmatterParser';
import { PageRebuilder } from '@core/vault/ingest/PageRebuilder';
import { MoveService } from '@core/vault/persistence/MoveService';
import { PagePathResolver } from '@core/application/page/PagePathResolver';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { FolderOperations } from '@core/application/folder/FolderOperations';
import { FolderPathResolver } from '@core/vault/persistence/FolderPathResolver';
import { FolderCreator } from '@core/application/folder/FolderCreator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import { Vault } from '@core/vault/models/Vault';
import { VaultQuery } from '@core/vault/queries/VaultQuery';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { Workspace } from '@core/workspace/Workspace';
import { toISODate } from '@shared/helpers/time/helpers/toISODate';
import { writeShowDailyNoteEmoji } from '@shared/helpers/showDailyNoteEmojiPreference';
import type { Folder } from '@core/vault/models/Folder';
import type { Page } from '@core/vault/models/Page';

// Overlay's positioning logic observes anchor/surface size via
// ResizeObserver, which jsdom doesn't implement — stubbed the same way
// OverflowMenu.test.tsx/FolderTree.resourceFileSystemActions.test.tsx do.
// Only needed once a row's overflow menu actually opens (the location-
// actions describe block below), but harmless for every other test here.
class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

// Pin the local calendar day for the entire suite, but leave real timers
// available to React and the async persistence fixtures. Use the 27th
// specifically to cover the fixture's collision with the virtual Today row.
const TEST_NOW = new Date(2026, 10, 27, 12);
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(TEST_NOW);
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterEach(() => {
  cleanup();
});

const ROOT = '/vault';

// Fixtures and the component's clock must share the same local day.
const TODAY = toISODate(TEST_NOW);
const TODAY_YEAR = TODAY.slice(0, 4);
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const TODAY_MONTH_NAME = MONTH_NAMES[TEST_NOW.getMonth()]!;

function addMonths(iso: string, delta: number): string {
  const [y, m] = iso.split('-').map(Number);
  const date = new Date(y!, m! - 1 + delta, 1);
  return toISODate(date);
}

function monthNameOf(iso: string): string {
  return MONTH_NAMES[Number(iso.slice(5, 7)) - 1]!;
}

function yearOf(iso: string): string {
  return iso.slice(0, 4);
}

// A day within `monthIso`'s month that is never TODAY itself — every
// structural fixture uses this so it never accidentally collides with the
// virtual Today entry (which is exercised by its own dedicated tests).
function dayInMonth(monthIso: string, day: number): string {
  const candidate = `${yearOf(monthIso)}-${monthIso.slice(5, 7)}-${String(day).padStart(2, '0')}`;

  return candidate === TODAY ? dayInMonth(monthIso, day === 28 ? 1 : day + 1) : candidate;
}

const defaultFolderMetadata: Folder['metadata'] = {
  defaultTemplateId: null,
  icon: null,
  favorite: false,
  description: '',
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  status: 'active',
  archivedAt: null,
  originalPath: null,
  originalParentId: null,
};

const defaultPageMetadata: Page['metadata'] = {
  icon: null,
  cover: null,
  coverHidden: false,
  coverLayout: 'side' as const,
  coverPositionAbove: 50,
  coverPositionSide: 50,
  description: null,
  favorite: false,
  status: 'active',
  archivedAt: null,
  originalParentId: null,
  originalPath: null,
};

const defaultAnalysis: Page['analysis'] = {
  headings: [],
  aliases: [],
  blockReferences: [],
  tasks: [],
  tags: [],
  links: [],
  embeds: [],
};

function makeFolder(id: string, path: string, parentId: string | null): Folder {
  return {
    id,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    parentId,
    metadata: defaultFolderMetadata,
  };
}

function makeMonthFolder(id: string, monthIso: string, parentId: string): Folder {
  return makeFolder(
    id,
    `${ROOT}/Daily Notes/${yearOf(monthIso)}/${monthNameOf(monthIso)}`,
    parentId
  );
}

function makeDailyNote(id: string, name: string, parentId: string): Page {
  return {
    id,
    type: 'daily-note',
    name,
    path: `${ROOT}/Daily Notes/${yearOf(name)}/${monthNameOf(name)}/${name}.md`,
    parentId,
    metadata: defaultPageMetadata,
    source: { markdown: '' },
    analysis: defaultAnalysis,
  };
}

function makeFolderOperations(
  vault: Vault,
  workspace: Workspace,
  coordinator: PagePersistenceCoordinator
): FolderOperations {
  return new FolderOperations(
    vault,
    workspace,
    coordinator,
    new FolderPathResolver(vault),
    new FolderCreator(new UuidGenerator()),
    () => {},
    new DocumentRegistry(),
    new SaveCoordinator(),
    () => {}
  );
}

function setup(pages: Page[], folders: Folder[]) {
  const vault = new Vault(
    ROOT,
    pages,
    folders,
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder()
  );
  const query = new VaultQuery(vault);
  const workspace = new Workspace();
  const fileSystem = new InMemoryVaultFileSystem();
  const documentRegistry = new DocumentRegistry();
  const saveCoordinator = new SaveCoordinator();
  const moveService = new MoveService(vault, fileSystem);
  const coordinator = new PagePersistenceCoordinator(
    fileSystem,
    vault,
    new FrontmatterSerializer(),
    new FrontmatterParser(),
    new PageRebuilder(),
    moveService
  );
  const pageOperations = new PageOperations(
    vault,
    workspace,
    documentRegistry,
    saveCoordinator,
    coordinator,
    new PagePathResolver(vault),
    new PageCreator(new UuidGenerator(), new PageFactory()),
    makeFolderOperations(vault, workspace, coordinator),
    new DailyNoteService(),
    () => {}
  );
  const effectivePageState = new EffectivePageState(vault, query, pageOperations, workspace, documentRegistry);
  const membershipSelector = new MembershipSelector(vault, query, effectivePageState);

  return { vault, query, workspace, pageOperations, membershipSelector };
}

// Sidebar.tsx subscribes to Workspace via useWorkspace before passing it
// down (that subscription is what makes a workspace.notify() — e.g. from
// toggleSectionExpanded — actually re-render the tree); this wrapper
// mirrors that so DOM assertions after a caret click behave like the real
// app instead of reading a stale render.
function DailyNotesListHarness(
  props: Parameters<typeof DailyNotesList>[0]
) {
  const workspace = useWorkspace(props.workspace);

  return <DailyNotesList {...props} workspace={workspace} />;
}

function renderList(
  props: Partial<Parameters<typeof DailyNotesList>[0]> &
    Pick<Parameters<typeof DailyNotesList>[0], 'vault' | 'query' | 'membershipSelector' | 'workspace'>
) {
  return render(
    <DailyNotesListHarness
      dailyNotesSidebarState={new DailyNotesSidebarState()}
      onOpen={vi.fn()}
      onOpenDraft={vi.fn()}
      onOpenDate={vi.fn()}
      {...props}
    />
  );
}

// Past and future months start collapsed behind the "Show earlier" /
// "Show upcoming" rows (DailyNotesSidebarState's defaults) — tests that
// need to look inside them click those rows first, the only way a user can.
function showEarlier() {
  fireEvent.click(screen.getByText('Show earlier'));
}

function showUpcoming() {
  fireEvent.click(screen.getByText('Show upcoming'));
}

describe('DailyNotesList — empty month sections', () => {
  it('does not render a month section with no Daily Notes in it', () => {
    const pastMonthIso = addMonths(TODAY, -3);
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${yearOf(pastMonthIso)}`, 'root');
    // A month folder with zero Daily Notes inside — the empty-section case.
    const emptyMonth = makeMonthFolder('month-empty', pastMonthIso, 'year');
    const { vault, query, membershipSelector, workspace } = setup(
      [],
      [dailyNotesRoot, year, emptyMonth]
    );

    renderList({ vault, query, membershipSelector, workspace });

    // Nothing else is populated (besides the virtual Today entry, in the
    // current month) — the empty past month counts as no earlier month at
    // all, so the "Show earlier" row itself doesn't render.
    expect(screen.queryByText(monthNameOf(pastMonthIso), { exact: false })).toBeNull();
    expect(screen.queryByText('Show earlier')).toBeNull();
  });

  it('renders the current month\'s Daily Notes with no month heading', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const note = makeDailyNote('daily-1', dayInMonth(TODAY, 15), 'month');
    const { vault, query, membershipSelector, workspace } = setup(
      [note],
      [dailyNotesRoot, year, month]
    );

    renderList({ vault, query, membershipSelector, workspace });

    // The calendar above the list already identifies the current month —
    // no heading renders for it. Two rows: the persisted note and the
    // virtual Today entry (no real page/draft exists for today here).
    expect(screen.queryByText(TODAY_MONTH_NAME, { exact: false })).toBeNull();
    expect(screen.getAllByText('Start typing…')).toHaveLength(2);
  });
});

describe('DailyNotesList — a Note nested inside a valid month folder is not rendered as a Daily Note', () => {
  it('a persisted type: "note" page sitting alongside a real Daily Note in the same month folder is excluded from the section, while the real Daily Note still renders', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const dailyNoteDate = dayInMonth(TODAY, 12);
    const dailyNote = makeDailyNote('daily-1', dailyNoteDate, 'month');
    // Same folder, same shape, but type: 'note' — e.g. an external file
    // dropped next to a real Daily Note (PageBuilder/Vault classify it as
    // 'note' since its filename isn't the canonical Daily Note date).
    const strayNote: Page = {
      ...dailyNote,
      id: 'note-1',
      type: 'note',
      name: 'Test file',
      path: `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/Test file.md`,
    };
    const { vault, query, membershipSelector, workspace } = setup(
      [dailyNote, strayNote],
      [dailyNotesRoot, year, month]
    );

    renderList({ vault, query, membershipSelector, workspace });

    // getDailyNoteChildPages filters strictly by page.type === 'daily-note'
    // — the stray Note is excluded here regardless of sharing the same
    // month folder as a real Daily Note. Two rows render: the real Daily
    // Note plus the virtual Today entry.
    expect(screen.getAllByText('Start typing…')).toHaveLength(2);
    expect(screen.queryByText('Test file')).not.toBeInTheDocument();
  });
});

describe('DailyNotesList — malformed month folders do not crash discovery', () => {
  it('a year folder whose child folder name is not a recognized month is skipped, not thrown', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    // "08" instead of a recognized month name.
    const malformedMonth = makeFolder('month-08', `${ROOT}/Daily Notes/${TODAY_YEAR}/08`, 'year');
    const { vault, query, membershipSelector, workspace } = setup(
      [],
      [dailyNotesRoot, year, malformedMonth]
    );

    expect(() => renderList({ vault, query, membershipSelector, workspace })).not.toThrow();
  });

  it('a malformed month folder containing a Markdown file is skipped, and a valid sibling month still renders', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const malformedMonth = makeFolder('month-08', `${ROOT}/Daily Notes/${TODAY_YEAR}/08`, 'year');
    const validMonth = makeMonthFolder('month-valid', TODAY, 'year');
    // A file inside the malformed folder — its path is not the canonical
    // Daily Note path either (folder name isn't a real month name), so
    // classification already makes it a plain Note; parentId points at the
    // malformed folder, which the month-section walk must still not throw
    // on when enumerating.
    const noteDate = dayInMonth(TODAY, 12);
    const noteInMalformedFolder: Page = {
      id: 'note-in-malformed',
      type: 'note',
      name: noteDate,
      path: `${ROOT}/Daily Notes/${TODAY_YEAR}/08/${noteDate}.md`,
      parentId: 'month-08',
      metadata: defaultPageMetadata,
      source: { markdown: '' },
      analysis: defaultAnalysis,
    };
    const validNote = makeDailyNote('daily-1', dayInMonth(TODAY, 15), 'month-valid');
    const { vault, query, membershipSelector, workspace } = setup(
      [noteInMalformedFolder, validNote],
      [dailyNotesRoot, year, malformedMonth, validMonth]
    );

    expect(() => renderList({ vault, query, membershipSelector, workspace })).not.toThrow();

    // The valid month's Daily Note still renders normally, alongside the
    // virtual Today entry.
    expect(screen.getAllByText('Start typing…')).toHaveLength(2);
  });
});

describe('DailyNotesList — unplaced Daily Notes (ADR-023)', () => {
  it("today's draft appears here even with NO Daily Notes folder chain on disk yet (fresh-vault boot)", async () => {
    // No Daily Notes/Archive/etc. folders seeded at all — mirrors a
    // freshly-deleted vault's first boot, where Application.open()
    // resolves today's note via openAtPath with nothing on disk yet.
    const { pageOperations, vault, query, membershipSelector, workspace } = setup([], []);

    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${dayInMonth(TODAY, 20)}.md`,
      { type: 'daily-note' }
    );

    renderList({ vault, query, membershipSelector, workspace });

    // A folder-less draft in the current month renders directly (no
    // heading), alongside the virtual Today entry (this draft isn't dated
    // today).
    expect(screen.getAllByText('Start typing…')).toHaveLength(2);
  });

  it('an unplaced draft folds into an existing month section covering the same date, rather than rendering a duplicate header', async () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const persisted = makeDailyNote('daily-1', dayInMonth(TODAY, 5), 'month');
    const { pageOperations, vault, query, membershipSelector, workspace } = setup(
      [persisted],
      [dailyNotesRoot, year, month]
    );

    // A second same-month date, opened via a path whose month folder
    // happens to already exist — resolveDraftTarget resolves a real
    // folderId here, so this is the "placed" case, included only to prove
    // the "unplaced" test above is exercising the genuinely different
    // (folderId: null) path, not something every openAtPath call would
    // pass anyway.
    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${dayInMonth(TODAY, 20)}.md`,
      { type: 'daily-note' }
    );

    renderList({ vault, query, membershipSelector, workspace });

    // No heading, no duplicate rendering — the persisted note, the draft,
    // and the virtual Today entry all render as three plain rows.
    expect(screen.queryByText(TODAY_MONTH_NAME, { exact: false })).toBeNull();
    expect(screen.getAllByText('Start typing…')).toHaveLength(3);
  });

  it('an unplaced (folder-less) past month renders under "Show earlier" with a plain, non-interactive heading', async () => {
    const { pageOperations, vault, query, membershipSelector, workspace } = setup([], []);

    const pastMonthIso = addMonths(TODAY, -1);
    const pastDate = dayInMonth(pastMonthIso, 20);

    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${yearOf(pastMonthIso)}/${monthNameOf(pastMonthIso)}/${pastDate}.md`,
      { type: 'daily-note' }
    );

    const onOpenDraft = vi.fn();
    const onOpen = vi.fn();

    renderList({ vault, query, membershipSelector, workspace, onOpen, onOpenDraft });

    showEarlier();

    const pastHeader = screen
      .getByText(monthNameOf(pastMonthIso), { exact: false })
      .closest('.section-header') as HTMLElement;

    // No collapse caret, and the header itself isn't an interactive row —
    // per-month collapse/click-to-open was removed; only the Earlier/
    // Upcoming groups as a whole expand and collapse.
    expect(pastHeader.querySelector('.section-header__caret')).toBeNull();
    expect(pastHeader.closest('.entry-interactive')).toBeNull();

    fireEvent.click(pastHeader);

    expect(onOpenDraft).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('DailyNotesList — draft Daily Notes appear immediately (ADR-020 rule 13 adoption)', () => {
  it('a Daily Note draft opened via openAtPath, targeting an existing month folder, appears before any save', async () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const { pageOperations, vault, query, membershipSelector, workspace } = setup(
      [],
      [dailyNotesRoot, year, month]
    );

    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${dayInMonth(TODAY, 20)}.md`,
      { type: 'daily-note' }
    );

    renderList({ vault, query, membershipSelector, workspace });

    // The draft renders, alongside the virtual Today entry. A daily-note's
    // filename is never shown as its title (getPageDisplayLabel's own
    // rule), and it has no description/body yet, so both fall to the
    // shared placeholder.
    expect(screen.getAllByText('Start typing…')).toHaveLength(2);
  });

  it('clicking a draft Daily Note invokes onOpenDraft, not onOpen', async () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const { pageOperations, vault, query, membershipSelector, workspace } = setup(
      [],
      [dailyNotesRoot, year, month]
    );

    const draftDate = dayInMonth(TODAY, 21);

    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${draftDate}.md`,
      { type: 'daily-note' }
    );

    const onOpen = vi.fn();
    const onOpenDraft = vi.fn();

    renderList({ vault, query, membershipSelector, workspace, onOpen, onOpenDraft });

    // Two placeholder rows exist (the draft + the virtual Today entry);
    // click by date label to target the draft exactly.
    const day = Number(draftDate.slice(8, 10));
    fireEvent.click(screen.getByText(String(day)));

    expect(onOpenDraft).toHaveBeenCalledWith(expect.any(String));
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('DailyNotesList — one global draft across Daily Note dates (PageOperations.openAtPath)', () => {
  it('clicking a second date while the first is still empty retargets the one draft — one draft row, never two', async () => {
    // Single global draft: the second date retargets the first's draft in
    // place instead of adding a row.
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const { pageOperations, vault, query, membershipSelector, workspace } = setup(
      [],
      [dailyNotesRoot, year, month]
    );

    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${dayInMonth(TODAY, 9)}.md`,
      { type: 'daily-note' }
    );
    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${dayInMonth(TODAY, 15)}.md`,
      { type: 'daily-note' }
    );

    renderList({ vault, query, membershipSelector, workspace });

    // The one draft, plus the virtual Today entry — two rows.
    expect(screen.getAllByText('Start typing…')).toHaveLength(2);
  });
});

describe('DailyNotesList — current month vs. Earlier/Upcoming months', () => {
  it('the current month renders with no heading, directly under the calendar', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const note = makeDailyNote('daily-1', dayInMonth(TODAY, 15), 'month');
    const { vault, query, membershipSelector, workspace } = setup(
      [note],
      [dailyNotesRoot, year, month]
    );

    renderList({ vault, query, membershipSelector, workspace });

    expect(screen.queryByText(TODAY_MONTH_NAME, { exact: false })).toBeNull();
  });

  it('orders rows within the current month oldest to newest, top to bottom', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const early = makeDailyNote('daily-early', dayInMonth(TODAY, 2), 'month');
    const late = makeDailyNote('daily-late', dayInMonth(TODAY, 27), 'month');
    const { vault, query, membershipSelector, workspace } = setup(
      [late, early],
      [dailyNotesRoot, year, month]
    );

    const { container } = renderList({ vault, query, membershipSelector, workspace });

    const dayNumbers = Array.from(container.querySelectorAll('.date-label__date')).map(
      (el) => el.textContent
    );

    // The whole list is one ascending timeline (DailyNotesList's
    // sortRenderedSections), and days within a month follow it.
    // The 27th is Today, so dayInMonth deliberately moved the late
    // fixture to the 28th. Reverse input above proves the visible sort.
    expect(early.name).toBe('2026-11-02');
    expect(late.name).toBe('2026-11-28');
    expect(dayNumbers).toEqual(['2', '28']);
  });

  it('puts past months behind "Show earlier" (nearest first) and future months behind "Show upcoming"', () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);

    const lastMonthIso = addMonths(TODAY, -1);
    const twoMonthsAgoIso = addMonths(TODAY, -2);
    const nextMonthIso = addMonths(TODAY, 1);

    // Each month gets its own year folder id, so the test holds whichever
    // calendar years these months fall in.
    const folders = [
      dailyNotesRoot,
      makeFolder('year-current', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root'),
      makeFolder('year-last', `${ROOT}/Daily Notes/${yearOf(lastMonthIso)}`, 'root'),
      makeFolder('year-two-ago', `${ROOT}/Daily Notes/${yearOf(twoMonthsAgoIso)}`, 'root'),
      makeFolder('year-next', `${ROOT}/Daily Notes/${yearOf(nextMonthIso)}`, 'root'),
      makeMonthFolder('month-current', TODAY, 'year-current'),
      makeMonthFolder('month-last', lastMonthIso, 'year-last'),
      makeMonthFolder('month-two-ago', twoMonthsAgoIso, 'year-two-ago'),
      makeMonthFolder('month-next', nextMonthIso, 'year-next'),
    ];
    const pages = [
      makeDailyNote('daily-current', dayInMonth(TODAY, 15), 'month-current'),
      makeDailyNote('daily-last', dayInMonth(lastMonthIso, 28), 'month-last'),
      makeDailyNote('daily-two-ago', dayInMonth(twoMonthsAgoIso, 10), 'month-two-ago'),
      makeDailyNote('daily-next', dayInMonth(nextMonthIso, 2), 'month-next'),
    ];

    const { vault, query, membershipSelector, workspace } = setup(pages, folders);
    const { container } = renderList({ vault, query, membershipSelector, workspace });

    // Only the current month's rows are visible initially.
    expect(screen.queryByText(monthNameOf(lastMonthIso), { exact: false })).toBeNull();
    expect(screen.queryByText(monthNameOf(nextMonthIso), { exact: false })).toBeNull();

    // Upcoming is explicitly outside the Earlier presentation change.
    const upcoming = screen.getByText('Show upcoming').closest('.entry');
    expect(upcoming?.querySelector('.entry__leading [data-icon="arrowDown"]')).not.toBeNull();
    expect(upcoming?.querySelector('.entry__content')?.textContent).toBe('Show upcoming');
    expect(upcoming?.querySelector('.daily-notes-earlier-disclosure__divider')).toBeNull();

    showEarlier();
    showUpcoming();

    const headerTitles = Array.from(container.querySelectorAll('.section-header')).map(
      (el) => el.textContent
    );

    // Earlier renders above the current month, nearest past month first;
    // Upcoming renders below it.
    expect(headerTitles).toEqual([
      expect.stringContaining(monthNameOf(lastMonthIso)),
      expect.stringContaining(monthNameOf(twoMonthsAgoIso)),
      expect.stringContaining(monthNameOf(nextMonthIso)),
    ]);
    expect(screen.getByText('Hide earlier')).toBeInTheDocument();
    expect(screen.getByText('Hide upcoming')).toBeInTheDocument();
  });

  it("a month in a different year than today carries its own year in the heading — no separate, standalone year heading", () => {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const pastYearMonthIso = addMonths(TODAY, -14); // guaranteed a different calendar year
    const pastYear = makeFolder(
      'year-past',
      `${ROOT}/Daily Notes/${yearOf(pastYearMonthIso)}`,
      'root'
    );
    const currentYear = makeFolder('year-current', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const currentMonth = makeMonthFolder('month-current', TODAY, 'year-current');
    const pastYearMonth = makeMonthFolder('month-past-year', pastYearMonthIso, 'year-past');

    const currentNote = makeDailyNote('daily-current', dayInMonth(TODAY, 15), 'month-current');
    const pastYearNote = makeDailyNote(
      'daily-past-year',
      dayInMonth(pastYearMonthIso, 10),
      'month-past-year'
    );

    const { vault, query, membershipSelector, workspace } = setup(
      [currentNote, pastYearNote],
      [dailyNotesRoot, pastYear, currentYear, currentMonth, pastYearMonth]
    );

    renderList({ vault, query, membershipSelector, workspace });
    showEarlier();

    expect(screen.queryByText(yearOf(pastYearMonthIso), { exact: true })).toBeNull();
    expect(screen.getByText(new RegExp(yearOf(pastYearMonthIso)))).toBeInTheDocument();
  });
});

describe('DailyNotesList — virtual Today entry (Today is always represented)', () => {
  it('renders a placeholder-styled row for today when no real page or draft exists for it yet', () => {
    const { vault, query, membershipSelector, workspace } = setup([], []);

    renderList({ vault, query, membershipSelector, workspace });

    expect(screen.getByText('Start typing…')).toBeInTheDocument();
  });

  it('does not duplicate today when a real draft for today already exists', async () => {
    const { pageOperations, vault, query, membershipSelector, workspace } = setup([], []);

    await pageOperations.openAtPath(
      `${ROOT}/Daily Notes/${TODAY_YEAR}/${TODAY_MONTH_NAME}/${TODAY}.md`,
      { type: 'daily-note' }
    );

    renderList({ vault, query, membershipSelector, workspace });

    expect(screen.getAllByText('Start typing…')).toHaveLength(1);
  });

  it("clicking the virtual Today row calls onOpenDate with today's date, not onOpen/onOpenDraft", () => {
    const { vault, query, membershipSelector, workspace } = setup([], []);

    const onOpen = vi.fn();
    const onOpenDraft = vi.fn();
    const onOpenDate = vi.fn();

    renderList({ vault, query, membershipSelector, workspace, onOpen, onOpenDraft, onOpenDate });

    fireEvent.click(screen.getByText('Start typing…'));

    expect(onOpenDate).toHaveBeenCalledWith(TODAY);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onOpenDraft).not.toHaveBeenCalled();
  });

  it('the virtual Today row has no overflow menu', () => {
    const { vault, query, membershipSelector, workspace } = setup([], []);

    const rowActions = {
      openMenuId: null,
      onOpenMenu: vi.fn(),
      onCloseMenu: vi.fn(),
      onArchiveNote: vi.fn(),
      onChangeNoteIcon: vi.fn(),
      onCreateTemplate: vi.fn(),
      onRevealPageInFinder: vi.fn(),
      onCopyPagePath: vi.fn(),
    };

    const { container } = renderList({ vault, query, membershipSelector, workspace, rowActions });

    expect(container.querySelector('[data-testid*="overflow"]')).toBeNull();
  });
});

describe('DailyNotesList — Earlier/Upcoming expansion (owned by DailyNotesSidebarState, ADR-035)', () => {
  function setupWithPastMonth() {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const currentYear = makeFolder('year-current', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const currentMonth = makeMonthFolder('month-current', TODAY, 'year-current');
    const currentNote = makeDailyNote('daily-current', dayInMonth(TODAY, 15), 'month-current');

    const pastMonthIso = addMonths(TODAY, -1);
    const pastYearId = yearOf(pastMonthIso) === TODAY_YEAR ? 'year-current' : 'year-past';
    const pastYear = makeFolder('year-past', `${ROOT}/Daily Notes/${yearOf(pastMonthIso)}`, 'root');
    const pastMonth = makeMonthFolder('month-past', pastMonthIso, pastYearId);
    const pastNote = makeDailyNote('daily-past', dayInMonth(pastMonthIso, 10), 'month-past');

    const folders = [dailyNotesRoot, currentYear, currentMonth, pastMonth];
    if (pastYearId === 'year-past') {
      folders.push(pastYear);
    }

    return { ...setup([currentNote, pastNote], folders), pastMonthIso };
  }

  it('navigates only the visible timeline and preserves independent disclosure actions', () => {
    const { vault, query, membershipSelector, workspace, pastMonthIso } = setupWithPastMonth();
    const onOpen = vi.fn();
    const onOpenDate = vi.fn();
    const { container } = renderList({ vault, query, membershipSelector, workspace, onOpen, onOpenDate });
    const row = (date: string) => container.querySelector<HTMLElement>(`[data-roving-navigation-item="${date}"]`)!;
    const current = row(dayInMonth(TODAY, 15));
    const today = row(TODAY);
    expect(current.tabIndex).toBe(0);
    expect(today.tabIndex).toBe(-1);
    expect(row(dayInMonth(pastMonthIso, 10))).toBeNull();
    act(() => current.focus());
    fireEvent.keyDown(current, { key: 'ArrowDown' });
    expect(today).toHaveFocus();
    expect(onOpen).not.toHaveBeenCalled();
    expect(onOpenDate).not.toHaveBeenCalled();
    const disclosure = screen.getByRole('button', { name: 'Show earlier' });
    act(() => disclosure.focus());
    fireEvent.click(disclosure);
    expect(disclosure).toHaveFocus();
    const earlier = row(dayInMonth(pastMonthIso, 10));
    expect(earlier).toBeInTheDocument();
    act(() => today.focus());
    fireEvent.keyDown(today, { key: 'Home' });
    expect(earlier).toHaveFocus();
    fireEvent.keyDown(earlier, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('daily-past');
    expect(onOpenDate).not.toHaveBeenCalled();
  });

  it('starts collapsed on first render — only the current month is visible', () => {
    const { vault, query, membershipSelector, workspace, pastMonthIso } = setupWithPastMonth();

    renderList({ vault, query, membershipSelector, workspace });

    expect(screen.getByText('Show earlier')).toBeInTheDocument();
    expect(screen.queryByText(monthNameOf(pastMonthIso), { exact: false })).toBeNull();
  });

  it('"Show earlier" reveals past months and records the expansion on DailyNotesSidebarState', () => {
    const { vault, query, membershipSelector, workspace, pastMonthIso } = setupWithPastMonth();
    const dailyNotesSidebarState = new DailyNotesSidebarState();

    renderList({ vault, query, membershipSelector, workspace, dailyNotesSidebarState });
    fireEvent.click(screen.getByText('Show earlier'));

    expect(screen.getByText(monthNameOf(pastMonthIso), { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Hide earlier')).toBeInTheDocument();
    expect(dailyNotesSidebarState.earlierExpanded).toBe(true);
  });

  it('keeps the upward timeline arrow and activates only the trailing disclosure button', () => {
    const { vault, query, membershipSelector, workspace, pastMonthIso } = setupWithPastMonth();
    const dailyNotesSidebarState = new DailyNotesSidebarState();

    const { container } = renderList({ vault, query, membershipSelector, workspace, dailyNotesSidebarState });
    const disclosure = screen.getByRole('button', { name: 'Show earlier' });
    const row = disclosure.closest('.entry')!;
    const divider = row.querySelector('.entry__content .daily-notes-earlier-disclosure__divider')!;
    expect(disclosure.tagName).toBe('BUTTON');
    expect(disclosure).toHaveAttribute('type', 'button');
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    expect(row).not.toHaveClass('entry-interactive');
    expect(row).not.toHaveAttribute('tabindex');
    expect(row).not.toHaveAttribute('role', 'button');
    expect(row.querySelector('.entry__leading')).toBeNull();
    expect(divider).toHaveAttribute('aria-hidden', 'true');
    expect(row.querySelector('.entry__meta button')).toBe(disclosure);
    expect(disclosure.querySelector('[data-icon="arrowUp"]')).not.toBeNull();
    expect(container.querySelector('.section-header')).toBeNull();

    fireEvent.click(divider);
    fireEvent.click(row);
    expect(dailyNotesSidebarState.earlierExpanded).toBe(false);
    expect(screen.queryByText(monthNameOf(pastMonthIso), { exact: false })).toBeNull();

    disclosure.focus();
    expect(disclosure).toHaveFocus();
    fireEvent.click(disclosure);
    const hide = screen.getByRole('button', { name: 'Hide earlier' });
    expect(hide).toBe(disclosure);
    expect(hide).toHaveFocus();
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(hide.querySelector('[data-icon="arrowUp"]')).not.toBeNull();
    expect(hide.querySelector('[data-icon="arrowDown"]')).toBeNull();
    const earlierHeader = screen.getByText(monthNameOf(pastMonthIso), { exact: false }).closest('.section-header');
    expect(earlierHeader).not.toBeNull();
    expect(earlierHeader!.compareDocumentPosition(hide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dailyNotesSidebarState.earlierExpanded).toBe(true);
    expect(dailyNotesSidebarState.upcomingExpanded).toBe(false);

    fireEvent.click(divider);
    expect(dailyNotesSidebarState.earlierExpanded).toBe(true);
    fireEvent.click(hide);
    expect(screen.getByRole('button', { name: 'Show earlier' })).toHaveAttribute('aria-expanded', 'false');
    expect(disclosure.querySelector('[data-icon="arrowUp"]')).not.toBeNull();
    expect(screen.queryByText(monthNameOf(pastMonthIso), { exact: false })).toBeNull();
    expect(dailyNotesSidebarState.earlierExpanded).toBe(false);
    expect(dailyNotesSidebarState.upcomingExpanded).toBe(false);
  });

  it('suppresses stale hover after pointer activation until actual mouse movement over the action', () => {
    const { vault, query, membershipSelector, workspace } = setupWithPastMonth();
    const dailyNotesSidebarState = new DailyNotesSidebarState();
    renderList({ vault, query, membershipSelector, workspace, dailyNotesSidebarState });

    const action = screen.getByRole('button', { name: 'Show earlier' });
    expect(action).not.toHaveAttribute('data-hover-suppressed');
    action.focus();

    fireEvent.click(action, { detail: 1, clientX: 80, clientY: 100 });
    expect(action).toHaveAttribute('data-hover-suppressed', 'true');
    expect(action).toHaveAttribute('aria-expanded', 'true');
    expect(action).toHaveFocus();

    // A layout-driven event at the original pointer coordinates is not movement.
    fireEvent.mouseMove(action, { clientX: 80, clientY: 100 });
    expect(action).toHaveAttribute('data-hover-suppressed', 'true');
    fireEvent.mouseMove(action, { clientX: 81, clientY: 200 });
    expect(action).not.toHaveAttribute('data-hover-suppressed');

    fireEvent.click(action, { detail: 1, clientX: 81, clientY: 200 });
    expect(action).toHaveAttribute('data-hover-suppressed', 'true');
    expect(action).toHaveAttribute('aria-expanded', 'false');
    fireEvent.mouseMove(action, { clientX: 82, clientY: 100 });
    expect(action).not.toHaveAttribute('data-hover-suppressed');

    // Keyboard-generated click does not initiate mouse hover suppression.
    fireEvent.click(action, { detail: 0 });
    expect(action).toHaveAttribute('aria-expanded', 'true');
    expect(action).not.toHaveAttribute('data-hover-suppressed');
    expect(action).toHaveFocus();
    expect(dailyNotesSidebarState.upcomingExpanded).toBe(false);
  });

  it('stays expanded across a remount that reuses the same DailyNotesSidebarState (e.g. switching sidebar tabs and back)', () => {
    const { vault, query, membershipSelector, workspace, pastMonthIso } = setupWithPastMonth();
    const dailyNotesSidebarState = new DailyNotesSidebarState();

    const { unmount } = renderList({ vault, query, membershipSelector, workspace, dailyNotesSidebarState });
    fireEvent.click(screen.getByText('Show earlier'));

    // Simulate a sidebar tab switch: DailyNotesList unmounts entirely
    // (Sidebar.tsx renders only the active tab's panel), then remounts
    // with the same, still-live DailyNotesSidebarState instance.
    unmount();
    renderList({ vault, query, membershipSelector, workspace, dailyNotesSidebarState });

    expect(screen.getByText(monthNameOf(pastMonthIso), { exact: false })).toBeInTheDocument();
  });

  it('renders already expanded when the state was seeded expanded (a restored session)', () => {
    const { vault, query, membershipSelector, workspace, pastMonthIso } = setupWithPastMonth();
    const dailyNotesSidebarState = new DailyNotesSidebarState();
    dailyNotesSidebarState.setEarlierExpanded(true);

    renderList({ vault, query, membershipSelector, workspace, dailyNotesSidebarState });

    expect(screen.getByText(monthNameOf(pastMonthIso), { exact: false })).toBeInTheDocument();
  });
});

describe('DailyNotesList — location actions (Reveal in Finder / Copy path)', () => {
  function setupPersistedDailyNote() {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const persisted = makeDailyNote('daily-1', dayInMonth(TODAY, 5), 'month');

    return { ...setup([persisted], [dailyNotesRoot, year, month]), persisted };
  }

  function buildRowActions(overrides: Partial<Record<string, unknown>> = {}) {
    const spies = {
      onOpenMenu: vi.fn(),
      onCloseMenu: vi.fn(),
      onArchiveNote: vi.fn(),
      onChangeNoteIcon: vi.fn(),
      onCreateTemplate: vi.fn(),
      onRevealPageInFinder: vi.fn(),
      onCopyPagePath: vi.fn(),
    };

    return { openMenuId: null, ...spies, ...overrides };
  }

  it('a persisted daily note row shows Reveal in Finder and a Copy path submenu (with As Markdown)', () => {
    const { vault, query, membershipSelector, workspace, persisted } =
      setupPersistedDailyNote();
    const rowActions = buildRowActions({ openMenuId: persisted.id });

    renderList({ vault, query, membershipSelector, workspace, rowActions });

    expect(screen.getByText('Reveal in Finder')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Copy path'));
    expect(screen.getByText('As Markdown')).toBeInTheDocument();
  });

  it('selecting Reveal in Finder calls onRevealPageInFinder with the page id', () => {
    const { vault, query, membershipSelector, workspace, persisted } =
      setupPersistedDailyNote();
    const rowActions = buildRowActions({ openMenuId: persisted.id });

    renderList({ vault, query, membershipSelector, workspace, rowActions });
    fireEvent.click(screen.getByText('Reveal in Finder'));

    expect(rowActions.onRevealPageInFinder).toHaveBeenCalledWith('daily-1');
  });

  it('selecting "As Markdown" calls onCopyPagePath with the page id and as-markdown format', () => {
    const { vault, query, membershipSelector, workspace, persisted } =
      setupPersistedDailyNote();
    const rowActions = buildRowActions({ openMenuId: persisted.id });

    renderList({ vault, query, membershipSelector, workspace, rowActions });
    fireEvent.click(screen.getByText('Copy path'));
    fireEvent.click(screen.getByText('As Markdown'));

    expect(rowActions.onCopyPagePath).toHaveBeenCalledWith('daily-1', 'as-markdown');
  });

  it('the virtual Today row never dispatches a location action — it has no menu at all', () => {
    const { vault, query, membershipSelector, workspace } = setup([], []);
    const rowActions = buildRowActions();

    renderList({ vault, query, membershipSelector, workspace, rowActions });

    expect(screen.queryByText('Reveal in Finder')).not.toBeInTheDocument();
  });
});

describe('DailyNotesList — emoji', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function setupDailyNote(icon: string | null) {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const date = dayInMonth(TODAY, 3) === TODAY ? dayInMonth(TODAY, 4) : dayInMonth(TODAY, 3);
    const base = makeDailyNote('daily-1', date, 'month');
    const note: Page = { ...base, metadata: { ...base.metadata, icon } };

    return { ...setup([note], [dailyNotesRoot, year, month]), note };
  }

  function rowOf(container: HTMLElement, note: Page) {
    return Array.from(container.querySelectorAll('.entry')).find((row) =>
      row.textContent?.includes(String(Number(note.name.slice(8))))
    )!;
  }

  it('a Daily Note with an emoji shows it in the row\'s trailing metadata slot (Show emoji on)', () => {
    writeShowDailyNoteEmoji(true);
    const { vault, query, membershipSelector, workspace, note } = setupDailyNote('🍄');

    const { container } = renderList({ vault, query, membershipSelector, workspace });

    const row = rowOf(container, note);
    expect(row.querySelector('.entry__meta')).toHaveTextContent('🍄');
    expect(row).toHaveClass('entry-hide-trailing-on-hover');
  });

  it('a Daily Note without an emoji keeps its current appearance (no trailing metadata)', () => {
    const { vault, query, membershipSelector, workspace, note } = setupDailyNote(null);

    const { container } = renderList({ vault, query, membershipSelector, workspace });

    expect(rowOf(container, note).querySelector('.entry__meta')).toBeNull();
  });

  it('its overflow menu exposes Change icon, and picking an emoji reports it for that page', () => {
    const { vault, query, membershipSelector, workspace, note } = setupDailyNote(null);
    const rowActions = {
      openMenuId: note.id,
      onOpenMenu: vi.fn(),
      onCloseMenu: vi.fn(),
      onArchiveNote: vi.fn(),
      onChangeNoteIcon: vi.fn(),
      onCreateTemplate: vi.fn(),
      onRevealPageInFinder: vi.fn(),
      onCopyPagePath: vi.fn(),
    };

    renderList({ vault, query, membershipSelector, workspace, rowActions });
    fireEvent.click(screen.getByText('Change icon'));
    fireEvent.click(screen.getByRole('button', { name: 'grinning face' }));

    expect(rowActions.onChangeNoteIcon).toHaveBeenCalledWith(note.id, '😀');
  });

  it('removing the emoji reports null for that page', () => {
    const { vault, query, membershipSelector, workspace, note } = setupDailyNote('🍄');
    const rowActions = {
      openMenuId: note.id,
      onOpenMenu: vi.fn(),
      onCloseMenu: vi.fn(),
      onArchiveNote: vi.fn(),
      onChangeNoteIcon: vi.fn(),
      onCreateTemplate: vi.fn(),
      onRevealPageInFinder: vi.fn(),
      onCopyPagePath: vi.fn(),
    };

    renderList({ vault, query, membershipSelector, workspace, rowActions });
    fireEvent.click(screen.getByText('Change icon'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove icon' }));

    expect(rowActions.onChangeNoteIcon).toHaveBeenCalledWith(note.id, null);
  });
});

describe("DailyNotesList — the side panel keeps its content preview", () => {
  function setupWithNote(overrides: { description?: string | null; markdown?: string }) {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const date = dayInMonth(TODAY, 3) === TODAY ? dayInMonth(TODAY, 4) : dayInMonth(TODAY, 3);
    const base = makeDailyNote('daily-1', date, 'month');
    const note: Page = {
      ...base,
      metadata: { ...base.metadata, description: overrides.description ?? null },
      source: { markdown: overrides.markdown ?? '' },
    };
    return setup([note], [dailyNotesRoot, year, month]);
  }

  it('an empty Daily Note reads "Start typing…" (not the date)', () => {
    const { vault, query, membershipSelector, workspace } = setupWithNote({});

    renderList({ vault, query, membershipSelector, workspace });

    // The persisted empty note + the virtual Today row.
    expect(screen.getAllByText('Start typing…').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\d{4}$/)).toBeNull();
  });

  it('a Daily Note with content shows the content preview, not the date', () => {
    const { vault, query, membershipSelector, workspace } = setupWithNote({ markdown: 'Meeting notes' });

    renderList({ vault, query, membershipSelector, workspace });

    expect(screen.getByText('Meeting notes')).toBeInTheDocument();
  });

  it('keeps the description literal and takes precedence over projected body content', () => {
    const { vault, query, membershipSelector, workspace } = setupWithNote({ description: '**Literal**', markdown: '**Body**' });
    renderList({ vault, query, membershipSelector, workspace });
    expect(screen.getByText('**Literal**')).toBeInTheDocument();
    expect(screen.queryByText('Body')).toBeNull();
  });

  it('skips a table and projects the first meaningful body line as a string', () => {
    const { vault, query, membershipSelector, workspace } = setupWithNote({ markdown: '| A | B |\n| --- | --- |\n| one | two |\n\n**Meeting** notes\nNext line' });
    renderList({ vault, query, membershipSelector, workspace });
    expect(screen.getByText('Meeting notes').childElementCount).toBe(0);
    expect(screen.queryByText('Next line')).toBeNull();
  });

  it('a Daily Note with a description shows the description', () => {
    const { vault, query, membershipSelector, workspace } = setupWithNote({ description: 'Planning day' });

    renderList({ vault, query, membershipSelector, workspace });

    expect(screen.getByText('Planning day')).toBeInTheDocument();
  });
});

describe('DailyNotesList — Show emoji setting', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function setupDailyNotes() {
    const dailyNotesRoot = makeFolder('root', `${ROOT}/Daily Notes`, null);
    const year = makeFolder('year', `${ROOT}/Daily Notes/${TODAY_YEAR}`, 'root');
    const month = makeMonthFolder('month', TODAY, 'year');
    const dayA = dayInMonth(TODAY, 3) === TODAY ? dayInMonth(TODAY, 4) : dayInMonth(TODAY, 3);
    const dayB = dayInMonth(TODAY, 9) === TODAY ? dayInMonth(TODAY, 10) : dayInMonth(TODAY, 9);
    const withEmoji = makeDailyNote('daily-a', dayA, 'month');
    const noteA: Page = { ...withEmoji, metadata: { ...withEmoji.metadata, icon: '🍄' } };
    const plain = makeDailyNote('daily-b', dayB, 'month');
    return { ...setup([noteA, plain], [dailyNotesRoot, year, month]), noteA, plain };
  }
  const rowOf = (container: HTMLElement, note: Page) =>
    Array.from(container.querySelectorAll('.entry')).find((row) =>
      row.textContent?.includes(String(Number(note.name.slice(8))))
    )!;

  it('is off when nothing is stored: no Daily Note row shows its emoji', () => {
    const { vault, query, membershipSelector, workspace, noteA } = setupDailyNotes();

    const { container } = renderList({ vault, query, membershipSelector, workspace });

    expect(rowOf(container, noteA).querySelector('.entry__meta')).toBeNull();
    expect(container).not.toHaveTextContent('🍄');
  });

  it('shows the emoji of a Daily Note that has one when it is on, and nothing for one that has none', () => {
    writeShowDailyNoteEmoji(true);
    const { vault, query, membershipSelector, workspace, noteA, plain } = setupDailyNotes();

    const { container } = renderList({ vault, query, membershipSelector, workspace });

    expect(rowOf(container, noteA).querySelector('.entry__meta')).toHaveTextContent('🍄');
    expect(rowOf(container, plain).querySelector('.entry__meta')).toBeNull();
  });

  it('updates the rows at once when the setting changes, with no remount', () => {
    const { vault, query, membershipSelector, workspace, noteA } = setupDailyNotes();
    const { container } = renderList({ vault, query, membershipSelector, workspace });
    expect(container).not.toHaveTextContent('🍄');

    act(() => writeShowDailyNoteEmoji(true));
    expect(rowOf(container, noteA).querySelector('.entry__meta')).toHaveTextContent('🍄');

    act(() => writeShowDailyNoteEmoji(false));
    expect(container).not.toHaveTextContent('🍄');
  });

  it('only hides it in the list: the note\'s own emoji is unchanged', () => {
    const { vault, query, membershipSelector, workspace, noteA } = setupDailyNotes();

    renderList({ vault, query, membershipSelector, workspace });

    expect(vault.getPage(noteA.id)?.metadata.icon).toBe('🍄');
  });

  it('keeps the row\'s Change icon picker aware of the hidden emoji: Remove icon is still offered', () => {
    const { vault, query, membershipSelector, workspace, noteA } = setupDailyNotes();
    const rowActions = {
      openMenuId: noteA.id,
      onOpenMenu: vi.fn(),
      onCloseMenu: vi.fn(),
      onArchiveNote: vi.fn(),
      onChangeNoteIcon: vi.fn(),
      onCreateTemplate: vi.fn(),
      onRevealPageInFinder: vi.fn(),
      onCopyPagePath: vi.fn(),
    };

    renderList({ vault, query, membershipSelector, workspace, rowActions });
    fireEvent.click(screen.getByText('Change icon'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove icon' }));

    expect(rowActions.onChangeNoteIcon).toHaveBeenCalledWith(noteA.id, null);
  });
});
