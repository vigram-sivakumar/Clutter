import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';
import { isComposingKey } from '@shared/interaction/keyboardEvent';

import { EditableText } from '@components/editable-text/EditableText';
import { Entry } from '@components/entry/Entry';
import { AppIcon } from '@shared/icon';
import {
  createDragAutoScroller,
  findScrollContainer,
  usePointerDrag,
} from '@shared/interaction';
import { DragGhost } from '@components/drag-ghost/DragGhost';
import { DropFeedback } from '@components/drag-ghost/DropFeedback';

import type { PropertyListItem } from './PropertyList.types';
import { PropertyMenu } from './PropertyMenu';
import {
  propertyTypeRegistry,
  renderPropertyValue,
} from './propertyTypeRegistry';

import './PropertyList.css';

interface PropertyListProps {
  items: PropertyListItem[];
  className?: string;
  /**
   * A row (or rows) after the last Property — the host's "add" affordance.
   * Rendered in the list's own layout (give it the `property-list__row`
   * classes), and keeps the list on screen even when there are no
   * Properties yet.
   */
  footer?: ReactNode | ((requestSystemFocus: RequestSystemPropertyFocus) => ReactNode);
  /** The enclosing page's neutral continuation if the last draft disappears. */
  onFocusFallback?(): void;
  /**
   * Persists a new order: the `orderKey`s of the reorderable rows (those that have one), in their new
   * sequence, and the `orderKey` of the row that moved. Present: a row can be dragged by its menu button, and its menu offers Move up / Move down — both
   * end here. Absent (a read-only list): rows don't move.
   */
  onReorder?(orderKeys: string[], movedKey: string): void;
}

/** Where a drop would land among the reorderable rows: before row `index` (`rows.length` = after the last). */
interface InsertionTarget {
  readonly index: number;
  readonly line: { y: number; left: number; width: number };
}

const ROW_SELECTOR = '[data-property-orderable="true"]';
const MENU_TRIGGER_SELECTOR = '.property__menu-button';
const VALUE_FOCUS_SELECTOR = '.property-list__value .input__field:not([disabled]):not([readonly]), .property-list__value [role="checkbox"]:not([disabled])';

type CreationFocusRequest =
  | { readonly kind: 'custom'; readonly draftId: string; readonly name: string; readonly type: PropertyListItem['type'] }
  | { readonly kind: 'system'; readonly name: string; readonly settled: boolean };

type CancellationFocusRequest = { readonly kind: 'cancel'; readonly restore: () => void };
type PropertyFocusRequest = CreationFocusRequest | CancellationFocusRequest;
type RequestSystemPropertyFocus = (key: string, completion: void | Promise<unknown>) => void;
const ADD_PROPERTY_SELECTOR = 'button.property-list__add-button[aria-label="Add a property"]';

function hasNeutralFocus(doc: Document): boolean {
  const active = doc.activeElement;
  return !active || active === doc.body || active === doc.documentElement;
}

export type { PropertyListItem };

