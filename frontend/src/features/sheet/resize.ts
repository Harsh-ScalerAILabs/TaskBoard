// Column widths, row heights and the table's height. Preferences are local to
// this browser (and to the signed-in account).

const KEY = "taskboard-grid-size";

type StorageLike = Pick<Storage, "getItem">;
export type Sizes = { columns: number[]; rows: Record<string, number> };

export function boundedSize(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  return Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;
}

export function readSizes(storage: StorageLike | undefined, key = KEY): Sizes {
  try {
    const raw = JSON.parse(storage?.getItem(key) || "{}") as {
      columns?: number[];
      rows?: Record<string, number>;
    };
    return {
      columns: Array.from({ length: 8 }, (_, i) =>
        boundedSize(
          raw.columns?.[i] as number,
          i ? 100 : 150,
          800,
          i ? 260 : 220,
        ),
      ),
      rows: Object.fromEntries(
        Object.entries(raw.rows || {})
          .filter(([id]) => /^\d+$/.test(id))
          .map(([id, h]) => [id, boundedSize(h, 32, 400, 40)]),
      ),
    };
  } catch {
    return { columns: [220, ...Array<number>(7).fill(260)], rows: {} };
  }
}

type Active = {
  column: boolean;
  id: number | string;
  start: number;
  coordinate: number;
  handle: HTMLElement;
  pointerId: number;
};

/** Wires the resize handles inside `wrapper` and the table-height handle.
 *  Returns a function that removes every listener. */
export function attachResize(
  wrapper: HTMLElement,
  userId: number | undefined,
  heightHandle: HTMLElement | null,
): () => void {
  const suffix = userId === undefined ? "" : `-${userId}`,
    key = KEY + suffix;
  const detachHeight = heightHandle
    ? attachHeightResize(wrapper, heightHandle, suffix)
    : () => {};
  let storage: Storage | undefined;
  try {
    storage = localStorage;
  } catch {}
  const sizes = readSizes(storage, key),
    table = wrapper.querySelector("table");
  if (!table) return detachHeight;
  const cols = [...table.querySelectorAll("col")];
  const rowElements = new Map(
    [...table.querySelectorAll<HTMLElement>("tbody tr[data-member]")].map(
      (row) => [row.dataset.member as string, row],
    ),
  );
  let active: Active | null = null;
  const save = () => {
    try {
      storage?.setItem(key, JSON.stringify(sizes));
    } catch {}
  };
  function paintColumn(index: number) {
    if (!cols[index]) return;
    cols[index].style.width = `${sizes.columns[index]}px`;
    if (index === 0)
      wrapper.style.setProperty("--name-width", `${sizes.columns[0]}px`);
    // Only the columns on screen count: a shorter date range has fewer days.
    table!.style.width = `${sizes.columns
      .slice(0, cols.length)
      .reduce((a, b) => a + b, 0)}px`;
    wrapper
      .querySelector(`[data-column-resize="${index}"]`)
      ?.setAttribute("aria-valuenow", String(sizes.columns[index]));
  }
  // The workspace's default row height (Settings); rows resized by hand keep theirs.
  const defaultRow = Number(wrapper.dataset.rowHeight) || 40;
  function paintRow(id: string) {
    const height = sizes.rows[id] || defaultRow,
      row = rowElements.get(id);
    if (!row) return;
    row.style.height = `${height}px`;
    row.style.setProperty("--row-height", `${height}px`);
    row
      .querySelectorAll("[data-row-resize]")
      .forEach((h) => h.setAttribute("aria-valuenow", String(height)));
  }
  sizes.columns.forEach((_, i) => paintColumn(i));
  for (const id of rowElements.keys()) paintRow(id);
  function finish(cancel = false) {
    if (!active) return;
    const a = active;
    active = null;
    if (cancel) {
      if (a.column) {
        sizes.columns[a.id as number] = a.start;
        paintColumn(a.id as number);
      } else {
        sizes.rows[a.id] = a.start;
        paintRow(a.id as string);
      }
    }
    if (a.handle.hasPointerCapture?.(a.pointerId))
      a.handle.releasePointerCapture(a.pointerId);
    document.body.classList.remove("resizing-column", "resizing-row");
    save();
  }
  const handles = wrapper.querySelectorAll<HTMLElement>(
    "[data-column-resize],[data-row-resize]",
  );
  handles.forEach((handle) => {
    const column = handle.hasAttribute("data-column-resize"),
      id: number | string = column
        ? Number(handle.dataset.columnResize)
        : (handle.dataset.rowResize as string);
    const min = column ? (id ? 100 : 150) : 32,
      max = column ? 800 : 400;
    const current = () =>
      column ? sizes.columns[id as number] : sizes.rows[id] || defaultRow;
    const set = (value: number) => {
      if (column) {
        sizes.columns[id as number] = value;
        paintColumn(id as number);
      } else {
        sizes.rows[id] = value;
        paintRow(id as string);
      }
    };
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      finish();
      active = {
        column,
        id,
        start: current(),
        coordinate: column ? e.clientX : e.clientY,
        handle,
        pointerId: e.pointerId,
      };
      handle.setPointerCapture(e.pointerId);
      document.body.classList.add(column ? "resizing-column" : "resizing-row");
    };
    handle.onpointermove = (e) => {
      if (!active || active.handle !== handle) return;
      e.preventDefault();
      e.stopPropagation();
      set(
        boundedSize(
          active.start + (column ? e.clientX : e.clientY) - active.coordinate,
          min,
          max,
          active.start,
        ),
      );
    };
    handle.onpointerup = (e) => {
      if (active?.handle !== handle) return;
      e.stopPropagation();
      finish();
    };
    handle.onpointercancel = () => finish(true);
    handle.onlostpointercapture = () => finish();
    handle.ondblclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (column) {
        sizes.columns[id as number] = id ? 260 : 220;
        paintColumn(id as number);
      } else {
        delete sizes.rows[id];
        paintRow(id as string);
      }
      save();
    };
    handle.onkeydown = (e) => {
      if (e.key === "Escape") {
        finish(true);
        return;
      }
      const direction = column
        ? e.key === "ArrowRight"
          ? 1
          : e.key === "ArrowLeft"
            ? -1
            : 0
        : e.key === "ArrowDown"
          ? 1
          : e.key === "ArrowUp"
            ? -1
            : 0;
      if (!direction) return;
      e.preventDefault();
      e.stopPropagation();
      const now = current();
      set(boundedSize(now + direction * (e.shiftKey ? 20 : 4), min, max, now));
      save();
    };
  });
  const cancel = (e: KeyboardEvent) => {
    if (e.key === "Escape") finish(true);
  };
  const blur = () => finish();
  document.addEventListener("keydown", cancel);
  window.addEventListener("blur", blur);
  return () => {
    finish();
    detachHeight();
    document.removeEventListener("keydown", cancel);
    window.removeEventListener("blur", blur);
  };
}

