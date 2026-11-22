"use client";

import { useEffect } from "react";

/** `<details class="more">` menus close on an outside click, a click on one
 *  of their buttons, or Escape. */
export function useMenuDismiss() {
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest(".dropdown-list")) return;
      document
        .querySelectorAll<HTMLDetailsElement>(".more[open]")
        .forEach((menu) => {
          if (
            !menu.contains(target) ||
            target.closest(".menu button:not(.dropdown-trigger)")
          )
            menu.open = false;
        });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape")
        document
          .querySelectorAll<HTMLDetailsElement>(".more")
          .forEach((menu) => (menu.open = false));
    };
    document.addEventListener("click", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", click);
      document.removeEventListener("keydown", key);
    };
  }, []);
}
