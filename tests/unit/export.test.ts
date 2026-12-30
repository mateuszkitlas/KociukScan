// The book exported by the service (src/backend/service.ts, export.ts): a DjVu in each encoding, and one export at a
// time.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import sharp from "sharp";
import {savePage} from "../../src/backend/pages.ts";
import {createService} from "../../src/backend/service.ts";
import type {DjvuEncoding} from "../../src/native/types.ts";

const dir = mkdtempSync(join(tmpdir(), "kociukscan-export-"));
after(() => rmSync(dir, {recursive: true, force: true}));

const installed = (() => {
  try {
    execFileSync("sh", ["-c", "command -v c44 && command -v cjb2 && command -v djvm"]);
    return true;
  } catch {
    return false;
  }
})();

const file = join(dir, "Book");
const serviceWithPages = async (name: string, exportTo: () => Promise<string | undefined>) => {
  const dataPath = join(dir, name);
  const service = await createService({dataPath, fontPath: "static/blank.ttf", send: () => {}, exportTo});
  const image = await sharp({create: {width: 200, height: 200, channels: 3, background: "#884422"}})
    .png()
    .toBuffer();
  const pages = [await savePage(dataPath, image, 150), await savePage(dataPath, image, 150)];
  const {book, rev} = await service.init();
  service.setBook({...book, pages}, "page", rev);
  return service;
};

test("a DjVu in each encoding", {skip: !installed && "DjVuLibre is not installed"}, async () => {
  const service = await serviceWithPages("djvu", () => Promise.resolve(file));
  // the chunk each page's image is in: wavelets (BG44) or black and white (Sjbz)
  const chunks: Record<DjvuEncoding, string> = {color: "BG44", bw: "Sjbz", "bw-lossy": "Sjbz"};
  for (const [djvu, chunk] of Object.entries(chunks) as [DjvuEncoding, string][]) {
    const {book, rev} = await service.init();
    service.setBook({...book, djvu}, "page", rev);
    assert.equal((await service.exportBook("djvu"))?.pages, 2);
    const written = readFileSync(file).toString("latin1");
    assert.ok(written.startsWith("AT&TFORM") && written.includes(chunk), djvu);
  }
  await service.saved();
});

test("one export at a time, the next once it ends", async () => {
  let choose: (path: string | undefined) => void = () => {};
  const service = await serviceWithPages("pdf", () => new Promise((resolve) => (choose = resolve)));
  const first = service.exportBook("pdf");
  await assert.rejects(service.exportBook("pdf"), /exported already/);
  choose(undefined);
  assert.equal(await first, undefined, "cancelled");
  const second = service.exportBook("pdf");
  choose(file);
  assert.equal((await second)?.pages, 2);
  assert.ok(readFileSync(file).toString("latin1").startsWith("%PDF"));
  await service.saved();
});

test(
  "a page of more dots an inch than cjb2 takes, as big on paper",
  {skip: !installed && "DjVuLibre is not installed"},
  async () => {
    const service = await serviceWithPages("fine", () => Promise.resolve(file));
    const {book, rev} = await service.init();
    service.setBook({...book, djvu: "bw", pages: book.pages.map((page) => ({...page, dpi: 2400}))}, "page", rev);
    assert.ok(await service.exportBook("djvu"));
    // the page's INFO chunk: its width and height, two bytes of versions, its resolution
    const djvu = readFileSync(file);
    const info = djvu.indexOf("INFO") + 8;
    // the crop frame's 94 px at 2400 dpi
    assert.deepEqual(
      [djvu.readUInt16BE(info), djvu.readUInt16BE(info + 2), djvu.readUInt16LE(info + 6)],
      [47, 47, 1200],
    );
    await service.saved();
  },
);
