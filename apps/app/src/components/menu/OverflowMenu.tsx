import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MutableRefObject, ReactNode, RefObject } from 'react';

import { Button } from '@components/button/Button';
import { ButtonProps } from '@components/button/Button';
import { Overlay } from '@components/overlay/Overlay';
import type {
  OverlaySide,
  OverlayAlignment,
} from '@components/overlay/Overlay.types';
import { AppIcon } from '@shared/icon';
import type { SystemIcon } from '@shared/icon';

import { useEntryMenu } from '@components/entry/EntryMenuContext';
import { Menu } from './Menu';
import { getLastInputModality } from '@shared/interaction/inputModality';
import { MenuGroupTitle } from './MenuGroupTitle';
import { MenuItem } from './MenuItem';

export interface OverflowMenuSubmenuItemConfig {
  id: string;
  label: string;
  /** Rendered but non-interactive — never omitted from the submenu. */
  disabled?: boolean;
  /** For a submenu representing a single current choice (e.g. "Change Language"), the option matching that choice — passed straight through to the leaf `MenuItem`'s own native `selected` prop (`Entry`'s `entry-selected` highlighted-row treatment, `ImageOptionsMenu.tsx`'s `MODE_ITEMS.map` is the precedent this mirrors), not a separate indicator. At most one leaf should set this per submenu; nothing enforces that here, it's the caller's own data. */
  selected?: boolean;
}

export interface OverflowMenuItemConfig {
  id: string;
  label: string;
  /** The leading icon; omitted renders none (a group of plain choices, e.g. Sort by). */
  icon?: SystemIcon;
  /** With no `icon`, keeps the leading icon's width so this row's label lines up with its group's rows that have one. */
  reserveIconSpace?: boolean;
  /** Same as `Entry`/`MenuItem`'s own `trailing` prop — rendered at the row's far right in the muted `.entry__meta` style (e.g. a current value like an assigned date). Omitted renders no trailing content. */
  trailing?: ReactNode;
  /** Rendered but non-interactive — never omitted from the menu. */
  disabled?: boolean;
  /**
   * This item's own selection immediately mounts and focuses a different
   * element (e.g. an inline `EditableText` for a "Rename" action) — the
   * menu closing must NOT then restore focus back to the trigger button
   * the way it normally would, or the just-focused element gets blurred
   * out from under it a moment later. See `useOverlayFocus`'s doc comment
   * for the full mechanism this flag drives.
   */
  opensInlineEdit?: boolean;
  /**
   * Renders this item as a submenu trigger instead of an immediately
   * selectable action: clicking it opens a nested menu of these leaf
   * items anchored beside it, while this (parent) menu stays open. Leaf
   * selection dispatches through the same `onSelect(id)`/close-the-whole-
   * menu path as an ordinary top-level item — the submenu is a
   * presentation detail, not a second dispatch mechanism.
   */
  submenu?: OverflowMenuSubmenuItemConfig[];
  /**
   * Renders a visual divider immediately above this item — the one
   * generic grouping primitive this menu system has (previously each
   * caller either accepted a flat, ungrouped list or hand-built its own
   * `<Menu>`/`<MenuItem>` tree with a raw `.menu__divider` div, e.g.
   * `ImageOptionsMenu.tsx`, just to get one). A plain boolean, not a
   * group id or section model — every real use so far needs at most one
   * divider, ahead of one item, so a richer sectioning API would be
   * speculative until a second shape actually shows up.
   */
  separatorBefore?: boolean;
  /**
   * A `MenuGroupTitle` section heading drawn immediately above this item (after its divider, when
   * it has one) — set on the first item of a group, like `separatorBefore`. Items below it, up to
   * the next divider, read as that group.
   */
  groupTitle?: string;
  /** `'danger'` colors a row that deletes, removes or discards something (`MenuItem`'s `danger` variant). */
  variant?: 'danger';
  /** Highlights this item as the current choice of its group (`MenuItem`'s native `selected`), e.g. the current position. */
  selected?: boolean;
  /**
   * Renders this item as a row with a trailing chevron that REPLACES the menu's contents with
   * `panel.items` under `panel.title` (a dismiss button in the title goes back) — the same
   * single-`Menu`, swapped-children pattern the collection Configure menu's Properties view uses,
   * rather than a second floating menu like `submenu`. Selecting a panel item dispatches through
   * `onSelect(id)` and leaves the menu open, so several choices can be made in one visit; the
   * caller rebuilds `items` (its own state), which is how a panel shows its current choice.
   */
  panel?: OverflowMenuPanelConfig;
}

