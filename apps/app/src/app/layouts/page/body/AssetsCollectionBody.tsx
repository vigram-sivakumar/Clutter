import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { captureRovingFocusPosition, hasFocusHandoff, rovingRecoveryCandidates, type RovingFocusPosition } from '@shared/interaction/focusNavigation';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';
import { isComposingKey } from '@shared/interaction/keyboardEvent';
import { hasOpenOverlay } from '@components/overlay/hooks/useEscape';
import type { SystemIcon } from '@shared/icon';
import type { AssetLibraryReveal } from '@app/layouts/ClutterLocationReveal';
import { scrollRowIntoView } from '@shared/helpers/scrollRowIntoView';
import { flashRevealHighlight } from '@shared/helpers/flashRevealHighlight';

import { createNewItem } from './collectionCreate';
import { renderFolderGrid } from './collectionFolders';
import type { CollectionEntryModel } from '@features/collection/page/CollectionEntryModel';
import { useMarqueeSelection } from '@features/collection/selection/useMarqueeSelection';
import { useCollectionSelection } from '@features/collection/selection/useCollectionSelection';
import { NavigationRows } from '@shared/interaction/rowNavigation';
import { COLLECTION_CREATE_ID, collectionNavigationId, useCollectionNavigation } from '@features/collection/selection/collectionNavigation';
import { PageBody } from './Page.Body';
import { useCollectionItemContextMenu, withMenuProps, type CollectionItemMenuResolver } from './useCollectionItemContextMenu';
import { useCollectionSelectionMenu } from './useCollectionSelectionMenu';
import { CollectionEmptyState } from '@features/collection/components/empty/CollectionEmptyState';
import { EditableText } from '@components/editable-text/EditableText';
import { getResourceDisplayName } from '@core/presentation/getResourceDisplayName';
import { CollectionDataList } from '@features/collection/components/list/CollectionDataList';
import { CollectionDataTable } from '@features/collection/components/table/CollectionDataTable';
import { CollectionGrid } from '@features/collection/components/grid/CollectionGrid';
import { CollectionCard } from '@features/collection/components/card/CollectionCard';
import { toAssetListItem } from '@features/collection/components/asset/toAssetListItem';
import { toAssetTableRow } from '@features/collection/components/asset/toAssetTableRow';
import { buildPropertyTableColumns, type PropertyTableSortAction } from '@features/collection/properties/tableColumns';
import {
  ASSET_GRID,
  toAssetCardProps,
} from '@features/collection/components/asset/toAssetCardProps';
import { ASSET_SORT_OPTIONS, toAssetEntry } from '@features/collection/components/asset/toAssetEntry';
import type { PropertyId } from '@core/properties/collectionProperties';
import { NOTE_SORT_OPTIONS, sortEntries, type CollectionSort } from '@core/properties/collectionSort';
import type { CollectionLayout } from '@core/properties/collectionViewConfig';
import { ASSETS_COLLECTION } from '@core/presentation/collection/collectionDefinitions';
import { resolveCollectionView } from '@core/presentation/collection/resolveCollectionView';
import type { Asset } from '@core/vault/models/Asset';

