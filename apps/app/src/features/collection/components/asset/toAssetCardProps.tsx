import type { PropertyId } from '@core/properties/collectionProperties';
import { getResourceDisplayName } from '@core/presentation/getResourceDisplayName';
import { VaultPath } from '@core/vault/ingest/VaultPath';
import type { Asset } from '@core/vault/models/Asset';
import { CardTitleSection } from '@features/collection/components/card/CardTitleSection';
import type { CollectionCardProps } from '@features/collection/components/card/CollectionCard';
import type { CollectionGridColumns } from '@features/collection/components/grid/CollectionGrid';
import { cardMetadataLines } from '../../properties/cardMetadata';
import type { ReactNode } from 'react';
import { toAssetEntry } from './toAssetEntry';
import { AssetPreview } from './AssetPreview';

/** A compact media gallery: at least 140px per card, up to seven columns. */
export const ASSET_GRID: CollectionGridColumns = { min: 140, max: 7 };

/** The preview's fixed landscape shape; card height grows with visible details. */
export const ASSET_MEDIA_ASPECT_RATIO = '4 / 3';

/** What the mapper returns: card props, plus the `data-*` hooks the body's F2-to-rename handler looks up. */
export type AssetCardProps = CollectionCardProps & {
  readonly [attribute: `data-${string}`]: string | undefined;
};

export interface AssetCardOptions {
  /**
   * The asset's loadable URL — a vault file's `Application.resolveResourceImageUrl(path)`
   * (injected by the collection body; nothing is resolved here), a remote asset's own URL.
   */
  readonly url?: string;
  /**
   * The visible properties (from the resolved view). Name decides whether the name is
   * shown (this card is the one layout where it can be hidden); the plain-value properties
   * decide which metadata lines the header shows, and stay when the name is hidden.
   */
  readonly visible: readonly PropertyId[];
  readonly isSelected?: boolean;
  /** Opens the asset — absent while it is being renamed, so a click in the editor never opens it. */
  readonly onClick?: (asset: Asset) => void;
  /** The inline rename editor, while renaming. */
  readonly titleContent?: ReactNode;
}

/**
 * An asset as a card: a fixed-ratio preview, and under it the natural-height title section — the name, the file format and size on
 * the line below it, then Created and Edited, each one plain line ("Created
 * 2 Sept, 15:30"). There is no content or divider. A vault file's card carries
 * `data-resource-id` for the F2-to-rename handler. The asset-specific part is
 * this mapping; the card and the header layout are generic.
 */
export function toAssetCardProps(
  asset: Asset,
  { url, visible, isSelected = false, onClick, titleContent }: AssetCardOptions
): AssetCardProps {
  const showTitle = visible.includes('name');
  // The asset's property values: the vault file's own facts; a remote asset has none.
  const lines = cardMetadataLines(toAssetEntry(asset).values, visible);
  const size = lines.find((line) => line.id === 'size')?.value;
  // Format accompanies the optional size line, without inventing a second property or stored field.
  const format = VaultPath.extension(asset.name).slice(1).toUpperCase();
  const description = size === undefined ? undefined : format ? [format, size] : size;
  const dates = lines
    .filter((line) => line.id !== 'size')
    .map((line) => `${line.label} ${line.value}`);

  return {
    mediaAspectRatio: ASSET_MEDIA_ASPECT_RATIO,
    media: <AssetPreview kind={asset.kind} url={url} />,
    selectionPlacement: 'top-left',
    header:
      showTitle || size !== undefined || dates.length > 0 ? (
        <CardTitleSection
          title={showTitle ? getResourceDisplayName(asset) : undefined}
          titleContent={showTitle ? titleContent : undefined}
          description={description}
          metadata={dates}
        />
      ) : undefined,
    isSelected,
    onClick: onClick ? () => onClick(asset) : undefined,
    'data-resource-id':
      asset.source === 'local' ? asset.resource.id : undefined,
  };
}
