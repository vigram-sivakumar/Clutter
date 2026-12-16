import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import type { ResourceActionHandlers } from '@core/presentation/resource-actions/resourceActionTypes';
import { buildMenuFromDefinitions, buildResourceActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import { RESOURCE_ACTIONS } from '@core/presentation/resource-actions/resourceActionDefinitions';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';

/** The asset operations a menu surface can supply — each is optional, as the overlays' props are. */
export interface AssetMenuActions {
  onStartRename?(resourceId: string): void;
  onArchiveResource?(resourceId: string): void;
  onRevealResourceInFinder?(resourceId: string): void;
  onRevealResourceInClutter?(resourceId: string): void;
  onCopyResourcePath?(resourceId: string, format: LocationPathFormat): void;
  onDownloadResource?(resourceId: string): void;
  onRestoreResource?(resourceId: string): void;
  onDeleteResource?(resourceId: string): void;
}

/**
 * The id → operation map for a vault asset's menu (ADR-048) — one shape for the Notes-tree row, the
 * image overlay, the PDF embed and the PDF viewer, replacing each one's dispatch ladder. 'move-to'
 * is intercepted by the shared Move picker before dispatch.
 */
export function buildAssetMenuHandlers(
  actions: AssetMenuActions,
  resourceId: string
): ResourceActionHandlers {
  return {
    rename: () => actions.onStartRename?.(resourceId),
    archive: () => actions.onArchiveResource?.(resourceId),
    'reveal-in-finder': () => actions.onRevealResourceInFinder?.(resourceId),
    'reveal-in-clutter': () => actions.onRevealResourceInClutter?.(resourceId),
    download: () => actions.onDownloadResource?.(resourceId),
    restore: () => actions.onRestoreResource?.(resourceId),
    delete: () => actions.onDeleteResource?.(resourceId),
    'copy-path-at-vault': () => actions.onCopyResourcePath?.(resourceId, 'at-vault'),
    'copy-path-full-path': () => actions.onCopyResourcePath?.(resourceId, 'full-path'),
    'copy-path-as-markdown': () => actions.onCopyResourcePath?.(resourceId, 'as-markdown'),
  };
}

/** Local media surfaces share capability admission before the canonical
 * registry derives wording, availability, order and dividers. Archived
 * images keep their explicitly granted export; archived PDFs do not. */
export function buildLocalMediaAssetActionMenu(actions: AssetMenuActions, options: {
  assetKind: 'image' | 'pdf';
  canMove: boolean;
  archived?: boolean;
  safeOnly?: boolean;
  canSetAsCover?: boolean;
  canCopyImage?: boolean;
  canRename?: boolean;
  surface?: 'assets-collection' | 'overlay';
}) {
  const ids: (string | false | undefined)[] = options.archived
    ? [options.assetKind === 'image' && actions.onDownloadResource !== undefined && 'download',
        actions.onRestoreResource && !options.safeOnly && 'restore',
        actions.onDeleteResource && !options.safeOnly && 'delete']
    : [!options.safeOnly && options.canRename && 'rename',
        !options.safeOnly && options.canMove && 'move-to',
        !options.safeOnly && options.canSetAsCover && 'set-as-cover-image',
        options.canCopyImage && 'copy-image',
        actions.onRevealResourceInClutter && 'reveal-in-clutter',
        actions.onRevealResourceInFinder && 'reveal-in-finder',
        actions.onCopyResourcePath && 'copy-path', actions.onDownloadResource && 'download',
        !options.safeOnly && !!actions.onArchiveResource && 'archive'];
  const executable = ids.filter((id): id is string => typeof id === 'string');
  return buildMenuFromDefinitions(RESOURCE_ACTIONS.asset.filter(definition => executable.includes(definition.id)), {
    assetKind: options.assetKind, status: options.archived && actions.onRestoreResource ? 'archived' : 'active',
    isEffectivelyArchived: options.archived, isDeletable: options.archived,
    canMove: options.canMove, executable,
    setAsCoverImage: options.canSetAsCover ? 'enabled' : undefined,
  }, options.surface ?? 'overlay', 'asset');
}

/**
 * What the menu does for an asset with no vault file (a remote asset, an
 * external URL) — each takes the image's URL. All four are the app's existing
 * behaviors (the editor's image menu already downloads and copies; Save to
 * vault is `Application.saveRemoteImageToVault`), supplied by the caller.
 */
export interface RemoteImageActions {
  onSaveToVault: (url: string) => void;
  onOpenInBrowser: (url: string) => void;
  onCopyLink: (url: string) => void;
  onDownload: (url: string) => void;
}

/**
 * The one image-asset menu (the canonical asset actions on the overlay surface), adapted to the asset's
 * source: a vault file gets the resource menu, a remote image the same menu in the same order with URL
 * counterparts. Rename has no home in this context (a deliberate product decision); Set as cover image is
 * offered when the caller supplies the capability — and, for a remote image, always listed (unavailable
 * when there is none, since it would do nothing and a live control must never be a silent no-op). Shared
 * with the Assets collection's right-click menu, so an image shows the same menu from either place.
 */
export function buildImageAssetMenu({
  remote,
  archived = false,
  actions = {},
  canMove = false,
  canSetAsCover,
  canCopyImage = false,
  safeOnly = false,
}: {
  remote: boolean;
  archived?: boolean;
  actions?: AssetMenuActions;
  canMove?: boolean;
  canSetAsCover: boolean;
  canCopyImage?: boolean;
  safeOnly?: boolean;
}): OverflowMenuItemConfig[] {
  if (!remote) return buildLocalMediaAssetActionMenu(actions, {
    assetKind: 'image', archived, canMove, canSetAsCover, canCopyImage, safeOnly,
  });
  const context = {
      assetKind: 'image',
      isRemote: true,
      status: 'active',
      isEffectivelyArchived: archived,
      isDeletable: archived,
      setAsCoverImage: canSetAsCover ? 'enabled' : 'disabled',
      executable: !archived && canCopyImage ? ['copy-image'] : [],
    } as const;
  // Location is the canonical non-mutating access/export group. Preserve
  // URL/file availability and derive dividers after admission.
  return safeOnly
    ? buildMenuFromDefinitions(RESOURCE_ACTIONS.asset.filter(definition => definition.group === 'location'),
        context, 'overlay', 'asset')
    : buildResourceActionMenu('asset', context, 'overlay');
}

/** The id → operation map for a remote image's menu: each action runs on the image's own URL. */
export function buildRemoteImageMenuHandlers(remote: {
  readonly url: string;
  readonly actions: RemoteImageActions;
}): ResourceActionHandlers {
  return {
    'save-to-vault': () => remote.actions.onSaveToVault(remote.url),
    'open-in-browser': () => remote.actions.onOpenInBrowser(remote.url),
    'copy-link': () => remote.actions.onCopyLink(remote.url),
    download: () => remote.actions.onDownload(remote.url),
  };
}

