import { useEffect, useMemo, useSyncExternalStore } from 'react';

// A manual toggle made while the window is narrow. It is temporary (never saved) and lasts until the window is
// next wide. The app is rebuilt for every Space, so the value is kept per window, outside the app, and a Space
// switch does not throw it away.
const overrides = new WeakMap();

function overrideStore(view) {
  let store = overrides.get(view);
  if (!store) {
    const listeners = new Set();
    store = {
      value: null,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      set(value) {
        if (store.value === value) return;
        store.value = value;
        for (const listener of listeners) listener();
      },
    };
    overrides.set(view, store);
  }
  return store;
}

// Whether the sidebar is shown, and the toggle that changes it. The saved preference is never written by a
// resize. Narrow (at or below the collapse breakpoint) the sidebar is collapsed regardless of it, and a toggle
// becomes the temporary override.
export function useSidebarVisibility(view, saved, setSaved, isNarrow) {
  const store = useMemo(() => overrideStore(view), [view]);
  const override = useSyncExternalStore(store.subscribe, () => store.value);
  // Leaving the narrow range ends the override, so it cannot come back as a stale choice.
  useEffect(() => {
    if (!isNarrow) store.set(null);
  }, [isNarrow, store]);
  const visible = isNarrow ? (override ?? false) : saved;
  const toggle = () => {
    if (isNarrow) store.set(!visible);
    else setSaved(!saved);
  };
  return { visible, toggle };
}
