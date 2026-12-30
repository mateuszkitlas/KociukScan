// A page's crop drawn for the export (src/backend/pages.ts renderPage) where its frame reaches past the page, and the
// address of a page's file in the Electron app (src/native/utils.ts fileUrl).
import assert from "node:assert/strict";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import sharp from "sharp";
import {renderPage} from "../../src/backend/pages.ts";
import {fileUrl, idToPng} from "../../src/native/utils.ts";

const dir = mkdtempSync(join(tmpdir(), "kociukscan-render-"));
after(() => rmSync(dir, {recursive: true, force: true}));

const drawn = async (id: number, left: number, top: number, rotate = 0) => {
  const crop = {left, top, width: 40, height: 40};
  const image = await renderPage(dir, {id, dpi: 200, rotate, contrast: 1, crop});
  // through a PNG, as the PDF's pages are
  const {data, info} = await sharp(await image.png().toBuffer())
    .raw()
    .toBuffer({resolveWithObject: true});
  assert.deepEqual([info.width, info.height], [40, 40]);
  return (x: number, y: number) => data[(y * info.width + x) * info.channels];
};

test("a crop frame past the page's edge: white there, the page where it is", async () => {
  await sharp({create: {width: 100, height: 60, channels: 3, background: "#000"}})
    .png()
    .toFile(idToPng(dir, 1));
  const left = await drawn(1, -10, -5);
  assert.deepEqual([left(9, 20), left(20, 4), left(10, 5), left(39, 39)], [255, 255, 0, 0]);
  const right = await drawn(1, 80, 40);
  assert.deepEqual([right(19, 19), right(20, 19), right(19, 20)], [0, 255, 255]);
  // turned, the page is 60 wide
  const turned = await drawn(1, 50, 0, 90);
  assert.deepEqual([turned(9, 20), turned(10, 20)], [0, 255]);
  const off = await drawn(1, 200, 0);
  assert.equal(off(20, 20), 255);
  const inside = await drawn(1, 5, 5);
  assert.deepEqual([inside(0, 0), inside(39, 39)], [0, 0]);
});

test("a grey page cropped past its edge stays grey", async () => {
  await sharp({create: {width: 100, height: 60, channels: 3, background: "#808080"}})
    .toColourspace("b-w")
    .png()
    .toFile(idToPng(dir, 2));
  const crop = {left: -10, top: 0, width: 40, height: 40};
  const image = await renderPage(dir, {id: 2, dpi: 200, rotate: 0, contrast: 1, crop});
  assert.equal((await image.metadata()).channels, 1);
  const {data, info} = await image.toColourspace("b-w").raw().toBuffer({resolveWithObject: true});
  assert.equal(info.channels, 1);
  assert.deepEqual([data[0], data[20]], [255, 128]);
});

test("a file's address, on Linux and on Windows", () => {
  assert.equal(fileUrl("/home/a b/#1.png"), "file:///home/a%20b/%231.png");
  assert.equal(fileUrl("C:\\Users\\a b\\tmp/1.png"), "file:///C:/Users/a%20b/tmp/1.png");
});

test("the contrast of a 16-bit page is that of an 8-bit one", async () => {
  const pixels = Uint16Array.from({length: 100 * 60}, (_, i) => (i % 100 < 50 ? 60 : 200) * 257);
  await sharp(pixels, {raw: {width: 100, height: 60, channels: 1}})
    .toColourspace("grey16")
    .png()
    .toFile(idToPng(dir, 3));
  assert.equal((await sharp(idToPng(dir, 3)).metadata()).depth, "ushort");
  const crop = {left: 5, top: 5, width: 80, height: 40};
  const image = await renderPage(dir, {id: 3, dpi: 200, rotate: 0, contrast: 1.5, crop});
  const {data, info} = await sharp(await image.png().toBuffer())
    .toColourspace("srgb")
    .raw()
    .toBuffer({resolveWithObject: true});
  assert.deepEqual([data[0], data[70 * info.channels]], [26, 236]);
});
