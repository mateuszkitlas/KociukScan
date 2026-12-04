// Pages put in another order (the page list dragged: src/frontend/DragGrid.tsx): the array moved, where the current
// page goes, the item under the pointer, and which way the items run.
import assert from "node:assert/strict";
import {test} from "node:test";
import {inRows, nearestIndex, sideOf} from "../../src/frontend/dragGrid.ts";
import {moveItem, movedIndex} from "../../src/native/utils.ts";

test("an item put in another's place, the ones between moved over", () => {
  const pages = ["a", "b", "c", "d", "e"];
  assert.deepEqual(moveItem(pages, 1, 3), ["a", "c", "d", "b", "e"]);
  assert.deepEqual(moveItem(pages, 3, 0), ["d", "a", "b", "c", "e"]);
  assert.deepEqual(moveItem(pages, 0, 4), ["b", "c", "d", "e", "a"]);
  assert.deepEqual(moveItem(pages, 2, 2), pages);
  assert.deepEqual(moveItem(pages, 7, 1), pages);
  assert.deepEqual(moveItem(pages, 1, -1), pages);
  assert.deepEqual(pages, ["a", "b", "c", "d", "e"], "the array given is left as it was");
});

test("every item's place after a move is where moveItem puts it", () => {
  const pages = ["a", "b", "c", "d", "e", "f"];
  for (let from = 0; from < pages.length; from++)
    for (let to = 0; to < pages.length; to++) {
      const moved = moveItem(pages, from, to);
      pages.forEach((page, index) => assert.equal(moved[movedIndex(index, from, to)], page, `${from}→${to}`));
    }
});

const box = (left: number, top: number, size = 100) => ({left, top, right: left + size, bottom: top + size});

test("the item under the pointer, else the nearest either way", () => {
  // a grid's two rows of three, 10 px apart
  const grid = [box(0, 0), box(110, 0), box(220, 0), box(0, 110), box(110, 110), box(220, 110)];
  assert.equal(nearestIndex(grid, 150, 50), 1);
  assert.equal(nearestIndex(grid, 250, 150), 5);
  assert.equal(nearestIndex(grid, 500, 160), 5, "past the row's end: its last");
  assert.equal(nearestIndex(grid, 40, 400), 3, "below the last row: the one under it");
  assert.equal(nearestIndex(grid, 103, 50), 0, "in the gap: the nearer");
  assert.equal(nearestIndex([], 0, 0), -1);
  assert.equal(inRows(grid), true);
  // a column
  const column = [box(10, 0), box(10, 110), box(10, 220)];
  assert.equal(nearestIndex(column, 300, 120), 1, "far to the side: by its height");
  assert.equal(nearestIndex(column, 50, -40), 0);
  assert.equal(inRows(column), false);
  assert.equal(inRows([box(0, 0)]), false);
});

test("the dragged one goes after the one it is over when it comes from before it", () => {
  assert.equal(sideOf(1, 3), "after");
  assert.equal(sideOf(3, 1), "before");
});