export interface OverflowMenuPanelConfig {
  /** The panel's title, and the back button's context. */
  title: string;
  items: Omit<OverflowMenuItemConfig, 'submenu' | 'panel' | 'separatorBefore' | 'groupTitle' | 'opensInlineEdit'>[];
}

export interface OverflowMenuProps {
  items: readonly OverflowMenuItemConfig[];
  open: boolean;
  onOpenChange(open: boolean): void;
  onSelect(id: string): void;
  buttonSize?: 'xs' | 'small' | 'medium' | 'large';
  size?: 'medium' | 'small';
  side?: OverlaySide;
  alignment?: OverlayAlignment;
  triggerRef?: RefObject<HTMLButtonElement>;
  /** The trigger button's icon. Defaults to the vertical dots every other caller uses. */
  icon?: SystemIcon;

  buttonProps?: Omit<
    ButtonProps,
    | 'children'
    | 'ref'
    | 'onClick'
    | 'aria-haspopup'
    | 'aria-expanded'
    | 'isIconOnly'
  >;
}

/**
 * The "⋯" trigger button plus its anchored Overlay/Menu — the one place
 * that composes those three primitives into a row-level overflow control.
 * `open` is controlled by the caller so multiple OverflowMenu instances
 * (e.g. one per sidebar row) can share a single "which one is open" owner
 * and guarantee only one is ever open at a time.
 *
 * The actual `<Menu>`/item/submenu rendering lives in `OverflowMenuBody`
 * (below, also exported) — split out so a caller that needs this exact
 * menu body (items, submenus, keyboard/focus behavior, all of it) behind a
 * *different* trigger button than this component's own hardcoded "⋯"
 * `Button` can reuse it directly instead of re-implementing the submenu/
 * keyboard logic a second time. `ImageOverlayMoreActions.tsx` is the first
 * such caller — its trigger must pixel-match the Markdown editor's inline
 * media controls (`.cm-media-control`), which this component's own
 * `Button`-based trigger can't be reshaped into safely (see that file's own
 * doc comment).
 */
export function OverflowMenu({
  items,
  open,
  onOpenChange,
  onSelect,
  buttonSize = 'small',
  size = 'medium',
  side = 'bottom',
  alignment = 'end',
  buttonProps,
  triggerRef,
  icon = 'moreVertical',
}: OverflowMenuProps) {
  // Called unconditionally, before the items.length early return below —
  // a component instance can transition between an empty and non-empty
  // item list across renders (e.g. a draft note's row, once persisted,
  // goes from no capabilities to a real menu without unmounting), and a
  // hook called only on some renders violates the Rules of Hooks.
  const internalAnchorRef = useRef<HTMLButtonElement>(null);
  const anchorRef: RefObject<HTMLButtonElement> =
    triggerRef ?? internalAnchorRef;
  // See useOverlayFocus's own doc comment — set true for exactly the one
  // closing transition triggered by an `opensInlineEdit` item, consumed
  // (reset) by that hook the moment it observes it.
  const suppressReturnFocusRef = useRef(false);

  // Right-click on the row this menu sits in (Sidebar rows, via `Entry`): the SAME menu opens — through this
  // component's own `onOpenChange`, the state its button drives — anchored at the pointer instead of the button.
  const entryMenu = useEntryMenu();
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const pointerAnchorRef = useRef<HTMLSpanElement>(null);
  const handledRequest = useRef<number>(0);
  const hasItems = items.length > 0;
  useEffect(() => (hasItems ? entryMenu?.register() : undefined), [entryMenu?.register, hasItems]);
  const request = entryMenu?.request ?? null;
  useEffect(() => {
    if (hasItems && request && request.seq !== handledRequest.current) {
      handledRequest.current = request.seq;
      setPointer({ x: request.x, y: request.y });
      onOpenChange(true);
    }
  }, [request, hasItems]);
  useEffect(() => {
    if (!open) {
      setPointer(null);
    }
  }, [open]);
  if (items.length === 0) {
    return null;
  }

  return (
    <>
      <Button
        size={buttonSize}
        isIconOnly
        {...buttonProps}
        ref={anchorRef}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setPointer(null);
          onOpenChange(!open);
        }}
      >
        <AppIcon icon={icon} />
      </Button>
      {pointer &&
        createPortal(
          <span
            ref={pointerAnchorRef}
            aria-hidden="true"
            style={{ position: 'fixed', left: pointer.x, top: pointer.y, width: 0, height: 0, pointerEvents: 'none' }}
          />,
          document.body
        )}
      <Overlay
        open={open}
        onClose={() => onOpenChange(false)}
        anchorRef={pointer ? pointerAnchorRef : anchorRef}
        side={pointer ? 'bottom' : side}
        alignment={pointer ? 'start' : alignment}
        offset={pointer ? 0 : undefined}
        suppressReturnFocusRef={suppressReturnFocusRef}
      >
        <OverflowMenuBody
          items={items}
          size={size}
          onSelect={onSelect}
          onOpenChange={onOpenChange}
          suppressReturnFocusRef={suppressReturnFocusRef}
        />
      </Overlay>
    </>
  );
}

