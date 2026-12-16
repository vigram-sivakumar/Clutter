import type { MutableRefObject } from 'react';
import { useRef } from 'react';

import { BlockMenuOverlay, type BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { OverflowMenuBody } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { REMOVE_BLOCK_ACTION, CONVERT_NOTE_EMBED_ACTION, editSourceAction } from '../blockActionItems';
import { buildMenuFromDefinitions } from '@core/presentation/resource-actions/buildResourceActionMenu';
import { REVEAL_IN_CLUTTER, revealInFinder } from '@core/presentation/resource-actions/resourceActionDefinitions';

export type NoteEmbedMoreActionsAnchor = BlockMenuAnchor;

export interface NoteEmbedMoreActionsProps {
  /** Bridges `NoteEmbedWidget.ts`'s raw CM6 DOM trigger button into `Overlay`'s `anchorRef` contract — same shape/reasoning as `ImageOptionsMenu`'s own `anchor` prop/`PdfEmbedMoreActions`'s own `anchor` prop. `null` when no note embed's More actions is currently open. */
  readonly anchor: NoteEmbedMoreActionsAnchor | null;
  readonly onClose: () => void;
  readonly editSourceLabel?: 'Edit source' | 'Hide source';
  readonly onEditSource?: () => void;
  readonly onRevealInFinder?: () => void;
  readonly onRevealInClutter?: () => void;
  /** Converts this embed's `![[Note]]` into a plain `[[Note]]` WikiLink in the current note only — never touches the source note. */
  readonly onTurnIntoWikiLink?: () => void;
  /** Removes this embed's own `![[...]]` Markdown from the current note only — never the underlying note. See `embedRemovalRange.ts`'s own doc comment for the Remove-vs-source-note product rule. */
  readonly onRemove?: () => void;
}

/**
 * A note embed's own floating "More actions" control — deliberately its
 * own, much smaller menu than `PdfEmbedMoreActions.tsx`'s: a note embed
 * has a source page rather than an asset; it can reveal that page's
 * file, but occurrence actions never rename, move or archive the page. Built the same way
 * `ImageOptionsMenu.tsx`/`PdfEmbedMoreActions.tsx` are: this control's own
 * trigger button lives inside `NoteEmbedWidget.ts`'s raw CM6 DOM, not a
 * React tree, so this component owns only the menu body (`Overlay` +
 * `OverflowMenuBody`, reused unmodified — same menu/keyboard/focus
 * behavior as every other menu in the app), anchored to that
 * externally-owned button via the same `{current: HTMLElement}` bridging
 * `ImageOptionsMenu`'s own `anchor` prop establishes. `size="small"`
 * matches Image's and (now) PDF's own menu width.
 */
export function NoteEmbedMoreActions({
  anchor,
  onClose,
  editSourceLabel, onEditSource,
  onTurnIntoWikiLink,
  onRemove,
  onRevealInFinder,
  onRevealInClutter,
}: NoteEmbedMoreActionsProps) {
  const suppressReturnFocusRef = useRef(false);
  const locationItems = buildMenuFromDefinitions([
    ...(onRevealInClutter ? [REVEAL_IN_CLUTTER] : []),
    ...(onRevealInFinder ? [revealInFinder()] : []),
  ], { executable: onRevealInClutter ? ['reveal-in-clutter'] : [] }, 'overlay');
  const items: OverflowMenuItemConfig[] = [
    ...locationItems,
    ...(onEditSource && editSourceLabel ? [{ ...editSourceAction(editSourceLabel), separatorBefore: locationItems.length > 0 }] : []),
    ...(onTurnIntoWikiLink ? [{ ...CONVERT_NOTE_EMBED_ACTION, separatorBefore: !onEditSource && locationItems.length > 0 }] : []),
    ...(onRemove ? [{ ...REMOVE_BLOCK_ACTION, separatorBefore: !!onEditSource || !!onTurnIntoWikiLink || locationItems.length > 0 }] : []),
  ];

  function handleSelect(id: string) {
    if (id === 'edit-source') {
      onEditSource?.();
    } else if (id === 'reveal-in-clutter') {
      onRevealInClutter?.();
    } else if (id === 'reveal-in-finder') {
      onRevealInFinder?.();
    } else if (id === 'turn-into-wikilink') {
      onTurnIntoWikiLink?.();
    } else if (id === 'remove-embed') {
      onRemove?.();
    }
  }

  return (
    <BlockMenuOverlay anchor={anchor} onClose={onClose} suppressReturnFocusRef={suppressReturnFocusRef}>
      <OverflowMenuBody
        items={items}
        size="small"
        onSelect={handleSelect}
        onOpenChange={(open) => {
          if (!open) {
            onClose();
          }
        }}
        suppressReturnFocusRef={suppressReturnFocusRef as MutableRefObject<boolean>}
      />
    </BlockMenuOverlay>
  );
}
