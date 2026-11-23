"use client";

import { useRef, useState } from "react";
import { Calendar, type CalendarHandle } from "@/components/date-picker";
import { Select } from "@/components/select";
import { api } from "@/lib/api";
import { mutate, notice } from "@/lib/mutations";
import { useAdminPeople } from "@/lib/queries";
import type { Member, WorkspaceState } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import { downloadCsv, headerDate, headerKey, parseTable } from "./csv";

type Kind = "people" | "tasks";
type Status = "new" | "update" | "unchanged" | "error";
type PreviewRow = {
  line: number;
  name: string;
  email: string;
  status: Status;
  reason?: string;
  changes: string[];
};
type Preview = {
  kind: Kind;
  rows: PreviewRow[];
  counts: Record<Status, number>;
  /** What Save sends: people rows, or task cells. */
  people?: Record<string, string>[];
  cells?: Cell[];
};
type Cell = { memberId: number; day: string; value: string; priority?: true };

const CELLS_PER_SAVE = 1000;
const PRIORITY = /^\s*\[PRIORITY\]\s*/i;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (day: string, n: number) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysFrom = (start: string, end: string) => {
  const out: string[] = [];
  for (let d = start; d <= end && out.length < 62; d = addDays(d, 1))
    out.push(d);
  return out;
};
const shortDate = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

function thisWeek(state: WorkspaceState): [string, string] {
  const today = new Date();
  const sunday = state.settings?.weekStart === "sunday";
  const back = sunday ? today.getDay() : (today.getDay() + 6) % 7;
  today.setDate(today.getDate() - back);
  const start = iso(today);
  return [start, addDays(start, 6)];
}

/** One row per person: the original row, with every category they are in. */
function peopleRows(state: WorkspaceState) {
  const roots = state.members.filter((m) => m.copyOf === null);
  return roots
    .map((m) => ({
      member: m,
      sections: [
        ...new Set(
          state.members
            .filter((x) => x.id === m.id || x.copyOf === m.id)
            .map((x) => x.section),
        ),
      ],
    }))
    .sort((a, b) => a.member.name.localeCompare(b.member.name));
}

// ---- Import: people (checked by the server) ----

const PEOPLE_HEADERS: Record<string, string> = {
  name: "name",
  email: "email",
  category: "category",
  categories: "category",
  section: "category",
  team: "category",
  post: "post",
  designation: "post",
  type: "type",
  employmenttype: "type",
  joinedon: "joinedOn",
  joined: "joinedOn",
  joindate: "joinedOn",
};

function peopleFromTable(table: string[][]) {
  const [header, ...body] = table;
  const columns = header.map((h) => PEOPLE_HEADERS[headerKey(h)]);
  if (!columns.includes("email"))
    throw Error("The first row needs an Email column.");
  return body.map((cells) => {
    const row: Record<string, string> = {};
    columns.forEach((key, i) => {
      if (key) row[key] = (cells[i] ?? "").trim();
    });
    // The People export lists several categories as "A; B": the first is used.
    if (row.category) row.category = row.category.split(";")[0].trim();
    return row;
  });
}

// ---- Import: tasks (checked here, saved through the normal cell saves) ----

