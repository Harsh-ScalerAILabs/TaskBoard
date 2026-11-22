"use client";

// Who changed which cell (and whether Slack told the person), plus every other
// recorded edit. Loads 30 entries at a time; the next page loads as the end of
// the list scrolls into view. Filter and search run on the server.
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { mutate } from "@/lib/mutations";
import { keys } from "@/lib/query-keys";
import type {
  ActivityCell,
  ActivityField,
  ActivityPage as Page,
  WorkspaceState,
} from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import { StatCard, activityTime, activityTips } from "./stat-card";

type Kind = "cells" | "fields" | "slack";
// Kept across visits to the page, as before.
const savedFilter: { kind: Kind; q: string } = { kind: "cells", q: "" };

function describeEvent(state: WorkspaceState, e: ActivityField) {
  const d = (e.details || {}) as Record<string, unknown>,
    q = (s: unknown) => `“${String(s ?? "")}”`,
    person = (id: unknown) =>
      state.members.find((m) => m.id === id)?.name || "a removed person";
  const team = (id: unknown) => {
    const t = state.teams.find((t) => t.id === id);
    return t ? (t.section === t.name ? t.section : t.name) : "another section";
  };
  const people = (ids: unknown) =>
    Array.isArray(ids)
      ? ids.length === 1
        ? person(ids[0])
        : `${ids.length} people`
      : "people";
  const verb =
    (
      { add: "Added", rename: "Renamed", remove: "Removed" } as Record<
        string,
        string
      >
    )[String(d.op)] || "Changed";
  const post = (id: unknown) =>
      state.designations?.find((x) => x.id === id)?.name || "no post",
    type = (key: unknown) =>
      state.employmentTypes?.find((x) => x.key === key)?.name || "no type";
  // Actions are recorded by path; both /api/... and /api/v1/... read the same.
  const action = String(e.action).replace(/^\/api\/v1\//, "/api/");
  const role = (r: unknown) => (r === "admin" ? "Admin" : "Non-admin");
  switch (action) {
    case "/api/member":
      return d.id ? (
        <>
          Edited details of <strong>{String(d.name || "")}</strong>
          {d.joinedOn ? ` · joined on ${d.joinedOn}` : ""}
        </>
      ) : (
        <>
          Added <strong>{String(d.name || "")}</strong> to {team(d.teamId)}
        </>
      );
    case "/api/member-profile":
      return `Set ${person(d.id)} to ${"designationId" in d ? `post ${post(d.designationId)}` : ""}${"designationId" in d && "employmentType" in d ? " · " : ""}${"employmentType" in d ? `type ${type(d.employmentType)}` : ""}`;
    case "/api/member-access":
      return `Gave ${person(d.id)} ${role(d.role)} access`;
    case "/api/user-access":
      return `Changed an account to ${role(d.role)}`;
    case "/api/users":
      return `Added ${String(d.email || "an account")} as ${role(d.role)}`;
    case "/api/member-format":
      return `${d.bold ? "Bolded" : "Unbolded"} ${person(d.id)}`;
    case "/api/members/move":
      return `Moved ${people(d.ids)} to ${team(d.teamId)}`;
    case "/api/members/copy":
      return `Copied ${people(d.ids)} to ${team(d.teamId)}`;
    case "/api/reorder":
      return "Reordered people";
    case "/api/category-order":
      return "Reordered sections";
    case "/api/categories":
      return `Added section ${q(d.name)}`;
    case "/api/categories/rename":
      return `Renamed section ${q(d.name)} to ${q(d.newName)}`;
    case "/api/categories/delete":
      return `Deleted section ${q(d.name)}${d.moveTo ? ` and moved its people to ${q(d.moveTo)}` : ""}`;
    case "/api/categories/pin":
      return `${d.pinned ? "Pinned" : "Unpinned"} section ${q(d.name)}`;
    case "/api/categories/editors":
      return `Updated who can edit ${q(d.name)}`;
    case "/api/designations":
      return `${verb} post${d.name ? " " + q(d.name) : ""}`;
    case "/api/employment-types":
      return `${verb} type${d.name ? " " + q(d.name) : ""}`;
    default:
      return action.replace(/^\/api\//, "").replace(/[-/]/g, " ");
  }
}

function SlackChip({
  c,
  configured,
}: {
  c: ActivityCell;
  configured: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const to = c.email || "no email";
  if (c.status === "sent")
    return (
      <span className="act-chip act-ok" title="Slack message delivered">
        Slack sent · {to}
      </span>
    );
  if (c.status === "held")
    return (
      <span
        className="act-chip"
        title="Waiting for an admin to send or ignore it"
      >
        Slack waiting · {to}
      </span>
    );
  if (c.status === "ignored")
    return (
      <span
        className="act-chip"
        title="An admin chose not to send this message"
      >
        Slack ignored · {to}
      </span>
    );
  if (c.status === "blocked" || c.status === "failed")
    return (
      <>
        <span className="act-chip act-bad" title={c.error || c.status}>
          Not delivered ·{" "}
          {c.error === "missing_email"
            ? "no email"
            : (c.error || c.status).replace(/_/g, " ")}
        </span>
        <button
          className="act-retry"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await mutate("notifications/retry", { id: c.notificationId });
            setBusy(false);
          }}
        >
          Retry
        </button>
      </>
    );
  return (
    <span className="act-chip">
      {configured ? "Slack sending" : "Slack queued"} · {to}
    </span>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  cells: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M3.5 9.5h17M9.5 9.5v10" />
    </>
  ),
  fields: (
    <>
      <path d="M4 20h4l10.5-10.5a2.8 2.8 0 0 0-4-4L4 16v4z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  slack: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17A2.5 2.5 0 0 1 4 14.5z" />
      <path d="M8.5 9h7M8.5 12.5h4.5" />
    </>
  ),
};

export function ActivityPage() {
  const state = useWorkspace();
  const [filter, setFilterState] = useState({ ...savedFilter });
  const [typed, setTyped] = useState(savedFilter.q);
  const setFilter = (patch: Partial<typeof savedFilter>) => {
    Object.assign(savedFilter, patch);
    setFilterState({ ...savedFilter });
  };
  // Search waits for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed !== savedFilter.q) {
        savedFilter.q = typed;
        setFilterState({ ...savedFilter });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const query = useInfiniteQuery({
    queryKey: [
      ...keys.all(),
      "activity",
      filter.kind,
      filter.q.trim(),
      state.revision,
    ],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({
        kind: filter.kind,
        q: filter.q.trim(),
        limit: "30",
      });
      if (pageParam) params.set("before", pageParam);
      return api<Page>(`/activity?${params}`);
    },
    initialPageParam: "",
    getNextPageParam: (last) => last.next || undefined,
  });
  const first = query.data?.pages[0];
  const configured = Boolean(first?.configured);
  const count = (statuses: string[]) =>
    (first?.counts || [])
      .filter((c) => statuses.includes(c.status))
      .reduce((n, c) => n + Number(c.count), 0);
  const waiting = count(["pending", "sending"]);

  const more = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((e) => e.isIntersecting) &&
          hasNextPage &&
          !isFetchingNextPage
        )
          fetchNextPage();
      },
      { rootMargin: "0px 0px 400px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  // A day heading before the first entry of each day.
  const days = items.map((r) =>
    activityTime(r.created).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }),
  );
  const tips = activityTips({
    configured,
    slackError: first?.slackError,
    delivered: count(["sent"]),
    waiting,
    undelivered: count(["blocked", "failed"]),
    failures: first?.failures,
    missingEmails: first?.missingEmails,
    oldestWaiting: first?.oldestWaiting,
  });
  const slack = !configured
    ? ["grey", "Off", "Slack not connected"]
    : first?.slackError
      ? ["red", "Error", `Slack error · ${first.slackError.replace(/_/g, " ")}`]
      : ["green", "On", "Slack connected"];

  return (
    <main className="sheet admin-page">
      <header className="page-head">
        <h1>Activity</h1>
      </header>
      <p className="admin-note">
        Who changed what, and who was told on Slack. Times are in your local
        time zone.
      </p>
      <div id="activity-summary" className="stat-row">
        {first &&
          [
            slack,
            ["green", count(["sent"]), "Messages delivered"],
            ["blue", waiting, "Waiting to send"],
            ["red", count(["blocked", "failed"]), "Not delivered"],
          ].map(([tone, value, label], i) => (
            <StatCard
              key={String(label)}
              card={
                <div className={`stat glass glass-${tone}`}>
                  <strong>{String(value)}</strong>
                  <span>{label}</span>
                </div>
              }
              tip={tips[i]}
            />
          ))}
      </div>
      <div className="toolbar act-toolbar">
        <div className="act-filter" role="tablist" aria-label="Filter activity">
          {(
            [
              ["cells", "Cells"],
              ["fields", "Fields"],
              ["slack", "Slack"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              data-kind={k}
              aria-selected={filter.kind === k}
              onClick={() => filter.kind !== k && setFilter({ kind: k })}
            >
              {l}
            </button>
          ))}
        </div>
        <input
          className="search"
          id="activity-q"
          type="search"
          placeholder="Search name, task or email"
          aria-label="Search activity"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
      <div id="activity-list" aria-live="polite">
        {items.map((r, i) => {
          const at = activityTime(r.created),
            heading = days[i] !== days[i - 1] ? days[i] : null;
          const time = at.toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          });
          const initial = (r.actorName || "?").trim()[0] || "?";
          return (
            <div key={`${r.kind}:${r.sortid}`}>
              {heading && <h3 className="act-day">{heading}</h3>}
              <div className="act-item">
                <span className="act-dot" aria-hidden="true">
                  {initial}
                </span>
                <div className="act-body">
                  {r.kind === "cell" ? (
                    <CellChange r={r} time={time} configured={configured} />
                  ) : (
                    <>
                      <p>
                        <strong>{r.actorName || "System"}</strong> ·{" "}
                        {describeEvent(state, r)}
                      </p>
                      <div className="act-meta">
                        <time>{time}</time>
                        <span className="act-chip act-plain">Field change</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {query.isSuccess && !items.length && (
          <EmptyState
            kind={filter.kind}
            q={filter.q.trim()}
            configured={configured}
            waiting={waiting}
            onClear={() => {
              setTyped("");
              setFilter({ q: "" });
            }}
            onCells={() => setFilter({ kind: "cells" })}
          />
        )}
      </div>
      <div id="activity-more" className="act-more" role="status" ref={more}>
        {query.isError ? (
          <>
            {query.error.message}{" "}
            <button type="button" onClick={() => query.refetch()}>
              Try again
            </button>
          </>
        ) : query.isFetching ? (
          "Loading…"
        ) : !hasNextPage && items.length ? (
          "That’s everything."
        ) : (
          ""
        )}
      </div>
    </main>
  );
}

function CellChange({
  r,
  time,
  configured,
}: {
  r: ActivityCell;
  time: string;
  configured: boolean;
}) {
  const day = new Date(r.day + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return (
    <>
      <p>
        <strong>{r.actorName}</strong> changed{" "}
        <strong>{r.memberName || "a removed person"}</strong>’s task for {day}
      </p>
      {r.oldValue !== r.newValue && (
        <div className="act-change">
          <s>{r.oldValue || <em>empty</em>}</s>
          <span aria-hidden="true">→</span>
          <b>{r.newValue || <em>cleared</em>}</b>
        </div>
      )}
      {r.oldPriority !== r.newPriority && (
        <span className="act-prio">
          {r.newPriority ? "★ Marked priority" : "☆ Priority removed"}
        </span>
      )}
      <div className="act-meta">
        <time>{time}</time>
        <SlackChip c={r} configured={configured} />
      </div>
    </>
  );
}

function EmptyState({
  kind,
  q,
  configured,
  waiting,
  onClear,
  onCells,
}: {
  kind: Kind;
  q: string;
  configured: boolean;
  waiting: number;
  onClear: () => void;
  onCells: () => void;
}) {
  const label = {
    cells: "cell changes",
    fields: "field changes",
    slack: "delivered Slack messages",
  }[kind];
  let icon: string = kind,
    title: string,
    text: string,
    actions: React.ReactNode = null;
  const seeCells = (
    <button type="button" data-empty="cells" onClick={onCells}>
      See task changes
    </button>
  );
  if (q) {
    icon = "search";
    title = `Nothing matches “${q}”`;
    text = `No ${label} mention that. Try a person’s name, part of a task, or an email address.`;
    actions = (
      <button type="button" data-empty="clear" onClick={onClear}>
        Clear search
      </button>
    );
  } else if (kind === "cells") {
    title = "No task changes yet";
    text =
      "When someone edits a cell in the weekly grid, it appears here with the old and new value and who made the change.";
    actions = (
      <Link className="button" href="/">
        Open weekly tasks
      </Link>
    );
  } else if (kind === "fields") {
    title = "No other edits yet";
    text =
      "Changes to people, sections, posts, types and access will be listed here as they happen.";
  } else if (!configured) {
    title = "Slack isn’t connected yet";
    text = `Nobody has been messaged so far. Once a Slack bot token is added on the server, each task change is sent to the person as a private message${waiting ? ` — the ${waiting} change${waiting === 1 ? "" : "s"} waiting now will go out first` : ""}.`;
    actions = seeCells;
  } else {
    title = "No messages delivered yet";
    text =
      "When a task changes, the person gets a private Slack message. Each delivered message shows up here.";
    actions = seeCells;
  }
  return (
    <div className="act-empty">
      <div className="act-empty-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="26"
          height="26"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ICONS[icon]}
        </svg>
      </div>
      <h2>{title}</h2>
      <p>{text}</p>
      {actions && <div className="act-empty-actions">{actions}</div>}
    </div>
  );
}
