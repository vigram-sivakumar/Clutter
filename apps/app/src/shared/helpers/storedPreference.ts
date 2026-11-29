/** Shared mechanics for scalar app-wide localStorage preferences. Each caller owns one key,
 * its default and parser, with its own listener set. No cache, registry or content writes:
 * reads always consult storage, and failures fall back exactly as before.
 */
export function createStoredPreference<T extends string | number | boolean>(
  key: string,
  defaultValue: T,
  parse: (stored: string | null) => T,
  storeDefault = false
) {
  const listeners = new Set<() => void>();

  function read(): T {
    try {
      return parse(localStorage.getItem(key));
    } catch {
      return defaultValue;
    }
  }

  function notify(): void {
    listeners.forEach((listener) => listener());
  }

  function write(value: T): void {
    try {
      if (value === defaultValue && !storeDefault) localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
    } catch {
      // Best-effort, consistent with the individual preferences.
    }
    notify();
  }

  function reset(): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Best-effort, like write.
    }
    notify();
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return { read, write, reset, subscribe };
}

/** Only an explicit true/false overrides the default; unknown and missing values use it. */
export function createBooleanPreference(key: string, defaultValue: boolean) {
  return createStoredPreference(key, defaultValue, (stored) =>
    stored === 'true' ? true : stored === 'false' ? false : defaultValue
  );
}
