"use client";

import { useMemo, useState } from "react";
import { Select } from "@/components/select";
import { closeDialog } from "@/lib/dialogs";
import { mutate, notice } from "@/lib/mutations";
import type { Member, WorkspaceState } from "@/lib/types";
import { weekOf } from "./grid";
import { beforeJoin, editable, localToday } from "./view-state";

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The API saves at most 1000 cells per request.
const CHUNK = 1000;

/** Find and replace task text across the sheet (⌘F / Ctrl+F). Only cells the
 *  person may edit change, through the normal save path (undo, history and
 *  Slack rules all apply). */
export function FindReplace({
  state,
  rows,
  dates,
}: {
  state: WorkspaceState;
  rows: Member[];
  dates: string[];
}) {
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeCell, setWholeCell] = useState(false);
  const [when, setWhen] = useState<"shown" | "all">("shown");
  const [who, setWho] = useState<"shown" | "everyone">("shown");
  const [busy, setBusy] = useState(false);

  const admin = state.user.role === "admin";
  const prefs = state.settings;
  const lockBefore =
    prefs?.lockPastWeeks && !admin
      ? weekOf(localToday(), prefs.weekStart)
      : null;

  // Every cell that would change, plus how many matched but can't be edited.
  const { changes, locked } = useMemo(() => {
    const out: { memberId: number; day: string; value: string }[] = [];
    let blocked = 0;
    if (!find) return { changes: out, locked: 0 };
    const people = new Map(
      (who === "shown" ? rows : state.members).map((m) => [m.id, m]),
    );
    const days = new Set(dates);
    const pattern = new RegExp(
      wholeCell ? `^${escapeRegExp(find)}$` : escapeRegExp(find),
      matchCase ? "g" : "gi",
    );
    for (const [key, value] of Object.entries(state.assignments)) {
      const [id, day] = key.split(":");
      const member = people.get(Number(id));
      if (!member || (when === "shown" && !days.has(day))) continue;
      pattern.lastIndex = 0;
      if (!pattern.test(wholeCell ? value.trim() : value)) continue;
      pattern.lastIndex = 0;
      const next = wholeCell ? replace : value.replace(pattern, () => replace);
      if (next === value) continue;
      if (
        !editable(state, member) ||
        beforeJoin(member, day) ||
        (lockBefore && day < lockBefore)
      ) {
        blocked++;
        continue;
      }
      out.push({ memberId: member.id, day, value: next });
    }
    return { changes: out, locked: blocked };
  }, [
    find,
    replace,
    matchCase,
    wholeCell,
    when,
    who,
    state,
    rows,
    dates,
    lockBefore,
  ]);

  const people = new Set(changes.map((c) => c.memberId)).size;

  async function run() {
    if (!changes.length) return;
    setBusy(true);
    let saved = 0;
    for (let i = 0; i < changes.length; i += CHUNK) {
      const cells = changes.slice(i, i + CHUNK);
      if (!(await mutate("cells", { cells, autoGroup: false }))) break;
      saved += cells.length;
    }
    setBusy(false);
    if (saved) {
      closeDialog();
      notice(`Replaced in ${saved} cell${saved === 1 ? "" : "s"}.`);
    }
  }

  return (
    <form
      className="find-replace"
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <h2>Find and replace</h2>
      <label>
        Find
        <input
          autoFocus
          value={find}
          maxLength={200}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Platfrom"
        />
      </label>
      <label>
        Replace with
        <input
          value={replace}
          maxLength={1000}
          onChange={(e) => setReplace(e.target.value)}
          placeholder="Platform"
        />
      </label>
      <div className="form-row">
        <label>
          Dates
          <Select
            label="Dates"
            value={when}
            options={[
              { value: "shown", label: "Dates shown" },
              { value: "all", label: "All dates" },
            ]}
            onChange={(v) => setWhen(v as "shown" | "all")}
          />
        </label>
        <label>
          People
          <Select
            label="People"
            value={who}
            options={[
              { value: "shown", label: "People shown" },
              { value: "everyone", label: "Everyone" },
            ]}
            onChange={(v) => setWho(v as "shown" | "everyone")}
          />
        </label>
      </div>
      <div className="find-options">
        <label className="toggle">
          <input
            type="checkbox"
            checked={matchCase}
            onChange={(e) => setMatchCase(e.target.checked)}
          />
          Match case
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={wholeCell}
            onChange={(e) => setWholeCell(e.target.checked)}
          />
          Whole cell only
        </label>
      </div>
      <p className="find-count" aria-live="polite">
        {!find
          ? " "
          : changes.length
            ? `${changes.length} cell${changes.length === 1 ? "" : "s"} for ${people} ${people === 1 ? "person" : "people"}`
            : "No matches"}
        {locked > 0 && ` · ${locked} you can’t edit`}
      </p>
      <div className="actions">
        <button type="button" onClick={() => closeDialog()} disabled={busy}>
          Cancel
        </button>
        <button className="primary" disabled={busy || !changes.length}>
          Replace all
        </button>
      </div>
    </form>
  );
}
