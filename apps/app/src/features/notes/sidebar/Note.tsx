import { Entry, type EntryProps } from '@components/entry/Entry';
import { NoteLockButton } from '@components/note-lock/NoteLockButton';
import { EditableText } from '@components/editable-text/EditableText';
import { OverflowMenu } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import { useMoveDestinationTrigger } from '@components/move-destination-picker/useMoveDestinationTrigger';
import { IconPicker } from '@components/icon-picker/IconPicker';
import { useChangeIconTrigger } from '@components/change-icon-picker/useChangeIconTrigger';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { AppIcon } from '@shared/icon';
import { getPageIcon } from '@core/presentation/getPageIcon';

import './Note.css';

interface NoteProps extends Omit<EntryProps, 'children'> {
  title?: string;
  titleStyle?: 'default' | 'placeholder';
  /** Shown by EditableText during rename when the title buffer is empty. */
  titlePlaceholder?: string;
  emoji?: string | null;
  iconImage?: string | null;


  /** Renders the title as an EditableText field instead of static text. */
  isEditing?: boolean;
  /**
   * See PageTitle.onCommit — discrete-commit entry point. A draft's title
   * commit persists directly; a persisted note's is a synchronous
   * canRename() pre-check only (the continuous channel below still does
   * the actual persisting). Either way, returning `false` rejects the
   * submitted value (EditableText stays open, shakes, preserves the typed
   * value).
   */
  onTitleCommit?(value: string): void | boolean;
  /** See PageTitle.onEdit — continuous-commit entry point (a persisted Note's title channel). */
  onTitleEdit?(value: string): void;
  /** See PageTitle.onFlush. */
  onTitleFlush?(): void;
  /** See PageTitle.onCancel. */
  onTitleCancel?(): void;
  /** Fired when the rename session ends (committed or not) — the row's own signal to leave edit mode. */
  onTitleEditingEnd?(): void;

  /** Overflow menu items — omitted renders the existing unwired button (e.g. FavoriteList). */
  menuItems?: readonly OverflowMenuItemConfig[];
  menuOpen?: boolean;
  onMenuOpenChange?(open: boolean): void;
  onMenuSelect?(id: string): void;

  /**
   * Present only when `menuItems` includes a `move-to` item — the same
   * Move destination picker (MoveDestinationPicker + useMoveDestinationTrigger)
   * ResourceTopBarActions and Folder.tsx use, so a note's Move flow is
   * identical regardless of entry point. Selecting 'move-to' from this
   * row's own overflow menu opens the picker anchored on this row's own
   * trigger button, instead of forwarding to onMenuSelect.
   */
  moveDestinations?: PickerListItem[];
  /** Invoked with the chosen destination (`null` = vault root). */
  onMove?: (destinationFolderId: string | null) => void;
  /** Present alongside moveDestinations — see MoveDestinationPicker's matching prop. */
  onCreateFolder?: (name: string) => Promise<string>;

  /**
   * Present when `menuItems` includes a `change-icon` item — selecting it
   * from this row's overflow menu opens IconPicker anchored on this
   * row's own trigger button, instead of forwarding to onMenuSelect.
   */
  onChangeIcon?: (emoji: string | null) => void;
  onUploadIcon?: (filePath: string) => void;
  locked?: boolean;
  onUnlock?: () => void;
}

export function Note({
  title,
  titleStyle = 'default',
  titlePlaceholder,
  emoji,
  iconImage,
  isEditing = false,
  onTitleCommit,
  onTitleEdit,
  onTitleFlush,
  onTitleCancel,
  onTitleEditingEnd,
  menuItems,
  menuOpen = false,
  onMenuOpenChange,
  onMenuSelect,
  moveDestinations,
  onMove,
  onCreateFolder,
  onChangeIcon,
  onUploadIcon,
  locked = false,
  onUnlock,
  // Pulled out (not left in ...entryProps) so it can be combined with
  // this row's own hover-forcing reasons below, rather than one silently
  // overwriting the other via the {...entryProps} spread order — same
  // fix as Folder.tsx's identical shape.
  forceHover: externalForceHover = false,
  ...entryProps
}: NoteProps) {
  const moveTrigger = useMoveDestinationTrigger(moveDestinations);
  const changeIconTrigger = useChangeIconTrigger(!locked && onChangeIcon !== undefined);

  return (
    <>
      <Entry
        {...entryProps}
        persistentTrailing={onUnlock ? <NoteLockButton locked={locked} onUnlock={onUnlock} /> : entryProps.persistentTrailing}
        // Forces every hover-driven affordance (background, revealed
        // actions) to stay visible while this row's menu is open — the
        // trigger button that controls the menu lives in .entry__actions,
        // which is itself hover-gated, so without this, moving the mouse
        // away mid-menu would hide the button needed to close it. Also
        // forced while the Move picker is open, or when a caller asks for
        // it explicitly.
        forceHover={externalForceHover || menuOpen || moveTrigger.open || changeIconTrigger.open}
        leading={
          <AppIcon
            className="note__icon"
            icon={getPageIcon('note')}
            emoji={emoji}
            iconImage={iconImage}
          />
        }
        actions={
          <OverflowMenu
            buttonSize="xs"
            items={menuItems ?? []}
            triggerRef={moveTrigger.triggerRef}
            open={menuOpen}
            onOpenChange={onMenuOpenChange ?? (() => {})}
            onSelect={(id) =>
              changeIconTrigger.handleSelect(id, (id) =>
                moveTrigger.handleSelect(id, onMenuSelect ?? (() => {}))
              )
            }
            side="bottom"
            alignment="start"
          />
        }
      >
        {isEditing && !locked ? (
          <EditableText
            value={title ?? ''}
            placeholder={titlePlaceholder}
            className="editable-text--nowrap"
            autoFocus
            onCommit={onTitleCommit ?? (() => {})}
            onEdit={onTitleEdit}
            onFlush={onTitleFlush}
            onCancel={onTitleCancel}
            onEditingEnd={onTitleEditingEnd}
          />
        ) : (
          <span
            className={
              titleStyle === 'placeholder'
                ? 'note__title note__title--placeholder truncate'
                : 'note__title truncate'
            }
          >
            {title ?? ''}
          </span>
        )}
      </Entry>
      {moveDestinations !== undefined && (
        <MoveDestinationPicker
          anchorRef={moveTrigger.triggerRef}
          open={moveTrigger.open}
          onClose={moveTrigger.close}
          items={moveDestinations}
          onSelect={(destinationFolderId) => {
            moveTrigger.close();
            onMove?.(destinationFolderId);
          }}
          onCreateFolder={onCreateFolder}
          side="bottom"
          alignment="start"
        />
      )}
      {!locked && onChangeIcon !== undefined && (
        <IconPicker
          anchorRef={moveTrigger.triggerRef}
          open={changeIconTrigger.open}
          onClose={changeIconTrigger.close}
          hasIcon={Boolean(emoji || iconImage)}
          onSelect={onChangeIcon}
          onUploadImage={onUploadIcon && ((path) => {
            changeIconTrigger.close();
            onUploadIcon(path);
          })}
          onRemove={() => onChangeIcon(null)}
          side="bottom"
          alignment="start"
        />
      )}
    </>
  );
}
