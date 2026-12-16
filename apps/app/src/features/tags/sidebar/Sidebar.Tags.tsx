import { useContext } from 'react';
import { useTagDisplayStyle } from '@shared/preferences/TagDisplayStyleContext';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { useState } from 'react';

import { View } from '@app/layouts/sidebar/view/Sidebar.View';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type { TagOperations } from '@core/application/tags/TagOperations';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type {
  EffectivePageState,
  BodySnapshot,
} from '@core/application/page/EffectivePageState';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { Workspace } from '@core/workspace/Workspace';
import type { PendingEditorReveal } from '@app/layouts/page/PendingEditorReveal';
import { createNoteForTag } from '@features/tags/helpers/createNoteForTag';
import type { SourceRange } from '@core/presentation/getTagOccurrenceRanges';
import { createTagResolver } from '@app/layouts/page/resolvers/resolveTag';
import {
  createWikiLinkResolver,
  openSystemFolderThrough,
} from '@app/layouts/page/resolvers/resolveWikiLink';
import { createPageEmbedResolver } from '@app/layouts/page/resolvers/resolvePageEmbed';
import { useRequestCreateTemplate } from '@app/layouts/create-template/CreateTemplateProvider';
import { buildNoteRowActions } from '@features/notes/commands/buildNoteRowActions';
import { normalizeTagName, serializeTagName } from '@core/vault/models/Tag';
import { TagsShortcuts } from '@features/tags/shortcuts/TagsShortcuts';
import { projectTagSections, renderTags } from '../helpers/renderTags';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import {
  applyPendingTagRenames,
  type PendingTagRename,
} from '../helpers/pendingTagRename';
import type { Vault } from '@core/vault/models';
import type { TagExpansionStore } from '@core/application/tags/TagExpansionStore';
import { useTagExpansionStore } from '@app/hooks/useTagExpansionStore';
import type { CollectionViewConfigStore } from '@core/application/collection/CollectionViewConfigStore';
import {
  createTagCollectionDeleteHandler,
  TAG_DELETE_CONFIRMATION_MESSAGE,
  getTagDeleteConfirmationTitle,
} from '@features/tags/commands/tagCollectionDelete';
import { Dialog } from '@components/dialog/Dialog';
import { Confirmation } from '@components/confirmation/Confirmation';
import { useConfirmationSurface } from '@components/confirmation/useConfirmationSurface';
import { useToast } from '@components/toast/ToastProvider';
import { showNameTaken } from '@components/toast/showNameTaken';
import { reportTagBatch } from '@features/tags/helpers/tagBatchFeedback';

interface TagsPanelProps {
  readonly vault: Vault;
  readonly navigation: NavigationRouter;
  readonly tagOperations: TagOperations;
  readonly pageOperations: PageOperations;
  readonly folderOperations: FolderOperations;
  readonly effectivePageState: EffectivePageState;
  readonly membershipSelector: MembershipSelector;
  readonly workspace: Workspace;
  /** Persisted expansion state (survives app reload) — see its own doc comment for why this isn't on `workspace`. */
  readonly tagExpansionStore: TagExpansionStore;
  /** Forgotten for a tag when it is deleted — see createTagCollectionDeleteHandler. */
  readonly collectionViewConfigStore: CollectionViewConfigStore;
  /** See AppLayout's own doc comment on its `pendingReveal` state — set here by an expanded tag's note click, same pipeline Tag collection's "Open note" already drives. */
  readonly onRequestReveal: (reveal: PendingEditorReveal) => void;
  /** Opens the sidebar-hosted New tag dialog (see Sidebar.tsx). */
  readonly onRequestNewTag: () => void;
  /**
   * The expanded-note-list's one extra action, "Reveal in Clutter" —
   * switches to the Notes sidebar tab and locates this note in its
   * folder tree (expand ancestors, scroll into view, flash-highlight).
   * Never opens the note. See Sidebar.tsx's own
   * revealNoteInNotesSidebar for the combined implementation.
   */
  readonly onRevealInNotesSidebar: (pageId: string) => void;
  readonly canRevealInNotesSidebar?: (pageId: string) => boolean;
}

