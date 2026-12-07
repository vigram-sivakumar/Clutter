import type { ReactNode } from 'react';
import type { Page, PageType } from '@core/vault/models/Page';
import type { Folder } from '@core/vault/models/Folder';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { CountBadge } from '@components/count-badge/CountBadge';
import { buildResourceActionMenu } from '@core/presentation/resourceActions/buildResourceActionMenu';
import type { ResourceActionSurface } from '@core/presentation/resourceActions/resourceActionSurfaces';
import {
  buildArchiveTopBarMenu,
  DELETE_ALL_ARCHIVED_CONFIRMATION,
} from '@features/notes/topbar/archiveTopBarMenu.config';
import { createLocationActions } from '@features/notes/helpers/createLocationActions';
import type { CopyNotifier } from '@shared/helpers/copyWithFeedback';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';

import { renderTopBarActions, topBarActionProps, type TopBarActionsOptions } from './topBarRegistry';
import type {
  ResourceTopBarActionsProps,
  TopBarMenuItemConfig,
  TopBarPageState,
} from './ResourceTopBarActions';

function isPage(entry: Page | Folder): entry is Page {
  return 'type' in entry;
}

type TopBarResourceType = PageType | 'folder' | 'reserved-folder';

// ADR-023: routes through MembershipSelector.isSystemFolder() rather than
// calling Vault.isReservedFolder() directly — the single owning
// classification layer for "is this a system/reserved folder," same as
// systemPresentation.ts's getSystemLocationForFolder().
function getTopBarResourceType(
  resource: Page | Folder,
  membershipSelector: MembershipSelector
): TopBarResourceType {
  if (isPage(resource)) {
    return resource.type;
  }

  if (membershipSelector.isSystemFolder(resource)) {
    return 'reserved-folder';
  }

  return 'folder';
}

/**
 * Resolves the state-aware menu for a page type. Lives here, not in
 * topBarRegistry.tsx, because this is the one place that already narrows
 * Page | Folder to a specific Page and its type — and, for drafts (see
 * buildDraftTopBarActions below), the one place a PageType is known
 * without a backing Page at all (ADR-017).
 */
function buildMenuForType(
  type: PageType,
  state: TopBarPageState,
  isFavorite: boolean,
  isDeletable: boolean,
  isTemplate: boolean = false,
  isEffectivelyArchived: boolean = false,
  referencesHidden: boolean = false,
  surface: ResourceActionSurface = 'topbar',
  isLocked = false,
  canToggleLock = false
): readonly TopBarMenuItemConfig[] {
  switch (type) {
    case 'note':
      return buildResourceActionMenu(
        'note',
        {
          isDraft: state === 'draft',
          status: state === 'archived' ? 'archived' : 'active',
          isFavorite,
          isDeletable,
          isTemplate,
          isEffectivelyArchived,
          referencesHidden,
          isLocked,
          canToggleLock,
        },
        surface
      );
    // Daily Notes deliberately do not support favoriting (unlike Note/
    // Folder) — buildDailyNoteTopBarMenu takes no isFavorite param.
    case 'daily-note':
      return buildResourceActionMenu(
        'daily-note',
        {
          isDraft: state === 'draft',
          status: state === 'archived' ? 'archived' : 'active',
          isDeletable,
          isEffectivelyArchived,
          referencesHidden,
          isLocked,
          canToggleLock,
        },
        surface
      );
    default:
      return [];
  }
}

export interface TopBarParts {
  actions: ReactNode;
}

