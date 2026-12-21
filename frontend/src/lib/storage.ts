// Small helpers around localStorage: settings kept per browser. Reading or
// writing can fail (private mode, blocked storage); the app then simply
// doesn't remember, it never breaks.

export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Not remembered; the setting still works for this visit
  }
}

/**
 * A value kept in localStorage that components can subscribe to (with
 * useSyncExternalStore), so a change in one place shows up everywhere.
 */
export function createStoredValue<T>(key: string, parse: (raw: string | null) => T, serialize: (value: T) => string | null) {
  let current = parse(readStored(key));
  const listeners = new Set<() => void>();

  return {
    get: () => current,
    set(next: T) {
      current = next;
      writeStored(key, serialize(next));
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Read storage again (tests). */
    reload() {
      current = parse(readStored(key));
      listeners.forEach((listener) => listener());
    },
  };
}
