import { Button } from '@components/button/Button';
import { PageBanner, type PageBannerVariant } from './PageBanner';

interface AssetsNotesBannerProps {
  readonly count: number;
  readonly root?: boolean;
  readonly variant?: PageBannerVariant;
}

/** Display-only first checkpoint. Recovery is intentionally not wired yet. */
export function AssetsNotesBanner({ count, root = false, variant }: AssetsNotesBannerProps) {
  if (count === 0) return null;
  const message = `${count} ${count === 1 ? 'note' : 'notes'} found in ${root ? 'Assets' : 'this folder'}`;
  return (
    <PageBanner
      className="assets-notes-banner"
      variant={variant}
      message={message}
      action={<Button size="small" variant="outline" disabled>Review</Button>}
    />
  );
}