export interface AssetsCollectionBodyProps {
  navigationScopeKey?: string;
  readonly revealRequest?: AssetLibraryReveal | null;
  readonly onRevealHandled?: (request: AssetLibraryReveal) => void;
  /**
   * The folders inside this Assets page (the subfolders of `Assets/`, or of the folder being viewed),
   * drawn as a folders section at the top. Each is itself an Assets page.
   */
  readonly folders?: readonly CollectionEntryModel[];
  /** The collection's assets (`MembershipSelector.getAllAssets`): vault files and the remote images Clutter uses. */
  readonly assets: readonly Asset[];
  /**
   * The collection's selected layout (the standard view-mode control, owned by
   * PageHost): the shared List, Table or Card of asset items.
   */
  readonly viewMode?: CollectionLayout;
  /**
   * The visible properties, from the resolved view (`resolveCollectionView`) — for Assets, Name
   * (hideable only on the Card), File size, Created and Last edited, in canonical order.
   */
  readonly visible?: readonly PropertyId[];
  /**
   * The collection's Sort by (the standard control, owned by PageHost) —
   * Name or Type; the same order in every layout. Absent, the resources keep
   * the order given.
   */
  readonly sort?: CollectionSort;
  readonly sortIsExplicit?: boolean;
  readonly tableSortAction?: PropertyTableSortAction;
  /** `Application.resolveResourceImageUrl` — turns a vault file's path into a loadable URL, for the Card view's previews and the Table's Preview column. A remote asset's own URL is used as is. */
  readonly resolveResourceUrl?: (path: string) => string;
  /**
   * Opens the asset, for every layout alike — the caller routes by source and
   * kind: a vault file to the image overlay or the PDF viewer (where its other
   * actions — archive, move, download, reveal — live), a remote image to the
   * plain image overlay.
   */
  readonly onOpenAsset?: (asset: Asset) => void;
  /**
   * The collection's one Create handler — for assets, open the file picker and import what is
   * chosen. The trailing row or card uses the page's contextual creation label.
   * With no assets at all the empty state shows instead, with no trailing row or card.
   */
  readonly onCreate?: () => void;
  /** Contextual creation label ("Upload"), also used by the empty-state action. */
  readonly emptyCreateLabel?: string;
  readonly emptyMessage?: string;
  /** The icon leading that call to action, passed by the page. */
  readonly emptyCreateIcon?: SystemIcon;
  /**
   * `ResourceOperations.renameResource(resourceId, name)` — a single
   * collision-free write, committed once, so this body feeds it the final
   * name only (no per-keystroke channel). Only a vault file can be renamed; a
   * remote asset has no file to rename.
   */
  readonly onRenameResource: (resourceId: string, name: string) => void;
  /** Right-click menu for an asset (see `CollectionBody.itemMenu`); absent, assets have none. */
  readonly assetMenu?: CollectionItemMenuResolver<Asset>;
  /** Right-click menu for a folder card in the folders section. */
  readonly folderMenu?: CollectionItemMenuResolver;
}

/**
 * The Assets collection's body: the shared List, Table and Card layouts filled
 * with asset items (the asset mappers' list items, table rows and card props). The same
 * items open the same way in every layout, and rename the same way: press F2
 * on a focused item and its name becomes an inline editor. The collection's
 * header controls (Settings, view mode, Add) are not here — they come from the
 * standard collection header actions (PageHost -> CollectionHeaderActions).
 */
/** What the body shows when the page does not say: the assets collection's resolved defaults, read from its definition. */
const DEFAULT_VIEW = resolveCollectionView(ASSETS_COLLECTION);

