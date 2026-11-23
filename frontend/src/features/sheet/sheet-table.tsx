"use client";

import {
  useState,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { drafts, mutate, notice, redo, setDraft, undo } from "@/lib/mutations";
import type { Member, WorkspaceState } from "@/lib/types";
import { openMemberForm } from "./forms";
import {
  edgeSpeed,
  fillCells,
  parseClipboard,
  pasteCells,
  type GridCell,
  cellClipboardText,
  weekOf,
} from "./grid";
import { CellHistory } from "./cell-history";
import {
  suggestFor,
  taskPool,
  TaskSuggestions,
  type Suggest,
} from "./task-suggest";
import { attachResize } from "./resize";
import {
  beforeJoin,
  editable,
  saveViewLayout,
  viewLayout,
  type Sort,
  leaveMatcher,
  cellTaskCount,
  localToday,
} from "./view-state";

const joinLabel = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

type Fill = {
  memberId: number;
  day: string;
  value: string;
  priority: boolean;
  end?: { memberId: number; day: string };
};

export function SheetTable({
  state,
  rows,
  dates,
  sort,
  query,
  grouped,
  autoGroup,
}: {
  state: WorkspaceState;
  rows: Member[];
  dates: string[];
  sort: Sort;
  query: string;
  grouped: boolean;
  autoGroup: boolean;
}) {
  const admin = state.user.role === "admin";
  // Workspace settings that shape the table.
  const prefs = state.settings;
  const today = localToday();
  const rowPx = ROW_HEIGHTS[prefs?.rowHeight ?? "comfortable"];
  // Past weeks are read-only for non-admins when an admin locks them.
  const lockBefore =
    prefs?.lockPastWeeks && !admin ? weekOf(today, prefs.weekStart) : null;
  const isToday = (d: string) => Boolean(prefs?.highlightToday) && d === today;
  const wrap = useRef<HTMLDivElement>(null);
  const heightHandle = useRef<HTMLDivElement>(null);
  // The latest render's values, read by document-level listeners.
  const live = useRef({ state, rows, dates, autoGroup });
  useLayoutEffect(() => {
    live.current = { state, rows, dates, autoGroup };
  });
  const drag = useRef({
    fill: null as Fill | null,
    dragging: null as number | null,
    point: null as { x: number; y: number } | null,
    frame: 0,
  });

  const controls = useRef({
    previewFill: (() => {}) as (cell: HTMLElement | null) => void,
    trackDrag: (() => {}) as (e: { clientX: number; clientY: number }) => void,
    stopAutoScroll: () => {},
  });

  // Resize handles are rebound after every render, as the table may have
  // gained or lost rows.
  useLayoutEffect(() => {
    if (!wrap.current) return;
    return attachResize(wrap.current, state.user.id, heightHandle.current);
  });

  const canEdit = (m: Member) => editable(state, m);
  const canEditLive = (m: Member) => editable(live.current.state, m);
  // Fill and paste skip days before a person joined.
  const joinable = (cells: GridCell[]) =>
    cells.filter(
      (c) =>
        !beforeJoin(
          live.current.state.members.find((m) => m.id === c.memberId) ||
            ({} as Member),
          c.day,
        ),
    );

  useEffect(() => {
    const d = drag.current;
    const table = () => wrap.current;
    const clearFillPreview = () =>
      table()
        ?.querySelectorAll(".fill-preview,.fill-invalid")
        .forEach((c) => c.classList.remove("fill-preview", "fill-invalid"));
    function stopAutoScroll() {
      cancelAnimationFrame(d.frame);
      d.frame = 0;
      d.point = null;
    }
    function pointedCell(wrapper: HTMLElement) {
      const rect = wrapper.getBoundingClientRect(),
        head = wrapper.querySelector("thead")!.getBoundingClientRect(),
        name = wrapper.querySelector("th")!.getBoundingClientRect();
      const x = Math.max(name.right + 2, Math.min(rect.right - 3, d.point!.x)),
        y = Math.max(head.bottom + 2, Math.min(rect.bottom - 3, d.point!.y));
      return document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>(".cell") as HTMLElement | null;
    }
    function previewFill(cell: HTMLElement | null) {
      const fill = d.fill;
      if (!fill || !cell) return;
      const end = {
        memberId: Number(cell.dataset.member),
        day: cell.dataset.day!,
      };
      if (fill.end?.memberId === end.memberId && fill.end?.day === end.day)
        return;
      fill.end = end;
      clearFillPreview();
      const { rows, dates } = live.current;
      try {
        for (const c of joinable(
          fillCells(rows, dates, fill, end, canEditLive),
        ))
          table()
            ?.querySelector(
              `.cell[data-member="${c.memberId}"][data-day="${c.day}"]`,
            )
            ?.classList.add("fill-preview");
      } catch {
        cell.classList.add("fill-invalid");
      }
    }
    function autoScroll() {
      d.frame = 0;
      if ((!d.fill && !d.dragging) || !d.point) return;
      const wrapper = table();
      if (!wrapper) return;
      const rect = wrapper.getBoundingClientRect();
      wrapper.scrollTop += edgeSpeed(d.point.y, rect.top + 38, rect.bottom);
      wrapper.scrollLeft += edgeSpeed(d.point.x, rect.left, rect.right);
      if (d.fill) previewFill(pointedCell(wrapper));
      d.frame = requestAnimationFrame(autoScroll);
    }
    function trackDrag(e: { clientX: number; clientY: number }) {
      d.point = { x: e.clientX, y: e.clientY };
      if (!d.frame) d.frame = requestAnimationFrame(autoScroll);
    }
    function finishFill() {
      const start = d.fill;
      if (!start) return;
      d.fill = null;
      stopAutoScroll();
      clearFillPreview();
      const { rows, dates, autoGroup } = live.current;
      try {
        const cells = joinable(
          fillCells(rows, dates, start, start.end || start, canEditLive),
        ).map((c) => ({ ...c, priority: start.priority }));
        if (cells.length) mutate("cells", { cells, autoGroup });
      } catch (error) {
        notice((error as Error).message);
      }
    }
    const cancel = () => {
      d.fill = null;
      stopAutoScroll();
      clearFillPreview();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!d.fill) return;
      trackDrag(e);
      const wrapper = table();
      if (wrapper) previewFill(pointedCell(wrapper));
    };
    const onPointerUp = () => {
      if (d.fill) finishFill();
      stopAutoScroll();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && d.fill) cancel();
    };
    const onDragOver = (e: globalThis.DragEvent) => {
      if (d.dragging) trackDrag(e);
    };
    const onBlur = () => {
      d.dragging = null;
      cancel();
    };
    controls.current = { previewFill, trackDrag, stopAutoScroll };
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", cancel);
    document.addEventListener("keydown", onKey);
    document.addEventListener("dragover", onDragOver);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("dragover", onDragOver);
      window.removeEventListener("blur", onBlur);
      stopAutoScroll();
    };
    // Listeners read the latest values through refs.
  }, []);

  // ---- Row reorder (drag a name), column reorder (drag a day header). ----
  function rowDrop(e: DragEvent<HTMLTableRowElement>, target: number) {
    e.preventDefault();
    const dragging = drag.current.dragging;
    if (!dragging) return;
    if (target !== dragging) {
      if (admin) {
        const ids = state.members
          .map((m) => m.id)
          .filter((id) => id !== dragging);
        ids.splice(ids.indexOf(target), 0, dragging);
        mutate("reorder", { ids });
      } else {
        const layout = viewLayout(state.user.id),
          ids = rows.map((m) => m.id).filter((id) => id !== dragging);
        ids.splice(ids.indexOf(target), 0, dragging);
        layout.rows = [
          ...ids,
          ...layout.rows.filter((id) => !ids.includes(id)),
        ];
        saveViewLayout(state.user.id, layout);
      }
    }
    drag.current.dragging = null;
    controls.current.stopAutoScroll();
  }

  // The edit-history card, opened by right-clicking a cell.
  const [history, setHistory] = useState<{
    anchor: HTMLElement;
    member: Member;
    day: string;
  } | null>(null);

  // Tasks already used on the days shown, offered while typing in a cell.
  const suggestions = useMemo(
    () => taskPool(state.assignments, dates),
    [state.assignments, dates],
  );

  const cellProps = {
    state,
    autoGroup,
    suggestions,
    onHistory: (anchor: HTMLElement, member: Member, day: string) =>
      setHistory({ anchor, member, day }),
    onPaste(e: ClipboardEvent<HTMLTextAreaElement>, m: Member, day: string) {
      const input = e.currentTarget,
        text = e.clipboardData.getData("text");
      if (!canEdit(m)) return;
      if (!input.readOnly && !/[\t\n\r]/.test(text)) return;
      e.preventDefault();
      try {
        const cells = joinable(
          pasteCells(rows, dates, m.id, day, parseClipboard(text), canEdit),
        );
        if (cells.length) mutate("cells", { cells, autoGroup });
      } catch (error) {
        notice((error as Error).message);
      }
    },
    onFillStart(cell: HTMLElement, m: Member, day: string) {
      drag.current.fill = {
        memberId: m.id,
        day,
        value: cell.querySelector("textarea")!.value,
        priority: Boolean(state.priorities?.[`${m.id}:${day}`]),
      };
      controls.current.previewFill(cell);
    },
    isFilling: () => Boolean(drag.current.fill),
    onEnter: (cell: HTMLElement) => controls.current.previewFill(cell),
    trackDrag: (e: { clientX: number; clientY: number }) =>
      controls.current.trackDrag(e),
  };

  return (
    <>
      <div className="table-wrap" ref={wrap} data-row-height={rowPx}>
        <table aria-label="Weekly task assignments">
          <colgroup>
            <col className="name-column" />
            {dates.map((d) => (
              <col key={d} className="day-column" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th>
                Name
                <span
                  className="column-resize"
                  data-column-resize="0"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize name column"
                  aria-valuemin={150}
                  aria-valuemax={800}
                  tabIndex={0}
                ></span>
              </th>
              {dates.map((d, i) => (
                <th
                  key={d}
                  data-day-column={i}
                  className={isToday(d) ? "is-today" : undefined}
                >
                  {new Date(d + "T12:00:00").toLocaleDateString("en-US", {
                    weekday: "short",
                  })}{" "}
                  <small>{new Date(d + "T12:00:00").getDate()}</small>
                  <span
                    className="column-resize"
                    data-column-resize={i + 1}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Resize ${d} column`}
                    aria-valuemin={100}
                    aria-valuemax={800}
                    tabIndex={0}
                  ></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr
                key={m.id}
                data-member={m.id}
                onDragOver={(e) => {
                  if (drag.current.dragging) e.preventDefault();
                }}
                onDrop={(e) => rowDrop(e, m.id)}
              >
                <PersonCell
                  member={m}
                  canEdit={canEdit(m)}
                  canBold={
                    canEdit(m) && (admin || prefs?.editorsCanBold !== false)
                  }
                  taskCount={
                    prefs?.showTaskCount
                      ? cellTaskCount(
                          state.assignments[`${m.id}:${today}`] || "",
                        )
                      : null
                  }
                  draggable={sort === "manual" && !query && !grouped}
                  onDragStart={(e) => {
                    if (
                      (e.target as HTMLElement).closest("[data-row-resize]") ||
                      document.body.classList.contains("resizing-row")
                    ) {
                      e.preventDefault();
                      return;
                    }
                    controls.current.trackDrag(e);
                    drag.current.dragging = m.id;
                    e.dataTransfer.setData("text/plain", String(m.id));
                  }}
                  onDragEnd={() => {
                    drag.current.dragging = null;
                    controls.current.stopAutoScroll();
                  }}
                />
                {dates.map((d) => (
                  <Cell
                    key={d}
                    member={m}
                    day={d}
                    canEdit={canEdit(m) && !(lockBefore && d < lockBefore)}
                    today={isToday(d)}
                    value={state.assignments[`${m.id}:${d}`] ?? ""}
                    priority={Boolean(state.priorities?.[`${m.id}:${d}`])}
                    {...cellProps}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty">No people found.</div>}
        {history && (
          <CellHistory
            key={`${history.member.id}:${history.day}`}
            anchor={history.anchor}
            memberId={history.member.id}
            memberName={history.member.name}
            day={history.day}
            current={
              state.assignments[`${history.member.id}:${history.day}`] ?? ""
            }
            canRestore={
              canEdit(history.member) &&
              !beforeJoin(history.member, history.day) &&
              !(lockBefore && history.day < lockBefore)
            }
            onClose={(restoreFocus) => {
              const anchor = history.anchor;
              setHistory(null);
              if (restoreFocus)
                anchor.querySelector<HTMLTextAreaElement>("textarea")?.focus();
            }}
          />
        )}
      </div>
      <div
        ref={heightHandle}
        className="table-height-resize"
        tabIndex={0}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize table height"
        title="Drag to resize table height · Double-click to reset"
        aria-valuemin={120}
        aria-valuemax={2000}
      ></div>
    </>
  );
}

function PersonCell({
  member: m,
  canEdit,
  canBold,
  taskCount,
  draggable,
  onDragStart,
  onDragEnd,
}: {
  member: Member;
  canEdit: boolean;
  canBold: boolean;
  taskCount: number | null;
  draggable: boolean;
  onDragStart: (e: DragEvent<HTMLTableCellElement>) => void;
  onDragEnd: () => void;
}) {
  const saving = useRef(false);
  async function keydown(e: KeyboardEvent<HTMLTableCellElement>) {
    if (e.target !== e.currentTarget) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      if (!canBold || e.repeat || saving.current) return;
      saving.current = true;
      await mutate("member-format", { id: m.id, bold: !m.nameBold });
      saving.current = false;
    } else if (e.key === "Enter" && canEdit) {
      e.preventDefault();
      openMemberForm(m);
    }
  }
  function doubleClick(e: MouseEvent<HTMLTableCellElement>) {
    if ((e.target as HTMLElement).closest("button,[data-row-resize]")) return;
    const el = e.currentTarget;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el.querySelector(".person-name")!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return (
    <td
      className="person"
      tabIndex={0}
      aria-keyshortcuts="Meta+B Control+B"
      draggable={draggable}
      data-person={m.id}
      title={
        canEdit
          ? "Double-click name, then ⌘B or Ctrl+B for bold. Enter to edit details."
          : "Team member"
      }
      onDoubleClick={doubleClick}
      onKeyDown={keydown}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <span className={`person-name ${m.nameBold ? "name-bold" : ""}`}>
        {m.name}
      </span>
      {taskCount !== null && (
        <span
          className="task-count"
          title={`${taskCount} task${taskCount === 1 ? "" : "s"} today`}
        >
          {taskCount}
        </span>
      )}
      {canEdit && (
        <button
          className="person-edit"
          aria-label={`Edit ${m.name} details`}
          title="Edit person"
          onClick={(e) => {
            e.stopPropagation();
            openMemberForm(m);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          ✎
        </button>
      )}
      <span
        className="row-resize"
        data-row-resize={m.id}
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Resize ${m.name} row`}
        aria-valuemin={32}
        aria-valuemax={400}
        tabIndex={0}
      ></span>
    </td>
  );
}

type CellProps = {
  member: Member;
  day: string;
  canEdit: boolean;
  today: boolean;
  value: string;
  priority: boolean;
  state: WorkspaceState;
  autoGroup: boolean;
  onPaste: (
    e: ClipboardEvent<HTMLTextAreaElement>,
    m: Member,
    day: string,
  ) => void;
  onFillStart: (cell: HTMLElement, m: Member, day: string) => void;
  isFilling: () => boolean;
  onEnter: (cell: HTMLElement) => void;
  trackDrag: (e: { clientX: number; clientY: number }) => void;
  onHistory: (anchor: HTMLElement, member: Member, day: string) => void;
  suggestions: string[];
};

// Browsers without CSS `field-sizing: content` get the same grow-to-fit from
// the content height.
const sizesItself =
  typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");
function fitHeight(el: HTMLTextAreaElement) {
  if (sizesItself) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

// Empty cells, cells mentioning leave (any capitalisation) and cells with a task each
// get a class the workspace's cell colours (Settings) can tint.
const ROW_HEIGHTS = { compact: 32, comfortable: 40, spacious: 52 } as const;

function cellTone(value: string) {
  if (!value.trim()) return " cell-empty";
  return leaveMatcher().test(value) ? " cell-leave" : " cell-assigned";
}

function Cell({
  state,
  member: m,
  day,
  canEdit,
  today,
  value,
  priority,
  autoGroup,
  onPaste,
  onFillStart,
  isFilling,
  onEnter,
  trackDrag,
  onHistory,
  suggestions,
}: CellProps) {
  // Right-click shows the cell's edit history (like Loop's sheet).
  const openHistory = (e: MouseEvent<HTMLTableCellElement>) => {
    e.preventDefault();
    onHistory(e.currentTarget, m, day);
  };
  const input = useRef<HTMLTextAreaElement>(null);
  const key = `${m.id}:${day}`;
  const locked = beforeJoin(m, day);
  const shown = locked ? "" : (drafts.get(key) ?? value);
  const [suggest, setSuggest] = useState<
    (Suggest & { anchor: HTMLElement }) | null
  >(null);
  const refreshSuggest = (el: HTMLTextAreaElement) => {
    const found =
      el.readOnly || el.selectionStart !== el.selectionEnd
        ? null
        : suggestFor(el.value, el.selectionStart, suggestions);
    setSuggest(found && { ...found, anchor: el.parentElement! });
  };
  // Puts the picked task in place of what was typed for it.
  const pick = (task: string) => {
    const el = input.current;
    if (!el || !suggest) return;
    const caret = el.selectionStart;
    el.value = el.value.slice(0, suggest.start) + task + el.value.slice(caret);
    const at = suggest.start + task.length;
    el.setSelectionRange(at, at);
    fitHeight(el);
    setDraft(key, el.value === value ? null : el.value);
    setSuggest(null);
  };
  // The input is uncontrolled so typing and focus survive reloads; while it
  // is not being edited it shows the saved value (or an unsaved draft).
  useLayoutEffect(() => {
    const el = input.current;
    // A cell being edited keeps what was typed; untouched, it follows saves
    // (undo, redo, other people's changes).
    if (el && (el.readOnly || !drafts.has(key)) && el.value !== shown)
      el.value = shown;
    if (el) fitHeight(el);
  });
  // Saves on the native change event (commit on blur or Enter), as before.
  const save = useRef(() => {});
  useLayoutEffect(() => {
    save.current = () => {
      const el = input.current;
      if (el && canEdit && el.value !== value)
        mutate("cells", {
          cells: [{ memberId: m.id, day, value: el.value }],
          autoGroup,
        });
    };
  });
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.readOnly = true;
    const changed = () => save.current();
    el.addEventListener("change", changed);
    return () => el.removeEventListener("change", changed);
  }, []);

  if (locked)
    // Days before someone joined are blank, darkened and locked.
    return (
      <td
        className={`cell before-join${today ? " is-today" : ""}`}
        data-member={m.id}
        data-day={day}
        title={`${m.name} joined on ${joinLabel(m.joinedOn!)}`}
        onContextMenu={openHistory}
      >
        <textarea
          ref={input}
          rows={1}
          tabIndex={-1}
          // Locked: never focusable or editable, so no caret or outline.
          readOnly
          onMouseDown={(e) => e.preventDefault()}
          data-editable="false"
          aria-label={`${m.name} ${day}, before join date`}
          defaultValue=""
        />
        <span
          className="row-resize"
          data-row-resize={m.id}
          aria-hidden="true"
        ></span>
      </td>
    );

  return (
    <td
      className={`cell${priority ? " priority-cell" : ""}${cellTone(shown)}${today ? " is-today" : ""}`}
      data-member={m.id}
      data-day={day}
      tabIndex={-1}
      onPointerEnter={(e) => onEnter(e.currentTarget)}
      onContextMenu={openHistory}
    >
      <textarea
        ref={input}
        rows={1}
        data-editable={String(canEdit)}
        title={`${priority ? "Priority · " : ""}${canEdit ? "Click to edit" : "Read-only"}`}
        aria-label={`${m.name} ${day}`}
        defaultValue={shown}
        placeholder="—"
        // One click starts editing (the caret goes where you clicked);
        // cells you can't edit stay read-only.
        onFocus={(e) => (e.currentTarget.readOnly = !canEdit || isFilling())}
        onBlur={(e) => {
          e.currentTarget.readOnly = true;
          setSuggest(null);
        }}
        onInput={(e) => {
          const el = e.currentTarget;
          fitHeight(el);
          if (el.readOnly) return;
          setDraft(key, el.value === value ? null : el.value);
          refreshSuggest(el);
        }}
        onKeyDown={(e) => {
          const el = e.currentTarget;
          // While suggestions show: arrows move, Enter or Tab picks, Escape
          // closes the list (a second Escape cancels the edit).
          if (suggest && !el.readOnly && !e.nativeEvent.isComposing) {
            const n = suggest.items.length;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              // -1 (nothing picked) sits between the last and first item.
              const step = e.key === "ArrowDown" ? 1 : -1;
              const next = (suggest.active + 1 + step + n + 1) % (n + 1);
              setSuggest({ ...suggest, active: next - 1 });
              return;
            }
            if (
              (e.key === "Enter" && !e.shiftKey && suggest.active >= 0) ||
              (e.key === "Tab" && !e.shiftKey)
            ) {
              e.preventDefault();
              pick(suggest.items[Math.max(0, suggest.active)]!);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setSuggest(null);
              return;
            }
            if (/^(Arrow(Left|Right)|Home|End|Page(Up|Down))$/.test(e.key))
              setSuggest(null);
          }
          const mod = e.metaKey || e.ctrlKey,
            k = e.key.toLowerCase();
          // Before anything is typed, undo and redo act on the sheet's saved
          // changes; once typing starts they edit the text as usual.
          if (
            mod &&
            (k === "z" || k === "y") &&
            (el.readOnly || el.value === value)
          ) {
            e.preventDefault();
            void (k === "y" || e.shiftKey ? redo() : undo());
            return;
          }
          // A read-only cell works like a selected spreadsheet cell.
          if (el.readOnly) {
            // Delete, Backspace or Cmd/Ctrl+Backspace clears the cell.
            if (e.key === "Backspace" || e.key === "Delete") {
              e.preventDefault();
              if (canEdit && el.value)
                mutate("cells", {
                  cells: [{ memberId: m.id, day, value: "" }],
                  autoGroup,
                });
              return;
            }
          }
          if (e.key === "Escape") {
            setDraft(key, null);
            el.value = value;
            el.blur();
          }
          // Enter saves, as before; Shift+Enter starts a new line in the cell.
          if (e.key === "Enter" && !(e.shiftKey && !el.readOnly)) {
            e.preventDefault();
            if (!el.readOnly) el.blur();
          }
        }}
        onClick={() => setSuggest(null)}
        onPaste={(e) => onPaste(e, m, day)}
        // With no text selected, copy and cut take the whole cell.
        onCopy={(e) => {
          const el = e.currentTarget;
          if (!el.readOnly && el.selectionStart !== el.selectionEnd) return;
          e.preventDefault();
          e.clipboardData.setData("text/plain", cellClipboardText(el.value));
        }}
        onCut={(e) => {
          const el = e.currentTarget;
          if (!el.readOnly && el.selectionStart !== el.selectionEnd) return;
          e.preventDefault();
          e.clipboardData.setData("text/plain", cellClipboardText(el.value));
          if (canEdit && el.value) {
            el.value = "";
            fitHeight(el);
            setDraft(key, null);
            mutate("cells", {
              cells: [{ memberId: m.id, day, value: "" }],
              autoGroup,
            });
          }
        }}
      />
      {suggest && (
        <TaskSuggestions
          anchor={suggest.anchor}
          suggest={suggest}
          onPick={pick}
          onClose={() => setSuggest(null)}
        />
      )}
      {/* With "priority needs a task", empty cells get no star to set. */}
      {canEdit &&
      !(state.settings?.priorityNeedsTask && !priority && !shown.trim()) ? (
        <button
          className="priority-toggle"
          aria-pressed={priority}
          aria-label={`Toggle priority for ${m.name} ${day}`}
          title={priority ? "Remove priority" : "Mark as priority"}
          onPointerDown={(e) => e.preventDefault()}
          onClick={async (e) => {
            const button = e.currentTarget;
            button.disabled = true;
            await mutate("cells", {
              cells: [
                {
                  memberId: m.id,
                  day,
                  value: input.current!.value,
                  priority: !priority,
                },
              ],
              autoGroup: false,
            });
            button.disabled = false;
          }}
        >
          {priority ? "★" : "☆"}
        </button>
      ) : priority ? (
        <span className="priority-mark" aria-label="Priority">
          ★
        </span>
      ) : null}
      {canEdit && (
        <button
          className="fill"
          tabIndex={-1}
          aria-label="Drag to fill assignment"
          onPointerDown={(e) => {
            e.preventDefault();
            onFillStart(e.currentTarget.parentElement!, m, day);
            trackDrag(e);
          }}
        ></button>
      )}
      <span
        className="row-resize"
        data-row-resize={m.id}
        aria-hidden="true"
      ></span>
    </td>
  );
}
