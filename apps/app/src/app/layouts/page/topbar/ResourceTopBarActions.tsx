import { useState } from 'react';

import { Button } from '@components/button/Button';
import { OverflowMenu } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import type {
  OverlayAlignment,
  OverlaySide,
} from '@components/overlay/Overlay.types';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { AppIcon } from '@shared/icon';
import {
  ResourceMenuDialogs,
  useResourceMenuDispatch,
} from './useResourceMenuDispatch';
import type { PageStatus } from '@core/vault/models/PageMetadata';
import { Pill } from '@components/property-list/Pill';

/**
 * A page's top-bar-relevant lifecycle state: its persisted `PageStatus`,
 * or the explicit `'draft'` state for an unpersisted `PageOperations`
 * draft (ADR-017) — a real, named third value, never represented as
 * `undefined`/`null` standing in for "not yet persisted" (a menu builder
 * that forgot to check would otherwise silently treat a draft as active).
 */
export type TopBarPageState = PageStatus | 'draft';

/**
 * Re-exported from OverflowMenu, the generic primitive this menu shape
 * actually belongs to (ADR-017 Decision item 9 / ADR-016 Finding A's
 * "disabled, not silently inert" pattern governs the `disabled` field) —
 * kept under this name so every existing importer (buildTopBarActions.tsx,
 * topBarRegistry.tsx, the per-type menu configs) is unaffected.
 */
export type TopBarMenuItemConfig = OverflowMenuItemConfig;

const OVERFLOW_SIDE: OverlaySide = 'bottom';
const OVERFLOW_ALIGNMENT: OverlayAlignment = 'end';

/**
 * What Rename opens: the shared name (+ description + icon) dialog, in rename mode. Present only for a resource
 * whose menu has a `rename` item; each field is shown only where the resource supports it.
 */
export interface ResourceRenameConfig {
  /** What is being renamed — the dialog's wording ("Rename folder"). */
  readonly noun: 'folder' | 'note' | 'file';
  readonly name: string;
  readonly description?: string;
  /** The current resource identity. */
  readonly icon?: string;
  readonly iconImage?: string;
  readonly allowImageUpload?: boolean;
  readonly withDescription: boolean;
  readonly withIcon: boolean;
  /** A cheap synchronous duplicate check, where the domain has one; the operation itself still validates. */
  canRename?(name: string): boolean;
  /** Saves through the resource's own operations; a rejection is shown in the dialog. */
  onSubmit(
    name: string,
    icon: string | undefined,
    description: string | undefined,
    imageEdit?: import('@features/notes/shortcuts/NewFolderContent').IconImageEdit
  ): Promise<void>;
}

/** What Change icon opens: the shared icon picker, for a resource whose menu has a `change-icon` item. */
export interface ResourceChangeIconConfig {
  readonly hasIcon: boolean;
  onSelect(emoji: string): void;
  onUploadImage?(path: string): void;
  onRemove(): void;
}

export interface ResourceTopBarActionsProps {
  /** The Rename dialog's content (see `ResourceRenameConfig`). */
  rename?: ResourceRenameConfig;
  /** The Change icon picker's actions (see `ResourceChangeIconConfig`). */
  changeIcon?: ResourceChangeIconConfig;
  /**
   * The resource this menu acts on, when it is one note, folder or file. A selection's menu uses it to run an
   * action once per resource however many selected entries lead to it.
   */
  resourceId?: string;
  /** Live ancestor identities, when the surface can select nested items. Structural actions carry the subtree once. */
  ancestorResourceIds?: () => readonly string[];
  /** Awaitable, toast-free operations for a selection; single-item handlers keep their own feedback. */
  batch?: import('../body/selectionBatchFeedback').SelectionBatchItem;
  /**
   * Whether the resource is archived (or inside an archived folder) RIGHT NOW — read when called, not when the
   * menu was built. A selection's menu asks before archiving each item, so a stale selection (an item archived
   * since) is skipped rather than failing with "already archived".
   */
  isArchived?: () => boolean;
  menu: readonly TopBarMenuItemConfig[];
  handlers?: Partial<Record<string, () => void>>;
  /**
   * When present, selecting 'archive' shows the shared Confirmation
   * surface (this message) before invoking handlers.archive, instead of
   * firing it immediately. Absent for every resource type/case that
   * doesn't need one (notes — ADR-024's page-delete-no-confirmation
   * decision extends to archive; an empty folder) — 'archive' fires
   * directly via handlers.archive.
   */
  archiveConfirmationMessage?: string;
  /** Overrides the Archive confirmation's title (default is the folder wording) — the selection menu's, for several items. */
  archiveConfirmationTitle?: string;
  /**
   * Same shape as archiveConfirmationMessage, for 'delete'. Unlike
   * archiveConfirmationMessage, this is now always supplied by every
   * caller whenever a 'delete' item is even in `menu` — the deletion-UX
   * product decision (superseding ADR-024's resolved product decision #1)
   * is that Delete is only ever reachable for a resource that is archived
   * or a descendant of the reserved Archive folder, and every such delete
   * requires confirmation regardless of whether a folder being deleted is
   * empty (see getFolderDeleteConfirmation/PAGE_DELETE_CONFIRMATION_MESSAGE
   * in folderActionConfirmation.ts).
   */
  deleteConfirmationMessage?: string;
  /** Overrides the Delete confirmation's title (default 'Delete permanently?') — the Tag page's 'Delete <name>?'. */
  deleteConfirmationTitle?: string;
  /**
   * The Archive page's 'delete-all' item: when present, selecting it shows the shared
   * Confirmation surface with this copy before invoking handlers['delete-all'].
   */
  deleteAllConfirmation?: {
    readonly title: string;
    readonly message: string;
    readonly confirmLabel: string;
    readonly confirmVariant?: 'danger' | 'primary';
  };
  /**
   * The Move destination picker's folder list — present only when the
   * caller's menu includes a `move-to` item (buildMoveDestinationItems.ts
   * is the one place this list is built, from MembershipSelector, which
   * already excludes Archive/Daily Notes/reserved folders and — for a
   * folder being moved — itself and its own descendants). Absent for a
   * resource type that never gets a `move-to` item at all (Daily Note).
   */
  moveDestinations?: PickerListItem[];
  /** Invoked with the chosen destination (`null` = vault root) when a Move destination is selected. */
  onMove?: (destinationFolderId: string | null) => void;
  /**
   * Present alongside moveDestinations when the Move picker should offer
   * creating a new folder for a non-matching search — forwarded straight
   * to MoveDestinationPicker, see its own doc comment for the full flow.
   */
  onCreateFolder?: (name: string) => Promise<string>;
  /**
   * Current favorite state for the standalone favorite icon button
   * (below) — only meaningful when `onToggleFavorite` is also present.
   */
  isFavorite?: boolean;
  /**
   * Invoked by both the standalone favorite icon button and the overflow
   * menu's `toggle-favorite` item (routed generically through `handlers`
   * below, keyed by that same id) — one PageOperations.updateMetadata /
   * FolderOperations.updateMetadata call (per resource type), two entry
   * points into it, never two implementations. Absent (undefined) omits
   * the standalone button entirely, for any resource type that doesn't
   * support favoriting (a Daily Note, a draft, a reserved folder — the
   * latter never reaches this component at all, topBarRegistry dispatches
   * it to its own no-op renderer instead).
   */
  onToggleFavorite?: () => void;
  isLocked?: boolean;
  onToggleLock?: () => void;
}