function tasksFromTable(state: WorkspaceState, table: string[][]): Preview {
  const [header, ...body] = table;
  const keys = header.map(headerKey);
  const nameAt = keys.indexOf("name"),
    emailAt = keys.indexOf("email");
  const dates = header.map(headerDate);
  if (nameAt < 0 && emailAt < 0)
    throw Error("The first row needs a Name or Email column.");
  if (!dates.some(Boolean))
    throw Error("The first row needs date columns like 2026-11-23.");
  const roots = state.members.filter((m) => m.copyOf === null);
  const byEmail = new Map<string, Member>();
  for (const m of roots)
    if (m.email) byEmail.set(m.email.trim().toLowerCase(), m);
  const rows: PreviewRow[] = [];
  const cells: Cell[] = [];
  const seen = new Set<number>();
  body.forEach((line, i) => {
    const name = (line[nameAt] ?? "").trim(),
      email = (line[emailAt] ?? "").trim().toLowerCase();
    const base = { line: i + 1, name, email, changes: [] as string[] };
    let person = email ? byEmail.get(email) : undefined;
    if (!person && name) {
      const named = roots.filter((m) => m.name === name);
      if (named.length > 1) {
        rows.push({
          ...base,
          status: "error",
          reason: `Several people named ${name}`,
        });
        return;
      }
      person = named[0];
    }
    if (!person) {
      rows.push({
        ...base,
        status: "error",
        reason: "No person with this email or name",
      });
      return;
    }
    if (seen.has(person.id)) {
      rows.push({
        ...base,
        status: "error",
        reason: "This person appears earlier in the file",
      });
      return;
    }
    seen.add(person.id);
    let changed = 0,
      added = 0;
    const skipped: string[] = [];
    dates.forEach((day, col) => {
      const raw = line[col] ?? "";
      // A blank cell keeps what is on the sheet.
      if (!day || !raw.trim()) return;
      const priority = PRIORITY.test(raw);
      const value = raw.replace(PRIORITY, "").trim();
      if (person!.joinedOn && day < person!.joinedOn) {
        skipped.push(shortDate(day));
        return;
      }
      const key = `${person!.id}:${day}`;
      const before = state.assignments[key] ?? "";
      const starred = Boolean(state.priorities?.[key]);
      if (before === value && (!priority || starred)) return;
      if (before) changed++;
      else added++;
      cells.push({
        memberId: person!.id,
        day,
        value,
        ...(priority ? { priority: true } : {}),
      });
    });
    const changes = [
      ...(added ? [`${added} new task${added === 1 ? "" : "s"}`] : []),
      ...(changed ? [`${changed} changed`] : []),
      ...(skipped.length
        ? [
            `Skipped ${skipped.join(", ")}: before join date ${shortDate(person.joinedOn!)}`,
          ]
        : []),
    ];
    rows.push({
      ...base,
      name: person.name,
      email: person.email,
      status: added || changed ? (changed ? "update" : "new") : "unchanged",
      changes,
    });
  });
  const counts = { new: 0, update: 0, unchanged: 0, error: 0 };
  for (const row of rows) counts[row.status]++;
  return { kind: "tasks", rows, counts, cells };
}

