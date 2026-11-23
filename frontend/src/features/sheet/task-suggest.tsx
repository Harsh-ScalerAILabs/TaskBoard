"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { leaveMatcher, taskList } from "./view-state";

const LIMIT = 6;

/** Distinct tasks used on the given days, most used first. */
export function taskPool(assignments: Record<string, string>, dates: string[]) {
  const days = new Set(dates);
  const counts = new Map<string, { label: string; n: number }>();
  for (const [key, value] of Object.entries(assignments)) {
    if (!days.has(key.slice(key.indexOf(":") + 1))) continue;
    for (const task of taskList(value)) {
      const id = task.toLowerCase();
      const seen = counts.get(id);
      if (seen) seen.n++;
      else counts.set(id, { label: task, n: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    .map((t) => t.label);
}

export type Suggest = {
  items: string[];
  /** Where the task being typed starts (after the last "/", "+" or newline). */
  start: number;
  active: number;
};

/** Suggestions for the task the caret is in: tasks that start with what was
 *  typed first, then ones that contain it. Tasks already in the cell, and an
 *  exact match, are left out. */
export function suggestFor(
  value: string,
  caret: number,
  pool: string[],
): Suggest | null {
  const before = value.slice(0, caret);
  let start =
    Math.max(
      before.lastIndexOf("/"),
      before.lastIndexOf("+"),
      before.lastIndexOf("\n"),
    ) + 1;
  while (before[start] === " ") start++;
  const typed = before.slice(start).toLowerCase();
  if (!typed.trim() || leaveMatcher().test(typed)) return null;
  const inCell = new Set(
    taskList(value.slice(0, start) + value.slice(caret)).map((t) =>
      t.toLowerCase(),
    ),
  );
  const prefix: string[] = [],
    contains: string[] = [];
  for (const task of pool) {
    const t = task.toLowerCase();
    if (t === typed || inCell.has(t)) continue;
    if (t.startsWith(typed)) prefix.push(task);
    else if (t.includes(typed)) contains.push(task);
    if (prefix.length >= LIMIT) break;
  }
  const items = [...prefix, ...contains].slice(0, LIMIT);
  return items.length ? { items, start, active: -1 } : null;
}

/** The list under the cell being edited. Items are picked with the mouse
 *  without taking focus away from the cell. */
export function TaskSuggestions({
  anchor,
  suggest,
  onPick,
  onClose,
}: {
  anchor: HTMLElement;
  suggest: Suggest;
  onPick: (task: string) => void;
  onClose: () => void;
}) {
  const place = () => {
    const rect = anchor.getBoundingClientRect();
    const width = Math.max(rect.width, 180);
    return {
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      top: rect.bottom + 2,
      minWidth: width,
    };
  };
  const [style, setStyle] = useState(place);
  useEffect(() => {
    // The cell grows as text is typed, so keep the list just under it.
    const observer = new ResizeObserver(() => setStyle(place()));
    observer.observe(anchor);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);

  return createPortal(
    <ul className="task-suggest" role="listbox" style={style}>
      {suggest.items.map((task, i) => (
        <li
          key={task}
          role="option"
          aria-selected={i === suggest.active}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(task);
          }}
        >
          {task}
        </li>
      ))}
    </ul>,
    document.body,
  );
}
