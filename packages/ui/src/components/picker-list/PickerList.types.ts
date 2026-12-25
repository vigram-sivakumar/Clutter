import type { ComponentProps, ReactNode } from 'react';
import type { SpaceAvatar } from '../space-avatar/SpaceAvatar';
import type { SystemIcon } from '../icon/types';

/** One ancestor's own identity, display name, and icon — the breadcrumb-segment shape a search result's path is built from, so each segment can render with the folder it actually represents, not a flattened string. */
export interface PickerListAncestor {
  id: string;
  title: string;
  emoji?: string | null;
  iconImage?: string | null;
}

export interface PickerListItem {
  id: string;
  title: string;
  /** Extra text the item is found by, beyond its `title` (a Daily Note's other date spellings). Matched with `matchesSearchText`. */
  searchText?: string;
  emoji?: string | null;
  iconImage?: string | null;
  level: number;
  /** This item's ancestor chain, root-first — each entry carries its own folder's title/emoji, so a search-result breadcrumb can show every segment's own icon instead of only the leaf's. */
  ancestors?: PickerListAncestor[];
  /**
   * The item's parent folder id, or `null` for a top-level item — the one
   * piece of tree structure PickerList needs to know which rows are
   * currently visible under its own collapsed/expanded state.
   */
  parentId: string | null;
  /** This row's own leading icon, over the picker's `leadingIcon` (a flat list of mixed kinds, e.g. notes and daily notes). */
  icon?: SystemIcon;
  /** The note this row stands for, so a `note` icon is drawn as that note's own card (see `AppIcon`). */
  noteId?: string | null;
  /** A daily note's day of the month, so a `calendarToday` icon is drawn as the daily note card (see `AppIcon`). */
  day?: number | null;
  /**
   * An asset's own image (a URL). When set, the row's leading shows this image instead of an
   * icon or emoji, filling the row's height (square, cropped to cover) — for an asset entry.
   */
  thumbnail?: string;
  /**
   * A muted, small-text label in the row's trailing slot, right-aligned (same styling tokens
   * as a search result's breadcrumb `path`) — e.g. "Home" on the root item, which is named
   * after the Space itself. The trailing slot never shrinks, so `title` is what
   * ellipsizes under width pressure.
   */
  secondaryLabel?: string;
  /** A small pill in the row's trailing slot, e.g. "Default" on a folder's default template. */
  pill?: string;
  /**
   * A button in the row's actions slot (an `Entry`'s own, revealed while the row is hovered), e.g. a dismiss on an open tab. It
   * acts on the row without choosing it, and is not a keyboard stop: the list keeps focus in its search box.
   */
  action?: { label: string; icon: SystemIcon; onAction: () => void };
  /**
   * Marks the destination list's root row — the Space root, or Templates/Assets for a Move inside
   * one of those hierarchies. A flat destination list pins it first; selecting it is an ordinary
   * selection of its `id` (the Space root's sentinel id is the one that maps back to `null`).
   */
  isRoot?: boolean;
  /**
   * The section this item belongs to. Where it changes from one item to the next, the
   * picker draws a divider (not before the first section) and the section's title —
   * a `MenuGroupTitle`. Items of one section must be adjacent; an item without a
   * section never starts one.
   */
  section?: string;
}

/** Presentation-only sentinel for the caller's Space root; MoveDestinationPicker
 * maps it to a null folder destination. Never persisted as a folder identity. */
export const ROOT_DESTINATION_ID = '__space-root__';

export interface PickerListProps {
  /** Optional caller ordering for flat search matches. */
  compareSearchItems?: (a: PickerListItem, b: PickerListItem) => number;
  status?: ReactNode;
  /** Identity of the destination Space, supplied by its caller. */
  rootAvatar?: ComponentProps<typeof SpaceAvatar>;
  items: PickerListItem[];
  /** The search box's placeholder. Default: "Search folders". */
  placeholder?: string;
  /** The row shown when a search matches nothing (an `EmptyEntry`). Absent: nothing is drawn, as before. Not drawn when `onCreate` offers a "Create" row for the same case. */
  noResultsText?: string;
  /**
   * Renders every row as a flat, non-expandable item led by this icon (or the
   * item's own emoji) instead of the folder tree's caret/folder leading — for a
   * list of something other than folders, such as notes.
   */
  leadingIcon?: SystemIcon;
  /**
   * Shows each item's `ancestors` path under its title even when the search box is
   * empty. By default the path appears only while searching — right for a folder tree,
   * where indentation already shows the hierarchy, but a flat list (notes) has no other
   * way to say where an item lives.
   */
  showPath?: boolean;
  /**
   * Caps how many items each section shows. A section with more gets a "Show more" row after
   * its last visible item that expands just that section, and becomes "Show less". Items without
   * a `section` are never capped. Default: no cap.
   */
  sectionLimit?: number;
  /**
   * Draws each section's title (default). Turn off for a list that is one section only to give
   * its rows a Show more cap, with no heading above them. Dividers between sections are unaffected.
   */
  showSectionTitles?: boolean;
  /** Defaults to true: no row is highlighted when the list opens; typing a search highlights the first result (each change of the search text starts over, clearing it leaves none), so Enter chooses it. False never highlights on its own and requires deliberate keyboard or pointer navigation. Only one row is ever painted as active. */
  autoHighlightFirst?: boolean;
  onSelect: (item: PickerListItem) => void;
  onCreate?: (name: string) => void;
}
