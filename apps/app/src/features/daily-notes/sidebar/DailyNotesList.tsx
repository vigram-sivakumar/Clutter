import { useResourceIconUpload } from '@features/notes/helpers/ResourceIconUploadContext';
import { projectDailyNoteSelection } from '@features/markdown/render/projectInlineText';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { Folder } from '@core/vault/models';
import { DailyNotePath } from '@core/vault/ingest/DailyNotePath';
import type { VaultQuery } from '@core/vault/queries/VaultQuery';
import type { Vault } from '@core/vault/models';
import type { Workspace } from '@core/workspace/Workspace';
import type { DailyNotesSidebarState } from '@core/application/daily-notes/DailyNotesSidebarState';
import { useDailyNotesSidebarState } from '@app/hooks/useDailyNotesSidebarState';
import type { EffectivePage } from '@core/application/page/EffectivePageState';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import { Section } from '@app/layouts/sidebar/section/Section';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import { formatDate, isCurrentYear, isToday } from '@shared/helpers/time';
import { toISODate } from '@shared/helpers/time/helpers/toISODate';
import type { ISODate } from '@shared/helpers/time/types';
import {
  getDailyNotePreviewLabel,
  getPageDisplayLabelStyle,
} from '@core/presentation/getPageDisplayLabel';

