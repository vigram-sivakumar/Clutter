import { AppIcon } from '@shared/icon';
import { CollectionCard } from '@features/collection/components/card/CollectionCard';

/** Shared creation affordances: the collection supplies the action and contextual label. */
/** The `newItem` a generic List or Table takes, or `undefined` when the collection cannot create. */
export function createNewItem(onCreate: (() => void) | undefined, label: string) {
  return onCreate ? { label, onClick: onCreate } : undefined;
}

/** The trailing "+" card of a Card grid. `aspectRatio` is the grid's own card shape. */
export function CreateCard({ onCreate, label, aspectRatio }: { onCreate: () => void; label: string; aspectRatio?: string }) {
  return (
    <CollectionCard isEmpty aspectRatio={aspectRatio} aria-label={label} onClick={onCreate}>
      <AppIcon icon="plus" />
    </CollectionCard>
  );
}
