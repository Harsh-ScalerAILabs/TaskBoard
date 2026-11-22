import test from "node:test";
import assert from "node:assert/strict";
import {
  parseClipboard,
  pasteCells,
  fillCells,
  weekOf,
  calendarDays,
  edgeSpeed,
  daysBetween,
  cellClipboardText,
} from "./grid.ts";

type Row = { id: number; teamId: number };
const rows: Row[] = [
    { id: 5, teamId: 1 },
    { id: 2, teamId: 1 },
    { id: 8, teamId: 2 },
  ],
  days = ["2026-11-02", "2026-11-03", "2026-11-04"];
const all = () => true,
  lead = (m: Row) => m.teamId === 1;

test("clipboard retains quoted line breaks, tabs, quotes and blank cells", () => {
  assert.deepEqual(
    parseClipboard('"Task A\nTask B"\t"say ""hi"""\r\n"a\tb"\t\r\n'),
    [
      ["Task A\nTask B", 'say "hi"'],
      ["a\tb", ""],
    ],
  );
  assert.deepEqual(parseClipboard("A\t"), [["A", ""]]);
  assert.deepEqual(parseClipboard("A\n\n"), [["A"], [""]]);
  assert.throws(() => parseClipboard('"unfinished'), /unclosed/);
});

test("paste maps to displayed row order, not numeric IDs", () => {
  assert.deepEqual(
    pasteCells(
      rows,
      days,
      5,
      days[1],
      [
        ["A", "B"],
        ["C", ""],
      ],
      lead,
    ),
    [
      { memberId: 5, day: days[1], value: "A" },
      { memberId: 5, day: days[2], value: "B" },
      { memberId: 2, day: days[1], value: "C" },
      { memberId: 2, day: days[2], value: "" },
    ],
  );
});

test("out-of-bounds and unauthorized rectangles reject the entire operation", () => {
  assert.throws(
    () => pasteCells(rows, days, 2, days[0], [["A"], ["B"]], lead),
    /cannot edit/,
  );
  assert.throws(
    () => pasteCells(rows, days, 5, days[2], [["A", "B"]], all),
    /exceeds/,
  );
  assert.throws(
    () => pasteCells(rows, days, 8, days[0], [["A"], ["B"]], all),
    /exceeds/,
  );
});

test("fill works upwards and leftwards and respects team access", () => {
  const result = fillCells(
    rows,
    days,
    { memberId: 2, day: days[2], value: "Z" },
    { memberId: 5, day: days[0] },
    lead,
  );
  assert.equal(result.length, 6);
  assert.deepEqual(result[0], { memberId: 5, day: days[0], value: "Z" });
  assert.deepEqual(result.at(-1), { memberId: 2, day: days[2], value: "Z" });
  assert.throws(
    () =>
      fillCells(
        rows,
        days,
        { memberId: 2, day: days[2], value: "Z" },
        { memberId: 8, day: days[0] },
        lead,
      ),
    /cannot edit/,
  );
});

test("calendar chooses the containing Monday week across month and year boundaries", () => {
  assert.equal(weekOf("2027-01-01"), "2026-12-28");
  assert.equal(weekOf("2026-11-08"), "2026-11-02");
  assert.equal(weekOf("2026-11-09"), "2026-11-09");
  const month = calendarDays("2024-02");
  assert.equal(month.length, 42);
  assert.equal(month[0], "2024-01-29");
  assert.ok(month.includes("2024-02-29"));
  assert.equal(month.at(-1), "2024-03-10");
});

test("drag autoscroll moves only near edges and speeds up outside the grid", () => {
  assert.equal(edgeSpeed(200, 0, 400), 0);
  assert.ok(edgeSpeed(380, 0, 400) > 0);
  assert.ok(edgeSpeed(20, 0, 400) < 0);
  assert.equal(edgeSpeed(600, 0, 400), 18);
  assert.equal(edgeSpeed(-200, 0, 400), -18);
});

test("custom date ranges count whole days across months and years", () => {
  assert.equal(daysBetween("2026-11-20", "2026-11-26"), 6);
  assert.equal(daysBetween("2026-11-26", "2026-11-20"), -6);
  assert.equal(daysBetween("2026-11-28", "2026-12-04"), 6);
  assert.equal(daysBetween("2026-12-29", "2027-01-04"), 6);
  assert.equal(daysBetween("2026-11-20", "2026-11-20"), 0);
});

test("a copied cell pastes back as one cell", () => {
  assert.equal(cellClipboardText("AWS / Docs"), "AWS / Docs");
  const tricky = 'Line one\nsays "hi"\twith tab';
  assert.deepEqual(parseClipboard(cellClipboardText(tricky)), [[tricky]]);
});

test("weeks can start on Monday or Sunday", () => {
  assert.equal(weekOf("2026-11-25"), "2026-11-23");
  assert.equal(weekOf("2026-11-25", "sunday"), "2026-11-22");
  assert.equal(weekOf("2026-11-22", "monday"), "2026-11-16");
  assert.equal(weekOf("2026-11-22", "sunday"), "2026-11-22");
  assert.equal(calendarDays("2026-11", "sunday")[0], "2026-11-01");
  assert.equal(calendarDays("2026-11")[0], "2026-10-26");
});
