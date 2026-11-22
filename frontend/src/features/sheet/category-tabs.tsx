"use client";

import { PushPin } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { mutate } from "@/lib/mutations";
import type { WorkspaceState } from "@/lib/types";
import {
  openCategoryAccess,
  openCategoryForm,
  openDeleteCategory,
  openRenameCategory,
} from "./category-dialogs";
import { saveLocalTabOrder, setView, tabSections } from "./view-state";

type Menu = { name: string; x: number; y: number; tab: HTMLElement };

export function CategoryTabs({
  state,
  section,
}: {
  state: WorkspaceState;
  section: string;
}) {
  const admin = state.user.role === "admin";
  const nav = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const order = tabSections(state);

  function saveTabOrder(next: string[]) {
    if (next.join("\n") === tabSections(state).join("\n")) return;
    if (admin) mutate("category-order", { sections: next });
    else saveLocalTabOrder(state.user.id, next);
  }

  const tabs = () =>
    [
      ...(nav.current?.querySelectorAll<HTMLElement>("[data-section]") ?? []),
    ].filter((t) => t.dataset.section !== "All teams");
  const clear = () =>
    tabs().forEach((t) =>
      t.classList.remove("drop-before", "drop-after", "tab-dragging"),
    );

  function pointerDown(down: PointerEvent<HTMLButtonElement>) {
    if (down.button !== 0 || down.pointerType === "touch") return;
    const tab = down.currentTarget;
    let dragging = false,
      target: HTMLElement | undefined,
      after = false;
    const move = (e: globalThis.PointerEvent) => {
      if (!dragging) {
        if (Math.abs(e.clientX - down.clientX) < 6) return;
        dragging = true;
        document.body.classList.add("dragging-tab");
      }
      clear();
      tab.classList.add("tab-dragging");
      const others = tabs().filter((t) => t !== tab);
      target =
        others.find((t) => e.clientX < t.getBoundingClientRect().right) ||
        others.at(-1);
      if (!target) return;
      const r = target.getBoundingClientRect();
      after = e.clientX > r.left + r.width / 2;
      target.classList.add(after ? "drop-after" : "drop-before");
    };
    const end = (e: { type: string }) => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("keydown", esc, true);
      document.body.classList.remove("dragging-tab");
      clear();
      if (!dragging) return;
      // Swallow the click that follows a drag so it doesn't also switch tabs.
      tab.addEventListener(
        "click",
        (c) => {
          c.stopImmediatePropagation();
          c.preventDefault();
        },
        { capture: true, once: true },
      );
      if (e.type !== "pointerup" || !target) return;
      const name = tab.dataset.section!,
        next = tabSections(state).filter((s) => s !== name);
      next.splice(
        next.indexOf(target.dataset.section!) + (after ? 1 : 0),
        0,
        name,
      );
      saveTabOrder(next);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragging) end({ type: "cancel" });
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("keydown", esc, true);
  }

  return (
    <nav className="tabs" aria-label="Sections" ref={nav}>
      {["All teams", ...order].map((s) => (
        <button
          key={s}
          className={`tab ${section === s ? "active" : ""}`}
          data-section={s}
          title={
            s === "All teams"
              ? undefined
              : `Drag to reorder${admin ? " · right-click for options" : ""}`
          }
          aria-current={section === s ? "page" : "false"}
          onClick={(e) => {
            if (!e.defaultPrevented) setView({ section: s });
          }}
          onPointerDown={s === "All teams" ? undefined : pointerDown}
          onKeyDown={(e) => {
            // Keyboard: Alt+Shift+Left/Right moves the focused tab.
            if (
              s === "All teams" ||
              !e.altKey ||
              !e.shiftKey ||
              !["ArrowLeft", "ArrowRight"].includes(e.key)
            )
              return;
            e.preventDefault();
            const next = [...order],
              i = next.indexOf(s),
              j = i + (e.key === "ArrowLeft" ? -1 : 1);
            if (j < 0 || j >= next.length) return;
            [next[i], next[j]] = [next[j], next[i]];
            saveTabOrder(next);
            requestAnimationFrame(() =>
              nav.current
                ?.querySelector<HTMLElement>(
                  `[data-section="${CSS.escape(s)}"]`,
                )
                ?.focus(),
            );
          }}
          onContextMenu={(e) => {
            if (!admin || s === "All teams") return;
            e.preventDefault();
            setMenu({
              name: s,
              x: e.clientX,
              y: e.clientY,
              tab: e.currentTarget,
            });
          }}
        >
          {state.pinnedSections?.includes(s) && (
            <PushPin
              className="tab-pin"
              size={12}
              weight="bold"
              aria-label="Pinned"
              role="img"
            />
          )}
          {s === "All teams" ? "All" : s}
        </button>
      ))}
      {admin && (
        <button
          id="add-category"
          className="tab tab-add"
          aria-label="Add category"
          title="Add category"
          onClick={openCategoryForm}
        >
          +
        </button>
      )}
      {menu && (
        <TabMenu
          menu={menu}
          state={state}
          onClose={(refocus) => {
            setMenu(null);
            if (refocus) menu.tab.focus();
          }}
        />
      )}
    </nav>
  );
}

// Right-click (or the keyboard menu key / Shift+F10) on a category tab.
function TabMenu({
  menu,
  state,
  onClose,
}: {
  menu: Menu;
  state: WorkspaceState;
  onClose: (refocus?: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { name } = menu;
  const pinned = state.pinnedSections?.includes(name),
    editors = state.categoryEditors?.[name]?.length || 0;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Keyboard-opened menus report 0,0; place those under the tab instead.
    const r = menu.tab.getBoundingClientRect(),
      x = menu.x || r.left,
      y = menu.y || r.bottom + 4;
    el.style.left = Math.min(x, innerWidth - el.offsetWidth - 8) + "px";
    el.style.top = Math.min(y, innerHeight - el.offsetHeight - 8) + "px";
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const away = (e: Event) => {
        if (!el.contains(e.target as Node)) onClose();
      },
      key = (e: KeyboardEvent) => {
        if (e.key === "Escape") onClose(true);
      },
      gone = () => onClose();
    const timer = setTimeout(() => {
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", key, true);
      addEventListener("scroll", gone, true);
      addEventListener("resize", gone);
    });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
      removeEventListener("scroll", gone, true);
      removeEventListener("resize", gone);
    };
  }, [menu, onClose]);
  const act = (action: () => void) => () => {
    onClose();
    action();
  };
  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      aria-label={`${name} options`}
      onKeyDown={(e) => {
        if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
        e.preventDefault();
        const items = [
            ...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]"),
          ],
          i = items.indexOf(document.activeElement as HTMLElement);
        items[
          (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
        ].focus();
      }}
    >
      <button
        type="button"
        role="menuitem"
        data-menu="rename"
        onClick={act(() => openRenameCategory(name))}
      >
        Rename
      </button>
      <button
        type="button"
        role="menuitem"
        data-menu="pin"
        onClick={act(() => mutate("categories/pin", { name, pinned: !pinned }))}
      >
        {pinned ? "Unpin" : "Pin"}
      </button>
      <button
        type="button"
        role="menuitem"
        data-menu="access"
        onClick={act(() => openCategoryAccess(name))}
      >
        Give edit access{editors ? ` (${editors})` : ""}
      </button>
      {state.sections.length > 1 && (
        <>
          <hr />
          <button
            type="button"
            role="menuitem"
            data-menu="delete"
            className="danger"
            onClick={act(() => openDeleteCategory(name))}
          >
            Delete category
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
