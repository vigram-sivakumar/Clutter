import { useRef, useState } from 'react';
import type { CoverCredit } from '@core/vault/models/PageMetadata';
import { Button } from '@components/button/Button';
import { Overlay } from '@components/overlay/Overlay';
import { Menu } from '@components/menu/Menu';
import { MenuItem } from '@components/menu/MenuItem';
import { IconPickerContent } from '@components/icon-picker/IconPicker';
import { ImagePicker } from '@app/layouts/page/cover/image-picker/ImagePicker';
import { AppIcon } from '@shared/icon';
import type { PropertiesControl } from './propertiesControl';
import './PageHeaderMoreActionsMenu.css';

/**
 * What applying a picked cover reports: nothing (applied synchronously), or a promise that settles once it is
 * applied. A promise that rejects, or resolves `false`, means it was not applied — the picker then stays open.
 */
export type CoverApplyResult = void | boolean | Promise<void | boolean>;

export interface PageHeaderMoreActionsMenuProps {
  /** Controlled open state (with `onOpenChange`); omitted, the menu keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The configured identity is distinct from a visible icon trigger. */
  emoji?: string;
  hasImageIcon?: boolean;
  imageIconVisible?: boolean;
  /**
   * Presence gates the entire Emoji capability, the same "handler presence
   * decides whether the menu item exists" convention
   * ResourceTopBarActionsProps.onSetCoverImage already establishes —
   * `undefined` for Daily Notes, which show More actions but never an
   * emoji control.
   */
  onSelectEmoji?: (emoji: string) => void;
  onUploadIcon?: (path: string) => void;
  onRemoveEmoji?: () => void;
  /** Gates whether the root view offers "Cover image" at all (only when unset; the cover thumbnail itself is the entry point once one exists, see PageHeaderControls) — same convention as `emoji` above. */
  hasCoverImage: boolean;
  /**
   * Whether an existing cover is currently suppressed from view
   * (`coverHidden` metadata — see PageHeaderControls' own doc comment).
   * Only meaningful when `hasCoverImage` is true; swaps the root view's
   * conceptual "Cover image" slot for "Show cover image" instead of
   * omitting it, the same way a visible cover replaces it with
   * `onRemoveCoverImage`'s existing "Hide cover image" entry point
   * elsewhere (PageCover's own overflow menu).
   */
  coverHidden?: boolean;
  /** Presence (alongside `!hasCoverImage`) gates the "Cover image" item, same convention as onSelectEmoji above. */
  onSetCoverImage?: (url: string, credit?: CoverCredit | null) => CoverApplyResult;
  onSetCoverImageFromUpload?: (sourcePath: string) => CoverApplyResult;
  onRemoveCoverImage?: () => void;
  /**
   * Presence (alongside `hasCoverImage && coverHidden`) gates the "Show
   * cover image" item. Unlike "Cover image" above, clicking it never opens
   * the picker view — it only flips the persisted `coverHidden` flag back
   * to `false` (PageHost's onShowCoverImage/onShowFolderCoverImage, same
   * updateMetadata write path as onHideCoverImage), leaving the existing
   * `cover` untouched.
   */
  onShowCoverImage?: () => void;
  /**
   * Whether the page/folder currently has a non-empty description — gates
   * "Description" the same "omit once set" convention `emoji`/
   * `hasCoverImage` above already use. Derived directly from the actual
   * persisted/effective description value by the caller (Page.tsx's
   * `Boolean(description)`) — never a separately stored/tracked flag, so
   * it can never drift from the real state and is automatically correct
   * across page switches (recomputed fresh every render from whatever
   * page is currently active). Once a description exists, it is directly
   * editable in place (click into it, same as the title) — there is
   * deliberately no "Edit description" item to swap in instead, and no
   * "Delete description"/"Hide description" item either.
   */
  hasDescription?: boolean;
  /** Presence (alongside `!hasDescription`) gates "Description", same convention as onSelectEmoji above. */
  onEditDescription?: () => void;
  /**
   * The Properties control item — see PropertiesControl. Presence gates the
   * item (same "handler presence decides whether the item exists"
   * convention as the handlers above); omitted while the section is
   * displayed (Hide properties lives in the section itself) and for an
   * archived page. In `add` mode choosing it starts the first property in the
   * section; in `show` mode it displays the hidden section again. Either way
   * the menu closes.
   */
  propertiesControl?: PropertiesControl;
}

