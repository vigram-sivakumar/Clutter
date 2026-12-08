import { Button } from '@components/button/Button';
import { PageBanner } from './PageBanner';

interface AssetsNotesBannerProps {
  readonly count: number;
  readonly root?: boolean;
}

/** Display-only first checkpoint. Recovery is intentionally not wired yet. */
export function AssetsNotesBanner({ count, root = false }: AssetsNotesBannerProps) {
  if (count === 0) return null;
  const message = `${count} ${count === 1 ? 'note' : 'notes'} found in ${root ? 'Assets' : 'this folder'}`;
  return (
    <PageBanner
      className="assets-notes-banner"
      message={message}
      action={<Button size="small" variant="outline" disabled>Review</Button>}
    />
  );
}
