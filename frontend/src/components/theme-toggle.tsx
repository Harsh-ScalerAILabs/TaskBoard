"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

type Theme = "light" | "dark";

// Dark is the default. The script in the root layout applies the saved
// choice before the first paint; the toggle writes the same key.
export const THEME_KEY = "taskboard-theme";
const THEME_EVENT = "taskboard:theme-change";

export function readTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function subscribe(changed: () => void) {
  window.addEventListener(THEME_EVENT, changed);
  return () => window.removeEventListener(THEME_EVENT, changed);
}

export function useTheme() {
  return useSyncExternalStore(subscribe, readTheme, () => "dark" as Theme);
}

// Theme switches are instant: every transition is suspended while the theme
// attribute flips, so no element fades or lags behind. Transitions return on
// the next frame for hover effects.
function switchTheme(update: () => void) {
  const root = document.documentElement;
  root.classList.add("theme-switching");
  update();
  void root.offsetHeight; // apply the new colours with transitions still off
  requestAnimationFrame(() =>
    requestAnimationFrame(() => root.classList.remove("theme-switching")),
  );
}

export function ThemeToggle() {
  const theme = useTheme();
  const toggle = () => {
    const next: Theme = readTheme() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    switchTheme(() => {
      document.documentElement.dataset.theme = next;
      // Commit the label in the same frame as the page colours.
      flushSync(() => window.dispatchEvent(new Event(THEME_EVENT)));
    });
  };
  return (
    <button
      type="button"
      data-theme-toggle
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      onClick={toggle}
      suppressHydrationWarning
    >
      {theme === "dark" ? "☀ Light" : "☾ Dark"}
    </button>
  );
}