export function ImportExportPage() {
  const state = useWorkspace();
  const people = useAdminPeople(state.revision);
  const [range, setRange] = useState<[string, string]>(() => thisWeek(state));
  const rangeButton = useRef<HTMLButtonElement>(null);
  const calendar = useRef<CalendarHandle>(null);

  const [kind, setKind] = useState<Kind>("people");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const postName = (id?: number | null) =>
    state.designations?.find((d) => d.id === id)?.name ?? "";
  const typeName = (key?: string | null) =>
    state.employmentTypes?.find((t) => t.key === key)?.name ?? "";

  function exportPeople() {
    const access = new Map(
      (people.data?.people ?? []).map((p) => [p.id, p.access]),
    );
    downloadCsv("people.csv", [
      ["Name", "Email", "Category", "Post", "Type", "Joined on", "Access"],
      ...peopleRows(state).map(({ member: m, sections }) => [
        m.name,
        m.email,
        sections.join("; "),
        postName(m.designationId),
        typeName(m.employmentType),
        m.joinedOn ?? "",
        access.get(m.id) === "admin" ? "Admin" : "Non-admin",
      ]),
    ]);
  }

  function exportTasks() {
    const days = daysFrom(range[0], range[1]);
    downloadCsv(`tasks-${range[0]}-to-${range[1]}.csv`, [
      ["Name", "Email", "Category", ...days],
      ...peopleRows(state).map(({ member: m, sections }) => [
        m.name,
        m.email,
        sections.join("; "),
        ...days.map(
          (d) =>
            (state.priorities?.[`${m.id}:${d}`] ? "[PRIORITY] " : "") +
            (state.assignments[`${m.id}:${d}`] ?? ""),
        ),
      ]),
    ]);
  }

  async function check() {
    setPreview(null);
    let table: string[][];
    try {
      table = parseTable(text);
      if (table.length < 2)
        throw Error("Add a header row and at least one row to import.");
    } catch (error) {
      notice((error as Error).message);
      return;
    }
    setBusy(true);
    try {
      if (kind === "tasks") setPreview(tasksFromTable(state, table));
      else {
        const rows = peopleFromTable(table);
        const result = await api<Omit<Preview, "kind">>(
          "/admin/import/people/preview",
          { method: "POST", body: JSON.stringify({ rows }) },
        );
        setPreview({ ...result, kind: "people", people: rows });
      }
    } catch (error) {
      notice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!preview) return;
    setBusy(true);
    let ok = true;
    if (preview.kind === "people")
      ok = await mutate("admin/import/people", { rows: preview.people });
    else
      for (let i = 0; ok && i < preview.cells!.length; i += CELLS_PER_SAVE)
        ok = await mutate("cells", {
          cells: preview.cells!.slice(i, i + CELLS_PER_SAVE),
          autoGroup: false,
        });
    setBusy(false);
    if (ok) {
      const saved = preview.counts.new + preview.counts.update;
      notice(`Imported ${saved} row${saved === 1 ? "" : "s"}.`);
      setPreview(null);
      setText("");
      setFileName("");
    }
  }

  const savable = preview ? preview.counts.new + preview.counts.update : 0;

  return (
    <main className="sheet admin-page import-page">
      <header className="page-head">
        <h1>Import / export</h1>
        <span className="spacer"></span>
      </header>

      <div className="settings-grid">
        <section className="settings-group" aria-labelledby="export-title">
          <h2 id="export-title">Export</h2>
          <div className="settings-row">
            <div>
              <strong>People</strong>
            </div>
            <button type="button" onClick={exportPeople}>
              Download CSV
            </button>
          </div>
          <div className="settings-row">
            <div>
              <strong>Tasks</strong>
            </div>
            <button
              type="button"
              ref={rangeButton}
              aria-label="Choose dates to export"
              onClick={() => calendar.current?.toggle()}
            >
              {range[0] === range[1]
                ? shortDate(range[0])
                : `${shortDate(range[0])} – ${shortDate(range[1])}`}
            </button>
            <button type="button" onClick={exportTasks}>
              Download CSV
            </button>
          </div>
          <Calendar
            mode="range"
            trigger={rangeButton}
            handle={calendar}
            value={range[0]}
            rangeEnd={range[1]}
            weekStart={state.settings?.weekStart ?? "monday"}
            thisWeekDays={7}
            onPick={() => {}}
            onPickRange={(start, end) => setRange([start, end])}
          />
        </section>

        <section className="settings-group" aria-labelledby="import-title">
          <h2 id="import-title">Import</h2>
          <div className="settings-row">
            <div>
              <strong id="import-kind-label">What to import</strong>
            </div>
            <div className="settings-select">
              <Select
                id="import-kind"
                label="What to import"
                value={kind}
                options={[
                  { value: "people", label: "People" },
                  { value: "tasks", label: "Tasks" },
                ]}
                onChange={(v) => {
                  setKind(v as Kind);
                  setPreview(null);
                }}
              />
            </div>
          </div>
          <div className="settings-row">
            <div>
              <strong>CSV file</strong>
            </div>
            <label className="button import-file">
              {fileName || "Choose file"}
              <input
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setFileName(file.name);
                  setText(await file.text());
                  setPreview(null);
                }}
              />
            </label>
          </div>
          <div className="settings-row import-paste">
            <textarea
              aria-label="Or paste rows from Google Sheets or Excel"
              placeholder={
                kind === "people"
                  ? "Name, Email, Category, Post, Type, Joined on"
                  : "Name, Email, 2026-11-23, 2026-11-24, …"
              }
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setFileName("");
                setPreview(null);
              }}
            />
          </div>
          <div className="settings-row import-actions">
            <span className="spacer"></span>
            <button
              type="button"
              className="primary"
              disabled={!text.trim() || busy}
              onClick={check}
            >
              Preview
            </button>
          </div>
        </section>
      </div>

      {preview && (
        <section
          className="settings-group import-preview"
          aria-labelledby="preview-title"
        >
          <h2 id="preview-title">Preview</h2>
          <div className="import-summary">
            {(["new", "update", "unchanged", "error"] as Status[]).map((s) => (
              <span key={s} className={`import-chip import-${s}`}>
                {preview.counts[s]}{" "}
                {s === "update" ? "updated" : s === "error" ? "errors" : s}
              </span>
            ))}
            <span className="spacer"></span>
            <button
              type="button"
              onClick={() => setPreview(null)}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              disabled={!savable || busy}
              onClick={save}
            >
              Save {savable} row{savable === 1 ? "" : "s"}
            </button>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table import-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Person</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.line}>
                    <td>{row.line}</td>
                    <td>
                      <strong>{row.name || "—"}</strong>
                      <small>{row.email || "No email"}</small>
                    </td>
                    <td>
                      <span className={`import-chip import-${row.status}`}>
                        {row.status === "update"
                          ? "Update"
                          : row.status === "new"
                            ? "New"
                            : row.status === "error"
                              ? "Error"
                              : "Unchanged"}
                      </span>
                    </td>
                    <td>{row.reason ?? (row.changes.join(" · ") || "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