export interface OverflowMenuBodyProps {
  items: readonly OverflowMenuItemConfig[];
  size?: 'medium' | 'small';
  onSelect(id: string): void;
  onOpenChange(open: boolean): void;
  /** See OverflowMenuProps/useOverlayFocus's own doc comments — forwarded straight through to each item's onClick. */
  suppressReturnFocusRef: MutableRefObject<boolean>;
  /**
   * Applied as the `className` on every submenu's own nested `Overlay`
   * (`OverflowSubmenuTrigger` below) — a submenu renders through its own,
   * separate portal (body for nonmodal roots, the surviving modal surface
   * for scoped layers), so a caller whose own outside-click
   * detection walks DOM ancestry against a class marker on the *parent*
   * menu's Overlay (rather than relying on the default backdrop `<div>`,
   * see `TableHandleMenu.tsx`'s own doc comment for why it needs that)
   * would otherwise see the submenu portal as "outside" and close/clear
   * itself out from under a submenu click. Left `undefined` by default so
   * every other caller (the ordinary `backdrop='transparent'` path) is
   * unaffected.
   */
  submenuClassName?: string;
}

/**
 * The `<Menu>` + item/submenu rendering `OverflowMenu` itself wraps in its
 * own `Button`+`Overlay` — pulled out so a caller with its own trigger
 * button can mount this directly inside its own `Overlay`, getting the
 * exact same items/submenu/keyboard/focus behavior `OverflowMenu` gives
 * every other caller, with zero duplicated logic. Only ever meant to be
 * rendered as an `Overlay`'s child (its own submenu-open state depends on
 * mounting fresh each time the menu opens — see `openSubmenu` below) —
 * `OverflowMenu` itself is still the right choice for any caller that's
 * fine with the standard "⋯" trigger.
 */
