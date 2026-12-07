import { DateLabel } from '@components/date-label/DateLabel';
import { Entry, type EntryProps } from '@components/entry/Entry';
import { NoteLockButton } from '@components/note-lock/NoteLockButton';
import { OverflowMenu } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { IconPicker } from '@components/icon-picker/IconPicker';
import { useChangeIconTrigger } from '@components/change-icon-picker/useChangeIconTrigger';
import { AppIcon } from '@shared/icon';
import { formatDate } from '@shared/helpers/time';
import './DailyNote.css';

interface DailyNoteProps extends Omit<EntryProps, 'children'> {
  title?: string;
  isToday?: boolean;
  date?: string;
  titleStyle?: 'default' | 'placeholder';


  menuItems?: readonly OverflowMenuItemConfig[];
  menuOpen?: boolean;
  onMenuOpenChange?(open: boolean): void;
  onMenuSelect?(id: string): void;

  /**
   * The note's emoji (frontmatter `icon`), shown in the row's trailing slot — Entry's existing
   * hide-trailing-on-hover swaps it for the actions on hover. A Note shows its emoji in place of
   * its leading icon; a Daily Note's leading slot is its date, so the emoji goes trailing.
   */
  emoji?: string | null;
  iconImage?: string | null;
  /**
   * Whether `emoji` is drawn on the row (true when omitted). Presentation only: the picker still knows the note has an
   * emoji (so it offers Remove), whatever is shown. The sidebar's Show emoji setting drives this.
   */
  showEmoji?: boolean;
  /** Present when `menuItems` includes a `change-icon` item — same contract as Note's. */
  onChangeIcon?: (emoji: string | null) => void;
  onUploadIcon?: (filePath: string) => void;
  locked?: boolean;
  onUnlock?: () => void;
}

export function DailyNote({
  title,
  isToday,
  date,
  titleStyle = 'default',
  menuItems,
  menuOpen = false,
  onMenuOpenChange,
  onMenuSelect,
  emoji,
  iconImage,
  showEmoji = true,
  onChangeIcon,
  onUploadIcon,
  locked = false,
  onUnlock,
  ...entryProps
}: DailyNoteProps) {
  const day = date ? Number(formatDate(date, 'date')) : undefined;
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
        // forced while the Change icon picker is open.
        forceHover={menuOpen || changeIconTrigger.open}
        leading={<DateLabel isToday={isToday} date={day} />}
        trailing={(emoji || iconImage) && showEmoji ? <AppIcon emoji={emoji} iconImage={iconImage} icon={iconImage ? 'note' : undefined} /> : undefined}
        actions={
          <OverflowMenu
            buttonSize="xs"
            items={menuItems ?? []}
            triggerRef={changeIconTrigger.triggerRef}
            open={menuOpen}
            onOpenChange={onMenuOpenChange ?? (() => {})}
            onSelect={(id) =>
              changeIconTrigger.handleSelect(id, onMenuSelect ?? (() => {}))
            }
            side="bottom"
            alignment="start"
          />
        }
      >
        <span
          className={
            titleStyle === 'placeholder'
              ? 'daily-note__title daily-note__title--placeholder truncate'
              : 'daily-note__title truncate'
          }
        >
          {title ?? ''}
        </span>
      </Entry>
      {!locked && onChangeIcon !== undefined && (
        <IconPicker
          anchorRef={changeIconTrigger.triggerRef}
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
