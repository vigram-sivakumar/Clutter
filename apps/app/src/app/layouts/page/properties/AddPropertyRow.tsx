import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Button } from '@components/button/Button';
import { Entry } from '@components/entry/Entry';
import { Input } from '@components/input/Input';
import { OverflowMenu, type OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { Overlay } from '@components/overlay/Overlay';
import type { CustomPropertyType } from '@core/properties/Property.types';
import type { PageSystemPropertyKey } from '@core/properties/systemProperties';
import { AppIcon } from '@shared/icon';
import { getLastInputModality } from '@shared/interaction/inputModality';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';

import { AddPropertyMenu } from '../header/AddPropertyMenu';
import type { AddableSystemProperty } from '../header/AddPropertyMenu';

import './AddPropertyRow.css';

interface AddPropertyRowProps {
  /** What the menu offers besides new types — see AddPropertyMenu. */
  systemProperties?: readonly AddableSystemProperty[];
  /** Lists a system property (its canonical key). */
  onAddSystemProperty?(key: PageSystemPropertyKey): void | Promise<unknown>;
  onRequestSystemFocus?(key: PageSystemPropertyKey, completion: void | Promise<unknown>): void;
  onFocusFallback?(): void;
  /** Adds a new, unnamed custom property of the chosen type; its name field takes focus next. */
  onAddCustomProperty(type: CustomPropertyType): void;
  /**
   * The title's "Properties" starts here: the row is the empty property,
   * with the menu open on it as soon as it mounts. Dismissing the menu
   * calls `onDismiss`, and the host takes it away.
   */
  autoOpen?: boolean;
  /** The menu was dismissed without a choice. */
  onDismiss?(): void;
  /** The separate management menu's actions; each closes the menu first. */
  onHideProperties?(): void;
  onDeleteAll?(): void;
  /** No properties yet: the management menu is not offered. */
  disableActions?: boolean;
}

/**
 * The Properties list's icon-only Add a property button: it always ends the list.
 * Clicking it turns it into an empty property — an info icon, a "New
 * property" name placeholder and an empty value field — with the Add
 * properties menu (AddPropertyMenu) open on it; the title's "Properties"
 * starts the same experience (`autoOpen`).
 *
 * - Choosing a system property lists it.
 * - Choosing a new custom type starts the draft custom property: its row
 *   appears above this one with the type's icon and a focused "Property
 *   name" field (see PropertyList's not-yet-named rows).
 * - Dismissing the menu (Escape, a click outside) changes nothing: the
 *   row is "+ Add a property" again.
 *
 * The list owns focus after a system choice; a custom draft keeps its name
 * autofocus. Keyboard dismissal returns to the replacement Add button (or
 * the page's neutral header when the first-property section disappears).
 */
export function AddPropertyRow({
  systemProperties,
  onAddSystemProperty,
  onRequestSystemFocus,
  onFocusFallback,
  onAddCustomProperty,
  autoOpen = false,
  onDismiss,
  onHideProperties,
  onDeleteAll,
  disableActions,
}: AddPropertyRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const managementItems: OverflowMenuItemConfig[] = [];
  if (!disableActions && onHideProperties) {
    managementItems.push({ id: 'hide', label: 'Hide properties', icon: 'hide', opensInlineEdit: true });
  }
  if (!disableActions && onDeleteAll) {
    managementItems.push({ id: 'delete-all', label: 'Delete all', icon: 'trash', variant: 'danger', separatorBefore: managementItems.length > 0, opensInlineEdit: true });
  }
  // After mount, so the menu's anchor (the row) exists.
  useEffect(() => {
    if (autoOpen) setIsOpen(true);
  }, [autoOpen]);
  const rowRef = useRef<HTMLDivElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  // Set for the one closing that follows a choice (see the doc comment).
  const suppressReturnFocusRef = useRef(false);
  const pendingDismissReturn = useRef<(() => void) | null>(null);

  // The Add button is a replacement for the temporary picker row.
  // Consume the explicit dismissal after React commits that replacement.
  useLayoutEffect(() => {
    if (isOpen || autoOpen) return;
    const restore = pendingDismissReturn.current;
    pendingDismissReturn.current = null;
    restore?.();
  }, [isOpen, autoOpen]);
  useLayoutEffect(() => () => {
    // Starting the first property can remove the entire section. Its
    // surviving page fallback must wait until that unmount has committed.
    const restore = pendingDismissReturn.current;
    pendingDismissReturn.current = null;
    if (restore) queueMicrotask(restore);
  }, []);

  function finishWithChoice() {
    pendingDismissReturn.current = null;
    suppressReturnFocusRef.current = true;
    setIsOpen(false);
  }

  const menu = (
    <Overlay
      open={isOpen}
      onClose={() => {
        const keyboard = getLastInputModality() === 'keyboard';
        if (keyboard) suppressReturnFocusRef.current = true;
        pendingDismissReturn.current = keyboard ? () => {
          const active = document.activeElement;
          if (active && active !== document.body && active !== document.documentElement) return;
          const button = addButtonRef.current;
          if (button && isFocusAvailable(button)) button.focus({ preventScroll: true });
          else onFocusFallback?.();
        } : null;
        setIsOpen(false);
        onDismiss?.();
      }}
      anchorRef={rowRef}
      side="bottom"
      alignment="start"
      suppressReturnFocusRef={suppressReturnFocusRef}
    >
      <AddPropertyMenu
        systemProperties={systemProperties}
        onAddSystemProperty={
          onAddSystemProperty &&
          ((key) => {
            finishWithChoice();
            const completion = onAddSystemProperty(key);
            onRequestSystemFocus?.(key, completion);
          })
        }
        onAddCustomProperty={(type) => {
          finishWithChoice();
          onAddCustomProperty(type);
        }}
      />
    </Overlay>
  );

  // The row is an empty property while its menu is open, however it was
  // started: from the title (`autoOpen`) or by clicking the row itself.
  if (autoOpen || isOpen) {
    return (
      <>
        <div ref={rowRef} className="property-list__row property-list__new-row">
          <Entry
            className="property-list__name"
            leading={<AppIcon className="property__icon" icon="info" />}
          >
            <span className="property-list__placeholder truncate">New property</span>
          </Entry>
          {/* The same value field an empty property's row has, inert and with no placeholder text. */}
          <Input
            className="property-list__value property-list__input property-list__text-input"
            multiline
            rows={1}
            hasBackground={false}
            hasBorder={false}
            readOnly
            tabIndex={-1}
            aria-label="New property value"
          />
        </div>
        {menu}
      </>
    );
  }

  return (
    <>
      <div ref={rowRef} className="property-list__add-row">
        <Button
          ref={addButtonRef}
          className="property-list__add-button"
          variant="ghost"
          size="medium"
          isIconOnly
          aria-label="Add a property"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onClick={() => {
            setManageOpen(false);
            suppressReturnFocusRef.current = false;
            setIsOpen(true);
          }}
        >
          <AppIcon icon="plus" />
        </Button>
        <OverflowMenu
          items={managementItems}
          open={manageOpen}
          onOpenChange={setManageOpen}
          onSelect={(id) => {
            if (id === 'hide') onHideProperties?.();
            else if (id === 'delete-all') onDeleteAll?.();
          }}
          icon="moreHorizontal"
          buttonSize="medium"
          alignment="start"
          buttonProps={{ className: 'property-list__add-button', variant: 'ghost', 'aria-label': 'Manage properties' }}
        />
      </div>
      {menu}
    </>
  );
}
