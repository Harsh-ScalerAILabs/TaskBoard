// Spreadsheet helpers with no DOM: clipboard parsing, paste and fill ranges,
// calendar weeks and drag autoscroll speed.

export type GridCell = { memberId: number; day: string; value: string };
type Row = { id: number };

// Sheets/Excel clipboard TSV can contain quoted tabs, newlines and doubled quotes.
/** One cell as clipboard text: quoted (Sheets style) when it holds a tab,
 *  line break or quote, so pasting it back keeps it as a single cell. */
export function cellClipboardText(value: string): string {
  return /[\t\n\r"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function parseClipboard(text: string): string[][] {
  if (typeof text !== "string" || text.length > 400000)
    throw Error("Paste is too large.");
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else value += c;
      continue;
    }
    if (c === '"' && !value && !closed) {
      quoted = true;
      continue;
    }
    if (c === "\t") {
      row.push(value);
      value = "";
      closed = false;
      continue;
    }
    if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
      closed = false;
      continue;
    }
    if (closed) throw Error("Invalid quoted clipboard cell.");
    value += c;
  }
  if (quoted) throw Error("Clipboard contains an unclosed quoted cell.");
  // A terminal row separator is not an extra blank row; a terminal tab is a cell.
  if (row.length || value || closed || !rows.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

export function pasteCells<R extends Row>(
  rows: R[],
  days: string[],
  memberId: number,
  day: string,
  matrix: string[][],
  canEdit: (row: R) => boolean,
): GridCell[] {
  const startRow = rows.findIndex((m) => m.id === memberId),
    startCol = days.indexOf(day);
  if (
    startRow < 0 ||
    startCol < 0 ||
    startRow + matrix.length > rows.length ||
    matrix.some((r) => startCol + r.length > days.length)
  )
    throw Error("Paste exceeds the visible grid. Select a smaller range.");
  const cells = matrix.flatMap((r, i) => {
    if (!canEdit(rows[startRow + i]))
      throw Error("The selection includes a team you cannot edit.");
    return r.map((value, j) => ({
      memberId: rows[startRow + i].id,
      day: days[startCol + j],
      value,
    }));
  });
  if (cells.length > 1000) throw Error("Select no more than 1,000 cells.");
  return cells;
}

export function fillCells<R extends Row>(
  rows: R[],
  days: string[],
  start: { memberId: number; day: string; value: string },
  end: { memberId: number; day: string },
  canEdit: (row: R) => boolean,
): GridCell[] {
  const a = rows.findIndex((m) => m.id === start.memberId),
    b = rows.findIndex((m) => m.id === end.memberId),
    x = days.indexOf(start.day),
    y = days.indexOf(end.day);
  if (Math.min(a, b, x, y) < 0)
    throw Error("The fill range is no longer visible.");
  const matrix = Array.from({ length: Math.abs(a - b) + 1 }, () =>
    Array<string>(Math.abs(x - y) + 1).fill(start.value),
  );
  return pasteCells(
    rows,
    days,
    rows[Math.min(a, b)].id,
    days[Math.min(x, y)],
    matrix,
    canEdit,
  );
}

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000,
  );
}

/** Days to step back from a weekday (0 = Sunday) to the start of its week. */
const back = (weekday: number, start: "monday" | "sunday") =>
  start === "sunday" ? weekday : (weekday + 6) % 7;

export function weekOf(
  day: string,
  start: "monday" | "sunday" = "monday",
): string {
  const d = new Date(day + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) throw Error("Invalid date");
  d.setUTCDate(d.getUTCDate() - back(d.getUTCDay(), start));
  return d.toISOString().slice(0, 10);
}

export function calendarDays(
  month: string,
  start: "monday" | "sunday" = "monday",
): string[] {
  const first = new Date(month + "-01T12:00:00Z");
  first.setUTCDate(1 - back(first.getUTCDay(), start));
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(first);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

export function edgeSpeed(
  position: number,
  start: number,
  end: number,
  margin = 48,
): number {
  if (position < start + margin)
    return -Math.round(
      18 * Math.min(1, Math.max(0, (start + margin - position) / margin)),
    );
  if (position > end - margin)
    return Math.round(
      18 * Math.min(1, Math.max(0, (position - end + margin) / margin)),
    );
  return 0;
}
