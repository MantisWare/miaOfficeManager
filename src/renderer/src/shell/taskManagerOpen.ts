import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

export const taskManagerIsOpen = (): boolean => open;

export const setTaskManagerOpen = (next: boolean): void => {
  if (open === next) return;
  open = next;
  emit();
};

export const useTaskManagerOpen = (): boolean => useSyncExternalStore(
  (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  taskManagerIsOpen
);