export interface BuildTopBarActionsOptions {
  membershipSelector: MembershipSelector;
  /**
   * The vault's own root — needed only for the location-actions pipeline
   * below (`getLocationPathRepresentations`'s "At Vault"/Markdown
   * representations). `resource.path` itself is already directly
   * available (this function's own `resource` param), so no other
   * `vault` access is needed here.
   */
  vaultRoot: string;
  /** Confirms or reports a Copy path; absent, a refused copy is only logged. */
  notifier?: CopyNotifier;
  onArchive?: () => void;
  onRestore?: () => void;
  onDelete?: () => void;
  /**
   * The Archive page's 'Delete all'. Passed only when `resource` is the Archive folder; a reserved
   * folder without it still has no top bar actions. `archiveIsEmpty` disables the item.
   */
  onDeleteAll?: () => void;
  archiveIsEmpty?: boolean;
  onDuplicate?: () => void;
  /** The menu's 'Save as template' — opens the dialog that copies this page into a new Template. */
  onCreateTemplate?: () => void;
  /**
   * ADR-026: set only when archiving `resource` (a folder) needs
   * confirmation first — i.e. it has descendants. Ignored for a page.
   * See ResourceTopBarActions' matching prop for how this gates dispatch.
   */
  archiveConfirmationMessage?: string;
  /** Same shape as archiveConfirmationMessage, for 'delete'. */
  deleteConfirmationMessage?: string;
  /** Present only when `resource`'s menu includes a `move-to` item — see ResourceTopBarActions' matching props. */
  moveDestinations?: PickerListItem[];
  onMove?: (destinationFolderId: string | null) => void;
  /** Present alongside moveDestinations — see ResourceTopBarActions' matching prop. */
  onCreateFolder?: (name: string) => Promise<string>;
  /**
   * PageHost.tsx's onToggleFavorite — a plain
   * PageOperations.updateMetadata({ favorite: !current })/
   * FolderOperations.updateMetadata({ favorite: !current }) call, same
   * shape as onArchive/onDelete/etc. above, for whichever resource type
   * `buildTopBarActions` was called for. `isFavorite` itself needs no
   * caller-supplied counterpart since buildTopBarActions already has
   * `resource` and reads `resource.metadata.favorite` directly. Ignored
   * (never forwarded) for a Daily Note — see buildTopBarActions'
   * `isFavoritable` check; Daily Notes do not support favoriting.
   */
  onToggleFavorite?: () => void;
  onToggleLock?: () => void;
  /**
   * ADR-052: the References section is not currently on screen (explicitly or automatically hidden) — names
   * the `toggle-references` item. Pages only; ignored for a folder.
   */
  referencesHidden?: boolean;
  /** The note's reference count, shown beside the `toggle-references` item. Pages only. */
  referencesCount?: number;
  /** The `toggle-references` item's handler — flips the note's saved Hide/Show choice. Pages only. */
  onToggleReferences?: () => void;
  /**
   * Whether `resource` is archived (or inside an archived folder) right now, read live from the vault — set by
   * `buildResourceMenuOptions`, carried onto the right-click menu as `isArchived` (see ResourceTopBarActionsProps).
   */
  isArchivedNow?: () => boolean;
  /** What the menu's Rename opens (the right-click menu only; the topbar's title is edited inline). */
  rename?: ResourceTopBarActionsProps['rename'];
  /** What the menu's Change icon opens (the right-click menu only; the open page has an icon control in its header). */
  changeIcon?: ResourceTopBarActionsProps['changeIcon'];
}

/**
 * Resolves a resource's More actions menu and the options its handlers are bound from. The one
 * place that decides which actions a resource has, in which state — read by the topbar
 * (`buildTopBarActions`) and by the Collection View's right-click menu (`buildResourceContextMenu`),
 * which differ only in the surface profile the menu is built for.
 */
function resolveTopBarMenu(
  resource: Page | Folder,
  options: BuildTopBarActionsOptions,
  surface: ResourceActionSurface
): { resourceType: TopBarResourceType; actionOptions: TopBarActionsOptions } {
  const resourceType = getTopBarResourceType(resource, options.membershipSelector);
  // Daily Notes deliberately do not support favoriting (unlike Note/
  // Folder) — isFavorite/onToggleFavorite are never forwarded for one, so
  // its standalone favorite button (ResourceTopBarActions is shared across
  // all three resource types) renders inert, the same "unwired" shape any
  // unsupported item already has elsewhere.
  const isFavoritable = !isPage(resource) || resource.type === 'note';
  const isFavorite = isFavoritable ? resource.metadata.favorite : false;
  // Deletion-UX product decision: permanent Delete is withdrawn from every
  // ordinary workspace resource (Archive is its removal action instead)
  // and preserved only for a resource that is itself archived or a
  // descendant of the reserved Archive folder — the exact relationship
  // MembershipSelector.isEffectivelyArchived already owns (ADR-026 §5), so
  // this composes that existing predicate with the resource's own status
  // rather than adding a new selector method or a parallel ad hoc check.
  // The shared effectively-archived policy (MembershipSelector.isEntityEffectivelyArchived): the
  // resource itself or an archived folder above it. Also what hides every organizing/editing action.
  const isEffectivelyArchived = options.membershipSelector.isEntityEffectivelyArchived(resource);
  const isDeletable = isEffectivelyArchived;
  // What the menu calls "archived" (and so offers Restore for) is location too: the item sits directly in
  // Archive/. A deeper one is archived along with its folder and has Delete only.
  const restorableState: 'active' | 'archived' = options.membershipSelector.isRestorable(resource)
    ? 'archived'
    : 'active';
  const baseMenu = !isPage(resource) && resourceType === 'reserved-folder'
    ? options.onDeleteAll
      ? buildArchiveTopBarMenu(options.archiveIsEmpty ?? false)
      : []
    : isPage(resource)
    ? buildMenuForType(
        resource.type,
        restorableState,
        isFavorite,
        isDeletable,
        options.membershipSelector.isInTemplatesFolder(resource.parentId),
        isEffectivelyArchived,
        options.referencesHidden,
        surface,
        resource.metadata.locked === true,
        Boolean(options.onToggleLock)
      )
    : buildResourceActionMenu(
        'folder',
        { status: restorableState, isFavorite, isDeletable, isEffectivelyArchived },
        surface
      );

  // The reference count trails the Hide/Show references item, as a CountBadge (a UI component, so it is
  // attached here in the app layer rather than in the presentation-layer definition).
  const menu = baseMenu.map((item) =>
    item.id === 'toggle-references' && options.referencesCount
      ? { ...item, trailing: <CountBadge size="small" count={options.referencesCount} /> }
      : item
  );

  // Location-actions pipeline — pure reads of `resource.path`/`options.
  // vaultRoot`, so built directly here rather than requiring every caller
  // (PageHost.tsx's folder/page branches) to construct the same two
  // closures themselves. No Gate/PageOperations/FolderOperations
  // involvement, same reasoning as the sidebar's identical handlers
  // (Sidebar.Notes.tsx/Sidebar.DailyNotes.tsx).
  const location = createLocationActions(options.vaultRoot, options.notifier);
  const onRevealInFinder = () => location.reveal(resource.path);
  const onCopyPath = (format: LocationPathFormat) =>
    location.copyPath(resource, isPage(resource) ? 'page' : 'folder', format);

  return {
    resourceType,
    actionOptions: {
      menu,
      onArchive: options.onArchive,
      onRestore: options.onRestore,
      onDelete: options.onDelete,
      onDeleteAll: options.onDeleteAll,
      deleteAllConfirmation: options.onDeleteAll
        ? DELETE_ALL_ARCHIVED_CONFIRMATION
        : undefined,
      onDuplicate: options.onDuplicate,
      onCreateTemplate: options.onCreateTemplate,
      archiveConfirmationMessage: options.archiveConfirmationMessage,
      deleteConfirmationMessage: options.deleteConfirmationMessage,
      moveDestinations: options.moveDestinations,
      onMove: options.onMove,
      onCreateFolder: options.onCreateFolder,
      isFavorite,
      // An archived resource keeps its favorite flag (it returns to Favorites on restore) but has no
      // star to change it from.
      onToggleFavorite: isFavoritable && !isEffectivelyArchived && !(isPage(resource) && resource.metadata.locked) ? options.onToggleFavorite : undefined,
      onRevealInFinder,
      onCopyPath,
      onToggleReferences: options.onToggleReferences,
      isLocked: isPage(resource) && resource.metadata.locked === true,
      lockResourceId: isPage(resource) ? resource.id : undefined,
      onToggleLock: isPage(resource) && !isEffectivelyArchived ? options.onToggleLock : undefined,
    },
  };
}

