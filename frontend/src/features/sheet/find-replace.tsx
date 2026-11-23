"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  ArrowBendDownRight,
  ArrowSquareOut,
  CaretDown,
  MagnifyingGlass,
  SlidersHorizontal,
  X,
} from "@phosphor-icons/react";
import { closeDialog } from "@/lib/dialogs";
import { mutate, notice } from "@/lib/mutations";
import { useWorkspace } from "@/lib/workspace";
import type { Member } from "@/lib/types";
import { weekOf } from "./grid";
import { beforeJoin, editable, localToday } from "./view-state";

const PEOPLE_PER_BATCH = 30;
// The cells endpoint accepts 1,000 cells and a 500,000-byte JSON body.
const MAX_CELLS = 1000;
const MAX_CELL_BYTES = 499_900; // Leave room for revision and the request envelope.
type Result = { member: Member; day: string; value: string };
type PersonMatches = { id: number; hits: Result[] };
const shortDate = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
// showModal() reads the native autofocus attribute after the content mounts.
function autofocusSearch(input: HTMLInputElement | null) {
  if (input) input.autofocus = true;
}
const dateLabel = (day: string) =>
  shortDate.format(new Date(day + "T12:00:00Z"));

/** Keep the match visible even when it falls near the end of a long task. */
function excerpt(text: string, pattern: RegExp | null) {
  const match = pattern?.exec(text);
  if (!match) return text;
  const start = Math.max(0, match.index - 24);
  return (
    <>
      {start > 0 && "…"}
      {text.slice(start, match.index)}
      <mark>{match[0]}</mark>
      {text.slice(match.index + match[0].length)}
    </>
  );
}

