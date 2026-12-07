// The app's statistics (src/native/stats.ts): counted in all and by day, the spans summed, the oldest days dropped,
// a file read whatever it holds.
import assert from "node:assert/strict";
import {test} from "node:test";
import {count, dayKey, emptyStats, KEPT_DAYS, lastDays, readStats} from "../../src/native/stats.ts";

const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();

test("counted in all and in the day's tally", () => {
  let stats = emptyStats(at("2026-12-01"));
  stats = count(stats, {scanned: 2, scanningMs: 1000}, at("2026-12-01"));
  stats = count(stats, {scanned: 1, pdf: 1, exportedPages: 3}, at("2026-12-01", 23));
  stats = count(stats, {photographed: 4}, at("2026-12-03"));
  assert.equal(stats.total.scanned, 3);
  assert.equal(stats.total.photographed, 4);
  assert.equal(stats.total.scanningMs, 1000);
  assert.deepEqual(Object.keys(stats.days), ["2026-12-01", "2026-12-03"]);
  assert.equal(stats.days["2026-12-01"].scanned, 3);
  assert.equal(stats.days["2026-12-01"].exportedPages, 3);
});

test("the last days summed, today one of them", () => {
  let stats = emptyStats();
  for (const day of ["2026-11-01", "2026-12-01", "2026-12-06", "2026-12-07"])
    stats = count(stats, {imported: 1}, at(day));
  const now = at("2026-12-07", 8);
  assert.equal(lastDays(stats, 1, now).imported, 1);
  assert.equal(lastDays(stats, 7, now).imported, 3);
  assert.equal(lastDays(stats, 30, now).imported, 3);
  assert.equal(lastDays(stats, 40, now).imported, 4);
});

test("the oldest days past those kept are dropped, the total stays", () => {
  let stats = emptyStats();
  const start = at("2025-01-01");
  for (let i = 0; i < KEPT_DAYS + 5; i++) stats = count(stats, {scanned: 1}, start + i * 86_400_000);
  assert.equal(Object.keys(stats.days).length, KEPT_DAYS);
  assert.equal(stats.total.scanned, KEPT_DAYS + 5);
  assert.ok(!(dayKey(start) in stats.days));
});

test("a file read whatever it holds", () => {
  assert.deepEqual(readStats(null, 5), emptyStats(5));
  const read = readStats({
    since: 1,
    total: {scanned: 3, pdf: "x", djvu: -1},
    days: {"2026-12-01": {imported: 2}, bad: {}},
  });
  assert.equal(read.since, 1);
  assert.equal(read.total.scanned, 3);
  assert.equal(read.total.pdf, 0);
  assert.equal(read.total.djvu, 0);
  assert.deepEqual(Object.keys(read.days), ["2026-12-01"]);
  assert.equal(read.days["2026-12-01"].imported, 2);
});
