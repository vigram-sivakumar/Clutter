import { useTagDisplayStyle } from '@shared/helpers/TagDisplayStyleContext';
import { useContext } from 'react';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useItemSelection, type ItemSelection } from '@components/selection/useItemSelection';
import type { SelectionMenuHandle } from '@components/selection/SelectionMenuHandle';
import { projectTree } from './treeVisibility';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import { dragRevealStore } from './dragRevealStore';
import { useFolderItemLimit } from '@shared/helpers/folderItemLimitPreference';
import { useShowAssetsInFolders } from '@shared/helpers/showAssetsInFoldersPreference';
import { OverflowMenu } from '@components/menu/OverflowMenu';
import { buildSortByMenuItems } from '@core/presentation/resourceActions/folderSortAction';
import { applyFolderSortSelection } from '../helpers/buildFolderMenuHandlers';
import { View } from '@app/layouts/sidebar/View/Sidebar.View';
import { Section } from '@app/layouts/sidebar/section/Section';
import { FavoritesSection } from '@app/layouts/sidebar/section/FavoritesSection';
import type { NavigationRouter } from '@core/application/navigation/NavigationRouter';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type { ResourceOperations } from '@core/application/resource/ResourceOperations';
import type { Vault } from '@core/vault/models/Vault';
import type { VaultQuery } from '@core/vault/queries/VaultQuery';
import type { Workspace } from '@core/workspace/Workspace';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { VaultResource } from '@core/vault/models/VaultResource';

import { buildNotesShortcutHandler } from '@features/notes/shortcuts/buildNotesShortcutHandler';
import { NotesShortcuts } from '@features/notes/shortcuts/NotesShortcuts';
import type { SidebarSort } from '@core/properties/sidebarSort';
import { createTagResolver } from '@app/layouts/page/resolveTag';
import { createWikiLinkResolver, openSystemFolderThrough } from '@app/layouts/page/resolveWikiLink';
import { createPageEmbedResolver } from '@app/layouts/page/resolvePageEmbed';
import {
  FolderTree,
  getLevelIndex,
  ROOT_FOLDER_CAP_KEY,
  type SidebarRowActions,
} from './FolderTree';
import { moveZoneFor } from '@core/presentation/resourceActions/moveZoneFor';
import { FavoriteList } from './FavoriteList';
import { getFavoriteItems } from '../helpers/getFavoriteItems';
import { useRequestCreateTemplate } from '@app/layouts/createTemplate/CreateTemplateProvider';
import { buildNoteRowActions } from '../helpers/buildNoteRowActions';
import {
  buildMoveDestinationItems,
} from '../helpers/buildMoveDestinationItems';
import {
  FOLDER_ARCHIVE_CONFIRMATION_TITLE,
  FOLDER_ARCHIVE_CONFIRM_LABEL,
  getFolderArchiveConfirmation,
} from '../helpers/folderActionConfirmation';
import { Button } from '@components/button/Button';
import { EmptyEntry } from '@components/entry/EmptyEntry';
import { AppIcon } from '@shared/icon';
import { getSystemLocationPresentation } from '@core/presentation/systemPresentation';
import { Dialog } from '@components/dialog/Dialog';
import { Confirmation } from '@components/confirmation/Confirmation';
import { useConfirmationSurface } from '@components/confirmation/useConfirmationSurface';
import { useToast } from '@components/toast/ToastProvider';
import { acceptRename } from '@components/toast/showNameTaken';
import { buildNoteFolderMoveActions } from '../helpers/buildMoveDropActions';
import { archiveFolderWithUndo, archiveResourceWithUndo } from '../helpers/archiveWithUndo';
import { reportMoveFailure } from '../helpers/reportMoveFailure';
import { downloadResource } from '@shared/helpers/downloadResource';
import { createLocationActions } from '../helpers/createLocationActions';
import { countFolderItems } from '../helpers/countFolderItems';
import { scrollRowIntoView } from '@shared/helpers/scrollRowIntoView';
import { flashRevealHighlight } from '@shared/helpers/flashRevealHighlight';
import { testIds } from '@shared/testing/selectors';

