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

/** PDF inline and viewer actions share both canonical definitions and capability admission.
 * No menu entry can outlive the operation grant; groups are derived after filtering.
 * Other asset surfaces retain their existing profiles. */
export function buildPdfAssetActionMenu(actions: AssetMenuActions, options: { canMove: boolean; archived?: boolean }) {
  const ids: (string | false | undefined)[] = options.archived
    ? [actions.onRestoreResource && 'restore', actions.onDeleteResource && 'delete']
    : [options.canMove && 'move-to', actions.onRevealResourceInClutter && 'reveal-in-clutter', actions.onRevealResourceInFinder && 'reveal-in-finder',
        actions.onCopyResourcePath && 'copy-path', actions.onDownloadResource && 'download',
        actions.onArchiveResource && 'archive'];
  const executable = ids.filter((id): id is string => typeof id === 'string');
  return buildMenuFromDefinitions(RESOURCE_ACTIONS.asset.filter(definition => executable.includes(definition.id)), {
    assetKind: 'pdf', status: options.archived && actions.onRestoreResource ? 'archived' : 'active',
    isEffectivelyArchived: options.archived, isDeletable: options.archived,
    canMove: options.canMove, executable,
  }, 'overlay', 'asset');
}
