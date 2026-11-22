import test from "node:test";
import assert from "node:assert/strict";
import { createSaveQueue, clearSavedDrafts } from "./save-queue.ts";

test("rapid edits serialize and consume the latest revision", async () => {
  const enqueue = createSaveQueue();
  let revision = 7;
  const calls: number[] = [];
  let release = () => {};
  const first = enqueue(async () => {
    calls.push(revision);
    await new Promise<void>((r) => (release = r));
    revision = 8;
  });
  const second = enqueue(async () => {
    calls.push(revision);
    revision = 9;
  });
  await Promise.resolve();
  assert.deepEqual(calls, [7]);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(calls, [7, 8]);
});

test("failed save does not prevent later operations", async () => {
  const enqueue = createSaveQueue();
  const first = enqueue(async () => {
    throw Error("Conflict");
  });
  const second = enqueue(async () => 42);
  await assert.rejects(first, /Conflict/);
  assert.equal(await second, 42);
});

test("save acknowledgement does not erase newer typing in the same cell", () => {
  const drafts = new Map([
    ["1:2026-11-05", "new text"],
    ["2:2026-11-05", "saved text"],
  ]);
  clearSavedDrafts(drafts, [
    { memberId: 1, day: "2026-11-05", value: "old text" },
    { memberId: 2, day: "2026-11-05", value: "saved text" },
  ]);
  assert.deepEqual([...drafts], [["1:2026-11-05", "new text"]]);
});