import { DailyNote } from './DailyNote';
import { buildResourceActionMenu } from '@core/presentation/resourceActions/buildResourceActionMenu';
import { buildPageSharedMenuHandlers } from '@features/notes/helpers/buildPageMenuHandlers';
import { Entry } from '@components/entry/Entry';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';
import { useShowDailyNoteEmoji } from '@shared/helpers/showDailyNoteEmojiPreference';
import type {
  ResolveTag,
  ResolveWikiLink,
} from '@features/markdown/editor/MarkdownEditor';
import type { ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';
import { scrollRowIntoView } from '@shared/helpers/scrollRowIntoView';
import './DailyNotesList.css';

/**
 * Imperative handle exposed via ref so a Calendar-driven date open (see
 * Sidebar.DailyNotes.tsx) can bring the corresponding row into view after
 * opening it — the calendar and this list are independent siblings with no
 * other shared channel (see DailyNotesShortcuts.tsx), so this is the one
 * seam for that coordination rather than threading scroll state through
 * Workspace or a prop both sides would need to poll.
 */
export interface DailyNotesListHandle {
  scrollToDate(date: ISODate | string): void;
}

interface RealMonthSection {
  monthFolder: Folder;
  monthIsoDate: ISODate;
}

// A rendered month section — monthFolder is null for a not-yet-materialized
// month (ADR-023): a Daily Note draft can be a member of Daily Notes before
// its year/month folder chain exists on disk, so this section has nothing
// to open/collapse (no Folder to toggle) but still groups by the same
// month convention every real section uses.
interface RenderedMonthSection {
  monthFolder: Folder | null;
  monthIsoDate: ISODate;
  pages: TimelineEntry[];
}

// A page-shaped timeline row. Real and draft entries come straight from
// MembershipSelector; isVirtual marks the one synthetic exception built by
// buildVirtualTodayEntry, so click routing can tell the two apart without
// a second, parallel entry type.
type TimelineEntry = EffectivePage & { isVirtual?: boolean };

/**
 * Single owner of "which Daily Note row's overflow menu is open," supplied
 * by Sidebar.DailyNotes.tsx — the same ownership pattern as FolderTree's
 * SidebarRowActions, narrowed to what a Daily Note row actually supports:
 * no rename at all (draft or persisted — see the daily-note canonical actions),
 * no folder actions (month/year folders aren't user-managed here).
 */
export interface DailyNoteRowActions {
  openMenuId: string | null;
  onOpenMenu(id: string): void;
  onCloseMenu(): void;

  /**
   * No onDeleteNote — the daily-note canonical actions never include a
   * 'delete' item (deletion-UX product decision: permanent Delete is
   * withdrawn from every ordinary workspace resource, and this row never
   * renders an archived Daily Note), so there is no dispatch target for it.
   */
  onArchiveNote(pageId: string): void;
  /** Sets (or, with `null`, clears) the Daily Note's emoji — the same `icon` metadata write a Note's uses. */
  onChangeNoteIcon(pageId: string, emoji: string | null): void;
  /** Opens the Create template dialog for this Daily Note — a generic-named copy as a new Template; the note itself is untouched. */
  onCreateTemplate(pageId: string): void;
  /**
   * Location-actions pipeline (`core/presentation/
   * getLocationPathRepresentations.ts`) — a Daily Note is a `Page`, same as
   * an ordinary Note, so this dispatches through the exact same
   * `getLocationPathRepresentations`/`revealInFinder` implementation
   * Sidebar.Notes.tsx's `onRevealPageInFinder`/`onCopyPagePath` use, just
   * wired here for this list's own row menus. Never reachable for the
   * virtual "Today" placeholder row (renderPages below never wires a menu
   * for `entry.isVirtual`) or a draft — the canonical menu
   * returns an empty item list entirely for `isDraft` (unlike the topbar's
   * disabled-not-omitted convention), so there is no row to click at all.
   */
  onRevealPageInFinder(pageId: string): void;
  onCopyPagePath(pageId: string, format: LocationPathFormat): void;
}

interface DailyNotesListProps {
  // Folders only — year/month folders have no draft concept (ARCHITECTURE_RULES.md rule 13).
  vault: Vault;
  query: VaultQuery;
  // ADR-023: the single owner of "is this a Daily Note" — identity-driven
  // (page.type), never inferred from folder hierarchy. This is what lets a
  // Daily Note draft with no month folder yet still resolve as a member
  // here, instead of only ever being reachable through an existing
  // year/month folder the way membership was previously determined.
  membershipSelector: MembershipSelector;
  workspace: Workspace;
  /**
   * Owner of the "Show earlier" / "Show upcoming" expansion (ADR-035 §2) —
   * outlives this component's unmount on a sidebar-tab switch, and is
   * persisted across restarts by WorkspaceSessionStore.
   */
  dailyNotesSidebarState: DailyNotesSidebarState;
  onOpen(pageId: string): void;
  /**
   * A draft has no Vault entry yet, so onOpen() (PageOperations.open(),
   * which requires one) would throw for it — it's already open via
   * openAtPath(), so clicking it again is a re-select, not a fresh open.
   * Same reasoning as FolderTree's onDraftPageClick.
   */
  onOpenDraft(pageId: string): void;
  /**
   * Opens (creating a draft if needed) the Daily Note for an arbitrary
   * date — the same call Application.openFallbackPage() makes for today
   * at boot (via Sidebar.tsx). Used only for the virtual Today row's
   * click, since it has no real page/draft id yet to route through
   * onOpen/onOpenDraft.
   */
  onOpenDate(date: string): void;
  /** Overflow-menu/rename wiring — see DailyNoteRowActions. */
  rowActions?: DailyNoteRowActions;
  /** Same injected resolution boundary the page editor uses — see Note's own prop doc comment. */
  resolveWikiLink?: ResolveWikiLink;
  resolveTag?: ResolveTag;
  resolveEmbed?: ResolvePageEmbed;
}

function collectRealMonthSections(
  vault: Vault,
  query: VaultQuery
): RealMonthSection[] {
  const root = vault.getReservedFolder('daily-notes');

  if (!root) {
    return [];
  }

  const sections: RealMonthSection[] = [];

  for (const yearFolder of query.getChildFolders(root.id)) {
    for (const monthFolder of query.getChildFolders(yearFolder.id)) {
      // A year/month folder pair that doesn't match the Daily Notes
      // naming convention (e.g. a user-created "08" instead of "August")
      // has no month section to render — skip it rather than letting
      // monthIsoFromFolderNames' throw crash the whole sidebar. The
      // Markdown files underneath are untouched; they're just not
      // eligible for month-section grouping under an unrecognized name.
      let monthIsoDate: RealMonthSection['monthIsoDate'];

      try {
        monthIsoDate = DailyNotePath.monthIsoFromFolderNames(
          yearFolder.name,
          monthFolder.name
        );
      } catch {
        continue;
      }

      sections.push({ monthFolder, monthIsoDate });
    }
  }

  return sections;
}

// The month an "unplaced" (folderId: null) Daily Note entry belongs to,
// derived from its own date rather than a folder — entry.name is the
// filename-derived ISODate for every Daily Note, draft or persisted alike
// (PageOperations.resolveDraftTarget defaults an untitled Daily Note
// draft's title to the same deriveNameFromPath the persisted filename
// uses), so this is the same convention DailyNote's own date/isToday
// props already rely on, not a new one.
function monthIsoDateFromDailyNoteName(name: string): ISODate {
  return `${name.slice(0, 7)}-01`;
}

// Ascending — the whole list is one chronological timeline, oldest first;
// a month heading is only a visual marker inserted where the timeline
// crosses into a new month, never an independently ordered container.
function sortRenderedSections(
  sections: RenderedMonthSection[]
): RenderedMonthSection[] {
  return sections.sort((a, b) => a.monthIsoDate.localeCompare(b.monthIsoDate));
}

// Application.openFallbackPage() unconditionally opens/reuses a draft for
// today at boot, which is how today's row already appears in the common
// case (it flows through membershipSelector.getDailyNoteChildPages like
// any other draft) — but that call is fire-and-forget, so there's a real
// window where DailyNotesList can render before it resolves. This
// synthetic, render-only entry closes that gap without touching
// PageOperations/Vault/drafts: it never gets a real id, is never
// persisted, and simply stops being built once a real page/draft for
// today exists.
function buildVirtualTodayEntry(
  todayIso: ISODate,
  folderId: string | null
): TimelineEntry {
  return {
    id: `virtual-today:${todayIso}`,
    type: 'daily-note',
    folderId,
    isDraft: true,
    isTemplate: false,
    name: todayIso,
    description: null,
    markdown: '',
    icon: null,
    favorite: false,
    cover: null,
    coverHidden: false,
    coverPositionAbove: 50,
    createdAt: null,
    updatedAt: null,
    archivedAt: null,
    isVirtual: true,
  };
}

// A month in the current year needs no year suffix (the calendar already
// establishes it); any other year — past or future — carries its own year
// right in the heading (e.g. "March 2027", "November 2025") instead of a
// separate year-level heading, which would add a hierarchy level this list
// deliberately stays flat without.
function formatMonthSectionTitle(monthIsoDate: ISODate): string {
  return isCurrentYear(monthIsoDate)
    ? formatDate(monthIsoDate, 'monthLong')
    : formatDate(monthIsoDate, 'monthYear');
}

export const DailyNotesList = forwardRef<
  DailyNotesListHandle,
  DailyNotesListProps
>(function DailyNotesList(
  {
    vault,
    query,
    membershipSelector,
    workspace,
    dailyNotesSidebarState,
    onOpen,
    onOpenDraft,
    onOpenDate,
    rowActions,
    resolveWikiLink,
    resolveTag,
    resolveEmbed,
  },
  ref
) {
  // Row DOM nodes keyed by date (entry.name), so scrollToDate can find a
  // row without every row needing an id/ref prop threaded in from outside.
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  // A date scrollToDate couldn't reach yet because its section was still
  // collapsed — expanding is a state update, so the row doesn't exist in
  // rowRefs until the next render; the effect below picks this up once it
  // does.
  const pendingScrollDateRef = useRef<string | null>(null);

  // Owned by DailyNotesSidebarState (ADR-035 §2), not local state — so
  // the expansion survives this component unmounting on a sidebar-tab
  // switch, and is persisted across restarts by WorkspaceSessionStore.
  const sidebarState = useDailyNotesSidebarState(dailyNotesSidebarState);
  const isUpcomingExpanded = sidebarState.upcomingExpanded;
  const isEarlierExpanded = sidebarState.earlierExpanded;
  // WebKit can retain :hover after the disclosure moves during a click.
  // Suppress only that visual state until the mouse actually moves over it.
  const [earlierHoverResetAt, setEarlierHoverResetAt] = useState<{ x: number; y: number } | null>(null);
  // The Show emoji setting (off by default): whether a row shows its note's emoji.
  const showEmoji = useShowDailyNoteEmoji();
  const uploadIcon = useResourceIconUpload();

  const sectionsByMonth = new Map<ISODate, RenderedMonthSection>();

  for (const { monthFolder, monthIsoDate } of collectRealMonthSections(
    vault,
    query
  )) {
    sectionsByMonth.set(monthIsoDate, {
      monthFolder,
      monthIsoDate,
      pages: membershipSelector.getDailyNoteChildPages(monthFolder.id),
    });
  }

  // Unplaced entries (ADR-023) — folded into whichever real month section
  // already covers their date, if any, otherwise rendered as their own
  // folder-less section. In practice at most one such entry exists at a
  // time: draft accumulation is prevented one layer down, at creation time
  // (PageOperations.openAtPath's findReusableDraftId).
  for (const page of membershipSelector.getDailyNoteChildPages(null)) {
    const monthIsoDate = monthIsoDateFromDailyNoteName(page.name);
    const existing = sectionsByMonth.get(monthIsoDate);

    if (existing) {
      existing.pages = [...existing.pages, page];
    } else {
      sectionsByMonth.set(monthIsoDate, {
        monthFolder: null,
        monthIsoDate,
        pages: [page],
      });
    }
  }

  // Today must always be represented (existing behavior — see
  // Application.openFallbackPage). Fold in the virtual entry here, before
  // sorting/filtering, so it's indistinguishable from a real entry to
  // every step that follows.
  const todayIso = toISODate(new Date());
  const currentMonthIso = monthIsoDateFromDailyNoteName(todayIso);
  const currentMonthDraftSection = sectionsByMonth.get(currentMonthIso);
  const hasTodayEntry =
    currentMonthDraftSection?.pages.some((page) => isToday(page.name)) ?? false;

  if (!hasTodayEntry) {
    const virtualToday = buildVirtualTodayEntry(
      todayIso,
      currentMonthDraftSection?.monthFolder?.id ?? null
    );

    if (currentMonthDraftSection) {
      currentMonthDraftSection.pages = [
        ...currentMonthDraftSection.pages,
        virtualToday,
      ];
    } else {
      sectionsByMonth.set(currentMonthIso, {
        monthFolder: null,
        monthIsoDate: currentMonthIso,
        pages: [virtualToday],
      });
    }
  }

  // Months run oldest to newest (a month heading is only a visual marker at
  // each month boundary, never an independent ordering container), and days
  // within a month now run the same direction — oldest to newest. No
  // current-month/current-year/other-years partitioning.
  const sections = sortRenderedSections(Array.from(sectionsByMonth.values()))
    .map((section) => ({
      ...section,
      pages: section.pages.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    // A month section with no Daily Notes in it has nothing to show — a
    // permanent presentation rule, independent of how the month folder
    // itself came to exist (always materialized at persist time, per
    // DailyNoteService.ensureFolderChain — ADR-019).
    .filter(({ pages }) => pages.length > 0);

  // The calendar above this list already identifies the current month, so
  // its rows render directly, unheaded — "current" is a lookup against the
  // chronological timeline, not a sorting rule. Months after it are
  // "Upcoming" (kept in the timeline's ascending order, so the nearest
  // future month is first); months before it are "Earlier" (reversed from
  // the timeline's ascending order, so the nearest past month is first).
  const currentMonthSection = sections.find(
    (section) => section.monthIsoDate === currentMonthIso
  );
  const upcomingSections = sections.filter(
    (section) => section.monthIsoDate > currentMonthIso
  );
  const earlierSections = sections
    .filter((section) => section.monthIsoDate < currentMonthIso)
    .reverse();

  const visiblePages = [
    ...(isEarlierExpanded ? earlierSections.flatMap(section => section.pages) : []),
    ...(currentMonthSection?.pages ?? []),
    ...(isUpcomingExpanded ? upcomingSections.flatMap(section => section.pages) : []),
  ];
  // Dates are the existing logical timeline identity, including virtual Today.
  const activeEntry = visiblePages.find(entry => entry.id === workspace.activePageId);
  const navigation = useRovingNavigation(visiblePages.map(entry => entry.name), activeEntry?.name ?? '', 'vertical', {
    rowControls: true, recoverFocus: { enabled: () => !hasModalOverlay() },
  });

  useImperativeHandle(
    ref,
    () => ({
      scrollToDate(date: string) {
        const needsUpcomingExpand =
          !isUpcomingExpanded &&
          upcomingSections.some((section) =>
            section.pages.some((page) => page.name === date)
          );
        const needsEarlierExpand =
          !isEarlierExpanded &&
          earlierSections.some((section) =>
            section.pages.some((page) => page.name === date)
          );

        if (needsUpcomingExpand || needsEarlierExpand) {
          // The row for `date` doesn't exist in rowRefs until the expand
          // triggered below has rendered it — the effect that watches
          // pendingScrollDateRef finishes the job once it does.
          pendingScrollDateRef.current = date;

          if (needsUpcomingExpand) {
            sidebarState.setUpcomingExpanded(true);
          }

          if (needsEarlierExpand) {
            sidebarState.setEarlierExpanded(true);
          }

          return;
        }

        const node = rowRefs.current.get(date);

        if (node) {
          scrollRowIntoView(node);
        }
      },
    }),
    [upcomingSections, earlierSections, isUpcomingExpanded, isEarlierExpanded, sidebarState]
  );

  useEffect(() => {
    const date = pendingScrollDateRef.current;

    if (!date) {
      return;
    }

    const node = rowRefs.current.get(date);

    if (node) {
      pendingScrollDateRef.current = null;
      scrollRowIntoView(node);
    }
  });

  const renderMonthSections = (monthSections: RenderedMonthSection[]) =>
    monthSections.map((section) => {
      const key = section.monthFolder?.id ?? `unplaced:${section.monthIsoDate}`;

      return (
        <Section
          key={key}
          hasHeader
          title={formatMonthSectionTitle(section.monthIsoDate)}
        >
          {renderPages(section.pages)}
        </Section>
      );
    });

  const renderPages = (pages: TimelineEntry[]) =>
    pages.map((entry) => {
      const label = getDailyNotePreviewLabel(entry, (selection, markdown) =>
        projectDailyNoteSelection(selection, markdown, { resolveWikiLink, resolveTag, resolveEmbed }));

      return (
        <div
          key={entry.id}
          ref={(node) => {
            if (node) {
              rowRefs.current.set(entry.name, node);
            } else {
              rowRefs.current.delete(entry.name);
            }
          }}
        >
          <DailyNote
            rowNavigation={navigation.rowProps(entry.name)}
            title={label.text}
            titleStyle={getPageDisplayLabelStyle(label)}
            date={entry.name}
            isToday={isToday(entry.name)}
            emoji={entry.icon}
            iconImage={entry.iconImage}
            locked={entry.locked === true}
            // The Show emoji preference hides the drawn emoji only: the note's `icon` and the row's Change icon picker
            // (which still offers Remove for it) are untouched.
            showEmoji={showEmoji}
            selected={workspace.activePageId === entry.id}
            onClick={() => {
              if (entry.isVirtual) {
                return onOpenDate(entry.name);
              }

              return entry.isDraft ? onOpenDraft(entry.id) : onOpen(entry.id);
            }}
            menuItems={
              rowActions && !entry.isVirtual
                ? buildResourceActionMenu(
                    'daily-note',
                    { isDraft: entry.isDraft, status: 'active', isLocked: entry.locked === true },
                    'sidebar'
                  )
                : undefined
            }
            menuOpen={rowActions?.openMenuId === entry.id}
            onMenuOpenChange={
              rowActions && !entry.isVirtual
                ? (open) =>
                    open
                      ? rowActions.onOpenMenu(entry.id)
                      : rowActions.onCloseMenu()
                : undefined
            }
            onUploadIcon={rowActions && !entry.isVirtual && !entry.isDraft && uploadIcon ? path => uploadIcon('page', entry.id, path) : undefined}
            onChangeIcon={
              rowActions && !entry.isVirtual && !entry.isDraft
                ? (emoji) => rowActions.onChangeNoteIcon(entry.id, emoji)
                : undefined
            }
            onMenuSelect={
              rowActions && !entry.isVirtual
                ? (id) =>
                    buildPageSharedMenuHandlers(rowActions, entry.id)[id]?.()
                : undefined
            }
          />
        </div>
      );
    });

  return (
    <Section contentProps={navigation.groupProps}>
      {isEarlierExpanded && renderMonthSections(earlierSections)}

      {earlierSections.length > 0 && (
        <Entry
          className="daily-notes-earlier-disclosure"
          hideTrailingOnHover={false}
          trailing={
            <Button
              className="daily-notes-earlier-disclosure__action"
              variant="ghost"
              interaction="subtle"
              size="xs"
              leading={<AppIcon icon="arrowUp" />}
              aria-expanded={isEarlierExpanded}
              data-hover-suppressed={earlierHoverResetAt !== null || undefined}
              onClick={(event) => {
                if (event.detail > 0) {
                  setEarlierHoverResetAt({ x: event.clientX, y: event.clientY });
                }
                sidebarState.setEarlierExpanded(!isEarlierExpanded);
              }}
              onMouseMove={(event) => {
                if (earlierHoverResetAt &&
                  (event.clientX !== earlierHoverResetAt.x || event.clientY !== earlierHoverResetAt.y)) {
                  setEarlierHoverResetAt(null);
                }
              }}
            >
              {isEarlierExpanded ? 'Hide earlier' : 'Show earlier'}
            </Button>
          }
        >
          <span className="daily-notes-earlier-disclosure__divider" aria-hidden="true" />
        </Entry>
      )}

      {currentMonthSection && renderPages(currentMonthSection.pages)}

      {upcomingSections.length > 0 && (
        <Entry
          className="tertiary"
          leading={<AppIcon icon="arrowDown" />}
          onClick={() => sidebarState.setUpcomingExpanded(!isUpcomingExpanded)}
        >
          {isUpcomingExpanded ? 'Hide upcoming' : 'Show upcoming'}
        </Entry>
      )}

      {isUpcomingExpanded && renderMonthSections(upcomingSections)}
    </Section>
  );
});
