"use client";

// App-styled select. A hidden native <select> keeps the form value; the
// visible trigger and its popover list are entirely app styled.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { closeOnPageMove, recentlyClosed } from "./popover";

export type SelectOption = { value: string; label: string; disabled?: boolean };

export function Select({
  options,
  value,
  defaultValue,
  onChange,
  name,
  label,
  disabled = false,
  title,
  id,
}: {
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  label: string;
  disabled?: boolean;
  title?: string;
  id?: string;
}) {
  const [own, setOwn] = useState(defaultValue ?? options[0]?.value ?? "");
  const selected = value ?? own;
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<Element | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef({ query: "", at: 0 });
  const enabled = options
    .map((o, i) => (o.disabled ? -1 : i))
    .filter((i) => i >= 0);
  const selectedIndex = options.findIndex((o) => o.value === selected);
  const text = options[selectedIndex]?.label ?? "Choose an option";

  useLayoutEffect(() => {
    // Place the popup outside any label, but inside its dialog (top layer).
    // The portal target is only known once the trigger is in the document.
    setContainer(trigger.current?.closest("dialog") ?? document.body);
  }, []);

  const isOpen = () => !!list.current?.matches(":popover-open");
  // Hiding the popover fires its toggle event, which clears `open`.
  const close = useCallback(() => {
    if (list.current?.matches(":popover-open")) list.current.hidePopover();
  }, []);

  useEffect(() => {
    const popover = list.current;
    if (!popover) return;
    const stop = closeOnPageMove(popover, close, ".dropdown-list");
    const toggled = () => {
      if (!isOpen()) setOpen(false);
    };
    popover.addEventListener("toggle", toggled);
    const menu = trigger.current?.closest("details");
    const menuToggled = () => {
      if (menu && !menu.open) close();
    };
    menu?.addEventListener("toggle", menuToggled);
    return () => {
      stop();
      popover.removeEventListener("toggle", toggled);
      menu?.removeEventListener("toggle", menuToggled);
    };
  }, [container, close]);

  useEffect(() => {
    if (disabled) close();
  }, [disabled, close]);

  useEffect(() => {
    if (open && active >= 0)
      list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    const popover = list.current,
      button = trigger.current;
    if (disabled || !popover || !button || isOpen()) return;
    const rect = button.getBoundingClientRect(),
      below = innerHeight - rect.bottom - 12,
      above = rect.top - 12;
    const height = Math.min(280, Math.max(below, above));
    popover.style.width = `${Math.min(rect.width, innerWidth - 16)}px`;
    popover.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - rect.width - 8))}px`;
    popover.style.maxHeight = `${height}px`;
    popover.style.top = "auto";
    popover.style.bottom = "auto";
    if (below >= Math.min(280, options.length * 36 + 10))
      popover.style.top = `${rect.bottom + 5}px`;
    else if (above > below)
      popover.style.bottom = `${innerHeight - rect.top + 5}px`;
    else popover.style.top = `${rect.bottom + 5}px`;
    popover.showPopover();
    setOpen(true);
    setActive(
      enabled.includes(selectedIndex) ? selectedIndex : (enabled[0] ?? -1),
    );
  }

  function choose(index: number) {
    if (!enabled.includes(index)) return;
    const next = options[index].value,
      changed = next !== selected;
    setOwn(next);
    close();
    trigger.current?.focus();
    if (changed) onChange?.(next);
  }

  function keydown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "Escape" && isOpen()) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab") {
      close();
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const wasOpen = isOpen();
      show();
      if (!enabled.length) return;
      if (e.key === "Home") setActive(enabled[0]);
      else if (e.key === "End") setActive(enabled.at(-1)!);
      else if (wasOpen)
        setActive(
          enabled[
            Math.max(
              0,
              Math.min(
                enabled.length - 1,
                enabled.indexOf(active) + (e.key === "ArrowDown" ? 1 : -1),
              ),
            )
          ],
        );
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (isOpen()) choose(active);
      else show();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      show();
      const t = typed.current;
      t.query = Date.now() - t.at > 700 ? e.key : t.query + e.key;
      t.at = Date.now();
      const match = enabled.find((i) =>
        options[i].label.trim().toLowerCase().startsWith(t.query.toLowerCase()),
      );
      if (match !== undefined) setActive(match);
    }
  }

  return (
    <>
      <select
        hidden
        tabIndex={-1}
        name={name}
        value={selected}
        onChange={() => {}}
        disabled={disabled}
        aria-hidden="true"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        ref={trigger}
        id={id}
        type="button"
        className="dropdown-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={label}
        aria-activedescendant={
          open && active >= 0 ? `${listId}-${active}` : undefined
        }
        disabled={disabled}
        title={title}
        onClick={() => {
          if (isOpen()) close();
          else if (!recentlyClosed(list.current)) show();
        }}
        onKeyDown={keydown}
      >
        {text}
      </button>
      {container &&
        createPortal(
          <div
            ref={list}
            id={listId}
            className="dropdown-list"
            role="listbox"
            popover="auto"
            aria-label={label}
          >
            {open &&
              options.map((option, i) => (
                <div
                  key={option.value}
                  id={`${listId}-${i}`}
                  className={`dropdown-option${i === active ? " active" : ""}`}
                  role="option"
                  aria-selected={i === selectedIndex}
                  aria-disabled={!enabled.includes(i)}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(i)}
                >
                  {option.label}
                </div>
              ))}
          </div>,
          container,
        )}
    </>
  );
}
