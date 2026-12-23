import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { hasOpenOverlay } from '../components/overlay/overlayLayers';
import { NESTED_INTERACTIVE_SELECTOR } from './buildActivationProps';
import { isMultiSelectToggleClick } from './multiSelectClick';

type Modifiers = { readonly metaKey: boolean; readonly ctrlKey: boolean; readonly shiftKey: boolean; readonly altKey: boolean };
const FIELD_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .cm-editor';
const SCOPE_SELECTOR = '[data-item-selection-scope]';
const ITEM_SELECTOR = '[data-selection-id], [data-tree-selection-id]';

export interface ItemSelection {
  readonly selectedIds: readonly string[];
  readonly total: number;
  readonly active: boolean;
  isChecked(id: string): boolean;
  isEligible(id: string): boolean;
  toggle(id: string): void;
  selectOnly(id: string): void;
  selectAll(): void;
  clear(): void;
  /** Leave selection mode on ordinary navigation, retaining the visible row as the next range anchor. */
  clearForNavigation(id?: string): void;
  setSelected(ids: readonly string[]): void;
  /** True when a modifier click was consumed. Plain activation remains the surface's own. */
  handleItemClick(id: string, event: Modifiers): boolean;
  /** Only the active selection may handle a global shortcut, never a field or a different item scope. */
  ownsKeyboard(event: KeyboardEvent): boolean;
  /** Attach to the actual selection surface; Select all is scoped even when nothing is selected. */
  readonly scopeProps: {
    readonly 'data-item-selection-scope': string;
    readonly tabIndex: -1;
    onKeyDown(event: ReactKeyboardEvent<HTMLElement>): void;
    onClickCapture(event: ReactMouseEvent<HTMLElement>): void;
  };
}

interface SelectionOwner { clear(): void }
// A transient reference, not a second selection store. Each mounted surface owns its own ids.
// Claiming selection synchronously releases the previous owner, even before React commits.
let activeOwner: SelectionOwner | null = null;

function elementOwnsKeys(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(FIELD_SELECTOR) !== null;
}

function scopeFor(target: EventTarget | null): string | undefined {
  return target instanceof Element ? target.closest(SCOPE_SELECTOR)?.getAttribute('data-item-selection-scope') ?? undefined : undefined;
}

function selectAllKey(event: KeyboardEvent): boolean {
  return event.key.toLowerCase() === 'a' && !event.shiftKey && !event.altKey && isMultiSelectToggleClick(event);
}

