"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { closeOnPageMove, recentlyClosed } from "./popover";

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1); // 1–12
const MINUTE_STEP = 5;

/** "HH:MM" (24-hour) ⇄ the 12-hour parts shown in the picker. */
function parts(value: string) {
  const [h, m] = value.split(":").map(Number);
  const hour24 = Number.isFinite(h) ? h : 9;
  return {
    hour: hour24 % 12 || 12,
    minute: Number.isFinite(m) ? m : 0,
    pm: hour24 >= 12,
  };
}
function join(hour: number, minute: number, pm: boolean) {
  const hour24 = (hour % 12) + (pm ? 12 : 0);
  return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
export function formatTime(value: string) {
  const { hour, minute, pm } = parts(value);
  return `${hour}:${String(minute).padStart(2, "0")} ${pm ? "PM" : "AM"}`;
}

/** A button showing the time; it opens hour, minute and AM/PM columns. */
export function TimePicker({
  value,
  onChange,
  label,
}: {
  /** 24-hour "HH:MM". */
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const { hour, minute, pm } = parts(value);
  // Five-minute steps, plus the current minute if it falls between them.
  const minutes = Array.from(
    { length: 60 / MINUTE_STEP },
    (_, i) => i * MINUTE_STEP,
  );
  if (!minutes.includes(minute)) {
    minutes.push(minute);
    minutes.sort((a, b) => a - b);
  }

  const close = () => {
    if (pop.current?.matches(":popover-open")) pop.current.hidePopover();
  };

  useEffect(() => {
    const popover = pop.current;
    if (!popover) return;
    const stop = closeOnPageMove(popover, close, ".timepicker");
    const toggled = (e: Event) =>
      setOpen((e as ToggleEvent).newState === "open");
    popover.addEventListener("toggle", toggled);
    return () => {
      stop();
      popover.removeEventListener("toggle", toggled);
    };
  }, []);

  // Place under the button, and show the chosen values in each column.
  useLayoutEffect(() => {
    if (!open) return;
    const popover = pop.current,
      button = trigger.current;
    if (!popover || !button) return;
    const r = button.getBoundingClientRect(),
      w = popover.offsetWidth,
      h = popover.offsetHeight;
    popover.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    const below = innerHeight - r.bottom - 8;
    popover.style.top = `${Math.max(8, below >= h + 6 || below >= r.top ? r.bottom + 6 : r.top - h - 6)}px`;
    popover
      .querySelectorAll<HTMLElement>("[aria-selected=true]")
      .forEach((el) => el.scrollIntoView({ block: "center" }));
    popover.querySelector<HTMLElement>("[aria-selected=true]")?.focus();
  }, [open]);

  function columnKeys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape" || e.key === "Enter") {
      e.preventDefault();
      close();
      trigger.current?.focus();
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    const across = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const option = (e.target as HTMLElement).closest<HTMLElement>(
      "[role=option]",
    );
    if (!option) return;
    if (step) {
      e.preventDefault();
      const items = [
        ...option.parentElement!.querySelectorAll<HTMLElement>("[role=option]"),
      ];
      const next = items[items.indexOf(option) + step];
      next?.click();
      next?.focus();
    } else if (across) {
      e.preventDefault();
      const columns = [
        ...pop.current!.querySelectorAll<HTMLElement>(".tp-col"),
      ];
      const column = columns[columns.indexOf(option.parentElement!) + across];
      column?.querySelector<HTMLElement>("[aria-selected=true]")?.focus();
    }
  }

  const option = (
    text: string,
    selected: boolean,
    pick: () => void,
    key: string,
  ) => (
    <button
      key={key}
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      className={`tp-option${selected ? " tp-selected" : ""}`}
      onClick={pick}
    >
      {text}
    </button>
  );

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="time-field"
        aria-label={`${label}: ${formatTime(value)}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (open || recentlyClosed(pop.current)) return close();
          pop.current?.showPopover();
        }}
      >
        <span>{formatTime(value)}</span>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M8 4.5V8l2.5 1.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <div
        ref={pop}
        id={id}
        className="timepicker"
        popover="auto"
        role="dialog"
        aria-label={label}
        onKeyDown={columnKeys}
      >
        <div className="tp-col" role="listbox" aria-label="Hour">
          {HOURS.map((h) =>
            option(
              String(h).padStart(2, "0"),
              h === hour,
              () => onChange(join(h, minute, pm)),
              `h${h}`,
            ),
          )}
        </div>
        <div className="tp-col" role="listbox" aria-label="Minute">
          {minutes.map((m) =>
            option(
              String(m).padStart(2, "0"),
              m === minute,
              () => onChange(join(hour, m, pm)),
              `m${m}`,
            ),
          )}
        </div>
        <div className="tp-col tp-ampm" role="listbox" aria-label="AM or PM">
          {option("AM", !pm, () => onChange(join(hour, minute, false)), "am")}
          {option("PM", pm, () => onChange(join(hour, minute, true)), "pm")}
        </div>
      </div>
    </>
  );
}
