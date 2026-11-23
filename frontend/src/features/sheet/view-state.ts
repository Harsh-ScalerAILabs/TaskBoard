"use client";

// What the weekly sheet is showing. It lives outside React so it survives
// moving to the admin pages and back, as it did in the single-page app.
import { useSyncExternalStore } from "react";
import type { Member, WorkspaceState } from "@/lib/types";

export type Sort = "manual" | "az" | "za" | "load";
export type View = {
  section: string;
  query: string;
  sort: Sort;
  /** First day shown, and how many days (1–7) from there. */
  start: string;
  span: number;
  /** False until someone picks a range: the sheet then follows the workspace's
   *  week start and default number of days (Settings). */
  rangeChosen: boolean;
  /** An explicitly opened search result can be on a hidden weekend. */
  revealedDay?: string;
  /** "Group matching tasks": people whose first task in the days shown is the
   *  same sit together. Display only; nothing is moved or saved. */
  autoGroup: boolean;
  /** Bumped when browser-stored layout (row/column/tab order) changes. */
  layoutVersion: number;
};

const pad = (n: number) => String(n).padStart(2, "0");
export function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function currentMonday() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

let view: View = {
  section: "All teams",
  query: "",
  sort: "manual",
  start: currentMonday(),
  span: 7,
  rangeChosen: false,
  autoGroup: false,
  layoutVersion: 0,
};
const listeners = new Set<() => void>();
export function setView(patch: Partial<View>) {
  view = { ...view, ...(patch.start && { revealedDay: undefined }), ...patch };
  listeners.forEach((l) => l());
}
export const getView = () => view;
export function useView() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => view,
    () => view,
  );
}
const bumpLayout = () => setView({ layoutVersion: view.layoutVersion + 1 });

