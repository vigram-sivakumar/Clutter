import type { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import { resolveEffectivePageDates } from '@core/vault/models/effectivePageDates';
import type { GraphEdge } from '@core/vault/models/graph/GraphEdge';
import type { TaskOccurrence } from '@core/vault/models/occurrences';
import type { BodySnapshot, SourcedTask, EffectivePageState } from '@core/application/page/EffectivePageState';
import type { SourceRange } from '@core/presentation/getTagOccurrenceRanges';
import { DailyNotePath } from '@core/vault/ingest/DailyNotePath';
import { isValidCalendarDate } from '@shared/helpers/time/helpers/isValidCalendarDate';
import { canPreviewReference, extractReferenceLine } from './extractReferenceLine';
import { tableCellForRange } from '@core/presentation/tableCellContext';
import { tagParser } from '@core/vault/ingest/tag/tagParser';
import {
  getPageDisplayLabel,
  toPageDisplayLabelInput,
} from '@core/presentation/getPageDisplayLabel';

/** One line of a source page that references the open page, once, however many times it does. */
export interface PageReference {
  readonly page: Page;
  readonly snapshot: BodySnapshot;
  /** Current display title; durable page retains path and grouping identity. */
  readonly title: string;
  /** Offset where the line starts: with the page, the identity of this entry. */
  readonly lineFrom: number;
  /** Every place on this line that links to or embeds the open page, in document order. */
  readonly ranges: readonly SourceRange[];
  /**
   * The referencing line, and only that line, as its own document — what the entry's read-only editor preview
   * renders. `null` when it should not be previewed in the editor (it is empty or very long; see
   * `extractReferenceLine`): the entry then shows `excerpt` as plain text instead.
   */
  readonly line: string | null;
  /** Table cell context uses the shared inline cell painter, not block Markdown. */
  readonly cell?: true;
  /** The referencing line, trimmed of its list/heading marker — the plain-text fallback for `line`. */
  readonly excerpt: string;
  /** Present when this entry is a task surfaced under the Daily Note matching its due date. */
  readonly task?: SourcedTask;
  /** The page containing the task line; differs from `page` when grouped under its due-date Daily Note. */
  readonly sourcePage?: Page;
}

/** A task that references the open page, with the page its line lives in. */
export interface TaskReference {
  readonly task: SourcedTask;
  readonly page: Page;
  readonly title: string;
}

export interface PageReferences {
  /**
   * Tasks whose own line links to or embeds the open page. When the open page is a Daily Note, also includes
   * every active task due on that date, regardless of whether it links to the Daily Note. Ordered open dated,
   * open undated, then completed; ties go to the most recently modified source note.
   */
  readonly tasks: readonly TaskReference[];
  /**
   * Notes that reference the open page from outside a task line (a note whose only references are tasks is
   * represented by those task entries, not listed again), most recently modified first, then A–Z by title; a page's own lines stay in document order.
   */
  readonly notes: readonly PageReference[];
  /** Daily notes that reference the open page from outside a task line, newest first. */
  readonly dailyNotes: readonly PageReference[];
}

const NONE: PageReferences = { tasks: [], notes: [], dailyNotes: [] };

/**
 * Presentation of the effective incoming relationship sources. For Daily Notes, the Tasks
 * group also includes the same effective task dataset as the Tasks sidebar/collection.
 *
 * Identity is the stable page id throughout (never a title or a path). A source that is the page itself, or
 * lives in Templates (a template's content is raw material, not a note — the same rule `Vault.tasks()` applies),
 * is not a reference.
 */
export function getPageReferences(vault: Vault, pageId: string, effective: EffectivePageState): PageReferences {
  const openPage = vault.getPage(pageId);

  if (!openPage) {
    return NONE;
  }

  const titleOf = (page: Page) => getPageDisplayLabel(effective.getPage(page.id) ?? toPageDisplayLabelInput(page)).text;

  const tasks: TaskReference[] = [];
  const notes: PageReference[] = [];
  const dailyNotes: PageReference[] = [];

  for (const { snapshot, edges: sourceEdges } of effective.getIncomingReferences(pageId)) {
    const source = vault.getPage(snapshot.pageId);
    if (!source) continue;
    const title = titleOf(source);

    // A task references the page when a link or embed to it sits inside the task's own line.
    const referencingTasks = effective.getBodyAnalysis(snapshot).tasks.filter((task) =>
      sourceEdges.some((edge) => isEdgeWithin(edge, task))
    );

    for (const occurrence of referencingTasks) {
      const task: SourcedTask = { ...occurrence, snapshot, ...(source.metadata.locked && { sourceLocked: true }) };
      tasks.push({ task, page: source, title });

      // A due date also associates the task with that date's Daily Note. Keep the original task reference
      // above; this is an additional appearance in Daily Notes, not a move or replacement.
      if (task.dueDate && isValidCalendarDate(task.dueDate)) {
        const [year, month, day] = task.dueDate.split('-').map(Number);
        const dailyNotePath = DailyNotePath.absoluteFrom(vault.root, new Date(year!, month! - 1, day!));
        const dueDateNote = vault.getPageByPath(dailyNotePath);

        // A task created in the matching Daily Note is already part of that note's own content.
        if (
          dueDateNote?.type === 'daily-note' &&
          dueDateNote.id !== source.id &&
          !vault.isPageEffectivelyArchived(dueDateNote)
        ) {
          dailyNotes.push({
            page: dueDateNote,
            title: titleOf(dueDateNote),
            sourcePage: source,
            snapshot,
            task,
            lineFrom: task.startOffset ?? 0,
            ranges: task.startOffset !== undefined && task.endOffset !== undefined
              ? [{ from: task.startOffset, to: task.endOffset }]
              : [],
            line: task.text,
            excerpt: task.text,
          });
        }
      }
    }

    // The source is also listed as a note only for references that are not on a task line — those are already
    // the task entries, and nothing is listed twice. Its excerpt and its reveal come from those references.
    const noteEdges = sourceEdges.filter((edge) => !referencingTasks.some((task) => isEdgeWithin(edge, task)));

    if (noteEdges.length > 0) {
      const markdown = snapshot.markdown;
      const ranges = toRanges(noteEdges);

      // One entry per parsed cell or ordinary line; never group adjacent cells together.
      const tree = markdown.includes('|') ? tagParser.parse(markdown) : undefined;
      const byContext = new Map<number, { line: string | null; ranges: SourceRange[]; cellText?: string }>();
      for (const range of ranges) {
        const cell = tableCellForRange(tree, range);
        const cellText = cell ? markdown.slice(cell.from, cell.to).trim() : undefined;
        const context = cell && cellText !== undefined
          ? { from: cell.from, text: canPreviewReference(cellText) ? cellText : null }
          : extractReferenceLine(markdown, range.from);
        const existing = byContext.get(context.from);
        if (existing) existing.ranges.push(range);
        else byContext.set(context.from, { line: context.text, ranges: [range], cellText });
      }

      for (const [lineFrom, { line, ranges: lineRanges, cellText }] of byContext) {
        (source.type === 'daily-note' ? dailyNotes : notes).push({
          page: source,
          title,
          snapshot,
          lineFrom,
          ranges: lineRanges,
          line,
          ...(cellText !== undefined && { cell: true as const }),
          excerpt: cellText ?? toExcerpt(markdown, lineRanges),
        });
      }
    }
  }

  // On a Daily Note, Tasks references also show every active task due on that date.
  // EffectivePageState.getTasks() includes the Tasks Inbox and other active pages, while excluding Templates and Archive.
  // Tasks written directly in this Daily Note are already visible in its content.
  if (openPage.type === 'daily-note' && isValidCalendarDate(openPage.name)) {
    // Preserve the existing source-page/offset identity (including missing offsets).
    const included = new Set(tasks.map(({ task }) => taskPositionKey(task)));
    for (const task of effective.getTasks()) {
      if (task.dueDate !== openPage.name || task.sourcePageId === openPage.id) {
        continue;
      }

      const sourcePage = vault.getPage(task.sourcePageId);

      if (!sourcePage || vault.isPageEffectivelyArchived(sourcePage)) {
        continue;
      }

      const key = taskPositionKey(task);
      if (!included.has(key)) {
        included.add(key);
        tasks.push({ task, page: sourcePage, title: titleOf(sourcePage) });
      }
    }
  }

  return {
    tasks: tasks.sort(byTaskOrder),
    notes: notes.sort(byModifiedThenTitle),
    dailyNotes: dailyNotes.sort(byDateNewestFirst),
  };
}

// A list, task, quote or heading marker at the start of a line is structure, not context.
const LINE_MARKER = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>+\s*|#{1,6}\s+)/;

/** The line holding the first reference, as the context to show beside the source page's title. */
function toExcerpt(markdown: string, ranges: readonly SourceRange[]): string {
  const first = ranges[0];

  if (!first) {
    return '';
  }

  const start = markdown.lastIndexOf('\n', first.from - 1) + 1;
  const end = markdown.indexOf('\n', first.from);

  return markdown
    .slice(start, end === -1 ? markdown.length : end)
    .replace(LINE_MARKER, '')
    .trim();
}

/** The edges' offsets, deduplicated and in document order; an edge without a range reveals nothing. */
function toRanges(edges: readonly GraphEdge[]): readonly SourceRange[] {
  const ranges = new Map<string, SourceRange>();

  for (const edge of edges) {
    if (edge.startOffset !== undefined && edge.endOffset !== undefined) {
      ranges.set(`${edge.startOffset}:${edge.endOffset}`, { from: edge.startOffset, to: edge.endOffset });
    }
  }

  return [...ranges.values()].sort((a, b) => a.from - b.from);
}

function taskPositionKey(task: TaskOccurrence): string {
  return JSON.stringify([task.sourcePageId, task.startOffset]);
}

function isEdgeWithin(edge: GraphEdge, task: TaskOccurrence): boolean {
  return (
    edge.startOffset !== undefined &&
    edge.endOffset !== undefined &&
    task.startOffset !== undefined &&
    task.endOffset !== undefined &&
    edge.startOffset >= task.startOffset &&
    edge.endOffset <= task.endOffset
  );
}

// ISO dates and timestamps sort lexicographically. `Array.prototype.sort` is stable, so anything still tied
// keeps its source order.

/** Newest first; a page with no `modified` stamp sorts last. */
function byModifiedDesc(a: Page, b: Page): number {
  const left = resolveEffectivePageDates(a).updatedAt;
  const right = resolveEffectivePageDates(b).updatedAt;

  if (left === right) {
    return 0;
  }

  if (left === null) {
    return 1;
  }

  if (right === null) {
    return -1;
  }

  return left < right ? 1 : -1;
}

/** Oldest first; no date sorts last. */
function byDateAsc(a: string | undefined, b: string | undefined): number {
  if (a === b) {
    return 0;
  }

  if (a === undefined) {
    return 1;
  }

  if (b === undefined) {
    return -1;
  }

  return a < b ? -1 : 1;
}

/** The task list's sections, in order: open dated, open undated, completed (by completion), completed (without one). */
function taskSection({ task }: TaskReference): 0 | 1 | 2 | 3 {
  if (!task.completed) {
    return task.dueDate === undefined ? 1 : 0;
  }

  return task.completedAt === undefined ? 3 : 2;
}

// A task has no timestamp of its own, so a tie goes to the note it lives in: the one modified most recently.
function byTaskOrder(a: TaskReference, b: TaskReference): number {
  const sectionA = taskSection(a);
  const sectionB = taskSection(b);

  if (sectionA !== sectionB) {
    return sectionA - sectionB;
  }

  switch (sectionA) {
    case 0:
    case 3:
      // Due date ascending (undated last): the only ordering for a completed task that has no completion date.
      return byDateAsc(a.task.dueDate, b.task.dueDate) || byModifiedDesc(a.page, b.page);
    case 2:
      // Most recently completed first.
      return -byDateAsc(a.task.completedAt, b.task.completedAt) || byModifiedDesc(a.page, b.page);
    default:
      return byModifiedDesc(a.page, b.page);
  }
}

function byModifiedThenTitle(a: PageReference, b: PageReference): number {
  return byModifiedDesc(a.page, b.page) || byTitle(a, b) || a.lineFrom - b.lineFrom;
}

function byTitle(a: PageReference, b: PageReference): number {
  return (
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || a.page.id.localeCompare(b.page.id)
  );
}

// A Daily Note's name is its ISO date.
function byDateNewestFirst(a: PageReference, b: PageReference): number {
  return b.page.name.localeCompare(a.page.name) || a.lineFrom - b.lineFrom;
}
