import { useLayoutEffect, useRef, type FocusEvent } from 'react';
import { isFocusAvailable } from './focusAvailability';
import { classifyFocusChange, focusNeighbours, hasFocusHandoff, observeFocusChanges, ownedRovingRow, rovingItems } from './focusNavigation';

export interface RovingFocusRecoveryOptions {
  /** The surface's existing interaction owner decides whether local recovery is eligible. */
  enabled(): boolean;
  /** Explicit surviving control when the group itself disappears (e.g. section toggle). */
  fallback?(): HTMLElement | null;
}

interface FocusSnapshot {
  readonly root: HTMLElement;
  readonly target: HTMLElement;
  readonly id: string | undefined;
  ids: string[];
  observer?: MutationObserver;
}

const rowIds = (root: HTMLElement) => rovingItems(root).map(row => row.dataset.rovingNavigationItem!);

/** Local collaborator of real-focus roving navigation. The observer follows
 * actual focus, not selected items, and never remains armed across a handoff. */
export function useRovingFocusRecovery(options?: RovingFocusRecoveryOptions) {
  const latest = useRef(options);
  latest.current = options;
  const snapshot = useRef<FocusSnapshot | null>(null);

  function stop() {
    snapshot.current?.observer?.disconnect();
    snapshot.current = null;
  }

  function reconcile(current: FocusSnapshot, records: readonly MutationRecord[]) {
    if (snapshot.current !== current) return;
    if (!latest.current?.enabled()) {
      stop();
      return;
    }
    const { root, target, id } = current;
    const row = ownedRovingRow(root, target);
    const available = isFocusAvailable(target) && (target === root ||
      (!!row && row.dataset.rovingNavigationItem === id && isFocusAvailable(row)));
    const change = classifyFocusChange(target, available, records);
    if (change === 'retained') {
      current.ids = rowIds(root);
      return;
    }
    if (change === 'handoff' || change === 'blurred') {
      stop();
      return;
    }
    const items = rovingItems(root);
    const byId = new Map(items.map(item => [item.dataset.rovingNavigationItem!, item]));
    const candidates = [
      ...(change === 'moved' ? [target] : []),
      ...(id === undefined ? [] : [byId.get(id), ...focusNeighbours(current.ids, id).map(neighbour => byId.get(neighbour))]),
      items[0], root, latest.current.fallback?.(),
    ];
    // A successful focus event arms a new snapshot. Do not leave the old
    // observer running during focus transfer, even if no target survives.
    stop();
    for (const candidate of candidates) {
      if (!latest.current?.enabled()) return;
      if (!candidate || !isFocusAvailable(candidate)) continue;
      candidate.focus();
      if (candidate.ownerDocument.activeElement === candidate) return;
      if (hasFocusHandoff(target, candidate.ownerDocument.activeElement)) return;
    }
  }

  function settle(current: FocusSnapshot) {
    queueMicrotask(() => {
      if (snapshot.current === current) reconcile(current, current.observer?.takeRecords() ?? []);
    });
  }

  function remember(root: HTMLElement, target: HTMLElement, id: string | undefined) {
    stop();
    if (!latest.current?.enabled() || !isFocusAvailable(target)) return;
    const current: FocusSnapshot = { root, target, id, ids: rowIds(root) };
    snapshot.current = current;
    current.observer = observeFocusChanges(root, records => reconcile(current, records));
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    const current = snapshot.current;
    if (!current || event.currentTarget !== current.root || event.target !== current.target) return;
    if (hasFocusHandoff(current.target, event.relatedTarget)) stop();
    else settle(current);
  }

  // A React commit can remove the group itself (not a descendant observed
  // by MutationObserver). The still-mounted owner may supply its header.
  useLayoutEffect(() => {
    const current = snapshot.current;
    if (current && !isFocusAvailable(current.root)) settle(current);
  });
  // A whole surface unmount is not a request to reclaim focus elsewhere.
  useLayoutEffect(() => () => stop(), []);

  return { remember, onBlur, stop };
}