export function OverflowMenuBody({
  items,
  size = 'medium',
  onSelect,
  onOpenChange,
  suppressReturnFocusRef,
  submenuClassName,
}: OverflowMenuBodyProps) {
  // Held so an open submenu can return keyboard ownership to this menu's
  // own container (ArrowLeft, Escape, hovering away, ...) — see
  // OverflowSubmenuTrigger's Overlay below.
  const parentMenuRef = useRef<HTMLDivElement>(null);
  // Item ids are only stable across renders (React's own useId() is
  // per-component-instance, generated inside MenuItem itself, and not
  // knowable up here) — ArrowRight needs to resolve the currently active
  // *DOM* id back to "which item config is this", so every item gets an
  // explicit, predictable id instead.
  const instanceId = useId();
  const menuItemDomId = (itemId: string) => `${instanceId}-${itemId}`;
  // Which item's submenu (if any) is currently open — at most one at a
  // time. No separate "reset on parent close" effect is needed the way an
  // earlier revision of this file (before the OverflowMenu/OverflowMenuBody
  // split) had one: this component only ever exists while its own Overlay
  // is open (Overlay returns null and unmounts its children when closed),
  // so a fresh `OverflowMenuBody` instance — and therefore fresh,
  // undefined `openSubmenu` state — is exactly what the next open
  // already produces on its own.
  const [openSubmenu, setOpenSubmenu] = useState<{ id: string; keyboard: boolean }>();
  // Which item's panel (if any) currently replaces the menu's contents. Fresh on every open for the
  // same reason `openSubmenu` is: this component mounts only while its Overlay is open.
  const [openPanelId, setOpenPanelId] = useState<string | undefined>(undefined);
  const openPanel = items.find((item) => item.id === openPanelId)?.panel;

  if (openPanel) {
    return (
      <Menu key={openPanelId} size={size} menuRef={parentMenuRef} preferredActiveId={null}
        onArrowLeft={() => setOpenPanelId(undefined)}>
        <MenuGroupTitle
          trailing={
            <Button
              aria-label="Back"
              onClick={() => setOpenPanelId(undefined)}
              isIconOnly
              variant="ghost"
              interaction="subtle"
              size="small"
            >
              <AppIcon icon="dismiss" />
            </Button>
          }
        >
          {openPanel.title}
        </MenuGroupTitle>
        <div className="menu__divider" role="separator" />
        {openPanel.items.map((panelItem) => (
          <MenuItem
            key={panelItem.id}
            id={menuItemDomId(panelItem.id)}
            variant={panelItem.variant}
            disabled={panelItem.disabled}
            selected={panelItem.selected}
            leading={
              panelItem.icon ? (
                <AppIcon icon={panelItem.icon} />
              ) : panelItem.reserveIconSpace ? (
                <span className="app-icon" />
              ) : undefined
            }
            trailing={panelItem.trailing}
            onClick={(event) => {
              // Same portal/bubbling reason as the main menu's items (see below).
              event.stopPropagation();
              onSelect(panelItem.id);
            }}
          >
            {panelItem.label}
          </MenuItem>
        ))}
      </Menu>
    );
  }

  return (
    <Menu
      key="root"
      size={size}
      menuRef={parentMenuRef}
      preferredActiveId={null}
      onArrowRight={(activeId) => {
        const item = items.find(
          (candidate) =>
            candidate.submenu && !candidate.disabled && menuItemDomId(candidate.id) === activeId
        );
        if (item) {
          setOpenSubmenu({ id: item.id, keyboard: true });
        }
      }}
    >
      {items.map((item) => (
        <Fragment key={item.id}>
          {item.separatorBefore && <div className="menu__divider" role="separator" />}
          {item.groupTitle && <MenuGroupTitle>{item.groupTitle}</MenuGroupTitle>}
          {item.submenu ? (
        <OverflowSubmenuTrigger
            id={menuItemDomId(item.id)}
            item={item}
            submenu={item.submenu}
            isOpen={openSubmenu?.id === item.id}
            keyboardEntry={openSubmenu?.id === item.id && openSubmenu.keyboard}
            onOpenSubmenu={(keyboard) => setOpenSubmenu(previous => previous?.id === item.id
              ? previous : { id: item.id, keyboard })}
            onCloseSubmenu={() => setOpenSubmenu(undefined)}
            onSelectLeaf={(leafId) => {
              onSelect(leafId);
              onOpenChange(false);
            }}
            parentMenuRef={parentMenuRef}
            submenuClassName={submenuClassName}
          />
        ) : (
          <MenuItem
            id={menuItemDomId(item.id)}
            variant={item.variant}
            disabled={item.disabled}
            selected={item.selected}
            // Hovering any non-submenu item closes an open submenu —
            // otherwise it would stay open, anchored to a row the
            // pointer has moved away from, while this item's own hover
            // state (via Menu.context's setActiveId, already wired
            // inside MenuItem) takes over.
            onMouseEnter={() => setOpenSubmenu(undefined)}
            onClick={(event) => {
              // Overlay renders this menu through a DOM portal, but React
              // still bubbles the click event
              // through the *React* tree — up through this OverflowMenu
              // into whatever row rendered it (e.g. a sidebar Note/
              // Folder row's own Entry). That row's Entry.handleClick
              // guards against a nested interactive element using a real
              // DOM `closest()` walk, which can never find the row's own
              // DOM node as an ancestor of a portaled element, so it
              // never catches this case. Without stopping propagation
              // here, selecting any menu item (Rename, Duplicate,
              // Delete, ...) would also fire the row's own onClick and
              // open/select it — exactly the trigger button beside this
              // menu already guards against for opening the menu itself.
              event.stopPropagation();

              if (item.panel) {
                setOpenPanelId(item.id);
                return;
              }

              if (item.opensInlineEdit) {
                suppressReturnFocusRef.current = true;
              }

              onSelect(item.id);
              onOpenChange(false);
            }}
            leading={
              item.icon ? (
                <AppIcon icon={item.icon} />
              ) : item.reserveIconSpace ? (
                <span className="app-icon" />
              ) : undefined
            }
            trailing={item.panel ? <AppIcon icon="chevronRight" /> : item.trailing}
          >
            {item.label}
          </MenuItem>
          )}
        </Fragment>
      ))}
    </Menu>
  );
}

