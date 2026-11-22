"use client";

// The save pipeline: every write is queued behind the previous one, carries
// the revision the previous save returned, then reloads the workspace. Typed
// cell text stays in `drafts` until the server confirms it, so nothing is lost
// if a save fails.
import { useSyncExternalStore } from "react";
import { ApiError, post } from "./api";
import { fetchState } from "./queries";
import { getQueryClient } from "./query-client";
import { keys } from "./query-keys";
import type { MutationResult, WorkspaceState } from "./types";
import { clearSavedDrafts, createSaveQueue } from "@/features/sheet/save-queue";

const enqueueSave = createSaveQueue();
export const drafts = new Map<string, string>();
let pendingSaves = 0;
let draftOwner: number | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version++;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-renders when drafts or the number of pending saves change. */
export function useSaveStatus() {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
  return { pending: pendingSaves, unsaved: drafts.size };
}
export const saveStatus = () => ({
  pending: pendingSaves,
  unsaved: drafts.size,
});

export function setDraft(key: string, value: string | null) {
  if (value === null) drafts.delete(key);
  else drafts.set(key, value);
  emit();
}

// ---- Notices: the toast at the bottom of the page. ----
const noticeListeners = new Set<(text: string) => void>();
export function notice(text: string) {
  noticeListeners.forEach((listener) => listener(text));
}
export function onNotice(listener: (text: string) => void) {
  noticeListeners.add(listener);
  return () => {
    noticeListeners.delete(listener);
  };
}

export const currentState = () =>
  getQueryClient().getQueryData<WorkspaceState>(keys.state());

// A full page load, so the sign-in screen starts from a clean slate.
const home = () => new URL("/", window.location.href).href;
function signedOut() {
  window.location.assign(home());
}

/** Reloads the workspace. Returns null if it could not be read. */
export async function load(): Promise<WorkspaceState | null> {
  try {
    const state = await fetchState();
    if (draftOwner !== null && draftOwner !== state.user.id) drafts.clear();
    draftOwner = state.user.id;
    getQueryClient().setQueryData(keys.state(), state);
    emit();
    return state;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) signedOut();
    else if (error instanceof Error) notice(error.message);
    return null;
  }
}

type CellBody = {
  cells: { memberId: number; day: string; value: string; priority?: boolean }[];
};

/** Queue a write. Resolves true once saved and reloaded, false on failure. */
export function mutate(path: string, body: object): Promise<boolean> {
  // Snapshot caller input immediately; queued requests use the revision
  // returned by the preceding save, never one captured before it finished.
  const payload = structuredClone(body) as Record<string, unknown>,
    owner = currentState()?.user.id;
  if (path === "cells")
    for (const c of (payload as CellBody).cells)
      drafts.set(`${c.memberId}:${c.day}`, c.value);
  pendingSaves++;
  emit();
  return enqueueSave(async () => {
    try {
      const state = currentState();
      if (!state || state.user.id !== owner)
        throw Error(
          "Sign in with the original account before retrying this edit.",
        );
      const result = await post<MutationResult>(`/${path}`, {
        ...payload,
        revision: state.revision,
      });
      if (path === "cells")
        clearSavedDrafts(drafts, (payload as CellBody).cells);
      getQueryClient().setQueryData<WorkspaceState>(keys.state(), (old) =>
        old ? { ...old, revision: result.revision } : old,
      );
      await load();
      if (result.moves?.length)
        notice(
          `${result.moves.length} person moved to their matching task team`,
        );
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) signedOut();
      notice(error instanceof Error ? error.message : String(error));
      await load();
      return false;
    } finally {
      pendingSaves--;
      emit();
    }
  });
}

export async function signOut() {
  if (pendingSaves) {
    notice("Wait for saving to finish before signing out.");
    return;
  }
  if (drafts.size) {
    notice("Save your unsaved cells before signing out.");
    return;
  }
  try {
    await post("/logout", {});
  } catch {}
  getQueryClient().clear();
  window.location.assign(home());
}

if (typeof window !== "undefined")
  window.addEventListener("beforeunload", (e) => {
    if (drafts.size || pendingSaves) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
