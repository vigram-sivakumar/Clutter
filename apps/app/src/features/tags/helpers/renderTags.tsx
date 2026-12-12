import { projectTagContext } from '@features/markdown/render/projectInlineText';
import { Fragment } from 'react/jsx-runtime';
import type { RovingRowProps } from '@shared/interaction/useRovingNavigation';
import { Section } from '@app/layouts/sidebar/section/Section';
import { TidyTagsDivider } from '../sidebar/TidyTagsDivider';
import { EmptyEntry } from '@components/entry/EmptyEntry';
import { FavoritesSection } from '@app/layouts/sidebar/section/FavoritesSection';
import { Tag } from '../sidebar/Tag';
import { TagContextEntry } from '../sidebar/TagContextEntry';
import { buildResourceActionMenu } from '@core/presentation/resourceActions/buildResourceActionMenu';
import { buildTagMenuHandlers } from './buildTagMenuHandlers';
import { groupTagsByFavorite } from './groupTagsByFavorite';
import {
  formatTagDisplayLabel,
  normalizeTagName,
  type TagDisplayStyle,
  type Tag as TagModel,
} from '@core/vault/models/Tag';
import {
  PageEntry,
  type NoteRowActions,
} from '@features/notes/sidebar/FolderTree';
import type { Workspace } from '@core/workspace/Workspace';
import type {
  EffectivePageState,
  BodySnapshot,
} from '@core/application/page/EffectivePageState';
import type { TagExpansionStore } from '@core/application/tags/TagExpansionStore';
import type { SourceRange } from '@core/presentation/getTagOccurrenceRanges';
import type {
  ResolveTag,
  ResolveWikiLink,
} from '@features/markdown/editor/MarkdownEditor';
import type { ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';

export interface TagRowActions {
  openMenuId: string | null;
  onOpenMenu(name: string): void;
  onCloseMenu(): void;
  onChangeTagIcon(name: string, emoji: string | null): void;
  /** Pins (`pinned: true`) or unpins a tag — stored as its `favorite` metadata. */
  onTogglePinTag(name: string, pinned: boolean): void;
  /** Asks to delete the tag everywhere (the panel confirms first). */
  onDeleteTag(name: string): void;

  /** Raw/canonical tag name of the row currently mid-rename, or null. */
  editingId: string | null;
  onStartRename(name: string): void;
  onRenameEnd(): void;
  /**
   * `value` is whatever the user typed (a display-style or canonical
   * string) — see Sidebar.Tags.tsx's own serialization step. Returning
   * `false` rejects it (empty/invalid) — forwarded straight through to
   * EditableText's own `onCommit` via `Tag.tsx`'s `onTitleCommit`.
   */
  onCommitRename(oldName: string, value: string): void | boolean;
}

interface RenderTagsOptions {
  tagDisplayStyle?: TagDisplayStyle;
  unusedNames?: ReadonlySet<string>;
  onTidy?(): void;
  onOpenTag(name: string): void;
  /**
   * Opens a note that belongs to this tag only through frontmatter
   * (note-level membership) — no editor reveal, since there is no body
   * occurrence to point at. See onOpenContextEntry below for the inline-
   * occurrence counterpart.
   */
  onOpenNoteEntry(pageId: string): void;
  /**
   * Opens the note an inline tag-context entry belongs to, then requests
   * an editor reveal for that exact occurrence's line (ranges already
   * resolved by getTagLineContexts — never recomputed by text search).
   * Mirrors Tag collection's own "Open note" entry point (PageHost's
   * openNoteFromCollection), just per-line rather than whole-note.
   */
  onOpenContextEntry(
    pageId: string,
    ranges: readonly SourceRange[],
    snapshot: BodySnapshot
  ): void;
  /**
   * Single owner of "is this tag expanded in the sidebar," persisted
   * across reloads (see `TagExpansionStore`'s own doc comment for why
   * this isn't `Workspace`) — passed through rather than re-derived here,
   * same as FolderTree taking `workspace`/`membershipSelector` directly
   * instead of owning either itself.
   */
  tagExpansionStore: TagExpansionStore;
  /**
   * `workspace` is still needed here for `activePageId` (a child note
   * row's selected state, read by `PageEntry` itself) — expansion itself
   * no longer lives on it, see `tagExpansionStore` above.
   */
  workspace: Workspace;
  /**
   * Shared current membership, source snapshots and context model (ADR-081).
   */
  effectivePageState: EffectivePageState;
  /**
   * The exact same Note-row action handlers (menu, rename, archive,
   * favorite, move, reveal/copy-path) the Notes sidebar's own notes
   * dispatch through — see `PageEntry`'s own doc comment for why a
   * frontmatter note entry rendered here must behave identically rather
   * than through a reduced, parallel implementation. Never applied to a
   * TagContextEntry — a content occurrence, not a note, has no note
   * actions of its own.
   */
  noteRowActions?: NoteRowActions;
  /**
   * The expanded-note-list's one extra action, "Reveal in Clutter" —
   * switches to the Notes sidebar tab and locates the note there
   * (expand ancestors, scroll, flash-highlight), without opening it.
   * This is the only action added beyond the standard note menu — see
   * `PageEntry`'s `extraMenuItems`/`onExtraMenuSelect` for how it's
   * appended without touching the Notes sidebar's own menu. Only ever
   * offered on a frontmatter note entry, never a context entry.
   */
  onRevealInNotesSidebar?(pageId: string): void;
  /**
   * The tag row's "+" action (same placement/styling as a Folder's own
   * "+") — creates a new note already carrying this tag in its
   * frontmatter. Optional so a caller without this capability (none
   * today) simply omits the affordance, same convention as every other
   * optional action here.
   */
  onCreateNoteForTag?(tagName: string): void;
  /**
   * Re-selects an unpersisted draft listed under a tag (a tag's "new
   * note") — a draft has no Vault entry, so onOpenNoteEntry's
   * PageOperations.open() can't reach it (same split as FolderTree's
   * onDraftPageClick).
   */
  onOpenDraftEntry?(pageId: string): void;
  resolveWikiLink?: ResolveWikiLink;
  resolveTag?: ResolveTag;
  resolveEmbed?: ResolvePageEmbed;
  rowActions?: TagRowActions;
  /**
   * The note whose frontmatter note entry was last opened by clicking
   * that entry itself (not via one of its context lines). Only that
   * entry highlights as selected; opening the same note through a
   * context entry leaves every note entry unhighlighted.
   */
  directlyOpenedNoteId?: string | null;
}

const REVEAL_IN_NOTES_SIDEBAR_ITEM_ID = 'reveal-in-notes-sidebar';

type ProjectedTag = {
  readonly tag: TagModel;
  readonly isEmpty: boolean;
  readonly isExpanded: boolean;
  readonly children: ReturnType<EffectivePageState['getTagChildren']>;
};
const tagRowId = (name: string) => JSON.stringify(['tag', name]);
const noteRowId = (name: string, page: string) => JSON.stringify(['tag-note', name, page]);
const contextRowId = (name: string, page: string, index: number) => JSON.stringify(['tag-context', name, page, index]);

/** Render-local visible projection: each expanded tag's membership is queried
 * once, and the same objects drive rendering and row identities. */
export function projectTagSections(tags: readonly TagModel[], options: RenderTagsOptions) {
  const { favorites, others } = groupTagsByFavorite(tags);
  const unused = options.onTidy ? others.filter(tag => options.unusedNames?.has(normalizeTagName(tag.name))) : [];
  const used = options.onTidy ? others.filter(tag => !options.unusedNames?.has(normalizeTagName(tag.name))) : others;
  const othersHaveHeader = favorites.length > 0;
  const pinnedExpanded = favorites.length > 0 && options.workspace.isSectionExpanded(TAGS_PINNED_SECTION_ID);
  const othersExpanded = !othersHaveHeader || options.workspace.isSectionExpanded(TAGS_OTHERS_SECTION_ID);
  const project = (tag: TagModel): ProjectedTag => {
    const isEmpty = tag.usageCount === 0 && !options.effectivePageState.hasDraftForTag(tag.name);
    const isExpanded = !isEmpty && options.tagExpansionStore.isExpanded(tag.name);
    return { tag, isEmpty, isExpanded,
      children: isExpanded ? options.effectivePageState.getTagChildren(tag.name) : [] };
  };
  const pinned = pinnedExpanded ? favorites.map(project) : [];
  const regular = othersExpanded ? used.map(project) : [];
  const tidy = unused.map(project);
  const ids: string[] = [];
  const parents = new Map<string, string>();
  const byId = new Map<string, ProjectedTag>();
  for (const item of [...pinned, ...regular, ...tidy]) {
    const id = tagRowId(item.tag.name);
    byId.set(id, item);
    if (options.rowActions?.editingId !== item.tag.name) ids.push(id);
    for (const child of item.children) {
      const addChild = (childId: string) => { ids.push(childId); parents.set(childId, id); };
      if (child.hasFrontmatterMembership && options.noteRowActions?.editingId !== child.note.id)
        addChild(noteRowId(item.tag.name, child.note.id));
      child.lineContexts.forEach((_, index) => addChild(contextRowId(item.tag.name, child.note.id, index)));
    }
  }
  return { pinned, regular, tidy, hasPinned: favorites.length > 0, hasRegular: used.length > 0,
    pinnedExpanded, othersHaveHeader, othersExpanded, ids, parents, byId };
}

function renderTagRow(
  { tag, isEmpty, isExpanded, children }: ProjectedTag,
  isFavorite: boolean,
  options: RenderTagsOptions,
  rowNavigation?: (id: string) => RovingRowProps
) {
  const {
    onOpenTag,
    onOpenNoteEntry,
    onOpenContextEntry,
    tagExpansionStore,
    workspace,
    noteRowActions,
    onRevealInNotesSidebar,
    onCreateNoteForTag,
    onOpenDraftEntry,
    resolveWikiLink,
    resolveTag,
    resolveEmbed,
    rowActions,
    directlyOpenedNoteId,
  } = options;
  const menuItems = rowActions
    ? buildResourceActionMenu('tag', { isPinned: tag.favorite }, 'sidebar')
    : undefined;
  const isEditing = rowActions?.editingId === tag.name;

  return (
    <Fragment key={tag.name}>
      <Tag
        rowNavigation={rowNavigation?.(tagRowId(tag.name))}
        title={formatTagDisplayLabel(tag.name, isEditing ? 'original' : options.tagDisplayStyle)}
        emoji={tag.icon}
        count={tag.usageCount}
        isFavorite={isFavorite}
        isEmpty={isEmpty}
        isExpanded={isExpanded}
        onExpandToggle={() => tagExpansionStore.toggleExpanded(tag.name)}
        onAddClick={
          onCreateNoteForTag ? () => onCreateNoteForTag(tag.name) : undefined
        }
        // Row click opens the tag's collection page, like a folder row; only
        // the caret (onExpandToggle above) expands/collapses its notes.
        onClick={isEditing ? undefined : () => onOpenTag(tag.name)}
        isEditing={isEditing}
        onTitleCommit={
          rowActions
            ? (value) => rowActions.onCommitRename(tag.name, value)
            : undefined
        }
        // Only onTitleEditingEnd ends the session — EditableText's own
        // handleBlur already calls onEditingEnd unconditionally (committed
        // OR escaped), so wiring onTitleCancel to the same onRenameEnd()
        // would double-fire it on every Escape.
        onTitleEditingEnd={
          rowActions ? () => rowActions.onRenameEnd() : undefined
        }
        menuItems={menuItems}
        menuOpen={rowActions?.openMenuId === tag.name}
        onMenuOpenChange={
          rowActions
            ? (open) =>
                open
                  ? rowActions.onOpenMenu(tag.name)
                  : rowActions.onCloseMenu()
            : undefined
        }
        onMenuSelect={
          rowActions
            ? (id) =>
                buildTagMenuHandlers(rowActions, tag.name, tag.favorite)[id]?.()
            : undefined
        }
        onChangeIcon={
          rowActions
            ? (emoji) => rowActions.onChangeTagIcon(tag.name, emoji)
            : undefined
        }
      />
      {isExpanded &&
        children.map(
          ({ note, snapshot, hasFrontmatterMembership, lineContexts }) => (
            <Fragment key={note.id}>
              {/* Ordering within one note: frontmatter note-level entry
                first, then its inline occurrences in document order —
                per the module's own stated ordering rule. */}
              {hasFrontmatterMembership && (
                <PageEntry
                  rowNavigation={rowNavigation?.(noteRowId(tag.name, note.id))}
                  entry={note}
                  level={1}
                  workspace={workspace}
                  // Highlight only when this entry itself was clicked to
                  // open the note, not when a sibling context entry did.
                  // See PageEntry's own highlightActive doc comment.
                  highlightActive={directlyOpenedNoteId === note.id}
                  onPageClick={onOpenNoteEntry}
                  // A draft appears here only via getPagesByTag's
                  // open-draft append; it has no Vault page, so it gets the
                  // draft re-select handler and no note actions.
                  onDraftPageClick={(id) => onOpenDraftEntry?.(id)}
                  rowActions={note.isDraft ? undefined : noteRowActions}
                  resolveWikiLink={resolveWikiLink}
                  resolveTag={resolveTag}
                  resolveEmbed={resolveEmbed}
                  extraMenuItems={
                    onRevealInNotesSidebar && !note.isDraft
                      ? [
                          {
                            id: REVEAL_IN_NOTES_SIDEBAR_ITEM_ID,
                            label: 'Reveal in Clutter',
                            icon: 'folder',
                          },
                        ]
                      : undefined
                  }
                  onExtraMenuSelect={
                    onRevealInNotesSidebar && !note.isDraft
                      ? (id) => {
                          if (id === REVEAL_IN_NOTES_SIDEBAR_ITEM_ID) {
                            onRevealInNotesSidebar(note.id);
                          }
                        }
                      : undefined
                  }
                />
              )}
              {lineContexts.map((context, index) => (
                <TagContextEntry
                  // Index-keyed, not offset-keyed: stable enough for one
                  // render pass, and offsets can legitimately shift between
                  // renders as the note is edited elsewhere — this list is
                  // only ever (re)computed fresh per render, never diffed
                  // against a previous one.
                  key={`${note.id}-context-${index}`}
                  rowNavigation={rowNavigation?.(contextRowId(tag.name, note.id, index))}
                  level={1}
                  lineText={projectTagContext(context, snapshot.markdown, {
                    resolveWikiLink,
                    resolveTag,
                    resolveEmbed,
                  })}
                  onClick={() =>
                    onOpenContextEntry(note.id, context.ranges, snapshot)
                  }
                  onShowInNote={() =>
                    onOpenContextEntry(note.id, context.ranges, snapshot)
                  }
                />
              ))}
            </Fragment>
          )
        )}
    </Fragment>
  );
}

/**
 * Workspace section ids for the Tags sidebar's two sections. Expansion is
 * the same Workspace state every other sidebar section uses
 * (`isSectionExpanded`/`setSectionExpanded`), which the session store
 * already persists across reloads — no tag-specific storage.
 */
export const TAGS_PINNED_SECTION_ID = 'tags-pinned';
export const TAGS_OTHERS_SECTION_ID = 'tags-others';

export function renderTags(
  tags: readonly TagModel[],
  options: RenderTagsOptions,
  projection = projectTagSections(tags, options),
  rowNavigation?: (id: string) => RovingRowProps
) {
  const { workspace } = options;
  const { pinned, regular, tidy, hasPinned, hasRegular, pinnedExpanded, othersHaveHeader, othersExpanded } = projection;

  if (tags.length === 0) {
    return (
      <Section hasHeader title="No tags yet">
        <EmptyEntry>Type # followed by a tag name in any note</EmptyEntry>
      </Section>
    );
  }

  return (
    <>
      <FavoritesSection
        isEmpty={!hasPinned}
        title="Pinned"
        isCollapsible
        isTitleToggle
        isExpanded={pinnedExpanded}
        onExpandedChange={(expanded) =>
          workspace.setSectionExpanded(TAGS_PINNED_SECTION_ID, expanded)
        }
      >
        {pinned.map(item => renderTagRow(item, true, options, rowNavigation))}
      </FavoritesSection>
      {hasRegular && <Section
        hasHeader={othersHaveHeader}
        title="Others"
        isCollapsible
        isTitleToggle
        isExpanded={othersExpanded}
        onExpandedChange={(expanded) =>
          workspace.setSectionExpanded(TAGS_OTHERS_SECTION_ID, expanded)
        }
      >
        {regular.map(item => renderTagRow(item, false, options, rowNavigation))}
      </Section>}
      {tidy.length > 0 && options.onTidy && (
        <Section>
          <TidyTagsDivider onClick={options.onTidy} />
          {tidy.map(item => renderTagRow(item, false, options, rowNavigation))}
        </Section>
      )}
    </>
  );
}