/**
 * A submenu-trigger row (e.g. "Copy path ›") plus its own nested
 * Overlay+Menu, anchored to this row itself and opened on hover (also on
 * click, for a mouse user who clicks without pausing to hover first).
 * Hovering any *other* item in the parent menu closes it again — see that
 * item's own `onMouseEnter` above. Rendered
 * with `backdrop={false}` — unlike the parent `OverflowMenu`'s own Overlay
 * — so it never covers/intercepts clicks on the parent menu's other items;
 * the parent's own backdrop is still there to close everything (this
 * submenu included, via the `openSubmenu` reset above) on an actual
 * outside click. This keeps the parent menu visibly open and interactive
 * while the submenu is open, per the sidebar "Copy path" design.
 *
 * Keyboard ownership is handed off explicitly rather than assumed from
 * hover: this trigger's own `id` is what the parent Menu's `onArrowRight`
 * resolves against, and the submenu's `<Menu>` below hands focus straight
 * back to the parent (via `returnFocusRef={parentMenuRef}`) the moment it
 * closes for *any* reason — ArrowLeft, Escape, a leaf selection, or
 * hovering a different parent item — so keyboard focus is never dropped
 * onto `document.body` (and from there, whatever the page's own default
 * Up/Down scroll behavior would otherwise land on).
 */
function OverflowSubmenuTrigger({
  id,
  item,
  submenu,
  isOpen,
  keyboardEntry,
  onOpenSubmenu,
  onCloseSubmenu,
  onSelectLeaf,
  parentMenuRef,
  submenuClassName,
}: {
  id: string;
  item: OverflowMenuItemConfig;
  submenu: readonly OverflowMenuSubmenuItemConfig[];
  isOpen: boolean;
  keyboardEntry: boolean;
  onOpenSubmenu(keyboard: boolean): void;
  onCloseSubmenu(): void;
  onSelectLeaf(id: string): void;
  parentMenuRef: RefObject<HTMLDivElement>;
  /** See `OverflowMenuBodyProps.submenuClassName`'s own doc comment — forwarded straight through onto this submenu's own Overlay. */
  submenuClassName?: string;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const instanceId = useId();
  const leafDomId = (leafId: string) => `${instanceId}-${leafId}`;
  const selected = submenu.filter(leaf => leaf.selected);
  const preferred = selected.length === 1 ? leafDomId(selected[0]!.id) : null;

  return (
    <div ref={anchorRef}>
      <MenuItem
        id={id}
        variant={item.variant}
        disabled={item.disabled}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        // Opens on hover, not just click — the mouse moving onto this row
        // is enough; a disabled item still gets Entry's own disabled guard
        // (no onClick fires from a real click), but hover has no such
        // built-in guard, so the disabled check here mirrors it.
        onMouseEnter={() => {
          if (!item.disabled) {
            onOpenSubmenu(false);
          }
        }}
        onClick={(event) => {
          // Same portal-bubbling guard as an ordinary item's onClick above
          // — this click must never reach the row that rendered this menu.
          // Kept alongside onMouseEnter for mouse users who click without
          // pausing to hover first (e.g. a fast double-click-ish tap).
          event.stopPropagation();
          onOpenSubmenu(getLastInputModality() === 'keyboard');
        }}
        leading={item.icon ? <AppIcon icon={item.icon} /> : undefined}
        trailing={<AppIcon icon="chevronRight" />}
      >
        {item.label}
      </MenuItem>
      <Overlay
        open={isOpen}
        onClose={onCloseSubmenu}
        anchorRef={anchorRef}
        backdrop={false}
        side="right"
        alignment="start"
        offset={12}
        returnFocusRef={parentMenuRef}
        className={submenuClassName}
      >
        <Menu size="small" onArrowLeft={onCloseSubmenu}
          preferredActiveId={keyboardEntry ? preferred : undefined}>
          {submenu.map((leaf) => (
            <MenuItem
              key={leaf.id}
              id={leafDomId(leaf.id)}
              disabled={leaf.disabled}
              selected={leaf.selected}
              onClick={(event) => {
                event.stopPropagation();
                onSelectLeaf(leaf.id);
              }}
            >
              {leaf.label}
            </MenuItem>
          ))}
        </Menu>
      </Overlay>
    </div>
  );
}