/**
 * Shared overflow-menu top bar actions for any resource type (note,
 * daily note, folder). Each resource passes its own menu config and a
 * handlers map keyed by menu item id — items with no matching handler
 * still render but only close the menu when clicked, exactly as every
 * currently-unwired item already behaves today.
 *
 * The confirmation surface (useConfirmationSurface) is the same primitive
 * the sidebar's folder row actions use (Sidebar.Notes.tsx) — one
 * mechanism, one component, shared by every entry point, replacing the
 * divergent window.confirm()/broken-stub behavior both surfaces used to
 * have independently. The Move destination picker (useMoveDestinationTrigger
 * + MoveDestinationPicker) is the same shared-primitive shape, reused by
 * the sidebar's own row components (Folder.tsx/Note.tsx) so Move has
 * exactly one flow regardless of entry point.
 */
export function ResourceTopBarActions({
  menu,
  handlers,
  archiveConfirmationMessage,
  deleteConfirmationMessage,
  deleteConfirmationTitle,
  deleteAllConfirmation,
  moveDestinations,
  onMove,
  onCreateFolder,
  isFavorite,
  onToggleFavorite,
  isLocked = false,
  onToggleLock,
}: ResourceTopBarActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dispatch = useResourceMenuDispatch({
    handlers,
    archiveConfirmationMessage,
    deleteConfirmationMessage,
    deleteConfirmationTitle,
    deleteAllConfirmation,
    moveDestinations,
  });
  const { moveTrigger } = dispatch;

  return (
    <>
      {onToggleFavorite && (
        <Button
          size="medium"
          isIconOnly
          onClick={onToggleFavorite}
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        >
          <AppIcon icon={isFavorite ? 'favouriteFilled' : 'favouriteOutline'} />
        </Button>
      )}
      {isLocked && onToggleLock && (
        <Button
          variant="filled"
          size="small"
          leading={<AppIcon icon="lock" />}
          onClick={onToggleLock}
          aria-label="Locked — unlock note"
          title="Unlock note"
        >
          Locked
        </Button>
      )}
      {/* A menu with no items would be a button that opens nothing — so there is no button. */}
      {menu.length > 0 && (
        <OverflowMenu
          items={menu}
          triggerRef={moveTrigger.triggerRef}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onSelect={dispatch.select}
          side={OVERFLOW_SIDE}
          alignment={OVERFLOW_ALIGNMENT}
          buttonSize="medium"
          buttonProps={{
            interaction: 'default',
            'aria-label': 'More actions',
            // Stays highlighted while its menu is open (even with the pointer over the menu), like every other menu trigger.
            isActive: menuOpen,
          }}
        />
      )}

      <ResourceMenuDialogs
        dispatch={dispatch}
        anchorRef={moveTrigger.triggerRef}
        moveDestinations={moveDestinations}
        onMove={onMove}
        onCreateFolder={onCreateFolder}
        side={OVERFLOW_SIDE}
        alignment={OVERFLOW_ALIGNMENT}
      />
    </>
  );
}