export function FindReplace({
  rows,
  dates,
  initialFind,
  onReveal,
}: {
  rows: Member[];
  dates: string[];
  initialFind: string;
  onReveal: (member: Member, day: string) => void;
}) {
  const state = useWorkspace();
  const [find, setFind] = useState(initialFind);
  const query = useDeferredValue(find);
  const [replacing, setReplacing] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeCell, setWholeCell] = useState(false);
  const [allDates, setAllDates] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const members = useMemo(() => {
    if (everyone) return state.members;
    const shown = new Set(rows.map((m) => m.id));
    return state.members.filter((m) => shown.has(m.id));
  }, [everyone, rows, state.members]);

  // Build once per scope/data change. Searching the visible range needs only
  // those member/day keys, even if the workspace contains years of history.
  const entries = useMemo(() => {
    const out: Result[] = [];
    function add(member: Member, day: string, value: string) {
      if (value && !beforeJoin(member, day)) out.push({ member, day, value });
    }
    if (allDates) {
      const people = new Map(members.map((m) => [m.id, m]));
      for (const key in state.assignments) {
        const [id, day] = key.split(":");
        const member = people.get(Number(id));
        if (member) add(member, day, state.assignments[key]);
      }
    } else {
      for (const member of members)
        for (const day of dates)
          add(member, day, state.assignments[`${member.id}:${day}`]);
    }
    return out;
  }, [members, allDates, dates, state.assignments]);

  const pattern = useMemo(() => {
    if (!query) return null;
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      wholeCell ? `^${literal}$` : literal,
      matchCase ? "" : "i",
    );
  }, [query, wholeCell, matchCase]);

  const results = useMemo(() => {
    if (!pattern) return [];
    const matches = (v: string) => pattern.test(wholeCell ? v.trim() : v);
    const people = replacing
      ? []
      : members
          .filter((m) => matches(m.name) || matches(m.email))
          .map((member) => ({ member, day: "", value: member.email }));
    return people.concat(entries.filter((entry) => matches(entry.value)));
  }, [members, entries, wholeCell, replacing, pattern]);

  const lockBefore =
    state.settings?.lockPastWeeks && state.user.role !== "admin"
      ? weekOf(localToday(), state.settings.weekStart)
      : "";
  const changes = useMemo(() => {
    const out = new Map<Result, string>();
    if (!replacing || !pattern) return out;
    const global = new RegExp(pattern.source, pattern.flags + "g");
    for (const result of results) {
      if (!editable(state, result.member) || result.day < lockBefore) continue;
      const next = wholeCell
        ? replacement
        : result.value.replace(global, () => replacement);
      if (next !== result.value) out.set(result, next);
    }
    return out;
  }, [replacing, pattern, results, replacement, wholeCell, state, lockBefore]);

  const people = useMemo(() => {
    const grouped = new Map<number, PersonMatches>();
    for (const result of results) {
      const id = result.member.copyOf ?? result.member.id;
      const person = grouped.get(id);
      if (person) person.hits.push(result);
      else grouped.set(id, { id, hits: [result] });
    }
    return Array.from(grouped.values());
  }, [results]);
  const stale = query !== find;
  const canReplace =
    state.user.role === "admin" || Boolean(state.editableSections?.length);

  function reveal(result: Result) {
    closeDialog();
    onReveal(result.member, result.day);
  }

  async function save(selected: Result[]) {
    if (busy || stale || !selected.length) return;
    if (selected.some((r) => changes.get(r)!.length > 1000)) {
      setMessage(
        "A replacement exceeds the 1,000-character cell limit. Shorten the replacement text.",
      );
      return;
    }
    setBusy(true);
    setMessage("");
    let saved = 0;
    const encoder = new TextEncoder();
    while (saved < selected.length) {
      const cells = [];
      const originals = new Map<string, string>();
      let bytes = 0;
      for (
        let i = saved;
        i < selected.length && cells.length < MAX_CELLS;
        i++
      ) {
        const result = selected[i];
        const cell = {
          memberId: result.member.id,
          day: result.day,
          value: changes.get(result)!,
        };
        const size = encoder.encode(JSON.stringify(cell)).length + 1;
        if (bytes + size > MAX_CELL_BYTES) break;
        cells.push(cell);
        originals.set(`${cell.memberId}:${cell.day}`, result.value);
        bytes += size;
      }
      if (!(await mutate("cells", { cells, autoGroup: false }, { originals })))
        break;
      saved += cells.length;
    }
    setBusy(false);
    const count = `${saved} cell${saved === 1 ? "" : "s"}`;
    if (saved === selected.length) {
      setMessage(`Replaced in ${count}.`);
      notice(`Replaced in ${count}.`);
    } else {
      setMessage(
        `Confirmed ${saved} of ${selected.length} cells. Review the current matches before retrying.`,
      );
    }
  }

  const optionsActive = allDates || everyone || matchCase || wholeCell;
  const resultKey = JSON.stringify([
    query,
    allDates,
    everyone,
    matchCase,
    wholeCell,
    replacing,
  ]);
  return (
    <section className="find-replace" aria-label="Search sheet">
      <div className="find-heading">
        <h2>{replacing ? "Replace task text" : "Find in sheet"}</h2>
        {canReplace && (
          <button
            className="find-mode"
            type="button"
            disabled={busy}
            onClick={() => {
              setReplacing(!replacing);
              setMessage("");
            }}
          >
            {replacing ? "Back to find" : "Replace…"}
          </button>
        )}
        <button
          type="button"
          className="find-icon"
          aria-label="Close"
          title="Close"
          onClick={closeDialog}
          disabled={busy}
        >
          <X size={17} />
        </button>
      </div>
      <fieldset
        className="find-fields"
        disabled={busy}
        onChange={() => setMessage("")}
      >
        <div className="find-input">
          <MagnifyingGlass size={19} aria-hidden="true" />
          <input
            ref={autofocusSearch}
            type="search"
            value={find}
            maxLength={200}
            aria-label={replacing ? "Find task text" : "Find people or tasks"}
            placeholder={
              replacing ? "Find task text…" : "Search names, emails or tasks…"
            }
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                !replacing &&
                !stale &&
                people[0]
              ) {
                e.preventDefault();
                reveal(people[0].hits[0]);
              }
            }}
          />
          <button
            type="button"
            className="find-icon"
            data-active={optionsActive || optionsOpen}
            aria-label="Search options"
            aria-expanded={optionsOpen}
            aria-controls="find-options"
            title="Search options"
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            <SlidersHorizontal size={18} />
          </button>
        </div>
        {replacing && (
          <div className="find-input find-replacement">
            <ArrowBendDownRight size={18} aria-hidden="true" />
            <input
              aria-label="Replace with"
              value={replacement}
              maxLength={1000}
              placeholder="Replace with… (empty clears matched text)"
              onChange={(e) => setReplacement(e.target.value)}
            />
          </div>
        )}
        {optionsOpen && (
          <div id="find-options" className="find-options">
            <label>
              <input
                type="checkbox"
                checked={allDates}
                onChange={(e) => setAllDates(e.target.checked)}
              />
              All dates
            </label>
            <label>
              <input
                type="checkbox"
                checked={everyone}
                onChange={(e) => setEveryone(e.target.checked)}
              />
              Everyone
            </label>
            <label>
              <input
                type="checkbox"
                checked={matchCase}
                onChange={(e) => setMatchCase(e.target.checked)}
              />
              Match case
            </label>
            <label>
              <input
                type="checkbox"
                checked={wholeCell}
                onChange={(e) => setWholeCell(e.target.checked)}
              />
              Whole cell only
            </label>
          </div>
        )}
      </fieldset>
      {find && (
        <div className="find-summary">
          <p className="find-count" role="status">
            {stale
              ? "Searching…"
              : people.length
                ? `${people.length} ${people.length === 1 ? "person" : "people"}`
                : "No matches"}
          </p>
          {replacing && !stale && people.length > 0 && (
            <span>
              {changes.size} {changes.size === 1 ? "cell" : "cells"} would
              change
            </span>
          )}
        </div>
      )}
      {find && people.length > 0 && (
        <PeopleResults
          key={resultKey}
          people={people}
          pattern={pattern}
          changes={changes}
          replacing={replacing}
          disabled={busy || stale}
          reveal={reveal}
          save={save}
        />
      )}
      {((replacing && changes.size > 0) || message) && (
        <div className="find-footer">
          <p role="status">{message}</p>
          {replacing && changes.size > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy || stale}
              onClick={() => void save(Array.from(changes.keys()))}
            >
              {busy ? "Replacing…" : "Replace all"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function PeopleResults({
  people,
  pattern,
  changes,
  replacing,
  disabled,
  reveal,
  save,
}: {
  people: PersonMatches[];
  pattern: RegExp | null;
  changes: ReadonlyMap<Result, string>;
  replacing: boolean;
  disabled: boolean;
  reveal: (result: Result) => void;
  save: (selected: Result[]) => Promise<void>;
}) {
  const [limit, setLimit] = useState(PEOPLE_PER_BATCH);
  const [expanded, setExpanded] = useState<number | null>(null);
  const showMore = () => setLimit((n) => n + PEOPLE_PER_BATCH);
  return (
    <ul
      className="find-results"
      aria-label="Matching people"
      onScroll={(e) => {
        const list = e.currentTarget;
        if (
          limit < people.length &&
          list.scrollTop + list.clientHeight >= list.scrollHeight - 80
        )
          showMore();
      }}
    >
      {people.slice(0, limit).map(({ id, hits }, i) => {
        const hit = hits[0];
        const isOpen = id === expanded;
        const hasDetails = hits.length > 1 || replacing;
        return (
          <li key={id}>
            <button
              type="button"
              className="find-result"
              disabled={disabled}
              aria-expanded={hasDetails ? isOpen : undefined}
              onFocus={() => {
                if (i === limit - 1 && limit < people.length) showMore();
              }}
              onClick={() =>
                hasDetails ? setExpanded(isOpen ? null : id) : reveal(hit)
              }
            >
              <span className="find-person">
                <strong>{excerpt(hit.member.name, pattern)}</strong>
                {!isOpen && (
                  <span className="find-preview">
                    {hit.day
                      ? excerpt(hit.value, pattern)
                      : excerpt(
                          hit.member.email || hit.member.section,
                          pattern,
                        )}
                  </span>
                )}
              </span>
              <span className="find-meta">
                {hits.length > 1
                  ? `${hits.length} matches`
                  : hit.day
                    ? dateLabel(hit.day)
                    : hit.member.section}
              </span>
              {hasDetails ? (
                <CaretDown
                  className="find-caret"
                  size={14}
                  aria-hidden="true"
                />
              ) : (
                <ArrowSquareOut size={14} aria-hidden="true" />
              )}
            </button>
            {isOpen && hasDetails && (
              <MatchDetail
                hits={hits}
                pattern={pattern}
                changes={changes}
                replacing={replacing}
                disabled={disabled}
                reveal={reveal}
                save={save}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function MatchDetail({
  hits,
  pattern,
  changes,
  replacing,
  disabled,
  reveal,
  save,
}: {
  hits: Result[];
  pattern: RegExp | null;
  changes: ReadonlyMap<Result, string>;
  replacing: boolean;
  disabled: boolean;
  reveal: (result: Result) => void;
  save: (selected: Result[]) => Promise<void>;
}) {
  const ordered = useMemo(
    () =>
      [...hits].sort(
        (a, b) =>
          a.day.localeCompare(b.day) ||
          a.member.section.localeCompare(b.member.section),
      ),
    [hits],
  );
  const [selected, setSelected] = useState("");
  const keyOf = (r: Result) => `${r.member.id}:${r.day}`;
  const hit = ordered.find((r) => keyOf(r) === selected) ?? ordered[0];
  return (
    <div className="find-detail">
      {hits.length > 1 ? (
        <select
          aria-label="Matching location"
          value={keyOf(hit)}
          disabled={disabled}
          onChange={(e) => setSelected(e.target.value)}
        >
          {ordered.map((r) => (
            <option key={keyOf(r)} value={keyOf(r)}>
              {r.day || "Name or email"} · {r.member.section}
            </option>
          ))}
        </select>
      ) : (
        <span className="find-meta">
          {hit.day} · {hit.member.section}
        </span>
      )}
      <div className="find-detail-text">{excerpt(hit.value, pattern)}</div>
      <div className="find-detail-actions">
        <button type="button" disabled={disabled} onClick={() => reveal(hit)}>
          Open in sheet <ArrowSquareOut size={13} />
        </button>
        {replacing && (
          <button
            type="button"
            disabled={disabled || !changes.has(hit)}
            onClick={() => void save([hit])}
          >
            Replace cell
          </button>
        )}
      </div>
    </div>
  );
}
