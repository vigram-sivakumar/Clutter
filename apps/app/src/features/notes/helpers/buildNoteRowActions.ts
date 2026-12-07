import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { Vault } from '@core/vault/models/Vault';
import type { NoteRowActions } from '../sidebar/FolderTree';
import { buildMoveDestinationItems } from './buildMoveDestinationItems';
import { createFolderInZone } from './createFolderInZone';
import type { ToastApi } from '@components/toast/ToastProvider';
import { acceptRename } from '@components/toast/showNameTaken';
import { archivePageWithUndo } from './archiveWithUndo';
import { createLocationActions } from './createLocationActions';
import { buildNoteFolderMoveActions } from './buildMoveDropActions';

export interface BuildNoteRowActionsDeps {
  readonly vault: Vault;
  readonly effectivePageState?: Pick<EffectivePageState, 'getPage'>;
  readonly pageOperations: PageOperations;
  readonly folderOperations: FolderOperations;
  readonly membershipSelector: MembershipSelector;
  /** Reports a failed archive, duplicate or move, offers Undo after an archive, and confirms Copy path. */
  readonly toast: ToastApi;
  /** Whether `pageId` is the note on screen: its ArchivedBanner already says it was archived, so no Undo toast. */
  readonly isOpenPage?: (pageId: string) => boolean;
  /** Opens the Create template dialog (CreateTemplateProvider); absent outside it. */
  readonly onRequestCreateTemplate?: (pageId: string) => void;

  /**
   * Which row's overflow menu/rename session is active — caller-owned
   * state, same as Sidebar.Notes.tsx's own openMenuId/editingId. A second
   * list of Note rows (e.g. Tags' expanded-tag note list) passes its own
   * independent instance of this state, exactly like Sidebar.Notes.tsx's
   * own FavoriteList does via favoriteOpenMenuId/favoriteRowActions — so
   * opening a menu in one list never affects the other, even for the same
   * page id.
   */
  readonly openMenuId: string | null;
  onOpenMenu(id: string): void;
  onCloseMenu(): void;
  readonly editingId: string | null;
  onStartRename(id: string): void;
  onRenameEnd(): void;
}

/**
 * Builds the Note-row action handlers (`NoteRowActions`) every Note row
 * in the sidebar dispatches through — menu/rename wiring plus the actual
 * mutations (archive/duplicate/favorite/icon/move/reveal/copy-path), all
 * going through the same `PageOperations`/`FolderOperations` calls
 * Sidebar.Notes.tsx always has, regardless of which list renders the row.
 * Extracted here (ADR: Tags sidebar expanded note list) so a second
 * caller reuses the exact same handlers instead of a parallel
 * implementation — see `NoteRowActions`'s own doc comment.
 */
export function buildNoteRowActions(deps: BuildNoteRowActionsDeps): NoteRowActions {
  const {
    vault,
    effectivePageState,
    pageOperations,
    folderOperations,
    membershipSelector,
    toast,
    isOpenPage,
    onRequestCreateTemplate,
    openMenuId,
    onOpenMenu,
    onCloseMenu,
    editingId,
    onStartRename,
    onRenameEnd,
  } = deps;

  const location = createLocationActions(vault.root, toast);

  return {
    openMenuId,
    onOpenMenu,
    onCloseMenu,

    editingId,
    onStartRename: (id) => {
      onCloseMenu();
      onStartRename(id);
    },
    onRenameEnd,

    onNoteTitleEdit: (pageId, value) => pageOperations.commitTitle(pageId, value),
    onNoteTitleFlush: (pageId) => void pageOperations.requestTitleSave(pageId),
    onNoteTitleCancel: (pageId) => pageOperations.cancelTitleEdit(pageId),
    // A synchronous pre-check only — the continuous channel above
    // (onNoteTitleEdit/onNoteTitleFlush) already persists; this exists so
    // Enter/blur-changed on a colliding title rejects immediately (stay
    // open, shake) instead of waiting on the debounced save to fail.
    onNoteTitleCommit: (pageId, value) =>
      acceptRename(toast, value, pageOperations.canRename(pageId, value)) ? undefined : false,
    onDraftTitleCommit: (pageId, value) => {
      if (!acceptRename(toast, value, pageOperations.canRename(pageId, value))) {
        return false;
      }

      void pageOperations.updateDraftTitle(pageId, value);
    },
    onArchiveNote: (pageId) =>
      void archivePageWithUndo({ vault, pageOperations, effectivePageState, toast }, pageId, { offerUndo: !isOpenPage?.(pageId) }),
    onDuplicateNote: (pageId) =>
      void pageOperations
        .duplicate(pageId)
        .catch((error: unknown) => toast.fail('Couldn’t duplicate this note', error)),
    onToggleNoteLock: (pageId) => {
      const page = vault.getPage(pageId);
      if (page) void pageOperations.setNoteLocked(pageId, !page.metadata.locked).catch(error => toast.fail('Could not change note lock', error));
    },
    onToggleFavoriteNote: (pageId, isFavorite) =>
      void pageOperations.updateMetadata(pageId, { favorite: !isFavorite }),
    onCreateTemplate: (pageId) => onRequestCreateTemplate?.(pageId),
    onChangeNoteIcon: (pageId, emoji) =>
      void pageOperations.updateMetadata(pageId, { icon: emoji }),
    // Same flow as the topbar's Move (PageHost.tsx): same
    // buildMoveDestinationItems helper, same PageOperations.move() call —
    // nothing about Move is reimplemented for a second caller.
    noteMoveDestinations: buildMoveDestinationItems(membershipSelector),
    createFolderInZone: (zone) => createFolderInZone(folderOperations, membershipSelector, zone),
    // Reports a failed move, then rethrows it, so a drag-and-drop still observes the rejection (and does not
    // go on as if the item had moved). The picker ignores the promise (see settleMove).
    onMoveNote: buildNoteFolderMoveActions(deps, toast).onMoveNote,
    // Same flow as the topbar's Move (PageHost.tsx): root-level creation
    // via the existing FolderOperations.create(), the same operation the
    // Notes sidebar's "+" button already uses.
    onCreateFolder: (name) => folderOperations.create(name, null),

    onRevealPageInFinder: (pageId) => location.reveal(vault.getPage(pageId)?.path),
    onCopyPagePath: (pageId, format) => location.copyPath(vault.getPage(pageId), 'page', format),
  };
}
