import React from 'react';
import { RoundIconButton } from '../button/RoundIconButton';
import { PickerList } from '../picker-list/PickerList';
import type { PickerListItem, PickerListProps } from '../picker-list/PickerList.types';
import type { SystemIcon } from '../icon/types';
import type { ReactNode } from 'react';


export interface PickerCardProps {
  readonly footer?: ReactNode;
  readonly status?: ReactNode;
  readonly compareSearchItems?: PickerListProps['compareSearchItems'];
  readonly listKey?: string;
  readonly rootAvatar?: PickerListProps['rootAvatar'];
  /** The card's heading, e.g. "Set cover image" or "Move to". */
  readonly title: ReactNode;
  /** The dismiss (×) button. Escape and outside click are the host overlay's own. */
  readonly onClose: () => void;
  readonly items: PickerListItem[];
  readonly placeholder?: string;
  /** The leading icon for an item that has no `icon` of its own. */
  readonly leadingIcon?: SystemIcon;
  readonly showPath?: boolean;
  /** Caps each section (see `PickerListItem.section`) at this many rows, with Show more / Show less. */
  readonly sectionLimit?: number;
  /** Pass false for a single section that needs the cap but no heading. Default true. */
  readonly showSectionTitles?: boolean;
  readonly autoHighlightFirst?: boolean;
  readonly onSelect: (item: PickerListItem) => void;
  readonly onCreate?: (name: string) => void;
}

/**
 * The one "pick an item from a searchable, flat list" card: a heading with a dismiss button, a
 * search box, and a PickerList list — flat rows with each item's folder path under its title,
 * optional titled sections, a scrollbar in the card's padding and a fade where there is more to
 * scroll to. It draws only the card; the host decides how it is shown (a centered Overlay for the
 * cover picker, a Popover anchored to the trigger for Move) and what choosing an item does.
 */
export function PickerCard({
  title,
  onClose,
  items,
  placeholder,
  leadingIcon,
  sectionLimit,
  showSectionTitles,
  autoHighlightFirst,
  onSelect,
  onCreate,
  rootAvatar,
  listKey,
  footer,
  status,
  compareSearchItems,
  showPath = true,
}: PickerCardProps) {
  const sectioned = items.some((item) => item.section !== undefined);

  return (
    <div className={['picker-card', sectioned && 'picker-card--sectioned'].filter(Boolean).join(' ')}>
      <div className="picker-card__header">
        {title}
        <RoundIconButton icon="dismiss" aria-label="Dismiss" onClick={onClose} />
      </div>
      <PickerList
        key={listKey}
        items={items}
        rootAvatar={rootAvatar}
        placeholder={placeholder}
        leadingIcon={leadingIcon}
        showPath={showPath}
        status={status}
        compareSearchItems={compareSearchItems}
        sectionLimit={sectionLimit}
        showSectionTitles={showSectionTitles}
        autoHighlightFirst={autoHighlightFirst}
        onSelect={onSelect}
        onCreate={onCreate}
      />
      {footer && <div className="picker-card__footer">{footer}</div>}
    </div>
  );
}
