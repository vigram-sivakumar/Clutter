import { AppIcon } from '@shared/icon';
import { AppThumbnail } from '@shared/thumbnail';
import { getResourceIcon } from '@core/presentation/getResourceIcon';
import type { VaultResourceKind } from '@core/vault/models/VaultResource';

/** The compact leading identity for an asset row. A PDF's page is useful
 * only in a large card, so rows never mount the PDF renderer. */
export function AssetIdentity({ kind, url }: { readonly kind: VaultResourceKind; readonly url?: string }) {
  const icon = <AppIcon icon={getResourceIcon(kind)} />;
  return kind === 'image' && url
    ? <AppThumbnail src={url} fallback={icon} loading="lazy" />
    : icon;
}
