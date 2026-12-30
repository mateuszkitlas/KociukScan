// The book kept the same on every page open on it (src/backend/service.ts setBook): what a page has not heard of is not
// written over, nor is a book that could not be read.
import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import sharp from "sharp";
import {createService} from "../../src/backend/service.ts";

const dir = mkdtempSync(join(tmpdir(), "kociukscan-book-"));
after(() => rmSync(dir, {recursive: true, force: true}));

const start = (name: string, send: (channel: string, ...args: unknown[]) => void = () => {}) =>
  createService({dataPath: join(dir, name), fontPath: "", send, exportTo: () => Promise.resolve(undefined)});

const photo = join(dir, "photo.png");
await sharp({create: {width: 20, height: 30, channels: 3, background: "#ffffff"}}).toFile(photo);

test("a page that has not heard of another's change does not write over it", async () => {
  const told: unknown[][] = [];
  const service = await start("stale", (...args) => told.push(args));
  const {book, rev} = await service.init();
  assert.equal(service.setBook({...book, delay: 1}, "computer", rev), undefined);
  assert.deepEqual(told, [["book", {...book, delay: 1}, "computer", rev + 1]]);

  const now = service.setBook({...book, delay: 9}, "phone", rev);
  assert.deepEqual(now, {book: {...book, delay: 1}, rev: rev + 1});
  assert.equal((await service.init()).book.delay, 1);
  // its own change, not told back to it yet, is no hindrance
  assert.equal(service.setBook({...book, delay: 2}, "computer", rev), undefined);
  assert.equal(service.setBook({...book, delay: 3}, "phone", rev + 2), undefined);
  assert.equal((await service.init()).book.delay, 3);
  await service.saved();
});

test("a page that came stays in a book sent without having heard of it, and is deleted by one that has", async () => {
  const service = await start("added");
  const {book, rev} = await service.init();
  const [page] = await service.importFiles([photo]);
  service.setBook({...book, delay: 1}, "phone", rev);
  assert.deepEqual((await service.init()).book, {...book, delay: 1, pages: [page]});
  service.setBook({...book, delay: 1}, "phone", (await service.init()).rev);
  assert.deepEqual((await service.init()).book.pages, []);
  await service.saved();
});

test("the changes are counted on after a restart", async () => {
  const before = await start("restart");
  const {book, rev} = await before.init();
  before.setBook({...book, delay: 1}, "computer", rev);
  await before.saved();

  const service = await start("restart");
  assert.deepEqual(await service.init().then((now) => [now.book, now.rev]), [{...book, delay: 1}, rev + 1]);
  assert.ok(service.setBook({...book, delay: 9}, "phone", rev), "a change before the restart it has not heard of");
  assert.equal(service.setBook({...book, delay: 2}, "computer", rev + 1), undefined);
  await service.saved();
});

test("a damaged book is put aside, one that cannot be read is not taken for none", async () => {
  mkdirSync(join(dir, "damaged"));
  writeFileSync(join(dir, "damaged", "book.json"), '{"pages": [{"id"');
  const service = await start("damaged");
  assert.deepEqual((await service.init()).book.pages, []);
  const aside = readdirSync(join(dir, "damaged")).find((name) => name.startsWith("book.json.damaged-"));
  assert.equal(readFileSync(join(dir, "damaged", aside ?? ""), "utf8"), '{"pages": [{"id"');

  mkdirSync(join(dir, "unread", "book.json"), {recursive: true});
  await assert.rejects(start("unread"), /EISDIR/);
});
