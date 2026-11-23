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

type CellChange = {
  memberId: number;
  day: string;
  value: string;
  priority?: boolean;
};
type CellBody = { cells: CellChange[] };

// ---- Undo / redo of this account's own cell changes in this tab. ----
// Each step stores the cells before and after a save; undoing writes the
// "before" values back through the normal save path, so permissions, Slack
// notifications and conflict checks all still apply.
type Step = { owner: number; before: CellChange[]; after: CellChange[] };
const undoStack: Step[] = [];
const redoStack: Step[] = [];
const HISTORY_LIMIT = 100;

function snapshot(cells: CellChange[]): CellChange[] {
  const state = currentState();
  return cells.map(({ memberId, day, priority }) => {
    const key = `${memberId}:${day}`;
    return {
      memberId,
      day,
      value: state?.assignments[key] ?? "",
      // Only cells whose star the save changes get their star restored.
      ...(priority === undefined
        ? {}
        : { priority: Boolean(state?.priorities?.[key]) }),
    };
  });
}

async function replay(
  from: Step[],
  to: Step[],
  pick: (s: Step) => CellChange[],
) {
  const owner = currentState()?.user.id;
  // Steps from another account (after switching accounts) are discarded.
  while (from.length && from[from.length - 1].owner !== owner) from.pop();
  const step = from.pop();
  if (!step) return false;
  const ok = await mutate(
    "cells",
    { cells: pick(step), autoGroup: false },
    { record: false },
  );
  (ok ? to : from).push(step);
  return ok;
}
export const undo = () => replay(undoStack, redoStack, (s) => s.before);
export const redo = () => replay(redoStack, undoStack, (s) => s.after);

/** Queue a write. Resolves true once saved and reloaded, false on failure. */
export function mutate(
  path: string,
  body: object,
  {
    record = true,
    originals,
  }: { record?: boolean; originals?: ReadonlyMap<string, string> } = {},
): Promise<boolean> {
  // Snapshot caller input immediately; queued requests use the revision
  // returned by the preceding save, never one captured before it finished.
  const payload = structuredClone(body) as Record<string, unknown>,
    owner = currentState()?.user.id;
  if (path === "cells" && !originals)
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
      // A replacement is computed from saved text. Recheck after earlier
      // queued saves and preserve any newer local draft for the same cell.
      if (originals) {
        for (const [key, original] of originals) {
          if (state.assignments[key] !== original || drafts.has(key))
            throw Error(
              "A matching cell changed or has an unsaved edit. Review it before replacing.",
            );
        }
      }
      // What these cells held just before this save, for undo. Read here,
      // after earlier queued saves have finished and reloaded the workspace.
      const before =
        path === "cells" && record
          ? snapshot((payload as CellBody).cells)
          : null;
      const result = await post<MutationResult>(`/${path}`, {
        ...payload,
        revision: state.revision,
      });
      if (path === "cells" && !originals)
        clearSavedDrafts(drafts, (payload as CellBody).cells);
      getQueryClient().setQueryData<WorkspaceState>(keys.state(), (old) =>
        old ? { ...old, revision: result.revision } : old,
      );
      if (before && owner !== undefined) {
        undoStack.push({
          owner,
          before,
          after: structuredClone((payload as CellBody).cells),
        });
        if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
        redoStack.length = 0;
      }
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