interface NotesProps {
  vault: Vault;
  query: VaultQuery;
  workspace: Workspace;
  navigation: NavigationRouter;
  pageOperations: PageOperations;
  folderOperations: FolderOperations;
  resourceOperations: ResourceOperations;
  effectivePageState: EffectivePageState;
  membershipSelector: MembershipSelector;
  /** The Space's default note folder (Settings → Notes), or undefined for Inbox; where the New row creates. */
  getDefaultNoteFolderId?: () => string | undefined;
  onOpen(pageId: string): void;
  onOpenFolder(folderId: string): void;
  /** Opens the shared New folder dialog at the vault root. */
  onRequestNewFolder(): void;
  /**
   * A draft has no Vault entry yet, so onOpen()/pageOperations.open()
   * (which requires one) would throw for it — it's already open via
   * openDraft()/openAtPath(), so clicking it again is a re-select, not a
   * fresh open (ADR-020, M3).
   */
  onOpenDraft(pageId: string): void;
  /**
   * Invoked when a resource row (image or pdf) is clicked — the caller
   * decides which overlay to open based on `resource.kind`. Absent in a
   * caller that doesn't want the affordance, the same optionality
   * FolderTree's own onResourceClick already has.
   */
  onOpenResource?(resource: VaultResource): void;
  /**
   * A pageId some other sidebar surface (today: the Tags sidebar's
   * "Reveal in Clutter" note action) requested be located in this folder
   * tree — expands every ancestor folder required, scrolls the row into
   * view, and flashes it temporarily (`entry-reveal-highlight`). Never
   * opens the note, selects it, or touches the active page/editor — this
   * is a sidebar-location action only. One-shot: cleared via
   * `onRevealHandled` once applied, same request/ack shape as
   * `PendingEditorReveal`/`onRevealApplied`.
   */
  revealPageId?: string | null;
  onRevealHandled?(): void;
  /** Folders (by id, or the root key) whose "N more" row was clicked — owned by Sidebar so it outlives this panel unmounting on a tab switch, and resets on restart. */
  expandedFolders?: readonly string[];
  onToggleFolderCap?(key: string): void;
  /** A folder's sidebar order (Sort by in its menu) and how to change it — owned by Sidebar, persisted per folder. */
  getFolderSort?(folderId: string | null): SidebarSort | undefined;
  onFolderSortChange?(folderId: string | null, sort: SidebarSort): void;
  /** A level's manual order (`null` = the root) and how to store one — see FolderTree. */
  getLevelOrder?(parentId: string | null): readonly string[] | undefined;
  onLevelOrderChange?(parentId: string | null, order: readonly string[]): void;
  /** An item moved out of `parentId` successfully: its entry in that level's saved order is stale. */
  onItemLeftLevel?(parentId: string | null, kind: 'folder' | 'note', id: string): void;
  /** Composition injects the existing shared selection menu host; the tree owns only selection and rows. */
  renderSelectionMenu?(selection: ItemSelection, render: (menu?: SelectionMenuHandle) => ReactNode): ReactNode;
}