type MenuView = 'root' | 'emoji' | 'cover';

/**
 * The page header's "More actions" menu. Structurally, this is one
 * `Overlay` whose content swaps by `view` — never a nested `Overlay`, and
 * never more than one mounted at a time:
 *
 *   Overlay
 *   ├── 'root'  → <Menu> (Emoji/Cover image/Description items)
 *   ├── 'emoji' → the existing EmojiTray, unwrapped
 *   └── 'cover' → the existing ImagePicker, unwrapped
 *
 * `EmojiTray` and `ImagePicker` are each already a complete, self-styled
 * surface (own background/border-radius/box-shadow/padding — see either
 * component's own CSS), the same as `IconPicker`
 * (Popover+EmojiTray) and ResourceTopBarActions' own Popover+ImagePicker
 * already treat them elsewhere. `Menu` is *also* a complete, self-styled
 * surface (`Menu.css`'s own background/padding/fixed width) — rendering
 * either picker *inside* `Menu`, as an earlier version of this file did,
 * nested two independently-chromed surfaces inside one another (Menu's
 * own border visible around the picker's own border, and Menu's fixed
 * 220px width constraining whichever picker was showing). `Overlay`
 * itself imposes no visual chrome at all (Overlay.css has no
 * background/border/padding — purely positioning and the entrance
 * animation), which is exactly why it can host any one of these three
 * already-chromed surfaces directly, unwrapped, without a double border
 * or a second component's width fighting the first.
 *
 * This reuses the same one-Overlay, swap-in-place transition
 * FencedCodeActionsMenu.tsx's Change Language view and
 * CollectionViewMenu.tsx's Properties view established — the *view*
 * being swapped just isn't always another `<Menu>` here, because Emoji
 * and Cover image aren't lists of `MenuItem`s the way Properties/Change
 * Language are; they're pre-built pickers with their own layout.
 *
 * Neither EmojiTray nor ImagePicker is modified to fit here — both are
 * reused verbatim, with no extra title/back row of this file's own
 * wrapped around either. ImagePicker already has its own header/dismiss
 * button (`.image-picker__header`); it's repointed to `setView('root')`
 * instead of a full close, so it doubles as this menu's "back to More
 * actions" for the cover view. EmojiTray has no such control of its own;
 * both views register an Escape back step (`onBack`, the same mechanism a
 * submenu uses), so Escape returns to this menu and a second Escape (or a
 * backdrop click) closes it, like every other menu-launched picker.
 *
 * Description's own item (`onEditDescription`) opens the description
 * editor — this is the ONLY surface it's offered from (final UX decision:
 * Description is a title-section/page-property control, alongside Emoji
 * and Cover image, not a topbar action; see buildTopBarActions.tsx, which
 * deliberately has no description wiring at all). It hides once a
 * description exists, same "omit once set" convention as Emoji/Cover
 * image, gated by `hasDescription`.
 */
