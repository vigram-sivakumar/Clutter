import React, { useSyncExternalStore } from 'react';
import { DropFeedback } from '../../../components/drag-ghost/DropFeedback';

// Main's indicator store: pointer frames update the indicator, not the tree.
export function createFolderDropStore() {
  let target = null;
  const listeners = new Set();
  return { get: () => target, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(next) { if (JSON.stringify(target) === JSON.stringify(next)) return;
      target = next; listeners.forEach(listener => listener()); } };
}
export function FolderDropFeedback({ store }) {
  const target = useSyncExternalStore(store.subscribe, store.get);
  return target ? <DropFeedback shape={target} /> : null;
}