export const dateAt = (week: string, n: number) => {
  const d = new Date(week + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// ---- Row order kept in this browser for each account. Day columns always
// follow the calendar (Mon → Sun) and cannot be reordered; any order saved by
// an earlier version is ignored. ----
export type Layout = { rows: number[]; columns: number[] };
const DEFAULT_COLUMNS = [0, 1, 2, 3, 4, 5, 6];
export function viewLayout(userId: number | undefined): Layout {
  try {
    const value = JSON.parse(
      localStorage.getItem(`taskboard-layout-${userId}`) || "{}",
    );
    return {
      rows: Array.isArray(value.rows) ? value.rows : [],
      columns: DEFAULT_COLUMNS,
    };
  } catch {
    return { rows: [], columns: DEFAULT_COLUMNS };
  }
}
export function saveViewLayout(userId: number, value: Layout) {
  try {
    localStorage.setItem(`taskboard-layout-${userId}`, JSON.stringify(value));
  } catch {}
  bumpLayout();
}

/** The longest range the sheet shows at once. */
export const MAX_SPAN = 7;
export const days = (start: string, span: number) =>
  Array.from({ length: Math.min(Math.max(span, 1), MAX_SPAN) }, (_, i) =>
    dateAt(start, i),
  );

/** Matches any of the workspace's leave words as whole words, ignoring case. */
const leaveCache = new Map<string, RegExp>();
export function leaveMatcher(words: string[] = ["leave"]): RegExp {
  const key = words.join("\n");
  let re = leaveCache.get(key);
  if (!re) {
    const alts = words
      .filter(Boolean)
      .map((w) =>
        w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"),
      );
    re = new RegExp(
      `(?:^|[^\\p{L}\\p{N}])(?:${alts.join("|") || "leave"})(?=$|[^\\p{L}\\p{N}])`,
      "iu",
    );
    leaveCache.set(key, re);
  }
  return re;
}

/** Tasks in one cell, separated by "/" (repeats count): "q/b/c/f" → 4, "a/a" → 2,
 *  "f a" → 1. Empty pieces, "-" and leave are not tasks. */
export function cellTaskCount(value: string) {
  const leave = leaveMatcher();
  return value
    .split("/")
    .map((t) => t.trim())
    .filter((t) => t && t !== "-" && !leave.test(t)).length;
}

/** The tasks in a cell, without blanks, dashes or leave. */
export const taskList = (s: string) => {
  const leave = leaveMatcher();
  return [
    ...new Set(
      s
        .split(/[/\n+]/)
        .map((t) => t.trim())
        .filter((t) => t && t !== "-" && !leave.test(t)),
    ),
  ];
};

// Admins edit everything; others only the categories an admin gave them edit access to.
export const editable = (state: WorkspaceState, m: Member) =>
  state.user.role === "admin" ||
  Boolean(state.editableSections?.includes(m.section));

export const beforeJoin = (m: Member, d: string) =>
  Boolean(m.joinedOn && d < m.joinedOn);

export function rowSearchText(state: WorkspaceState, dates: string[]) {
  return new Map(
    state.members.map((m) => [
      m.id,
      [
        m.name,
        m.email,
        ...dates.map((d) =>
          beforeJoin(m, d) ? "" : state.assignments[`${m.id}:${d}`] || "",
        ),
      ]
        .join("\n")
        .toLowerCase(),
    ]),
  );
}

export function visibleRows(
  state: WorkspaceState,
  v: Pick<View, "section" | "query" | "sort" | "autoGroup">,
  dates: string[],
  searchText: Map<number, string> | null,
): Member[] {
  const query = v.query.toLowerCase();
  const count = (m: Member) =>
    new Set(
      dates.flatMap((d) => taskList(state.assignments[`${m.id}:${d}`] || "")),
    ).size;
  const rows = state.members.filter(
    (m) =>
      (v.section === "All teams" || m.section === v.section) &&
      (!query || searchText?.get(m.id)?.includes(query)),
  );
  if (v.sort === "manual" && state.user.role !== "admin") {
    const order = viewLayout(state.user.id).rows,
      rank = new Map(order.map((id, i) => [id, i]));
    rows.sort(
      (a, b) =>
        (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length),
    );
  }
  if (v.sort === "az") rows.sort((a, b) => a.name.localeCompare(b.name));
  if (v.sort === "za") rows.sort((a, b) => b.name.localeCompare(a.name));
  if (v.sort === "load")
    rows.sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name));
  if (v.autoGroup) {
    // Each person is grouped by their first task in the days shown (the
    // earliest day that has one), ignoring capitalisation. Stable sort: the
    // chosen order is kept inside each group. Groups follow their first
    // appearance; people with no task in these days (or only leave) come last.
    const key = (m: Member) => {
      for (const d of dates) {
        const tasks = taskList(state.assignments[`${m.id}:${d}`] || "");
        if (tasks.length) return tasks.map((t) => t.toLowerCase()).join(" / ");
      }
      return "";
    };
    const rank = new Map<string, number>();
    for (const m of rows) {
      const k = key(m);
      if (k && !rank.has(k)) rank.set(k, rank.size);
    }
    rows.sort(
      (a, b) =>
        (rank.get(key(a)) ?? rank.size) - (rank.get(key(b)) ?? rank.size),
    );
  }
  return rows;
}

// ---- Category tab order: admins reorder for everyone (saved on the server);
// others keep a personal order in this browser. ----
const tabOrderKey = (userId: number) => `taskboard-tab-order-${userId}`;
export function tabSections(state: WorkspaceState): string[] {
  if (state.user.role === "admin") return state.sections;
  let saved: unknown = [];
  try {
    saved = JSON.parse(
      localStorage.getItem(tabOrderKey(state.user.id)) || "[]",
    );
  } catch {}
  const known = Array.isArray(saved)
    ? (saved as string[]).filter((s) => state.sections.includes(s))
    : [];
  return [...known, ...state.sections.filter((s) => !known.includes(s))];
}
export function saveLocalTabOrder(userId: number, order: string[]) {
  try {
    localStorage.setItem(tabOrderKey(userId), JSON.stringify(order));
  } catch {}
  bumpLayout();
}

export const normalizeName = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ");
