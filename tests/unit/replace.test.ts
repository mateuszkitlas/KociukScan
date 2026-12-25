// A page scanned again put in the old one's place (src/native/state.ts replacePage), whatever was deleted or moved
// while it was scanned.
import assert from "node:assert/strict";
import {test} from "node:test";
import {replacePage} from "../../src/native/state.ts";
import type {Page} from "../../src/native/types.ts";

const pages = (...ids: number[]): Page[] => ids.map((id) => ({id, original: {width: 10, height: 10}}));
const [fresh] = pages(9);
const replaced = (ids: number[], id: number, idx: number) =>
  replacePage(pages(...ids), {id, idx}, fresh).map((page) => page.id);

test("the new page takes the old one's place", () => {
  assert.deepEqual(replaced([1, 2, 3], 2, 1), [1, 9, 3]);
  assert.deepEqual(replaced([1, 2, 3, 9], 2, 1), [1, 9, 3], "a photo, already added at the end");
  assert.deepEqual(replaced([1, 2, 2, 3], 2, 2), [1, 2, 9, 3], "of two duplicates, the one chosen");
});

test("the old page is found where it is by then", () => {
  assert.deepEqual(replaced([2, 3], 2, 1), [9, 3], "one before it deleted");
  assert.deepEqual(replaced([1, 3, 2], 2, 1), [1, 3, 9], "moved");
});

test("the old page deleted meanwhile: the new one at the end", () => {
  assert.deepEqual(replaced([1, 3], 2, 1), [1, 3, 9]);
  assert.deepEqual(replaced([], 2, 1), [9]);
});
