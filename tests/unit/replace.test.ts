// A page scanned again put in the old one's place, and a page deleted (src/native/state.ts replacePage, removePage),
// whatever was deleted or moved since it was chosen.
import assert from "node:assert/strict";
import {test} from "node:test";
import {fullPages, removePage, replacePage} from "../../src/native/state.ts";
import {defaultPageProps, type Page} from "../../src/native/types.ts";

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

test("the page deleted is the one chosen, wherever it is by then", () => {
  const left = (ids: number[], id: number, idx: number) => removePage(pages(...ids), {id, idx}).map((page) => page.id);
  assert.deepEqual(left([1, 2, 3], 2, 1), [1, 3]);
  assert.deepEqual(left([2, 3], 2, 1), [3], "one before it deleted");
  assert.deepEqual(left([1, 2, 2, 3], 2, 2), [1, 2, 3], "of two duplicates, one stays");
  assert.deepEqual(left([1, 3], 2, 1), [1, 3], "deleted meanwhile");
});

test("the later pages that inherit the old page's settings keep them, the new page starts without", () => {
  const props = {...defaultPageProps, x: 30, rotate: 2};
  const book = pages(1, 2, 3, 4, 5).with(0, {...pages(1)[0], props});
  const now = replacePage(book, {id: 1, idx: 0}, fresh);
  assert.deepEqual(
    fullPages(now).map((page) => [page.id, page.props.x]),
    [
      [9, 0],
      [2, 0],
      [3, 30],
      [4, 0],
      [5, 30],
    ],
  );
  const own = book.with(2, {...book[2], props: {...props, x: 7}});
  assert.equal(replacePage(own, {id: 1, idx: 0}, fresh)[2].props?.x, 7, "one with its own keeps its own");
});
