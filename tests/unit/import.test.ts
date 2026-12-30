// Pages from files (src/backend/import.ts) as their programs show them: a PDF's page taken as its image only when the page
// is that image, a TIFF's every page, turned as its tag says. The PDFs are written here, an image and what is over it.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import sharp from "sharp";
import {importFiles} from "../../src/backend/import.ts";
import {idToPng} from "../../src/native/utils.ts";

const dir = mkdtempSync(join(tmpdir(), "kociukscan-import-test-"));
const tmpPath = join(dir, "book");
mkdirSync(tmpPath);
after(() => rmSync(dir, {recursive: true, force: true}));

const has = (tool: string) => {
  try {
    execFileSync(tool, ["-v"], {stdio: "ignore"});
    return true;
  } catch {
    return false;
  }
};
const skip = !["pdfinfo", "pdfimages", "pdftoppm"].every(has) && "Poppler is not installed";

const imported = async (path: string, name?: string) => {
  const files: string[] = [];
  const pages = await importFiles([path], {
    tmpPath,
    name,
    dpi: 150,
    aborted: () => false,
    add: () => {},
    progress: ({file}) => files.push(file),
  });
  const images = await Promise.all(pages.map((page) => readFile(idToPng(tmpPath, page.id))));
  return {pages, images, files};
};

/** the colour of an image's pixel, its place 0 to 1 from the top left */
const at = async (image: Buffer, x: number, y: number) => {
  const {data, info} = await sharp(image).toColourspace("srgb").raw().toBuffer({resolveWithObject: true});
  const i = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * info.channels;
  return [...data.subarray(i, i + 3)];
};

/** a scan of 200 × 300 pt at 144 dpi, dark in its top left corner */
const scan = async (grey = false) =>
  sharp({create: {width: 400, height: 600, channels: 3, background: "#e0e0e0"}})
    .composite([{input: {create: {width: 120, height: 120, channels: 3, background: "#202020"}}, left: 0, top: 0}])
    .toColourspace(grey ? "b-w" : "srgb")
    .jpeg()
    .toBuffer();

/** a PDF of one page: the image (/Im) drawn as `content` says */
const pdf = async (name: string, jpeg: Buffer, content: string, page = "", image = "") => {
  const {channels} = await sharp(jpeg).metadata();
  const parts = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]${page}/Resources<</XObject<</Im 5 0 R>>>>/Contents 4 0 R>>`,
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
  ];
  const space = channels === 1 ? "/DeviceGray" : "/DeviceRGB";
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [];
  const add = (...data: (string | Buffer)[]) => {
    offsets.push(Buffer.concat(chunks).length);
    chunks.push(
      Buffer.from(`${offsets.length} 0 obj\n`),
      ...data.map((d) => Buffer.from(d)),
      Buffer.from("\nendobj\n"),
    );
  };
  for (const part of parts) add(part);
  const head = `<</Type/XObject/Subtype/Image/Width 400/Height 600/BitsPerComponent 8/ColorSpace${space}/Filter/DCTDecode`;
  add(`${head}${image}/Length ${jpeg.length}>>\nstream\n`, jpeg, "\nendstream");
  const start = Buffer.concat(chunks).length;
  const table = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  chunks.push(
    Buffer.from(`xref\n0 6\n0000000000 65535 f \n${table}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`),
  );
  const path = join(dir, name);
  writeFileSync(path, Buffer.concat(chunks));
  return path;
};

const WHOLE = "q 200 0 0 300 0 0 cm /Im Do Q";

test("a scanned page of a PDF is its JPEG as it is, named as the user has it", {skip}, async () => {
  const jpeg = await scan();
  const {pages, images, files} = await imported(await pdf("scan.pdf", jpeg, WHOLE), "Książka.pdf");
  assert.deepEqual(images, [jpeg]);
  assert.equal(pages[0].dpi, 144);
  assert.deepEqual([...new Set(files)], ["Książka.pdf"]);
});

test("a page that shows more than its image, or the image otherwise, is drawn as it shows", {skip}, async () => {
  const jpeg = await scan();
  const over = await imported(await pdf("over.pdf", jpeg, `${WHOLE} 1 0 0 rg 100 40 60 30 re f`));
  assert.deepEqual(await at(over.images[0], 0.65, 0.82), [255, 0, 0]);
  const turned = await imported(await pdf("turned.pdf", jpeg, "q -200 0 0 -300 200 300 cm /Im Do Q"));
  assert.ok((await at(turned.images[0], 0.1, 0.1))[0] > 200);
  assert.ok((await at(turned.images[0], 0.9, 0.95))[0] < 60);
  const inverted = await imported(await pdf("inverted.pdf", jpeg, WHOLE, "", "/Decode[1 0 1 0 1 0]"));
  assert.ok((await at(inverted.images[0], 0.1, 0.1))[0] > 200);
});

test(
  "a page drawn: within its crop box, its colours kept beside a grey image, small enough to be read",
  {skip},
  async () => {
    const jpeg = await scan(true);
    const cropped = await imported(await pdf("cropped.pdf", jpeg, WHOLE, "/CropBox[50 50 150 250]"));
    const {width, height} = cropped.pages[0].original;
    assert.equal(Math.round((height / width) * 100), 200);
    const red = await imported(
      await pdf("red.pdf", jpeg, "q 100 0 0 150 0 150 cm /Im Do Q 1 0 0 rg 100 40 60 30 re f"),
    );
    assert.deepEqual(await at(red.images[0], 0.65, 0.82), [255, 0, 0]);
    const grey = await imported(await pdf("grey.pdf", jpeg, "q 100 0 0 150 0 150 cm /Im Do Q"));
    assert.equal((await sharp(grey.images[0]).metadata()).channels, 1);
  },
);

test("every page of a TIFF, turned as its tag says", async () => {
  const square = (background: string) => ({create: {width: 100, height: 100, channels: 3 as const, background}});
  const pages = await Promise.all(["#ff0000", "#00ff00", "#0000ff"].map((c) => sharp(square(c)).png().toBuffer()));
  const many = join(dir, "many.tiff");
  await sharp(pages, {join: {animated: true}})
    .tiff({compression: "lzw"})
    .toFile(many);
  const {images} = await imported(many);
  assert.deepEqual(await Promise.all(images.map((image) => at(image, 0.5, 0.5))), [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
  ]);
  const turned = join(dir, "turned.tiff");
  await sharp({create: {width: 200, height: 300, channels: 3, background: "#fff"}})
    .withMetadata({orientation: 6})
    .tiff()
    .toFile(turned);
  assert.deepEqual((await imported(turned)).pages[0].original, {width: 300, height: 200});
});