export function PropertyList({
  items,
  className,
  footer,
  onFocusFallback,
  onReorder,
}: PropertyListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [creationFocus, setCreationFocus] = useState<PropertyFocusRequest | null>(null);
  // Only needed if the cancelled draft was the last property and the
  // list itself unmounts before its normal continuation effect can run.
  const pendingCancellation = useRef<CancellationFocusRequest | null>(null);

  useLayoutEffect(() => () => {
    const request = pendingCancellation.current;
    pendingCancellation.current = null;
    if (request) queueMicrotask(request.restore);
  }, []);

  function requestSystemFocus(key: string, completion: void | Promise<unknown>) {
    const request: CreationFocusRequest = { kind: 'system', name: key, settled: !completion };
    setCreationFocus(request);
    if (completion) {
      const settle = () => setCreationFocus(current => current === request ? { ...request, settled: true } : current);
      void completion.then(settle, settle);
    }
  }

  const focusContinuation = useCallback((list: HTMLDivElement, row?: HTMLElement | null) => {
    if (!hasNeutralFocus(list.ownerDocument)) return;
    const target = row && isFocusAvailable(row) ? row : list.querySelector<HTMLElement>(ADD_PROPERTY_SELECTOR);
    if (target && isFocusAvailable(target)) target.focus({ preventScroll: true });
    else onFocusFallback?.();
  }, [onFocusFallback]);

  function handleEscapeContinuation(event: KeyboardEvent<HTMLDivElement>) {
    // The field/overlay owns cancellation. Only repair an explicitly handled
    // Escape that actually leaves focus neutral, after the DOM has settled.
    if (event.key !== 'Escape' || !event.defaultPrevented || isComposingKey(event.nativeEvent) ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !(event.target instanceof HTMLElement) || !event.currentTarget.contains(event.target)) return;
    const list = event.currentTarget;
    const row = event.target.closest<HTMLElement>('.property-list__row');
    if (!row) return;
    const request: CancellationFocusRequest = { kind: 'cancel', restore: () => focusContinuation(list, row) };
    pendingCancellation.current = request;
    setCreationFocus(request);
  }

  // System-property selection, explicit custom-name submission and
  // handled Escape continuation settle after the DOM commit. The list is
  // keyed by page in PageHost; no focus request survives an ordinary handoff.
  useLayoutEffect(() => {
    if (!creationFocus) return;

    const cancel = () => setCreationFocus(null);
    if (creationFocus.kind === 'cancel') {
      pendingCancellation.current = null;
      cancel();
      creationFocus.restore();
      return;
    }
    if (!hasNeutralFocus(document)) {
      cancel();
      return;
    }

    const targetItem = items.find((item) => item.orderKey === creationFocus.name &&
      (creationFocus.kind === 'system' || item.type === creationFocus.type));
    if (creationFocus.kind === 'system' ? creationFocus.settled : !!targetItem) {
      // Consume before focusing: later edits/renders must never re-focus this property.
      cancel();
      const list = listRef.current;
      if (!list) return;
      const row = Array.from(list.querySelectorAll<HTMLElement>('[data-property-key]'))
        .find((element) => element.dataset.propertyKey === creationFocus.name);
      const value = targetItem?.editable ? row?.querySelector<HTMLElement>(VALUE_FOCUS_SELECTOR) : null;
      if (value && isFocusAvailable(value)) value.focus();
      else if (creationFocus.kind === 'system') focusContinuation(list);
      return;
    }

    // A refused custom write, removed draft or hidden section must not leave a stale request.
    if (creationFocus.kind === 'custom' &&
        !items.some((item) => item.id === creationFocus.draftId && item.name === creationFocus.name)) {
      cancel();
      return;
    }

    // The user may continue elsewhere while the save is in flight. Any subsequent interaction
    // relinquishes the pending hand-off, including clicks on non-focusable surfaces.
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('keydown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [creationFocus, items, focusContinuation]);
  const [target, setTarget] = useState<InsertionTarget | null>(null);
  const targetRef = useRef<InsertionTarget | null>(null);
  const keys = items.flatMap((item) =>
    item.orderKey !== undefined ? [item.orderKey] : []
  );
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  // Row `from` moved to sit before slot `to` (0..n) — the one reordering drag and Move up/down share.
  const reorder = (from: number, to: number): void => {
    const next = [...keysRef.current];
    const [moved] = next.splice(from, 1);
    next.splice(to > from ? to - 1 : to, 0, moved!);
    onReorderRef.current?.(next, moved!);
  };

  const { drag, press } = usePointerDrag<{ orderKey: string }>({
    onRelease: ({ orderKey }) => {
      const dropped = targetRef.current;
      targetRef.current = null;
      setTarget(null);
      const from = keysRef.current.indexOf(orderKey);

      if (dropped && from !== -1) {
        reorder(from, dropped.index);
      }
    },
    onCancel: () => {
      targetRef.current = null;
      setTarget(null);
    },
  });

  // While dragging, the insertion slot follows the pointer: before the first reorderable row whose middle
  // is below it, else after the last. A slot that would leave the row where it is isn't offered.
  useEffect(() => {
    if (!drag) {
      return;
    }

    const { session, payload } = drag;
    const update = () => {
      const list = listRef.current;
      const rows = list
        ? Array.from(list.querySelectorAll<HTMLElement>(ROW_SELECTOR))
        : [];
      const from = keysRef.current.indexOf(payload.orderKey);
      let index = rows.findIndex((row) => {
        const rect = row.getBoundingClientRect();
        return session.pointer.y < rect.top + rect.height / 2;
      });
      index = index === -1 ? rows.length : index;

      if (
        !list ||
        rows.length === 0 ||
        from === -1 ||
        index === from ||
        index === from + 1
      ) {
        targetRef.current = null;
        setTarget(null);
        return;
      }

      const bounds = list.getBoundingClientRect();
      const anchor = (
        index < rows.length ? rows[index]! : rows[rows.length - 1]!
      ).getBoundingClientRect();
      const next: InsertionTarget = {
        index,
        line: {
          y: index < rows.length ? anchor.top : anchor.bottom,
          left: bounds.left,
          width: bounds.width,
        },
      };
      const previous = targetRef.current;

      targetRef.current = next;
      if (
        !previous ||
        previous.index !== next.index ||
        previous.line.y !== next.line.y
      ) {
        setTarget(next);
      }
    };

    // Near the top or bottom of whatever scrolls the page, it scrolls toward the pointer.
    const container = findScrollContainer(session.source);
    const scroller = container
      ? createDragAutoScroller(container, () => session.pointer, update)
      : null;

    update();
    const unsubscribe = session.subscribe(() => {
      update();
      scroller?.poke();
    });
    document.addEventListener('scroll', update, true);

    return () => {
      unsubscribe();
      document.removeEventListener('scroll', update, true);
      scroller?.stop();
      targetRef.current = null;
    };
  }, [drag]);

  if (items.length === 0 && !footer) {
    return null;
  }

  const classes = ['property-list', className].filter(Boolean).join(' ');
  const canReorder = onReorder !== undefined;

  return (
    <div className={classes} ref={listRef} onKeyDown={handleEscapeContinuation}>
      {items.map((item, index) => {
        const orderKey = canReorder ? item.orderKey : undefined;
        const slot = orderKey !== undefined ? keys.indexOf(orderKey) : -1;

        return (
          // The row's stable id, not its position or name (both change when rows move).
          <div
            key={item.id ?? `${index}-${item.name}`}
            className={[
              'property-list__row',
              drag &&
                drag.payload.orderKey === orderKey &&
                'entry--drag-source',
            ]
              .filter(Boolean)
              .join(' ')}
            tabIndex={-1}
            data-property-key={item.orderKey}
            data-property-orderable={
              orderKey !== undefined ? 'true' : undefined
            }
            // Only the row menu trigger admits a drag; keep the row as the source for the existing
            // ghost and geometry. A press below the shared threshold remains an ordinary menu click.
            onPointerDown={
              orderKey === undefined
                ? undefined
                : (event) => {
                    const trigger = (event.target as HTMLElement).closest(MENU_TRIGGER_SELECTOR);
                    if (trigger && event.currentTarget.contains(trigger)) {
                      press(event, { orderKey }, { allowFrom: MENU_TRIGGER_SELECTOR });
                    }
                  }
            }
          >
            <Entry
              className="property-list__name"
              leading={
                <>
                  <AppIcon
                    className="property__icon property__icon--type"
                    icon={propertyTypeRegistry[item.type].icon}
                  />
                  {/* Replaces the type icon on hover or keyboard focus, without changing the slot. */}
                  {(item.onClear ||
                    item.onDelete ||
                    (canReorder && item.orderKey !== undefined)) && (
                    <PropertyMenu
                      name={item.name}
                      actions={{
                        onClear: item.onClear,
                        onDelete: item.onDelete,
                      }}
                      move={
                        orderKey !== undefined
                          ? {
                              up:
                                slot > 0 ? () => reorder(slot, slot - 1) : null,
                              down:
                                slot < keys.length - 1
                                  ? () => reorder(slot, slot + 2)
                                  : null,
                            }
                          : undefined
                      }
                    />
                  )}
                </>
              }
            >
              <PropertyName item={item} onCreateSubmit={setCreationFocus} />
            </Entry>

            {renderPropertyValue(item)}
          </div>
        );
      })}
      {typeof footer === 'function' ? footer(requestSystemFocus) : footer}
      {drag && <DragGhost session={drag.session} />}
      {target && <DropFeedback shape={{ kind: 'insert', line: target.line }} />}
    </div>
  );
}

/**
 * A Property's name: plain text, or — when the adapter allows renaming —
 * inline-editable text. A not-yet-named Property (`onAbandon`) is
 * focused on mount and reports an editing session that ended without a
 * committed name, so its row can be removed.
 */
function PropertyName({
  item,
  onCreateSubmit,
}: {
  item: PropertyListItem;
  onCreateSubmit(request: Extract<CreationFocusRequest, { kind: 'custom' }>): void;
}) {
  const committedNameRef = useRef<string | null>(null);

  if (!item.onRename) {
    return <span className="truncate">{item.name}</span>;
  }

  const isNew = Boolean(item.onAbandon);

  return (
    <EditableText
      className="editable-text--nowrap property-list__name-input"
      value={item.name}
      placeholder={isNew ? 'Property name' : undefined}
      autoFocus={isNew}
      submitOnTab={isNew}
      onSubmit={isNew ? () => {
        const name = committedNameRef.current;
        if (item.id !== undefined && name !== null) {
          onCreateSubmit({ kind: 'custom', draftId: item.id, name, type: item.type });
        }
      } : undefined}
      onCommit={(name) => {
        const isAccepted = item.onRename!(name);

        if (isAccepted) {
          committedNameRef.current = name.trim();
        }

        return isAccepted;
      }}
      onEditingEnd={() => {
        if (isNew && committedNameRef.current === null) {
          item.onAbandon?.();
        }
      }}
    />
  );
}

PropertyList.displayName = 'PropertyList';
