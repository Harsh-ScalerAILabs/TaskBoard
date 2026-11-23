// CSV and TSV for admin import and export. Text pasted from Google Sheets or Excel is
// tab-separated; downloaded files are comma-separated. Quoting follows the usual rules:
// a quoted cell may contain the separator, line breaks and doubled quotes ("").

const MAX_TEXT = 2_000_000;

/** Rows of cells from CSV or TSV text. Blank lines are dropped. */
export function parseTable(text: string): string[][] {
  if (text.length > MAX_TEXT) throw Error("The file is too large to import.");
  const body = text.replace(/^﻿/, "");
  const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
  // Tabs mean a paste from a spreadsheet; otherwise it is a CSV file.
  const sep = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    closed = false;
  const endCell = () => {
    row.push(value);
    value = "";
    closed = false;
  };
  const endRow = () => {
    endCell();
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c === '"') {
        if (body[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else value += c;
      continue;
    }
    if (c === '"' && value === "" && !closed) quoted = true;
    else if (c === sep) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && body[i + 1] === "\n") i++;
      endRow();
    } else if (!closed) value += c;
  }
  if (quoted) throw Error("A quoted cell is never closed. Check the file.");
  if (value !== "" || row.length) endRow();
  return rows;
}

/** Text safe to open in a spreadsheet: values starting with = + - @ are not formulas. */
function cell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function downloadCsv(name: string, rows: unknown[][]) {
  const text = rows.map((row) => row.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** A header cell as a lookup key: "Joined on" → "joinedon". */
export const headerKey = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A header that is a date (2026-11-23), or null. */
export function headerDate(text: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[0]
    ? null
    : m[0];
}