export function AssetsCollectionBody({
  navigationScopeKey,
  revealRequest,
  onRevealHandled,
  folders = [],
  assets: unsorted,
  viewMode = DEFAULT_VIEW.layout,
  visible = DEFAULT_VIEW.visible,
  sort,
  sortIsExplicit = sort !== undefined,
  tableSortAction,
  resolveResourceUrl,
  onOpenAsset,
  onCreate,
  emptyCreateLabel,
  emptyMessage,
  emptyCreateIcon,
  onRenameResource,
  assetMenu,
  folderMenu,
}: AssetsCollectionBodyProps) {
  // Which folders and assets are checked (never saved; see `useCollectionSelection`), and the menu a right-click
  // opens while any is: composed from each checked item's own menu.
  const sortedFolders = sort ? sortEntries(folders, sort, NOTE_SORT_OPTIONS) : folders;
  const assets = sort
    ? sortEntries(unsorted.map((asset) => toAssetEntry(asset)), sort, ASSET_SORT_OPTIONS).map((entry) => entry.asset)
    : unsorted;
  const selection = useCollectionSelection([...sortedFolders.map((entry) => entry.id), ...assets.map((asset) => asset.id)]);
  const marquee = useMarqueeSelection(selection);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const setBodyRef = useCallback((node: HTMLDivElement | null) => {
    bodyRef.current = node;
    marquee.ref(node);
  }, [marquee.ref]);
  // The existing F2 identity is present on every layout, independent of
  // display name, sort order or visible properties. Scroll/flash only;
  // never activate the item, enter selection mode or open its viewer.
  useEffect(() => {
    if (!revealRequest) return;
    const node = Array.from(bodyRef.current?.querySelectorAll<HTMLElement>('[data-resource-id]') ?? [])
      .find(item => item.dataset.resourceId === revealRequest.resourceId);
    if (node) {
      scrollRowIntoView(node);
      flashRevealHighlight(node);
    }
    // A removed/moved target must not leave a latent request.
    onRevealHandled?.(revealRequest);
  }, [revealRequest, onRevealHandled]);
  const selectionMenu = useCollectionSelectionMenu(selection, (id) => {
    const folder = folders.find((entry) => entry.id === id);
    if (folder) {
      return folderMenu ? folderMenu(folder) : null;
    }
    const asset = unsorted.find((candidate) => candidate.id === id);
    return asset && assetMenu ? assetMenu(asset) : null;
  });
  const assetContextMenu = useCollectionItemContextMenu<Asset>(assetMenu, selectionMenu);
  const folderContextMenu = useCollectionItemContextMenu(folderMenu, selectionMenu);
  const selectionForAsset = (asset: Asset) => selection.selectionFor(asset.id, getResourceDisplayName(asset));
  const [editingId, setEditingId] = useState<string | null>(null);
  const renameOrigin = useRef<{ row: HTMLElement; position: RovingFocusPosition; returnOnEnd: boolean } | null>(null);
  const cardLayout = viewMode === 'card' && !!resolveResourceUrl;
  const navigation = useCollectionNavigation([
    ...sortedFolders.map(entry => collectionNavigationId(entry.id)),
    ...assets.filter(asset => onOpenAsset && !(asset.source === 'local' && editingId === asset.resource.id))
      .map(asset => collectionNavigationId(asset.id)),
    ...(!cardLayout && assets.length > 0 && onCreate ? [COLLECTION_CREATE_ID] : []),
  ], undefined, selection, navigationScopeKey);
  // A hidden card title leaves nothing to edit in place, so F2 renames nothing then.
  const titleHidden = cardLayout && !visible.includes('name');
  // A vault file's preview URL comes from the resolver, a remote asset's is itself.
  const urlFor = (asset: Asset): string | undefined =>
    asset.source === 'remote' ? asset.url : resolveResourceUrl?.(asset.resource.path);

  // F2 on a focused item renames it — the items carry `data-resource-id`, so one
  // handler on the layout container serves every layout. (A double-click would
  // collide with the single click that opens the asset.)
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'F2' || editingId !== null || titleHidden || event.defaultPrevented ||
        isComposingKey(event.nativeEvent) || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || hasOpenOverlay()) return;
    const item = event.target instanceof HTMLElement && event.target.matches('[data-resource-id]')
      ? event.target : null;
    if (item?.dataset.resourceId && event.currentTarget.contains(item)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const position = captureRovingFocusPosition(item);
      renameOrigin.current = position ? { row: item, position, returnOnEnd: false } : null;
      setEditingId(item.dataset.resourceId);
    }
  };

  // Only explicit submit/cancel asks for focus back. The asset commit
  // callback is void (no rejected-blur cancellation), so onCancel here
  // corresponds to Escape. Ordinary blur is an intentional handoff.
  const requestRenameReturn = () => {
    if (renameOrigin.current) renameOrigin.current.returnOnEnd = true;
  };
  useLayoutEffect(() => {
    if (editingId !== null) return;
    const origin = renameOrigin.current;
    renameOrigin.current = null;
    if (!origin?.returnOnEnd || hasOpenOverlay() ||
        hasFocusHandoff(origin.row, origin.row.ownerDocument.activeElement)) return;
    const { root, id, ids } = origin.position;
    for (const target of rovingRecoveryCandidates(root, id, ids)) {
      if (!isFocusAvailable(target)) continue;
      target.focus({ preventScroll: true });
      if (target.ownerDocument.activeElement === target ||
          hasFocusHandoff(origin.row, target.ownerDocument.activeElement)) break;
    }
  }, [editingId]);

  // While an item is renaming, clicks (in the editor) must not open it.
  const clickFor = (asset: Asset) =>
    asset.source === 'local' && editingId === asset.resource.id ? undefined : onOpenAsset;

  // The inline rename editor an asset's title becomes: EditableText seeded with the
  // extension-free display name, committing through `ResourceOperations.renameResource`
  // — the same in list rows, table rows and cards.
  const titleContentFor = (asset: Asset): ReactNode =>
    asset.source === 'local' && editingId === asset.resource.id ? (
      <EditableText
        value={getResourceDisplayName(asset.resource)}
        className="editable-text--nowrap"
        autoFocus
        onCommit={(name) => onRenameResource(asset.resource.id, name)}
        onCancel={requestRenameReturn}
        onSubmit={requestRenameReturn}
        onEditingEnd={() => setEditingId(null)}
      />
    ) : undefined;

  let layout: ReactNode;
  if (viewMode === 'card' && resolveResourceUrl) {
    layout = (
      <CollectionGrid columns={ASSET_GRID} gap="compact" style={{ alignItems: 'start' }} onKeyDown={handleKeyDown}>
        {assets.map((asset) => (
          <CollectionCard
            key={asset.id}
            navigationId={collectionNavigationId(asset.id)}
            {...toAssetCardProps(asset, {
              url: urlFor(asset),
              visible,
              onClick: clickFor(asset),
              titleContent: titleContentFor(asset),
            })}
            selection={selectionForAsset(asset)}
            {...assetContextMenu.entryProps(asset)}
          />
        ))}
      </CollectionGrid>
    );
  } else if (viewMode === 'table') {
    layout = (
      <CollectionDataTable
        // The File size column has always been headed "Size" here (a known wording drift, kept as it was).
        columns={buildPropertyTableColumns(visible, { headers: { size: 'Size' }, sort: sortIsExplicit ? sort : undefined, sortAction: tableSortAction })}
        rows={assets.map((asset) =>
          withMenuProps(
            {
              ...toAssetTableRow(asset, {
                url: urlFor(asset),
                visible,
                onClick: clickFor(asset),
                titleContent: titleContentFor(asset),
              }),
              selection: selectionForAsset(asset),
            },
            assetContextMenu.entryProps(asset)
          )
        )}
        newItem={createNewItem(onCreate, emptyCreateLabel ?? 'Upload')}
        onKeyDown={handleKeyDown}
      />
    );
  } else {
    layout = (
      <CollectionDataList
        items={assets.map((asset) =>
          withMenuProps(
            {
              ...toAssetListItem(asset, {
                url: urlFor(asset),
                visible,
                onClick: clickFor(asset),
                titleContent: titleContentFor(asset),
              }),
              selection: selectionForAsset(asset),
            },
            assetContextMenu.entryProps(asset)
          )
        )}
        newItem={createNewItem(onCreate, emptyCreateLabel ?? 'Upload')}
        onKeyDown={handleKeyDown}
      />
    );
  }

  return (
    <NavigationRows value={navigation.rowProps}>
    <PageBody className="collection__content" ref={setBodyRef} {...navigation.scopeProps}>
      {assets.length === 0 && folders.length === 0 ? (
        <CollectionEmptyState message={emptyMessage} action={onCreate && emptyCreateLabel ? { label: emptyCreateLabel, onClick: onCreate, icon: emptyCreateIcon } : undefined} />
      ) : (
        <>
          {folders.length > 0 && renderFolderGrid(
            sortedFolders,
            (entry) => ({ ...folderContextMenu.entryProps(entry), 'data-assets-drop-folder': entry.id }),
            (entry) => selection.selectionFor(entry.id, entry.values.name)
          )}
          {assets.length > 0 && layout}
        </>
      )}
      {assetContextMenu.overlay}
      {folderContextMenu.overlay}
      {selectionMenu.overlay}
    </PageBody>
    </NavigationRows>
  );
}