/** One transient selection implementation for item surfaces. All ids are in displayed order. */
export function useItemSelection(ids: readonly string[], { clearOnOutsideClick = false }: { clearOnOutsideClick?: boolean } = {}): ItemSelection {
  const scope = useId();
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const checkedRef = useRef<ReadonlySet<string>>(checked);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const anchor = useRef<string | null>(null);
  const ownerRef = useRef<SelectionOwner>();
  ownerRef.current ??= {
    clear: () => {
      anchor.current = null;
      checkedRef.current = new Set();
      if (activeOwner === ownerRef.current) activeOwner = null;
      setChecked(checkedRef.current);
    },
  };
  const owner = ownerRef.current;

  const focusScope = () => {
    if (scopeFor(document.activeElement) === scope || hasOpenOverlay()) return;
    // WebKit may leave focus in another surface after a pointer activation (especially a checkbox).
    // Focus the existing container without scrolling; do not introduce a wrapper or a tab stop.
    const surface = Array.from(document.querySelectorAll<HTMLElement>(SCOPE_SELECTOR))
      .find(element => element.getAttribute('data-item-selection-scope') === scope);
    surface?.focus({ preventScroll: true });
  };

  const commit = (next: readonly string[]) => {
    const present = new Set(idsRef.current);
    const kept = new Set(next.filter((id) => present.has(id)));
    if (kept.size) {
      if (activeOwner !== owner) focusScope();
      if (activeOwner && activeOwner !== owner) activeOwner.clear();
      activeOwner = owner;
    } else if (activeOwner === owner) {
      activeOwner = null;
    }
    checkedRef.current = kept;
    setChecked(kept);
  };

  // Prune by content, not the identity of the caller's array. Preserve a valid anchor across reorders.
  const key = JSON.stringify(ids);
  useEffect(() => {
    const present = new Set(idsRef.current);
    if (anchor.current !== null && !present.has(anchor.current)) anchor.current = null;
    const current = checkedRef.current;
    const kept = [...current].filter((id) => present.has(id));
    if (kept.length !== current.size) commit(kept);
  // Runs when the set of ids changes; `commit` only reads refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => () => {
    if (activeOwner === owner) activeOwner = null;
  }, [owner]);

  const toggle = (id: string) => {
    if (!idsRef.current.includes(id)) return;
    anchor.current = id;
    const next = new Set(checkedRef.current);
    if (!next.delete(id)) next.add(id);
    commit([...next]);
  };
  const selectOnly = (id: string) => {
    anchor.current = id;
    commit([id]);
  };
  const selectAll = () => {
    anchor.current = idsRef.current[0] ?? null;
    commit(idsRef.current);
  };
  const setSelected = (next: readonly string[]) => {
    anchor.current = null;
    commit(next);
  };
  const handleItemClick = (id: string, event: Modifiers) => {
    const ordered = idsRef.current;
    const end = ordered.indexOf(id);
    if (end < 0) return false;
    const toggleModifier = isMultiSelectToggleClick(event);
    if (event.altKey || ((event.ctrlKey || event.metaKey) && !toggleModifier)) return false;
    if (event.shiftKey) {
      const startId = anchor.current ?? ordered.find((candidate) => checkedRef.current.has(candidate)) ?? id;
      const start = ordered.indexOf(startId);
      const from = start < 0 ? end : start;
      anchor.current = ordered[from]!;
      const range = ordered.slice(Math.min(from, end), Math.max(from, end) + 1);
      commit(toggleModifier ? [...checkedRef.current, ...range] : range);
      return true;
    }
    if (toggleModifier) {
      toggle(id);
      return true;
    }
    anchor.current = id;
    return false;
  };

  const selectedIds = ids.filter((id) => checked.has(id));
  const active = selectedIds.length > 0;
  const ownsKeyboard = (event: KeyboardEvent) => {
    const targetScope = scopeFor(event.target);
    return activeOwner === owner && !event.defaultPrevented && !event.isComposing &&
      !elementOwnsKeys(event.target) && !document.documentElement.hasAttribute('data-pointer-drag') &&
      (targetScope === undefined || targetScope === scope);
  };

  // The tree opts into dismissal on a primary press outside its eligible rows.
  // Capture before focus/activation changes; never consume the destination click.
  // A press starting on an item (including a drag or nested control) is not outside.
  // Collection surfaces keep their own marquee/empty-space dismissal contract.
  useEffect(() => {
    if (!active || !clearOnOutsideClick) return;
    const onOutsidePress = (event: MouseEvent) => {
      if (activeOwner !== owner || event.button !== 0 || event.defaultPrevented ||
          hasOpenOverlay() || document.documentElement.hasAttribute('data-pointer-drag')) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const row = target.closest(ITEM_SELECTOR);
      if (row && scopeFor(target) === scope && scopeFor(row) === scope) return;
      owner.clear();
    };
    document.addEventListener('mousedown', onOutsidePress, true);
    return () => document.removeEventListener('mousedown', onOutsidePress, true);
  }, [active, clearOnOutsideClick, owner, scope]);

  // Exactly one active owner has this Escape listener. Overlay capture preserves the original
  // precedence even if a dialog synchronously closes during the same key press.
  useEffect(() => {
    if (!active) return;
    const claimedByOverlay = new WeakSet<Event>();
    const noteOverlay = (event: KeyboardEvent) => {
      if ((event.key === 'Escape' || selectAllKey(event)) && hasOpenOverlay()) claimedByOverlay.add(event);
    };
    const onKey = (event: KeyboardEvent) => {
      if (!ownsKeyboard(event) || claimedByOverlay.has(event) || hasOpenOverlay()) return;
      if (event.key === 'Escape' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        owner.clear();
      } else if (selectAllKey(event) && (event.target === document.body || event.target === document || event.target === window)) {
        event.preventDefault();
        selectAll();
      }
    };
    document.addEventListener('keydown', noteOverlay, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', noteOverlay, true);
      window.removeEventListener('keydown', onKey);
    };
  // Reads the latest selection through refs (ownsKeyboard, selectAll); rebuilt only when the mode or owner changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, owner, scope]);

  return {
    selectedIds, total: ids.length, active,
    isChecked: (id) => checked.has(id),
    isEligible: (id) => idsRef.current.includes(id),
    toggle, selectOnly, selectAll, clear: owner.clear,
    clearForNavigation: (id) => {
      owner.clear();
      anchor.current = id !== undefined && idsRef.current.includes(id) ? id : null;
    },
    setSelected, handleItemClick, ownsKeyboard,
    scopeProps: {
      'data-item-selection-scope': scope,
      tabIndex: -1,
      onClickCapture: (event) => {
        const target = event.target;
        if (!(target instanceof Element) || !event.currentTarget.contains(target) ||
            scopeFor(target) !== scope || elementOwnsKeys(target) || event.defaultPrevented || hasOpenOverlay()) return;
        const row = target.closest(ITEM_SELECTOR);
        const control = target.closest(NESTED_INTERACTIVE_SELECTOR);
        // Nested row actions and links retain their own focus; selection checkboxes are item gestures.
        if (control && control !== row && !control.closest('.selectable-leading__box')) return;
        if (row || target === event.currentTarget) focusScope();
      },
      onKeyDown: (event) => {
        // React portal events bubble through the component tree but not this DOM scope.
        if (event.defaultPrevented || event.nativeEvent.isComposing ||
            !event.currentTarget.contains(event.target as Node) ||
            scopeFor(event.target) !== scope || elementOwnsKeys(event.target) ||
            hasOpenOverlay() || document.documentElement.hasAttribute('data-pointer-drag') || !selectAllKey(event.nativeEvent) || !idsRef.current.length) return;
        event.preventDefault();
        event.stopPropagation();
        selectAll();
      },
    },
  };
}
