import type { ReactNode } from 'react';
import { useRef, useState } from 'react';

import { renderCompactMarkdown } from '@features/markdown/render/renderCompactMarkdown';
import type {
  ResolveTag,
  ResolveWikiLink,
} from '@features/markdown/editor/MarkdownEditor';
import type { ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';
import type { PendingEditorReveal } from '@app/layouts/page/PendingEditorReveal';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { TaskOperations } from '@core/application/task/TaskOperations';
import type { Page } from '@core/vault/models/Page';
import type { BodySnapshot, SourcedTask } from '@core/application/page/EffectivePageState';
import { useToast } from '@components/toast/ToastProvider';
import { createTaskActions } from '@features/tasks/helpers/createTaskActions';

import { containsEmbed } from './extractReferenceLine';
import { getSourceNoteHeadings } from './sourceNoteHeadings';
import type { PageReference, PageReferences as ReferencesData } from './getPageReferences';
import { References, ReferenceEntry, ReferenceGroup } from './Reference';
import {
  createReferencePreviewExtensions,
  ReferencePreview,
  type ReferencePreviewContext,
} from './ReferencePreview';

interface PageReferencesProps {
  /** One projection and display decision owned by PageHost (ADR-052). */
  readonly references: ReferencesData;
  readonly vaultRoot: string;
  readonly presentationRevision?: unknown;
  readonly count: number;
  readonly isVisible: boolean;
  readonly isExpanded: boolean;
  readonly onExpandToggle: () => void;
  readonly pageOperations: PageOperations;
  readonly taskOperations: TaskOperations;
  /** AppLayout's pending-reveal request — consumed by PageHost once the source note is open. */
  readonly onRequestReveal: (reveal: PendingEditorReveal) => void;
  readonly resolveWikiLink?: ResolveWikiLink;
  readonly resolveTag?: ResolveTag;
  readonly resolveEmbed?: ResolvePageEmbed;
  /** The rest of what the editor's own rendering resolves through, so a preview draws images, PDFs and dates like the note does. */
  readonly resolveDate?: ReferencePreviewContext['resolveDate'];
  readonly resolveEmbedImage?: ReferencePreviewContext['resolveEmbedImage'];
  readonly resolveEmbedPdf?: ReferencePreviewContext['resolveEmbedPdf'];
  readonly resolveImageSrc?: ReferencePreviewContext['resolveImageSrc'];
}

/**
 * The References section for the open page: the knowledge graph's inbound references as two lists — tasks,
 * and notes with daily notes after them. Opening an entry is `PageOperations.open()` plus a reveal request for
 * the exact range(s) that reference the open page — the same two calls the Tasks and Tags sidebars make.
 */
/**
 * Groups already-ordered references by their source page's id — one group per page, at the position of its first
 * reference, each page's references staying in their existing order.
 */
function groupByPage<T>(
  items: readonly T[],
  pageOf: (item: T) => Page
): { page: Page; items: T[] }[] {
  const groups = new Map<string, { page: Page; items: T[] }>();

  for (const item of items) {
    const page = pageOf(item);
    const existing = groups.get(page.id);

    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(page.id, { page, items: [item] });
    }
  }

  return [...groups.values()];
}

