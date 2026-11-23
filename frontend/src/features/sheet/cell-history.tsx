"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { mutate } from "@/lib/mutations";

type Edit = {
  id: number;
  created: string;
  actor: string;
  before: string | null;
  after: string;
  priority: boolean;
  priorityChanged: boolean;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** The audit log stores UTC "YYYY-MM-DD HH:MM:SS"; show it in local time. */
function when(created: string) {
  const d = new Date(created.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime())
    ? created
    : d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

const dayLabel = (day: string) =>
  new Date(day + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

/** A cell's edits, newest first, opened by right-clicking the cell. The arrows
 *  step back to older edits and forward to newer ones; Restore puts an older
 *  value back through the normal save path. */
export function CellHistory({
  anchor,
  memberId,
  memberName,
  day,
  current,
  canRestore,
  onClose,
}: {
  anchor: HTMLElement;
  memberId: number;
  memberName: string;
  day: string;
  current: string;
  canRestore: boolean;
  onClose: (restoreFocus: boolean) => void;
}) {
  const [edits, setEdits] = useState<Edit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // 0 is the newest edit; going back moves to older ones.
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api<{ edits: Edit[] }>(
      `/cells/history?memberId=${memberId}&day=${encodeURIComponent(day)}`,
    )
      .then((r) => live && setEdits(r.edits))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [memberId, day, attempt]);

  const position = () => {
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 16);
    const roomBelow = window.innerHeight - rect.bottom - 12;
    const above = roomBelow < 260 && rect.top > roomBelow;
    return {
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
      maxHeight: Math.max(0, Math.min(440, above ? rect.top - 12 : roomBelow)),
      ...(above
        ? { bottom: window.innerHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    };
  };
  const [placement, setPlacement] = useState(position);
  useEffect(() => card.current?.focus(), []);
  useEffect(() => {
    const reposition = () => setPlacement(position());
    const dismiss = (event: PointerEvent) => {
      if (!card.current?.contains(event.target as Node)) onClose(false);
    };
    // The card cannot follow its cell off-screen, so scrolling the grid closes it.
    const dismissOnScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && card.current?.contains(target)) return;
      onClose(false);
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", dismissOnScroll, true);
    document.addEventListener("pointerdown", dismiss, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", dismissOnScroll, true);
      document.removeEventListener("pointerdown", dismiss, true);
    };
  });

  const list = edits ?? [];
  const at = Math.min(index, Math.max(0, list.length - 1));
  const edit = list[at];
  const older = at < list.length - 1,
    newer = at > 0;
  // Restoring the value the cell already holds would change nothing.
  const restorable = canRestore && !!edit && edit.after !== current;

  async function restore() {
    if (!edit) return;
    setBusy(true);
    const ok = await mutate("cells", {
      cells: [{ memberId, day, value: edit.after }],
      autoGroup: false,
    });
    setBusy(false);
    if (ok) onClose(true);
  }

  return createPortal(
    <div
      ref={card}
      role="dialog"
      aria-label={`Edit history for ${memberName}, ${dayLabel(day)}`}
      tabIndex={-1}
      className="sheet-history"
      style={placement}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose(true);
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.preventDefault();
        if (e.key === "ArrowLeft" && older) setIndex(at + 1);
        if (e.key === "ArrowRight" && newer) setIndex(at - 1);
      }}
    >
      <div className="sheet-history-head">
        <span className="sheet-history-title">
          Edit history
          <span className="sheet-history-field">
            {memberName} · {dayLabel(day)}
          </span>
        </span>
        <span className="sheet-history-steps">
          {list.length > 0 && (
            <span className="sheet-history-count" aria-live="polite">
              {at + 1} of {list.length}
            </span>
          )}
          <button
            type="button"
            aria-label="Older edit"
            title="Older edit"
            disabled={!older}
            onClick={() => setIndex(at + 1)}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Newer edit"
            title="Newer edit"
            disabled={!newer}
            onClick={() => setIndex(at - 1)}
          >
            ›
          </button>
          <button
            type="button"
            aria-label="Close edit history"
            title="Close"
            onClick={() => onClose(true)}
          >
            ×
          </button>
        </span>
      </div>
      {failed ? (
        <div className="sheet-history-body">
          <p className="sheet-history-note">
            The edit history could not be loaded.
          </p>
          <button
            type="button"
            className="sheet-history-retry"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : edits === null ? (
        <div className="sheet-history-body" aria-busy="true">
          <div className="sheet-history-person">
            <span className="sheet-history-skeleton sheet-history-avatar" />
            <span className="sheet-history-skeleton sheet-history-line" />
          </div>
          <span className="sheet-history-skeleton sheet-history-block" />
        </div>
      ) : !edit ? (
        <div className="sheet-history-body">
          <p className="sheet-history-note">
            No edits recorded for this cell yet.
          </p>
        </div>
      ) : (
        <div className="sheet-history-body" key={edit.id}>
          <div className="sheet-history-person">
            <span className="sheet-history-avatar" aria-hidden="true">
              {initials(edit.actor)}
            </span>
            <span className="sheet-history-who">
              <span className="sheet-history-name">{edit.actor}</span>
              <time className="sheet-history-time" dateTime={edit.created}>
                {when(edit.created)}
              </time>
            </span>
          </div>
          <dl className="sheet-history-values">
            {edit.before !== null && edit.before !== edit.after && (
              <div>
                <dt>Removed</dt>
                <dd>
                  <del>{edit.before || "Blank"}</del>
                </dd>
              </div>
            )}
            <div>
              <dt>{edit.before === edit.after ? "Value" : "Added"}</dt>
              <dd>
                <ins>{edit.after || "Blank"}</ins>
              </dd>
            </div>
          </dl>
          {edit.priorityChanged && (
            <p className="sheet-history-note">
              {edit.priority ? "Marked as priority" : "Priority removed"}
            </p>
          )}
          {restorable && (
            <button
              type="button"
              className="sheet-history-restore"
              disabled={busy}
              onClick={restore}
            >
              Restore this value
            </button>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