function attachHeightResize(
  wrapper: HTMLElement,
  handle: HTMLElement,
  suffix = "",
): () => void {
  const key = "taskboard-table-height" + suffix,
    min = 120,
    max = 2000;
  let active: {
    pointerId: number;
    y: number;
    start: number;
    height: string;
    maxHeight: string;
    requested: number | null;
  } | null = null;
  let requested: number | null = null;
  // The saved height is a maximum: categories with few people shrink to their
  // rows instead of leaving empty space.
  function paint(height: number) {
    requested = boundedSize(height, min, max, min);
    wrapper.style.height = "";
    wrapper.style.maxHeight = `${requested}px`;
    sync();
  }
  function sync() {
    handle.setAttribute(
      "aria-valuenow",
      String(Math.round(wrapper.getBoundingClientRect().height)),
    );
  }
  function save() {
    if (requested === null) return;
    try {
      localStorage.setItem(key, String(requested));
    } catch {}
  }
  try {
    const saved = Number(localStorage.getItem(key));
    if (saved >= min && saved <= max) paint(saved);
  } catch {}
  sync();
  function finish(cancel = false) {
    if (!active) return;
    const previous = active;
    active = null;
    if (cancel) {
      wrapper.style.height = previous.height;
      wrapper.style.maxHeight = previous.maxHeight;
      requested = previous.requested;
      sync();
    } else save();
    if (handle.hasPointerCapture(previous.pointerId))
      handle.releasePointerCapture(previous.pointerId);
    document.body.classList.remove("resizing-row");
  }
  handle.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.focus();
    active = {
      pointerId: e.pointerId,
      y: e.clientY,
      start: wrapper.getBoundingClientRect().height,
      height: wrapper.style.height,
      maxHeight: wrapper.style.maxHeight,
      requested,
    };
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing-row");
  };
  handle.onpointermove = (e) => {
    if (active) {
      e.preventDefault();
      paint(active.start + e.clientY - active.y);
    }
  };
  handle.onpointerup = () => finish();
  handle.onpointercancel = () => finish(true);
  handle.onlostpointercapture = () => finish();
  handle.ondblclick = () => {
    requested = null;
    wrapper.style.height = "";
    wrapper.style.maxHeight = "";
    try {
      localStorage.removeItem(key);
    } catch {}
    sync();
  };
  handle.onkeydown = (e) => {
    const direction = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!direction) return;
    e.preventDefault();
    paint(
      wrapper.getBoundingClientRect().height +
        direction * (e.shiftKey ? 50 : 10),
    );
    save();
  };
  const cancel = (e: KeyboardEvent) => {
    if (e.key === "Escape") finish(true);
  };
  const blur = () => finish();
  document.addEventListener("keydown", cancel);
  window.addEventListener("blur", blur);
  return () => {
    finish();
    document.removeEventListener("keydown", cancel);
    window.removeEventListener("blur", blur);
  };
}
