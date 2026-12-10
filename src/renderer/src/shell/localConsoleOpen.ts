import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function localConsoleIsOpen(): boolean {
  return open;
}

export function setLocalConsoleOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  emit();
}

export function useLocalConsoleOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    localConsoleIsOpen
  );
}
