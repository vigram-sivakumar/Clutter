import type { ResourceActionHandlers } from '@core/presentation/resourceActions/resourceActionTypes';
import { buildMenuFromDefinitions } from '@core/presentation/resourceActions/buildResourceActionMenu';
import { RESOURCE_ACTIONS } from '@core/presentation/resourceActions/resourceActionDefinitions';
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
}) {
  const ids: (string | false | undefined)[] = options.archived
    ? [options.assetKind === 'image' && actions.onDownloadResource !== undefined && 'download',
        actions.onRestoreResource && !options.safeOnly && 'restore',
        actions.onDeleteResource && !options.safeOnly && 'delete']
    : [!options.safeOnly && options.canMove && 'move-to',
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
  }, 'overlay', 'asset');
}