export function Tags({
  vault,
  navigation,
  tagOperations,
  pageOperations,
  folderOperations,
  effectivePageState,
  membershipSelector,
  workspace,
  tagExpansionStore,
  collectionViewConfigStore,
  onRequestReveal,
  onRequestNewTag,
  onRevealInNotesSidebar,
  canRevealInNotesSidebar,
}: TagsPanelProps) {
  // Delete is confirmed here — the same shared surface the tag page's Delete uses.
  const confirmation = useConfirmationSurface();
  const toast = useToast();
  const tagDisplayStyle = useTagDisplayStyle();
  // Forces a re-render when a tag's expansion is toggled — the store is
  // the source of truth (and what actually persists), this hook is purely
  // the view-layer subscription, same shape as useWorkspace/
  // useEffectivePageState.
  useTagExpansionStore(tagExpansionStore);
  // Renames confirmed but not finished: the list is drawn with them applied (see applyPendingTagRenames), so the row shows
  // its new name — and stays pinned, with its emoji — from the moment Enter is pressed until the Vault catches up.
  const [pendingRenames, setPendingRenames] = useState<
    readonly PendingTagRename[]
  >([]);
  const tags = applyPendingTagRenames(
    [...effectivePageState.tags()],
    pendingRenames
  );
  const unusedKeys = new Set(tagOperations.getUnusedTagNames().map(normalizeTagName));
  const unusedNames = new Set(tags.filter(tag => !tag.favorite && tag.usageCount === 0 && unusedKeys.has(normalizeTagName(tag.name))).map(tag => normalizeTagName(tag.name)));
  const requestTidy = () => {
    const count = unusedNames.size;
    if (count === 0) return;
    confirmation.request({
      title: 'Tidy up unused tags',
      message: `This will permanently remove ${count} unused ${count === 1 ? 'tag' : 'tags'}`,
      confirmLabel: 'Remove',
      onConfirm: () => void tagOperations.deleteUnusedTags({
        isStillReferenced: key => !unusedNames.has(key),
      }).catch(error => toast.fail('Couldn’t remove the unused tags', error)),
    });
  };
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  // Single owner of "which row's rename session is active" — same
  // editingId/onStartRename/onRenameEnd shape Sidebar.Notes.tsx already
  // uses for Note/Folder rename. This is the *tag* row's own rename/menu
  // state — a separate instance, noteOpenMenuId/noteEditingId below, owns
  // the same question for a Note row in an expanded tag's list, exactly
  // like Sidebar.Notes.tsx's own Workspace-row/Favorites-row split
  // (favoriteOpenMenuId) — opening one list's menu must never affect the
  // other's, even for the same page id.
  const [editingId, setEditingId] = useState<string | null>(null);

  // Same composition Sidebar.Notes.tsx uses to inject the page editor's
  // own WikiLink/Tag/embed resolution into a Note row's compact Markdown
  // title rendering — cheap, stateless glue, not worth memoizing.
  const resolveIconImage = useContext(IdentityImageContext);
  const resolveWikiLink = createWikiLinkResolver(
    vault,
    pageOperations,
    folderOperations,
    effectivePageState,
    { openSystemFolder: openSystemFolderThrough(navigation), resolveIconImage }
  );
  const resolveTag = createTagResolver(navigation, effectivePageState, { tagDisplayStyle });
  const resolveEmbed = createPageEmbedResolver(vault, effectivePageState, resolveIconImage);

  // Independent "which note row's menu/rename session is open" state for
  // the expanded-tag note list — see the editingId doc comment above.
  const [noteOpenMenuId, setNoteOpenMenuId] = useState<string | null>(null);
  const [noteEditingId, setNoteEditingId] = useState<string | null>(null);
  // Which note entry was opened by clicking it directly (vs. via a context
  // line) — only that entry highlights. See renderTags's directlyOpenedNoteId.
  const [directlyOpenedNoteId, setDirectlyOpenedNoteId] = useState<
    string | null
  >(null);

  // The exact same Note-row action handlers (menu, rename, archive,
  // favorite, move, reveal/copy-path) Sidebar.Notes.tsx's own notes
  // dispatch through — see buildNoteRowActions' own doc comment.
  const requestCreateTemplate = useRequestCreateTemplate();
  const noteRowActions = buildNoteRowActions({
    onRequestCreateTemplate: requestCreateTemplate,
    vault,
    effectivePageState,
    pageOperations,
    folderOperations,
    membershipSelector,
    toast,
    isOpenPage: (pageId) => workspace.activePageId === pageId,
    openMenuId: noteOpenMenuId,
    onOpenMenu: (id) => setNoteOpenMenuId(id),
    onCloseMenu: () => setNoteOpenMenuId(null),
    editingId: noteEditingId,
    onStartRename: (id) => setNoteEditingId(id),
    onRenameEnd: () => setNoteEditingId(null),
  });

  // Frontmatter note-level membership has no body occurrence to reveal —
  // opening it is exactly PageOperations.open(), nothing more.
  const onOpenNoteEntry = (pageId: string): void => {
    setDirectlyOpenedNoteId(pageId);
    pageOperations.open(pageId);
  };

  // Mirrors PageHost's openNoteFromCollection's own open+reveal sequence
  // — the Tags sidebar's own entry point into the same, generic reveal
  // pipeline — but per-line: `ranges` already comes from
  // getTagLineContexts (one context entry's own exact occurrence
  // offsets), never recomputed by a second filter over analysis.tags.
  const onOpenContextEntry = (
    pageId: string,
    ranges: readonly SourceRange[],
    snapshot: BodySnapshot
  ): void => {
    setDirectlyOpenedNoteId(null);
    pageOperations.open(pageId);

    if (ranges.length > 0) {
      onRequestReveal({ pageId, ranges, snapshot });
    }
  };

  const options: Parameters<typeof renderTags>[1] = {
    tagDisplayStyle,
    unusedNames,
    onTidy: requestTidy,
    onOpenTag: (name) => navigation.openTag(name),
    onOpenNoteEntry,
    onOpenContextEntry,
    onOpenDraftEntry: (pageId) => {
      setDirectlyOpenedNoteId(pageId);
      void pageOperations.open(pageId);
    },
    directlyOpenedNoteId,
    tagExpansionStore,
    workspace,
    effectivePageState,
    noteRowActions,
    onRevealInNotesSidebar,
    canRevealInNotesSidebar,
    onCreateNoteForTag: (tagName) =>
      void createNoteForTag(pageOperations, tagExpansionStore, tagName),
    resolveWikiLink,
    resolveTag,
    resolveEmbed,
    rowActions: {
      openMenuId,
      onOpenMenu: (name) => setOpenMenuId(name),
      onCloseMenu: () => setOpenMenuId(null),
      onChangeTagIcon: (name, emoji) =>
        void tagOperations.updateMetadata(
          name,
          emoji === null ? { icon: undefined } : { icon: emoji }
        ),

      onTogglePinTag: (name, pinned) =>
        void tagOperations.updateMetadata(name, { favorite: pinned }),

      onDeleteTag: (name) =>
        confirmation.request({
          title: getTagDeleteConfirmationTitle(name),
          message: TAG_DELETE_CONFIRMATION_MESSAGE,
          confirmLabel: 'Delete',
          onConfirm: () =>
            void createTagCollectionDeleteHandler(
              {
                tagOperations,
                navigation,
                workspace,
                collectionViewConfigStore,
                tagExpansionStore,
              },
              name
            )()
              .then((result) => reportTagBatch(toast, result, 'delete'))
              .catch((error: unknown) =>
                toast.fail('Couldn’t delete the tag', error)
              ),
        }),

      editingId,
      onStartRename: (name) => {
        setOpenMenuId(null);
        setEditingId(name);
      },
      onRenameEnd: () => setEditingId(null),
      // `canRename()` mirrors rename()'s own validation exactly (same
      // normalizeTagName rules, same collision scan) — empty AND a
      // duplicate-identity collision both return `false` here now,
      // synchronously, before ever calling rename(). Returning `false`
      // is required, not just defensive: EditableText treats anything
      // other than `false` as an accepted commit (undefined included),
      // so silently `return`ing — the previous shape — exited edit
      // mode immediately with nothing persisted, indistinguishable
      // from a successful rename. Returning `false` instead keeps
      // EditableText's own rejected-commit behavior (stay open,
      // refocus with the caret at the end, shake — no error message
      // yet, that's a separate, later task) doing the work, rather
      // than this callback reimplementing any of it.
      onCommitRename: (oldName, value) => {
        if (!tagOperations.canRename(oldName, value)) {
          // An empty or malformed name just shakes; only a name another tag already has is announced.
          if (tagOperations.isNameTaken(oldName, value)) {
            showNameTaken(toast, value);
          }
          return false;
        }

        const newName = serializeTagName(value.trim());

        // rename() re-validates internally, so this can still reject
        // in principle (e.g. a tag created by someone else between
        // the check above and this call) — same fire-and-forget,
        // caught-and-silent convention as onArchiveNote/onDeleteNote
        // in Sidebar.Notes.tsx. By this point EditableText has
        // already exited edit mode (canRename already said yes), so a
        // late rejection here has no stay-open/shake path — only the
        // synchronous canRename() check above can reject-and-stay-open.
        // Drawn as renamed right away; what the Vault says takes over once the rename settles, whatever the outcome
        // (a failure simply shows the tag as it was, the existing behaviour).
        const pending: PendingTagRename = { oldName, newName };
        setPendingRenames((current) => [...current, pending]);
        void tagOperations
          .rename(oldName, newName)
          .then((result) => reportTagBatch(toast, result, 'rename'))
          .catch((error: unknown) =>
            toast.fail('Couldn’t rename the tag', error)
          )
          .finally(() =>
            setPendingRenames((current) =>
              current.filter((entry) => entry !== pending)
            )
          );
      },
    },
  };
  const projection = projectTagSections(tags, options);
  const rowNavigation = useRovingNavigation(projection.ids, '', 'vertical', {
    rowControls: true,
    recoverFocus: { enabled: () => !hasModalOverlay() },
    onHierarchyKey: (id, key, focusItem) => {
      const item = projection.byId.get(id);
      if (key === 'ArrowRight') {
        if (!item || item.isEmpty) return;
        if (!item.isExpanded) tagExpansionStore.toggleExpanded(item.tag.name);
        else {
          const child = projection.ids.find(candidate => projection.parents.get(candidate) === id);
          if (child) focusItem(child);
        }
      } else if (item?.isExpanded) tagExpansionStore.toggleExpanded(item.tag.name);
      else {
        const parent = projection.parents.get(id);
        if (parent) focusItem(parent);
      }
    },
  });

  return (
    <View rowNavigation={rowNavigation}
      navigation={<TagsShortcuts onRequestNewTag={onRequestNewTag} />}>
      {renderTags(tags, options, projection)}
      <Dialog aria-label={confirmation.pending?.title}
        open={confirmation.pending !== null}
        onClose={confirmation.cancel}
        returnFocusRef={confirmation.returnFocusRef}
        size="medium"
      >
        {confirmation.pending && (
          <Confirmation
            title={confirmation.pending.title}
            description={confirmation.pending.message}
            confirmLabel={confirmation.pending.confirmLabel}
            confirmVariant={confirmation.pending.confirmVariant}
            onConfirm={confirmation.confirm}
            onCancel={confirmation.cancel}
          />
        )}
      </Dialog>
    </View>
  );
}
