"use client";

// App-styled calendar popover, used for the week picker and in place of every
// native date input. Clicking the trigger while it is open closes it.
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { calendarDays, daysBetween, weekOf } from "@/features/sheet/grid";
import { closeOnPageMove, recentlyClosed } from "./popover";

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const addDays = (day: string, n: number) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const shiftMonth = (month: string, n: number) => {
  const d = new Date(month + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const monthLabel = (month: string) =>
  new Date(month + "-01T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const dayLabel = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export const formatDate = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="M10 3 5 8l5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type CalendarHandle = { toggle: () => void };

/** The popover. `trigger` is the button it opens from. */
/** Longest range "range" mode allows, in days. */
const MAX_RANGE = 7;

export function Calendar({
  mode = "day",
  trigger,
  value,
  rangeEnd,
  clearable = false,
  onPick,
  onPickRange,
  thisWeekDays = 7,
  weekStart = "monday",
  onOpenChange,
  handle,
}: {
  /** "range": click a first and a last day (up to 7 days). */
  mode?: "day" | "week" | "range";
  trigger: RefObject<HTMLElement | null>;
  value: string;
  /** Last day of the current range (range mode). */
  rangeEnd?: string;
  clearable?: boolean;
  onPick: (day: string) => void;
  onPickRange?: (start: string, end: string) => void;
  /** Range mode: days "This week" selects from the start of the week. */
  thisWeekDays?: number;
  weekStart?: "monday" | "sunday";
  onOpenChange?: (open: boolean) => void;
  handle: Ref<CalendarHandle>;
}) {
  const pop = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<Element | null>(null);
  const [view, setView] = useState({ month: "", focusDay: "", open: false });
  const focusNext = useRef(false);
  // Range mode: the first day clicked, and the day under the pointer.
  const [anchor, setAnchor] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [capped, setCapped] = useState(false);

  useLayoutEffect(() => {
    // The portal target is only known once the trigger is in the document.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setContainer(trigger.current?.closest("dialog") ?? document.body);
  }, [trigger]);

  const isOpen = () => !!pop.current?.matches(":popover-open");
  const close = useCallback(() => {
    if (pop.current?.matches(":popover-open")) pop.current.hidePopover();
  }, []);

  useEffect(() => {
    const popover = pop.current;
    if (!popover) return;
    const stop = closeOnPageMove(popover, close, ".datepicker");
    const toggled = (e: Event) => {
      if ((e as ToggleEvent).newState === "closed") {
        setView((v) => ({ ...v, open: false }));
        onOpenChange?.(false);
      }
    };
    popover.addEventListener("toggle", toggled);
    return () => {
      stop();
      popover.removeEventListener("toggle", toggled);
    };
  }, [container, onOpenChange, close]);

  useLayoutEffect(() => {
    if (!view.open) return;
    const popover = pop.current,
      button = trigger.current;
    if (!popover || !button) return;
    const r = button.getBoundingClientRect(),
      w = popover.offsetWidth,
      h = popover.offsetHeight;
    const left = Math.max(
      8,
      Math.min(
        r.left + (mode !== "day" ? (r.width - w) / 2 : 0),
        innerWidth - w - 8,
      ),
    );
    const below = innerHeight - r.bottom - 8,
      top = below >= h + 6 || below >= r.top ? r.bottom + 6 : r.top - h - 6;
    popover.style.left = `${left}px`;
    popover.style.top = `${Math.max(8, top)}px`;
  }, [view.open, mode, trigger]);

  useEffect(() => {
    if (!view.open) return;
    const focus = () =>
      pop.current
        ?.querySelector<HTMLElement>(`[data-day="${view.focusDay}"]`)
        ?.focus({ preventScroll: true });
    if (focusNext.current) {
      focusNext.current = false;
      focus();
    }
  }, [view]);

  useImperativeHandle(handle, () => ({
    toggle() {
      if (isOpen()) {
        close();
        return;
      }
      if (recentlyClosed(pop.current)) return;
      const focusDay = value || today();
      setView({ month: focusDay.slice(0, 7), focusDay, open: true });
      setAnchor(null);
      setHover(null);
      setCapped(false);
      pop.current?.showPopover();
      onOpenChange?.(true);
      requestAnimationFrame(() =>
        pop.current
          ?.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)
          ?.focus({ preventScroll: true }),
      );
    },
  }));

  /** A range from the anchor towards `day`, at most MAX_RANGE days long. */
  function rangeTo(from: string, day: string): [string, string, boolean] {
    const gap = daysBetween(from, day);
    if (Math.abs(gap) < MAX_RANGE)
      return gap < 0 ? [day, from, false] : [from, day, false];
    return gap < 0
      ? [addDays(from, -(MAX_RANGE - 1)), from, true]
      : [from, addDays(from, MAX_RANGE - 1), true];
  }

  function pick(day: string) {
    if (mode === "range" && day) {
      if (!anchor) {
        setAnchor(day);
        setCapped(false);
        return;
      }
      const [start, end] = rangeTo(anchor, day);
      onPickRange?.(start, end);
      setAnchor(null);
      setHover(null);
    } else onPick(day);
    close();
    trigger.current?.focus();
  }

  function moveFocus(day: string) {
    focusNext.current = true;
    setView((v) => ({ ...v, month: day.slice(0, 7), focusDay: day }));
  }

  function keydown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      trigger.current?.focus();
      return;
    }
    if (!(e.target as HTMLElement).closest("[data-day]")) return;
    const step = (
      { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<
        string,
        number
      >
    )[e.key];
    const focusDay = view.focusDay;
    if (step) {
      e.preventDefault();
      moveFocus(addDays(focusDay, step));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      const m = shiftMonth(focusDay.slice(0, 7), e.key === "PageUp" ? -1 : 1);
      moveFocus(`${m}-${pad(Math.min(Number(focusDay.slice(-2)), 28))}`);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const mon = weekOf(focusDay, weekStart);
      moveFocus(e.key === "Home" ? mon : addDays(mon, 6));
    }
  }

  const selected = (day: string) =>
    mode === "range"
      ? inRange(day)
      : Boolean(value) &&
        (mode === "week" ? weekOf(day, weekStart) === value : day === value);
  // Range mode shows the range being picked (anchor to pointer), or the
  // current one.
  const [rangeStart, rangeLast] =
    mode !== "range"
      ? ["", ""]
      : anchor
        ? rangeTo(anchor, hover ?? anchor)
        : [value, rangeEnd ?? value];
  function inRange(day: string) {
    return Boolean(rangeStart) && day >= rangeStart && day <= rangeLast;
  }
  const now = today();

  return container
    ? createPortal(
        <div
          ref={pop}
          className="datepicker"
          popover="auto"
          role="dialog"
          aria-label={
            mode === "range"
              ? "Choose up to 7 days"
              : mode === "week"
                ? "Choose a week"
                : "Choose a date"
          }
          onKeyDown={keydown}
        >
          {view.open && (
            <>
              <div className="dp-head">
                <button
                  type="button"
                  className="dp-nav"
                  aria-label="Previous month"
                  onClick={() => {
                    const month = shiftMonth(view.month, -1);
                    setView((v) => ({
                      ...v,
                      month,
                      focusDay: `${month}-01`,
                    }));
                  }}
                >
                  <Chevron />
                </button>
                <strong aria-live="polite">{monthLabel(view.month)}</strong>
                <button
                  type="button"
                  className="dp-nav dp-next"
                  aria-label="Next month"
                  onClick={() => {
                    const month = shiftMonth(view.month, 1);
                    setView((v) => ({
                      ...v,
                      month,
                      focusDay: `${month}-01`,
                    }));
                  }}
                >
                  <Chevron />
                </button>
              </div>
              <div className="dp-grid" role="grid">
                {(weekStart === "sunday"
                  ? ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
                  : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
                ).map((d) => (
                  <span key={d} className="dp-dow">
                    {d}
                  </span>
                ))}
                {calendarDays(view.month, weekStart).map((day, i) => {
                  const sel = selected(day),
                    col = i % 7;
                  const cls = [
                    "dp-day",
                    day.slice(0, 7) !== view.month && "dp-out",
                    day === now && "dp-today",
                    sel && "dp-selected",
                    sel && mode !== "day" && "dp-in-week",
                    // Week: caps on Monday and Sunday. Range: caps only on
                    // its first and last day; rows it wraps across are just
                    // rounded.
                    sel &&
                      (mode === "week" ? col === 0 : day === rangeStart) &&
                      mode !== "day" &&
                      "dp-week-start",
                    sel &&
                      (mode === "week" ? col === 6 : day === rangeLast) &&
                      mode !== "day" &&
                      "dp-week-end",
                    sel && mode === "range" && col === 0 && "dp-row-start",
                    sel && mode === "range" && col === 6 && "dp-row-end",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button
                      key={day}
                      type="button"
                      className={cls}
                      data-day={day}
                      tabIndex={day === view.focusDay ? 0 : -1}
                      aria-label={dayLabel(day)}
                      aria-pressed={sel}
                      onClick={() => pick(day)}
                      onPointerEnter={() => {
                        if (mode !== "range" || !anchor) return;
                        setHover(day);
                        setCapped(rangeTo(anchor, day)[2]);
                      }}
                    >
                      {Number(day.slice(-2))}
                    </button>
                  );
                })}
              </div>
              {mode === "range" && (
                <p className="dp-hint" aria-live="polite">
                  {capped
                    ? "Up to 7 days: the range stops at 7."
                    : anchor
                      ? "Now pick the last day."
                      : "Pick the first day, then the last (up to 7 days)."}
                </p>
              )}
              <div className="dp-foot">
                <button
                  type="button"
                  className="dp-link"
                  data-today
                  onClick={() => {
                    if (mode !== "range") return pick(today());
                    const first = weekOf(today(), weekStart);
                    onPickRange?.(
                      first,
                      addDays(first, Math.max(1, thisWeekDays) - 1),
                    );
                    close();
                    trigger.current?.focus();
                  }}
                >
                  {mode === "day" ? "Today" : "This week"}
                </button>
                {clearable && (
                  <button
                    type="button"
                    className="dp-link"
                    data-clear
                    onClick={() => pick("")}
                  >
                    Clear
                  </button>
                )}
              </div>
            </>
          )}
        </div>,
        container,
      )
    : null;
}

/** A form date field: hidden input for the value, app-styled trigger. */
export function DateField({
  name,
  defaultValue = "",
  label,
  required = false,
}: {
  name: string;
  defaultValue?: string;
  label: string;
  required?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const handle = useRef<CalendarHandle>(null);
  return (
    <>
      <input type="hidden" name={name} value={value} />
      <button
        ref={trigger}
        type="button"
        className="date-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${value ? formatDate(value) : "not set"}`}
        onClick={() => handle.current?.toggle()}
      >
        <span className={value ? "" : "date-placeholder"}>
          {value ? formatDate(value) : "Pick a date"}
        </span>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <rect
            x="2"
            y="3"
            width="12"
            height="11"
            rx="2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <Calendar
        trigger={trigger}
        handle={handle}
        value={value}
        clearable={!required}
        onPick={setValue}
        onOpenChange={setOpen}
      />
    </>
  );
}
