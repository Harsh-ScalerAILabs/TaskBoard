import test from "node:test";
import assert from "node:assert/strict";
import { boundedSize, readSizes } from "./resize.ts";

test("resizing bounds keep columns and rows usable", () => {
  assert.equal(boundedSize(-50, 100, 800, 260), 100);
  assert.equal(boundedSize(3000, 32, 400, 40), 400);
  assert.equal(boundedSize(184.6, 100, 800, 260), 185);
  assert.equal(boundedSize(NaN, 100, 800, 260), 260);
});

test("saved widths and heights are validated when restored", () => {
  const sizes = readSizes({
    getItem: () =>
      JSON.stringify({
        columns: [190, 300, -1, 900],
        rows: { 7: 85, 8: -5, 9: 999, invalid: 50 },
      }),
  });
  assert.deepEqual(sizes.columns, [190, 300, 100, 800, 260, 260, 260, 260]);
  assert.deepEqual(sizes.rows, { "7": 85, "8": 32, "9": 400 });
});

test("unavailable or corrupt browser storage falls back to usable dimensions", () => {
  for (const storage of [
    undefined,
    { getItem: () => "{broken" },
    { getItem: () => "null" },
    {
      getItem: () => {
        throw Error("Disabled");
      },
    },
  ]) {
    assert.deepEqual(readSizes(storage), {
      columns: [220, 260, 260, 260, 260, 260, 260, 260],
      rows: {},
    });
  }
});
