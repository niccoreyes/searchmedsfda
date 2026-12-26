import { useSyncExternalStore } from 'react';

/** One value kept outside React. A component using it redraws only when the part it selected changes. */
export function observable<T>(value: T) {
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe,
    use<S>(select: (value: T) => S): S {
      const read = () => select(value);
      return useSyncExternalStore(subscribe, read, read);
    },
  };
}