/**
 * Builds trailing top bar actions for the currently active resource.
 */
export function buildTopBarActions(
  resource: Page | Folder,
  options: BuildTopBarActionsOptions
): TopBarParts {
  const { resourceType, actionOptions } = resolveTopBarMenu(resource, options, 'topbar');
  return { actions: renderTopBarActions(resourceType, actionOptions) };
}

/**
 * The right-click menu for a resource that is NOT the open page (a Collection View item): the
 * topbar's menu and handler wiring for that resource, built from the same options and the same
 * definitions, on the `context` surface profile. `null` when the resource has no actions (a reserved
 * folder), so no empty menu is ever shown.
 */
export function buildResourceContextMenu(
  resource: Page | Folder,
  options: BuildTopBarActionsOptions
): ResourceTopBarActionsProps | null {
  const { resourceType, actionOptions } = resolveTopBarMenu(resource, options, 'context');
  const props = topBarActionProps(resourceType, actionOptions);
  const offers = (id: string) => props?.menu.some((item) => item.id === id && !item.disabled) === true;

  return props && props.menu.length > 0
    ? {
        ...props,
        resourceId: resource.id,
        isArchived: options.isArchivedNow,
        // Only for an item the menu really offers: never a dialog with no menu entry to open it.
        rename: offers('rename') ? options.rename : undefined,
        changeIcon: offers('change-icon') ? options.changeIcon : undefined,
      }
    : null;
}

/**
 * The draft (ADR-017) counterpart to buildTopBarActions: same page chrome
 * (favorite/width-fill/overflow menu — see ResourceTopBarActions), built
 * from just a PageType since a draft has no backing Page/Folder/Vault
 * entry yet. Archive/restore render disabled, never omitted (ADR-017
 * Decision item 9) — no handlers are passed because a disabled MenuItem
 * never invokes onClick (Entry's own disabled guard). Delete is omitted
 * outright (isDeletable: false) rather than rendered disabled — a draft is
 * definitionally an ordinary workspace resource (it has no Vault entry to
 * be archived at all), the same "no Delete entry point" treatment every
 * persisted ordinary resource now gets, see buildTopBarActions' isDeletable.
 */
export function buildDraftTopBarActions(type: PageType): TopBarParts {
  return {
    actions: renderTopBarActions(type, {
      // A draft has no persisted PageMetadata (ADR-017) — favorite is
      // always false pre-promotion, same as EffectivePage's draft case.
      // No menu: every item a draft's menu could hold needs a saved page (Move,
      // Reveal, Copy path, Archive) or has no handler on a draft (Duplicate, Favorite), so it would
      // be a button of dead entries. It appears once the first save makes the draft a page.
      menu: [],
    }),
  };
}
