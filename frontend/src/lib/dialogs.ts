"use client";

// One modal at a time, like the original <dialog id="modal">. Any component
// can open content in it; the DialogHost in the root layout renders it.
import { useSyncExternalStore, type ReactNode } from "react";

let content: ReactNode = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

export function openDialog(node: ReactNode) {
  content = node;
  emit();
}
export function closeDialog() {
  content = null;
  emit();
}
export function useDialogContent() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => version,
    () => 0,
  );
  return { content, version };
}