export function Notes({
  vault,
  query,
  workspace,
  navigation,
  pageOperations,
  folderOperations,
  resourceOperations,
  effectivePageState,
  membershipSelector,
  onOpen,
  onOpenFolder,
  onRequestNewFolder,
  onOpenDraft,
  onOpenResource,
  revealPageId,
  onRevealHandled,
  expandedFolders,
  onToggleFolderCap,
  getFolderSort,
  onFolderSortChange,
  getLevelOrder,
  onLevelOrderChange,
  onItemLeftLevel,
  getDefaultNoteFolderId,
  renderSelectionMenu,
}: NotesProps) {
  const folderItemLimit = useFolderItemLimit();
  const showAssets = useShowAssetsInFolders();
  const dragRevealedCaps = useSyncExternalStore(dragRevealStore.subscribe, dragRevealStore.get);
  const tree = projectTree({
    membershipSelector, showAssets, folderItemLimit, expandedFolders: expandedFolders ?? [],
    dragRevealedCaps, getFolderSort, getLevelOrder,
  }, workspace, null, workspace.isSectionExpanded('folders'));
  const selection = useItemSelection(tree.selectionIds, { clearOnOutsideClick: true });

  // "Reveal in Clutter" (Tags sidebar) target, once its required ancestor
  // folders have been force-expanded below but before the row they
  // reveal has necessarily re-rendered yet — the effect after this one
  // (no dependency array, runs after every render) picks it up once the
  // DOM node actually exists, same two-phase "expand now, find/scroll on
  // a later render" shape as DailyNotesList.tsx's own
  // pendingScrollDateRef/scrollToDate.
  const pendingRevealPageIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!revealPageId) {
      return;
    }

    const page = vault.getPage(revealPageId);

    if (!page) {
      onRevealHandled?.();
      return;
    }

    // Every ancestor folder containing this note must be expanded for
    // its row to render at all — forced open (setFolderExpanded, not
    // toggleFolderExpanded) so an already-expanded ancestor is never
    // accidentally collapsed by this request.
    for (const folderId of query.getFolderAndAncestorIds(page.parentId)) {
      if (!workspace.isFolderExpanded(folderId)) {
        workspace.setFolderExpanded(folderId, true);
      }
    }

    // Anything past its parent's item cap isn't rendered until that parent shows everything —
    // the note itself, and each ancestor folder on the way down.
    const expandCapFor = (parentId: string | null, index: number) => {
      const capKey = parentId ?? ROOT_FOLDER_CAP_KEY;
      if (index >= folderItemLimit && !expandedFolders?.includes(capKey)) {
        onToggleFolderCap?.(capKey);
      }
    };
    for (const folderId of query.getFolderAndAncestorIds(page.parentId)) {
      const folder = vault.getFolder(folderId);
      if (folder) {
        expandCapFor(
          folder.parentId,
          getLevelIndex(
            membershipSelector,
            folder.parentId,
            'folder',
            folderId,
            getFolderSort?.(folder.parentId),
            getLevelOrder?.(folder.parentId)
          )
        );
      }
    }
    expandCapFor(
      page.parentId ?? null,
      getLevelIndex(
        membershipSelector,
        page.parentId ?? null,
        'page',
        revealPageId,
        getFolderSort?.(page.parentId ?? null),
        getLevelOrder?.(page.parentId ?? null)
      )
    );

    pendingRevealPageIdRef.current = revealPageId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealPageId]);

  useEffect(() => {
    const pageId = pendingRevealPageIdRef.current;

    if (!pageId) {
      return;
    }

    const node = document.querySelector<HTMLElement>(
      `[data-testid="${testIds.sidebar.noteItem(pageId)}"]`
    );

    if (!node) {
      return;
    }

    pendingRevealPageIdRef.current = null;
    scrollRowIntoView(node);
    flashRevealHighlight(node);
    onRevealHandled?.();
  });

  // Same composition PageHost.tsx uses to inject the page editor's own
  // WikiLink/Tag/embed resolution — cheap, stateless glue, not worth
  // memoizing (resolveTag.ts/resolveWikiLink.ts/resolvePageEmbed.ts).
  // Reused here so a row's compact Markdown rendering resolves
  // WikiLinks/Tags/embeds identically to the open page, not via a second
  // resolution implementation.
  const resolveIconImage = useContext(IdentityImageContext);
  const resolveWikiLink = createWikiLinkResolver(
    vault,
    pageOperations,
    folderOperations,
    effectivePageState,
    { openSystemFolder: openSystemFolderThrough(navigation), resolveIconImage }
  );
  const tagDisplayStyle = useTagDisplayStyle();
  const resolveTag = createTagResolver(navigation, effectivePageState, { tagDisplayStyle });
  const resolveEmbed = createPageEmbedResolver(vault, effectivePageState, resolveIconImage);

  // Single owner of "which row's overflow menu/rename session is open" —
  // shared by every row FolderTree recurses through (SidebarRowActions),
  // the mechanism that guarantees only one menu is ever open at a time and
  // that starting a rename elsewhere closes any other in-progress one.
  const [rootOrderMenuOpen, setRootOrderMenuOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const foldersHeaderRef = useRef<HTMLDivElement>(null);
  const navigableRows = tree.rows.filter(row => row.kind === 'cap' ? onToggleFolderCap !== undefined : row.itemId !== editingId);
  const activeRow = navigableRows.find(row =>
    (row.kind === 'folder' && row.itemId === workspace.activeFolderId) ||
    (row.kind === 'page' && row.itemId === workspace.activePageId));
  const treeNavigation = useRovingNavigation(navigableRows.map(row => row.id), activeRow?.id ?? '', 'vertical', {
    rowControls: true,
    recoverFocus: { enabled: () => !hasModalOverlay(), fallback: () => foldersHeaderRef.current },
    onHierarchyKey: (id, key, focusItem) => {
      const row = tree.rows.find(candidate => candidate.id === id);
      if (!row) return;
      if (key === 'ArrowRight') {
        if (row.kind !== 'folder' || row.isEmpty) return;
        if (!row.isExpanded) workspace.toggleFolderExpanded(row.itemId);
        else {
          const child = navigableRows.find(candidate => candidate.parentId === row.itemId);
          if (child) focusItem(child.id);
        }
      } else if (row.kind === 'folder' && row.isExpanded) {
        workspace.toggleFolderExpanded(row.itemId);
      } else if (row.parentId !== null) {
        const parent = tree.folders.get(row.parentId);
        if (parent) focusItem(parent.id);
      }
    },
  });
  // FavoriteList renders its own Entry instances for the same page/folder
  // IDs FolderTree renders under Workspace — a favorited page's Favorites
  // row and its Workspace row are two separate rendered rows that happen
  // to share a page ID, not one row. Menu-open state must therefore be
  // scoped per rendered list, not shared: reusing `openMenuId` above (keyed
  // only by id) would open both rows' menus together whenever the shared
  // id matched. This state, and the favoriteRowActions override below, are
  // FavoriteList's own independent instance of "which row's menu is open."
  const [favoriteOpenMenuId, setFavoriteOpenMenuId] = useState<string | null>(
    null
  );
  // Same reasoning for inline rename: renaming a favorite renames the underlying resource through
  // the very same channel (rowActions' title handlers), but only the row where it was started
  // enters edit mode — not the tree row that happens to share its id.
  const [favoriteEditingId, setFavoriteEditingId] = useState<string | null>(null);
  // The sidebar's confirmation surface — same shared primitive
  // (useConfirmationSurface) and same Confirmation/Dialog components the
  // topbar's ResourceTopBarActions uses, so folder archive/delete show
  // identically regardless of entry point. Replaces the previous
  // window.confirm()-based helpers, which did not reliably render in the
  // Tauri desktop shell.
  const confirmation = useConfirmationSurface();
  const toast = useToast();

  const location = createLocationActions(vault.root, toast);
  const requestCreateTemplate = useRequestCreateTemplate();

  const rowActions: SidebarRowActions = {
    ...buildNoteRowActions({
      onRequestCreateTemplate: requestCreateTemplate,
      vault,
      effectivePageState,
      pageOperations,
      folderOperations,
      membershipSelector,
      toast,
      isOpenPage: (pageId) => workspace.activePageId === pageId,
      openMenuId,
      onOpenMenu: (id) => setOpenMenuId(id),
      onCloseMenu: () => setOpenMenuId(null),
      editingId,
      onStartRename: (id) => setEditingId(id),
      onRenameEnd: () => setEditingId(null),
    }),

    // Same synchronous pre-check role as onNoteTitleCommit above.
    onFolderTitleCommit: (folderId, value) =>
      acceptRename(toast, value, folderOperations.canRename(folderId, value)) ? undefined : false,
    onFolderTitleEdit: (folderId, value) =>
      folderOperations.commitName(folderId, value),
    onFolderTitleFlush: (folderId) =>
      void folderOperations.requestNameSave(folderId),
    onFolderTitleCancel: (folderId) =>
      folderOperations.cancelNameEdit(folderId),
    // Same predicate, same message, same Confirmation/Dialog surface the
    // topbar uses (buildTopBarActions.tsx's identical getFolderArchiveConfirmation
    // call) — an empty folder archives directly; a non-empty one is gated
    // behind confirmation first. FolderOperations.archive() itself owns
    // post-archive navigation (ADR-025's fallback-page pattern) — nothing
    // here decides what happens to the active view.
    onToggleFavoriteFolder: (folderId, isFavorite) =>
      void folderOperations.updateMetadata(folderId, { favorite: !isFavorite }),
    onChangeFolderIcon: (folderId, emoji) =>
      void folderOperations.updateMetadata(folderId, { icon: emoji }),
    onArchiveFolder: (folderId) => {
      const { hasDescendants, message } = getFolderArchiveConfirmation(
        vault,
        folderId
      );

      if (hasDescendants) {
        confirmation.request({
          title: FOLDER_ARCHIVE_CONFIRMATION_TITLE,
          message,
          confirmLabel: FOLDER_ARCHIVE_CONFIRM_LABEL,
          onConfirm: () =>
            void archiveFolderWithUndo({ vault, folderOperations, toast }, folderId, {
              offerUndo: workspace.activeFolderId !== folderId,
            }),
        });
        return;
      }

      void archiveFolderWithUndo({ vault, folderOperations, toast }, folderId, {
        offerUndo: workspace.activeFolderId !== folderId,
      });
    },
    // Same flow as the topbar's Move (PageHost.tsx): same
    // buildMoveDestinationItems helper (excludeFolderId keeps a folder out
    // of its own destination list), same FolderOperations.move() call.
    getFolderMoveDestinations: (folderId) =>
      buildMoveDestinationItems(
        membershipSelector,
        folderId,
        moveZoneFor('folder', { moveZone: membershipSelector.getMoveZoneOfFolder(folderId) })
      ),
    // Returns the promise (the picker ignores it) so a drag-and-drop can observe a rejection.
    ...buildNoteFolderMoveActions({ vault, pageOperations, folderOperations }, toast, onItemLeftLevel),
    canMoveFolderInto: (folderId, destinationFolderId) =>
      folderOperations.canMove(folderId, destinationFolderId),
    canMoveNoteInto: (pageId, destinationFolderId) => pageOperations.canMove(pageId, destinationFolderId),
    getAncestorFolderIds: (item) => {
      const live = item.kind === 'folder' ? vault.getFolder(item.id) : item.kind === 'note' ? vault.getPage(item.id) : vault.getResource(item.id);
      return live ? query.getFolderAndAncestorIds(live.parentId) : [];
    },

    // Discrete-commit only, never rejects — see SidebarRowActions'
    // onResourceTitleCommit doc comment for why a resource rename has no
    // synchronous collision pre-check the way onNoteTitleCommit/
    // onFolderTitleCommit do.
    onResourceTitleCommit: (resourceId, value) => {
      void resourceOperations
        .renameResource(resourceId, value)
        .catch((error: unknown) => toast.fail('Couldn’t rename this file', error));
    },
    // Same no-confirmation shape as onArchiveNote above — a resource, like
    // a page, is always a single leaf with nothing nested inside it.
    onArchiveResource: (resourceId) => void archiveResourceWithUndo({ vault, resourceOperations, toast }, resourceId),
    // Same flow as Note/Folder's own Move (buildMoveDestinationItems +
    // *Operations.move), rooted at Assets: an Asset moves only within the
    // Assets hierarchy (ADR-049).
    resourceMoveDestinations: buildMoveDestinationItems(membershipSelector, undefined, 'assets'),
    onMoveResource: async (resourceId, destinationFolderId, options) => {
      try {
        await resourceOperations.moveResource(resourceId, destinationFolderId);
      } catch (error) {
        if (!options?.silent) reportMoveFailure(toast, 'file', error);
        throw error;
      }
    },

    // Location-actions pipeline — read-only OS/clipboard actions, so they
    // read straight from `vault` (getFolder/getResource + the
    // already-public `vault.root`) rather than going through
    // FolderOperations/ResourceOperations/the Gate, which own writes, not
    // this. `location` (createLocationActions) is the one shared
    // implementation for every entity kind, Notes included.
    onRevealFolderInFinder: (folderId) =>
      location.reveal(vault.getFolder(folderId)?.path),
    onCopyFolderPath: (folderId, format) =>
      location.copyPath(vault.getFolder(folderId), 'folder', format),
    onRevealResourceInFinder: (resourceId) =>
      location.reveal(vault.getResource(resourceId)?.path),
    onCopyResourcePath: (resourceId, format) =>
      location.copyPath(vault.getResource(resourceId), 'resource', format),
    // Read-only export, same reasoning as onRevealResourceInFinder above —
    // reads straight from `vault` rather than going through
    // ResourceOperations/the Gate, which own writes, not this.
    onDownloadResource: (resourceId) => {
      const resource = vault.getResource(resourceId);
      if (resource) {
        void downloadResource(resource.path, resource.name);
      }
    },
  };
  // Everything but "which row's menu is open" is still the shared
  // rowActions object above — archive/delete/duplicate/move/toggle-favorite
  // all dispatch through the same PageOperations/FolderOperations calls
  // regardless of which list triggered them. Only openMenuId/onOpenMenu/
  // onCloseMenu are overridden, to this list's own state, so a Favorites
  // row's menu opening never toggles open the Workspace row for the same
  // page ID (see favoriteOpenMenuId above).
  const favoriteRowActions: SidebarRowActions = {
    ...rowActions,
    openMenuId: favoriteOpenMenuId,
    onOpenMenu: (id) => setFavoriteOpenMenuId(id),
    onCloseMenu: () => setFavoriteOpenMenuId(null),
    editingId: favoriteEditingId,
    onStartRename: (id) => {
      setFavoriteOpenMenuId(null);
      setFavoriteEditingId(id);
    },
    onRenameEnd: () => setFavoriteEditingId(null),
  };
  const onShortcut = buildNotesShortcutHandler(
    navigation,
    pageOperations,
    folderOperations,
    getDefaultNoteFolderId
  );
  const favoriteItems = getFavoriteItems(
    query,
    effectivePageState,
    (folderId) => membershipSelector.getMoveZoneOfFolder(folderId)
  );
  const favoritesHeaderRef = useRef<HTMLDivElement>(null);
  const favoriteRows = favoriteItems.filter(item => item.id !== favoriteEditingId);
  const activeFavorite = favoriteRows.find(item =>
    item.id === (item.type === 'note' ? workspace.activePageId : workspace.activeFolderId));
  const favoriteNavigation = useRovingNavigation(favoriteRows.map(item => item.id), activeFavorite?.id ?? '', 'vertical', {
    rowControls: true,
    recoverFocus: { enabled: () => !hasModalOverlay(), fallback: () => favoritesHeaderRef.current },
  });

  const isFoldersEmpty = tree.levels.get(null)!.items.length === 0;

  // The section's "+" uses the same dialog as global New folder.
  const startNewRootFolder = () => {
    if (!workspace.isSectionExpanded('folders')) {
      workspace.toggleSectionExpanded('folders');
    }
    onRequestNewFolder();
  };

  const inboxFolder = membershipSelector.getInboxFolder();
  const renderFolders = (menu?: SelectionMenuHandle) => (
      <Section
        hasHeader
        // The root-folders section header reads "Folders". The vault's own folder name is still
        // available from getVaultDisplayName (the Workspace Collection page title uses it), kept
        // for where the sidebar will want it again.
        title="Folders"
        headerRef={foldersHeaderRef}
        contentProps={{
          ...selection.scopeProps,
          ...treeNavigation.groupProps,
          onKeyDown: (event) => {
            selection.scopeProps.onKeyDown(event);
            treeNavigation.groupProps.onKeyDown(event);
          },
          onContextMenuCapture: (event) => {
            if (!menu || !selection.active || event.defaultPrevented) return;
            const target = event.target as Element;
            if (!event.currentTarget.contains(target)) return;
            const row = target.closest<HTMLElement>('[data-tree-selection-id]');
            if (!row || !event.currentTarget.contains(row) ||
                target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="menu"]') ||
                row.querySelector('input, textarea, select, [contenteditable="true"]')) return;
            const id = row.dataset.treeSelectionId!;
            const rect = row.getBoundingClientRect();
            const keyboard = event.clientX === 0 && event.clientY === 0 && event.detail === 0;
            if (menu.handle(id, { x: keyboard ? rect.left : event.clientX, y: keyboard ? rect.bottom : event.clientY })) {
              event.preventDefault();
              event.stopPropagation();
              setOpenMenuId(null);
            }
          },
        }}
        // The header's actions are revealed by hovering the row (Entry.css). The menu opens in a portal, so the
        // pointer leaves the row — and without this the button collapses and the menu loses its anchor and jumps
        // to the window's corner. The same forceHover a folder row holds while its own menu is open.
        forceHover={rootOrderMenuOpen}
        isCollapsible
        // Header click only expands/collapses; the Workspace Collection
        // page is no longer opened from here.
        isTitleToggle
        isExpanded={workspace.isSectionExpanded('folders')}
        onExpandedChange={(expanded) =>
          workspace.setSectionExpanded('folders', expanded)
        }
        actions={
          <>
            <Button
              size="xs"
              isIconOnly
              aria-label="New folder"
              onClick={startNewRootFolder}
            >
              <AppIcon icon="plus" />
            </Button>
            {/* The section's three-dot menu, like a folder row's: the vault root's sort choices, listed directly
                under a "Sort by" heading. */}
            <OverflowMenu
              buttonSize="xs"
              items={buildSortByMenuItems(getFolderSort?.(null))}
              open={rootOrderMenuOpen}
              onOpenChange={setRootOrderMenuOpen}
              onSelect={(id) => {
                applyFolderSortSelection(id, null, getFolderSort?.(null), onFolderSortChange);
              }}
              side="bottom"
              alignment="start"
              buttonProps={{ 'aria-label': 'Folders actions' }}
            />
          </>
        }
      >
        <FolderTree
          projection={tree}
          rowNavigation={treeNavigation.rowProps}
          membershipSelector={membershipSelector}
          workspace={workspace}
          parentId={null}
          level={0}
          rowActions={rowActions}
          resolveWikiLink={resolveWikiLink}
          resolveTag={resolveTag}
          resolveEmbed={resolveEmbed}
          onToggleFolderCap={onToggleFolderCap}
          enableDrag
          selection={selection}
          getFolderSort={getFolderSort}
          getLevelOrder={getLevelOrder}
          onLevelOrderChange={onLevelOrderChange}
          onFolderSortChange={onFolderSortChange}
          onPageClick={onOpen}
          onDraftPageClick={onOpenDraft}
          onFolderClick={(folder) => {
            onOpenFolder(folder.id);
          }}
          onResourceClick={onOpenResource}
          onCreateNote={(folderId) => {
            // ADR-017: opens an unpersisted draft scoped to this folder —
            // openDraft() already opens the session/workspace itself, so
            // no composed .open() call is needed here, mirroring the
            // root-level 'new-note' shortcut in buildNotesShortcutHandler.
            void pageOperations.openDraft({ folderId });
          }}
        />
        {/* An empty section is not collapsed away: it explains itself; the section's "+" creates. */}
        {isFoldersEmpty && (
          <EmptyEntry>Create a folder to keep your notes organized</EmptyEntry>
        )}
      </Section>
  );

  return (
    <View navigation={<NotesShortcuts
          onShortcut={onShortcut}
          counts={{ inbox: inboxFolder ? countFolderItems(membershipSelector, inboxFolder.id) : 0 }}
          dropFolderIds={{
            templates: membershipSelector.getTemplatesFolder()?.id,
            inbox: inboxFolder?.id,
            assets: membershipSelector.getAssetsStorageFolder()?.id,
          }}
        />}>
      <FavoritesSection
        isEmpty={favoriteItems.length === 0}
        contentProps={favoriteNavigation.groupProps}
        headerRef={favoritesHeaderRef}
        title={getSystemLocationPresentation('favorites').label}
        isCollapsible
        isTitleToggle
        isExpanded={workspace.isSectionExpanded('favorites')}
        onExpandedChange={() => workspace.toggleSectionExpanded('favorites')}
      >
        <FavoriteList
          items={favoriteItems}
          rowNavigation={favoriteNavigation.rowProps}
          workspace={workspace}
          resolveWikiLink={resolveWikiLink}
          resolveTag={resolveTag}
          resolveEmbed={resolveEmbed}
          onOpenPage={(id) => {
            onOpen(id);
          }}
          onOpenFolder={(id) => {
            onOpenFolder(id);
          }}
          rowActions={favoriteRowActions}
          getFolderSort={getFolderSort}
          onFolderSortChange={onFolderSortChange}
        />
      </FavoritesSection>
      {renderSelectionMenu ? renderSelectionMenu(selection, renderFolders) : renderFolders()}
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
            onConfirm={confirmation.confirm}
            onCancel={confirmation.cancel}
          />
        )}
      </Dialog>
    </View>
  );
}
