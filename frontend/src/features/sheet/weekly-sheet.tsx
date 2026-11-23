"use client";

import Link from "next/link";
import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Logo } from "@/components/brand";
import { Calendar, type CalendarHandle } from "@/components/date-picker";
import { Select } from "@/components/select";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMenuDismiss } from "@/components/use-menu-dismiss";
import { drafts, load, mutate, signOut, useSaveStatus } from "@/lib/mutations";
import type { Member, WorkspaceState } from "@/lib/types";
import { openDialog } from "@/lib/dialogs";
import { useWorkspace } from "@/lib/workspace";
import { CategoryTabs } from "./category-tabs";
import { exportCsv } from "./export-csv";
import { openPasswordForm } from "./forms";
import { daysBetween, weekOf } from "./grid";
import { CellColorStyle } from "./cell-colors";
import { FindReplace } from "./find-replace";
import { SheetTable } from "./sheet-table";
import { SlackHeldButton } from "./slack-held";
import {
  dateAt,
  days,
  localToday,
  setView,
  useView,
  visibleRows,
  rowSearchText,
  type Sort,
} from "./view-state";

const shortDate = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

const Grid = memo(SheetTable);

let groupDefaultApplied = false;

export function WeeklySheet({ initial }: { initial: WorkspaceState }) {
  const state = useWorkspace(initial);
  const stored = useView();
  const admin = state.user.role === "admin";
  const prefs = state.settings;
  const weekStart = prefs?.weekStart ?? "monday";
  // Until someone picks a range, open on this week from the workspace's week
  // start, for its default number of days (the same on the server and client).
  const start = stored.rangeChosen
    ? stored.start
    : weekOf(localToday(), weekStart);
  const span = stored.rangeChosen ? stored.span : (prefs?.defaultDays ?? 7);
  const query = useDeferredValue(stored.query);
  const dates = useMemo(
    () =>
      days(start, span).filter(
        (d) =>
          prefs?.showWeekends !== false ||
          stored.revealedDay === d ||
          ![0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay()),
      ),
    [start, span, prefs?.showWeekends, stored.revealedDay],
  );
  const searching = Boolean(query);
  const searchText = useMemo(
    () => (searching ? rowSearchText(state, dates) : null),
    [searching, state, dates],
  );
  const view = { ...stored, start, span, query };
  const { section, sort, autoGroup, layoutVersion } = stored;
  const rows = useMemo(
    () =>
      visibleRows(
        state,
        { section, sort, query, autoGroup },
        dates,
        searchText,
      ),
    // Local row order is read from browser storage when layoutVersion changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, section, sort, query, autoGroup, layoutVersion, dates, searchText],
  );
  const [target, setTarget] = useState<{ id: number; day: string } | null>(
    null,
  );
  useEffect(() => {
    if (!target) return;
    const selector = target.day
      ? `td[data-member="${target.id}"][data-day="${target.day}"]`
      : `td[data-person="${target.id}"]`;
    const cell = document.querySelector<HTMLElement>(selector);
    if (!cell) return;
    const frame = requestAnimationFrame(() => {
      cell.focus({ preventScroll: true });
      cell.scrollIntoView({ block: "center", inline: "center" });
      setTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, rows, dates]);
  const pickDate = useRef<HTMLButtonElement>(null);
  const calendar = useRef<CalendarHandle>(null);
  useMenuDismiss();
  function openSearch() {
    function reveal(member: Member, day: string) {
      const patch: Parameters<typeof setView>[0] = {};
      if (section !== "All teams" && member.section !== section)
        patch.section = member.section;
      if (!rows.some((m) => m.id === member.id)) patch.query = "";
      if (day && !dates.includes(day)) {
        patch.start = day;
        patch.span = 1;
        patch.rangeChosen = true;
        patch.revealedDay = day;
        patch.query = "";
      }
      setView(patch);
      setTarget({ id: member.id, day });
    }
    openDialog(
      <FindReplace
        rows={rows}
        dates={dates}
        initialFind={stored.query}
        onReveal={reveal}
      />,
    );
  }
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (
        !(e.metaKey || e.ctrlKey) ||
        e.shiftKey ||
        e.altKey ||
        e.key.toLowerCase() !== "f"
      )
        return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      openSearch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // "Group matching tasks" starts as the workspace default, once per visit.
  useEffect(() => {
    if (groupDefaultApplied) return;
    groupDefaultApplied = true;
    if (state.settings?.groupByDefault)
      setView({ autoGroup: state.settings.groupByDefault });
  }, [state.settings?.groupByDefault]);
  // Signed in: a sign-in error left in the address (from a stale attempt in
  // another tab) no longer applies, so drop it.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has("auth_error")) return;
    params.delete("auth_error");
    history.replaceState(
      history.state,
      "",
      location.pathname + (params.size ? "?" + params : "") + location.hash,
    );
  }, []);

  return (
    <main className="sheet">
      <CellColorStyle settings={state.settings} />
      <header>
        <h1 className="brand">
          {/* A full reload back to the All tab. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="brand-link" href="/" title="Reload TaskBoard">
            <Logo />
            <span>TaskBoard</span>
          </a>
        </h1>
        <span className="spacer"></span>
        <ThemeToggle />
        <SlackHeldButton state={state} />
        {admin && (
          <Link className="button" id="admin-dashboard" href="/admin">
            Admin dashboard
          </Link>
        )}
        {!admin && state.passwordLogin && (
          <details className="more">
            <summary aria-label="Account">···</summary>
            <div className="menu">
              <button id="password" onClick={openPasswordForm}>
                Change password
              </button>
            </div>
          </details>
        )}
        {/* Always visible, top right, for every account. */}
        <button id="logout" type="button" onClick={signOut}>
          Sign out
        </button>
      </header>
      <CategoryTabs state={state} section={view.section} />
      <div className="toolbar">
        <input
          className="search"
          id="search"
          type="search"
          placeholder="Filter people or tasks…"
          aria-label="Search people or tasks"
          value={stored.query}
          onChange={(e) => setView({ query: e.target.value })}
        />
        <button
          type="button"
          className="sheet-find"
          onClick={openSearch}
          aria-keyshortcuts="Control+F Meta+F"
        >
          Search sheet
        </button>
        <span className="spacer"></span>
        <details className="more view-menu">
          <summary aria-label="View options">View</summary>
          <div className="menu">
            <label>
              Sort
              <Select
                id="sort"
                label="Sort"
                value={view.sort}
                onChange={(v) => setView({ sort: v as Sort })}
                options={[
                  { value: "manual", label: "Manual order" },
                  { value: "az", label: "Name A–Z" },
                  { value: "za", label: "Name Z–A" },
                  { value: "load", label: "Most tasks" },
                ]}
              />
            </label>
            <label className="toggle">
              <input
                id="auto-group"
                type="checkbox"
                checked={view.autoGroup}
                onChange={(e) => setView({ autoGroup: e.target.checked })}
              />{" "}
              Group matching tasks
            </label>
            <button
              id="export"
              onClick={() => exportCsv(state, rows, dates, view.start)}
            >
              Export CSV
            </button>
            <button id="refresh" onClick={() => load()}>
              Refresh
            </button>
          </div>
        </details>
        <div className="week">
          <button
            id="previous"
            aria-label="Previous days"
            onClick={() =>
              setView({
                start: dateAt(view.start, -view.span),
                span: view.span,
                rangeChosen: true,
              })
            }
          >
            ‹
          </button>
          <button
            id="pick-date"
            ref={pickDate}
            aria-label="Choose dates from calendar"
            onClick={() => calendar.current?.toggle()}
          >
            {view.span > 1
              ? `${shortDate(view.start)} – ${shortDate(dateAt(view.start, view.span - 1))}`
              : shortDate(view.start)}
          </button>
          <button
            id="next"
            aria-label="Next days"
            onClick={() =>
              setView({
                start: dateAt(view.start, view.span),
                span: view.span,
                rangeChosen: true,
              })
            }
          >
            ›
          </button>
        </div>
        <Calendar
          mode="range"
          trigger={pickDate}
          handle={calendar}
          value={view.start}
          rangeEnd={dateAt(view.start, view.span - 1)}
          weekStart={weekStart}
          thisWeekDays={prefs?.defaultDays ?? 7}
          onPick={(day) =>
            day &&
            setView({
              start: weekOf(day, weekStart),
              span: 7,
              rangeChosen: true,
            })
          }
          onPickRange={(start, end) =>
            setView({
              start,
              span: daysBetween(start, end) + 1,
              rangeChosen: true,
            })
          }
          onOpenChange={(open) =>
            pickDate.current?.setAttribute("aria-expanded", String(open))
          }
        />
      </div>
      <Grid
        state={state}
        rows={rows}
        dates={dates}
        sort={view.sort}
        query={view.query}
        grouped={view.autoGroup}
        // Grouping is display-only now: saves never move people between teams.
        autoGroup={false}
      />
      <SaveFooter autoGroup={false} />
    </main>
  );
}

function SaveFooter({ autoGroup }: { autoGroup: boolean }) {
  const { pending, unsaved } = useSaveStatus();
  const status = pending
    ? `Saving ${pending} change${pending === 1 ? "" : "s"}…`
    : unsaved
      ? `${unsaved} unsaved cell${unsaved === 1 ? "" : "s"}`
      : "All changes saved";
  return (
    <footer>
      <span id="save-status" role="status">
        {status}
      </span>
      <button
        id="retry-drafts"
        hidden={!unsaved || pending > 0}
        onClick={() => {
          const cells = [...drafts].map(([key, value]) => {
            const [id, day] = key.split(":");
            return { memberId: Number(id), day, value };
          });
          if (cells.length) mutate("cells", { cells, autoGroup });
        }}
      >
        Save unsaved cells
      </button>
      <span className="spacer"></span>
    </footer>
  );
}