export function PageHeaderMoreActionsMenu({
  open: controlledOpen,
  onOpenChange,
  emoji,
  hasImageIcon = false,
  imageIconVisible = hasImageIcon,
  onSelectEmoji,
  onUploadIcon,
  onRemoveEmoji,
  hasCoverImage,
  coverHidden,
  onSetCoverImage,
  onSetCoverImageFromUpload,
  onShowCoverImage,
  hasDescription,
  onEditDescription,
  propertiesControl,
}: PageHeaderMoreActionsMenuProps) {
  // Open state: owned here unless the caller passes `open` — PageHeaderControls does, so the More menu and the
  // controls beside it (a Daily Note's calendar) are never open together.
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (next: boolean | ((current: boolean) => boolean)): void => {
    const value = typeof next === 'function' ? next(open) : next;
    if (controlledOpen === undefined) setLocalOpen(value);
    onOpenChange?.(value);
  };
  const [view, setView] = useState<MenuView>('root');
  const anchorRef = useRef<HTMLButtonElement>(null);
  // Suppresses Overlay's own "return focus to the trigger button on close"
  // behavior for exactly one closing transition — the same escape hatch
  // OverflowMenu already uses for its `opensInlineEdit` items (e.g. a
  // sidebar row's "Rename"). Without this, closing the menu after
  // "Description" (while empty) would race the freshly-autofocused,
  // still-empty description field: Overlay's own focus-return effect runs
  // immediately after and steals focus back to this button, blurring the
  // field before the user can type — which this feature's own "empty +
  // blur -> hide" rule then (correctly, by its own logic) treats as an
  // abandoned edit.
  const suppressReturnFocusRef = useRef(false);
  // A cover pick still being applied: the picker stays open until it is, and a second pick meanwhile is ignored,
  // so one image is never applied twice.
  const applyingCoverRef = useRef(false);
  const applyCover = (apply: () => CoverApplyResult): void => {
    if (applyingCoverRef.current) {
      return;
    }

    const result = apply();

    if (!(result instanceof Promise)) {
      // `false`: nothing was applied (no page to apply it to) — never closed as if it had worked.
      if (result !== false) {
        setOpen(false);
      }
      return;
    }

    applyingCoverRef.current = true;
    result
      .then(
        (applied) => {
          // `false` is a failure the handler has already reported (a toast): never closed as if it had worked.
          if (applied !== false) {
            setOpen(false);
          }
        },
        () => {
          // Not applied: the picker stays open so the user can try again.
        }
      )
      .finally(() => {
        applyingCoverRef.current = false;
      });
  };

  // Every fresh open must start on the root view — this component itself
  // never unmounts between opens (only its Overlay does), so `view` would
  // otherwise resume wherever the previous open left off. Render-phase
  // reset, not a `useEffect` — see CollectionViewMenu.tsx's own doc
  // comment for why an effect-based reset would flash the stale view for
  // one frame before correcting itself.
  const [wasOpen, setWasOpen] = useState(open);
  const [openedWithUnavailableImage, setOpenedWithUnavailableImage] = useState(open && hasImageIcon && !imageIconVisible);
  if (open !== wasOpen) {
    setWasOpen(open);
    setOpenedWithUnavailableImage(open && hasImageIcon && !imageIconVisible);
    if (open && view !== 'root') {
      setView('root');
    }
  }

  // A hidden/broken image has no direct picker trigger. Keep the recovery
  // entry for the current open session even if the thumbnail finishes loading
  // while the user is choosing a replacement or removing the icon.
  const hasVisibleIdentity = hasImageIcon ? imageIconVisible : Boolean(emoji);
  const showEmojiItem = Boolean(onSelectEmoji) && (!hasVisibleIdentity || (open && openedWithUnavailableImage));
  // Same "omit once set, the thumbnail itself becomes the entry point"
  // convention as Emoji above, mirrored for Cover image now that
  // PageHeaderControls renders its own cover thumbnail button. Only
  // offered when there is no cover at all — a hidden cover still counts
  // as existing (see showShowCoverImageItem below), it's just not shown.
  const showCoverItem = Boolean(onSetCoverImage) && !hasCoverImage;
  // The hidden-cover counterpart: replaces the (now-omitted) "Cover
  // image" slot with "Show cover image" — reveals the existing cover via
  // onShowCoverImage alone, never the picker.
  const showShowCoverImageItem = hasCoverImage && Boolean(coverHidden) && Boolean(onShowCoverImage);
  // Same "omit once set" convention as Emoji/Cover image above.
  const showDescriptionItem = Boolean(onEditDescription) && !hasDescription;

  // With nothing to offer, the menu would open as an empty box — so there is no menu, and no button
  // for it either (a page that has its emoji, cover, description and properties already).
  const hasItems =
    showEmojiItem ||
    showCoverItem ||
    showShowCoverImageItem ||
    showDescriptionItem ||
    Boolean(propertiesControl);

  if (!hasItems) {
    return null;
  }

  return (
    <>
      <Button
        className="page-header-controls__menu"
        ref={anchorRef}
        variant="outline-fill"
        isIconOnly
        aria-haspopup="menu"
        aria-expanded={open}
        // Stays highlighted while its menu is open, like every other menu trigger (see Controls).
        isActive={open}
        aria-label="More actions"
        onClick={() => setOpen((value) => !value)}
      >
        <AppIcon icon="moreHorizontal" />
      </Button>
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        side="bottom"
        alignment="start"
        modal={view === 'cover' || view === 'emoji'}
        aria-label={view === 'emoji' ? 'Choose icon' : 'Cover image'}
        suppressReturnFocusRef={suppressReturnFocusRef}
      >
        {view === 'root' && (
          <Menu size="medium">
            {showEmojiItem && (
              <MenuItem
                leading={<AppIcon icon="smile" />}
                onClick={(event) => {
                  event.stopPropagation();
                  setView('emoji');
                }}
              >
                Change icon
              </MenuItem>
            )}
            {showCoverItem && (
              <MenuItem
                leading={<AppIcon icon="image" />}
                onClick={(event) => {
                  event.stopPropagation();
                  setView('cover');
                }}
              >
                Cover image
              </MenuItem>
            )}
            {showShowCoverImageItem && (
              <MenuItem
                leading={<AppIcon icon="image" />}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                  onShowCoverImage?.();
                }}
              >
                Show cover image
              </MenuItem>
            )}
            {showDescriptionItem && (
              <MenuItem
                leading={<AppIcon icon="description" />}
                onClick={(event) => {
                  event.stopPropagation();
                  // Must be set before setOpen(false) — see
                  // suppressReturnFocusRef's own doc comment above.
                  suppressReturnFocusRef.current = true;
                  setOpen(false);
                  onEditDescription?.();
                }}
              >
                Description
              </MenuItem>
            )}
            {propertiesControl && (
              <MenuItem
                leading={<AppIcon icon="info" />}
                onClick={(event) => {
                  event.stopPropagation();

                  // The section's own "+ Add a property" menu takes over (add
                  // mode), or the section is shown again; either way this menu
                  // closes without taking focus back from what follows.
                  suppressReturnFocusRef.current = true;
                  setOpen(false);

                  if (propertiesControl.mode === 'add') {
                    propertiesControl.onStart();
                    return;
                  }

                  propertiesControl.onShow();
                }}
              >
                {propertiesControl.mode === 'add' ? 'Properties' : 'Show properties'}
              </MenuItem>
            )}
          </Menu>
        )}

        {view === 'emoji' && (
          <IconPickerContent
            onBack={() => setView('root')}
            onCancel={() => setOpen(false)}
            hasIcon={Boolean(emoji || hasImageIcon)}
            onSelect={(selected) => {
              onSelectEmoji?.(selected);
              setOpen(false);
            }}
            onUploadImage={onUploadIcon && ((path) => {
              setOpen(false);
              onUploadIcon(path);
            })}
            onRemove={() => {
              onRemoveEmoji?.();
              setOpen(false);
            }}
          />
        )}

        {view === 'cover' && onSetCoverImage && (
          <div className="page-header-more-actions-menu__cover">
            <ImagePicker
              onBack={() => setView('root')}
              // Every source closes the menu, but only once the cover has actually been applied (applyCover).
              // Unlike the page cover's own picker, which stays open on an Unsplash pick so the user can keep
              // browsing, this menu is a one-shot way to give a page its first cover.
              onLinkSubmit={(url, credit) => applyCover(() => onSetCoverImage(url, credit))}
              onUploadSubmit={(sourcePath) => applyCover(() => onSetCoverImageFromUpload?.(sourcePath))}
              onAssetSelect={(cover) => applyCover(() => onSetCoverImage(cover))}
              onUnsplashSelect={(url, credit) => applyCover(() => onSetCoverImage(url, credit))}
            />
          </div>
        )}
      </Overlay>
    </>
  );
}
