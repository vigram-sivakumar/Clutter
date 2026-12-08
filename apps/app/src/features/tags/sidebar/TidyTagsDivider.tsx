import { AppIcon } from '@shared/icon';
import { Entry } from '@components/entry/Entry';
import { Button } from '@components/button/Button';
import './TidyTagsDivider.css';

export function TidyTagsDivider({ onClick }: { onClick(): void }) {
  return (
    <Entry
      className="tags-tidy-divider"
      hideTrailingOnHover={false}
      trailing={
        <Button
          className="tags-tidy-divider__action"
          variant="ghost"
          interaction="subtle"
          size="xs"
          leading={<AppIcon icon="brush" size={12} slotSize={12} />}
          aria-label="Tidy unused tags"
          onClick={onClick}
        >
          Tidy
        </Button>
      }
    >
      <span className="tags-tidy-divider__line" aria-hidden="true" />
    </Entry>
  );
}