export function PageReferences({
  references,
  vaultRoot,
  presentationRevision,
  count,
  isVisible,
  isExpanded,
  onExpandToggle,
  pageOperations,
  taskOperations,
  onRequestReveal,
  resolveWikiLink,
  resolveTag,
  resolveEmbed,
  resolveDate,
  resolveEmbedImage,
  resolveEmbedPdf,
  resolveImageSrc,
}: PageReferencesProps) {
  const taskActions = createTaskActions(taskOperations, useToast());

  // The previews' resolvers are read at use time through this ref, so the one shared extension list below
  // (built once for this section, never per entry) always sees the current ones without being rebuilt.
  const previewContext = useRef<ReferencePreviewContext>({});
  previewContext.current = {
    resolveWikiLink,
    resolveTag,
    resolveDate,
    resolveEmbedImage,
    resolveEmbedPdf,
    resolveImageSrc,
    resolvePageEmbed: resolveEmbed,
  };
  const [previewExtensions] = useState(() =>
    createReferencePreviewExtensions(() => previewContext.current)
  );

  if (!isVisible) {
    return null;
  }

  // A line holding a note embed is shown compactly, with the embed drawn as a wiki link (never its content).
  const resolvers = {
    resolveWikiLink,
    resolveTag,
    resolveEmbed,
    embedAsWikiLink: true,
  };

  const openSource = (
    sourcePageId: string,
    ranges: PageReference['ranges'],
    snapshot?: BodySnapshot
  ): void => {
    void pageOperations.open(sourcePageId);

    if (ranges.length > 0 && snapshot) {
      onRequestReveal({ pageId: sourcePageId, ranges, snapshot });
    }
  };

  // A source page, once: its heading opens the page, and each of its references below opens its own place in it.
  const group = (page: Page, entries: ReactNode[]) => (
    <ReferenceGroup
      key={page.id}
      title={headings.get(page.id) ?? page.name}
      onOpen={() => openSource(page.id, [])}
    >
      {entries}
    </ReferenceGroup>
  );

  // Both ordinary task references and tasks associated with a due-date Daily Note
  // share the same preview, checkbox and source reveal path.
  const taskEntry = (task: SourcedTask, ranges: PageReference['ranges']) => (
    <ReferenceEntry
      key={JSON.stringify(['task', task.sourcePageId, task.startOffset ?? task.text])}
      isChecked={task.completed}
      onCheckedChange={() => taskActions.toggleComplete(task)}
      preview={containsEmbed(task.text) ? undefined : (
        <ReferencePreview
          markdown={task.text}
          extensions={previewExtensions}
          presentationRevision={presentationRevision}
          isCompleted={task.completed}
        />
      )}
      onOpen={() => openSource(task.sourcePageId, ranges, task.snapshot)}
    >
      {renderCompactMarkdown(task.text, resolvers)}
    </ReferenceEntry>
  );

  const pageEntry = ({ page, snapshot, task, lineFrom, ranges, line, excerpt }: PageReference) =>
    task ? taskEntry(task, ranges) : (
      <ReferenceEntry
        key={JSON.stringify(['note', page.id, lineFrom])}
        preview={line === null ? undefined : (
          <ReferencePreview markdown={line} extensions={previewExtensions} presentationRevision={presentationRevision} />
        )}
        onOpen={() => openSource(page.id, ranges, snapshot)}
      >
        {renderCompactMarkdown(excerpt, resolvers)}
      </ReferenceEntry>
    );

  // Regular notes, then daily notes — each already in its own order, never interleaved.
  const noteEntries = [...references.notes, ...references.dailyNotes];

  // The source notes in this section — one heading each. A title is shown alone unless another source note has
  // the same one, in which case the folder tells them apart.
  const titles = new Map([...references.tasks, ...noteEntries].map(({ page, title }) => [page.id, title]));
  const headings = getSourceNoteHeadings(
    [
      ...references.tasks.map(({ page }) => page),
      ...noteEntries.map(({ page }) => page),
    ],
    vaultRoot,
    page => titles.get(page.id)!
  );

  return (
    <References
      count={count}
      showWhenEmpty
      isExpanded={isExpanded}
      onExpandToggle={onExpandToggle}
      tasks={
        references.tasks.length > 0
          ? groupByPage(references.tasks, ({ page }) => page).map(
              ({ page, items }) =>
                group(
                  page,
                  items.map(({ task }) => {
                    // A task is revealed at its own line, exactly as the Tasks sidebar does.
                    const ranges =
                      task.startOffset !== undefined &&
                      task.endOffset !== undefined
                        ? [{ from: task.startOffset, to: task.endOffset }]
                        : [];

                    return taskEntry(task, ranges);
                  })
                )
            )
          : null
      }
      notes={
        noteEntries.length > 0
          ? groupByPage(noteEntries, ({ page }) => page).map(
              ({ page, items }) => group(page, items.map(pageEntry))
            )
          : null
      }
    />
  );
}
