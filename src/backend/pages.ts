// A page's image on the disk: saved as it came, with a thumbnail for the page list (`savePage`; an id from the time,
// `newPageId`), thumbnails made for pages from before them (`createMissingThumbnails`), and rendered for the export:
// straightened, turned, cropped, its contrast changed (`renderPage`).
import {promises as fs} from "node:fs";
import {basename} from "node:path";
import sharp, {type Sharp} from "sharp";
import {warpMatrix, warpRows} from "../../kit/ui/perspective.ts";
import {quadPixels} from "../../kit/ui/photoEdit.ts";
import type {ProcessPage} from "../native/logic.ts";
import type {Page} from "../native/types.ts";
import {idToPng, idToThumbnail} from "../native/utils.ts";
import {writeFileAtomic} from "./files.ts";

const white = "#ffffff";

// The page list shows pages about 80 CSS pixels wide; 400 leaves room for HiDPI and small crops.
const writeThumbnail = async (tmpPath: string, id: number, image: string | Uint8Array) =>
  writeFileAtomic(
    idToThumbnail(tmpPath, id),
    await sharp(image)
      .autoOrient()
      .flatten({background: white})
      .resize({width: 400, withoutEnlargement: true})
      .jpeg({quality: 80})
      .toBuffer(),
  );

// Page ids are also file names, so they stay unique when pages come in the same millisecond.
let lastId = 0;
export const newPageId = () => (lastId = Math.max(Date.now(), lastId + 1));

/**
 * Stores a scanned or imported image as a new page, as it is (the bytes of a JPEG stay those bytes), with a
 * thumbnail for the page list. `dpi`: its resolution, when known (else the image's own, if it says).
 */
export const savePage = async (tmpPath: string, image: Uint8Array, dpi?: number): Promise<Page> => {
  // the header only; a photo's EXIF orientation is how it is seen (the page shows it so, sharp turns it so)
  const metadata = await sharp(image).metadata();
  const {density} = metadata;
  const {width, height} = metadata.autoOrient ?? metadata;
  if (!width || !height) throw new Error("Unsupported image");
  const id = newPageId();
  await Promise.all([fs.writeFile(idToPng(tmpPath, id), image), writeThumbnail(tmpPath, id, image)]);
  // an image's own resolution, unless it is a camera's 72 (or none): then the book's, when it is exported
  const resolution = dpi ?? (density && density >= 100 ? Math.round(density) : undefined);
  return {id, original: {width, height}, ...(resolution && {dpi: resolution})};
};

/** Creates thumbnails for pages saved before the app made them. */
export const createMissingThumbnails = async (tmpPath: string, pages: Page[]) => {
  const files = new Set(await fs.readdir(tmpPath));
  const ids = new Set(pages.map((page) => page.id));
  for (const id of ids) {
    if (files.has(basename(idToThumbnail(tmpPath, id)))) continue;
    await writeThumbnail(tmpPath, id, idToPng(tmpPath, id)).catch((e) =>
      console.error(`Could not create the thumbnail of page ${id}`, e),
    );
  }
};

/**
 * a page's image as it is worked on: as it came (turned as its EXIF says), or straightened, its quadrilateral drawn
 * into the rectangle (the kit's ui/perspective.ts, as its photo editor does: each pixel from between the four round
 * where it comes from); grey stays one channel
 */
const pageImage = async (tmpPath: string, page: Pick<ProcessPage, "id" | "perspective">): Promise<Sharp> => {
  const file = idToPng(tmpPath, page.id);
  if (!page.perspective) return sharp(file).autoOrient();
  const {quad, width, height} = page.perspective;
  const grey = ((await sharp(file).metadata()).channels ?? 3) <= 2;
  const {data, info} = await sharp(file).autoOrient().ensureAlpha().raw().toBuffer({resolveWithObject: true});
  const h = warpMatrix(quadPixels(quad, info.width, info.height), width, height);
  if (!h) throw new Error(`Page ${page.id} cannot be straightened: three of its corners are on a line`);
  const source = {data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), ...info};
  const out = {data: new Uint8ClampedArray(width * height * 4), width, height};
  warpRows(source, out, h, 0, height);
  if (!grey) return sharp(out.data, {raw: {width, height, channels: 4}});
  const one = new Uint8ClampedArray(width * height);
  for (let i = 0; i < one.length; i++) one[i] = out.data[i * 4];
  return sharp(one, {raw: {width, height, channels: 1}});
};

/** Straightens, rotates, crops and adjusts the contrast of a page for export. */
export const renderPage = async (tmpPath: string, page: ProcessPage) =>
  (await pageImage(tmpPath, page))
    // Opaque output: pdfkit splits an alpha channel out pixel by pixel in JavaScript.
    .flatten({background: white})
    .rotate(page.rotate, {background: white})
    .extract(page.crop)
    .linear(page.contrast, 128 - 128 * page.contrast);
