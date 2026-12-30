// A page's image on the disk: saved as it came, with a smaller copy for the screen and a thumbnail for the page list
// (`savePage`; an id from the time, `newPageId`), those made for pages from before them (`createMissingCopies`), and
// rendered for the export: straightened, turned, cropped, its contrast changed (`renderPage`).
import {promises as fs} from "node:fs";
import {basename} from "node:path";
import sharp, {type Sharp} from "sharp";
import {warpMatrix, warpRows} from "../../kit/ui/perspective.ts";
import {quadPixels} from "../../kit/ui/photoEdit.ts";
import {getPixelsByAngle, VIEW_SIDE, type ProcessPage} from "../native/logic.ts";
import type {Page} from "../native/types.ts";
import {idToPng, idToThumbnail, idToView} from "../native/utils.ts";
import {writeFileAtomic} from "./files.ts";

const white = "#ffffff";

/**
 * the page's copy for the screen (its longest side VIEW_SIDE) and its thumbnail for the page list (about 80 CSS pixels
 * wide; 400 leaves room for HiDPI and small crops), from one decoding of the image
 */
const writeCopies = async (tmpPath: string, id: number, image: string | Uint8Array) => {
  const {data, info} = await sharp(image)
    .autoOrient()
    .flatten({background: white})
    .resize({width: VIEW_SIDE, height: VIEW_SIDE, fit: "inside", withoutEnlargement: true})
    .raw()
    .toBuffer({resolveWithObject: true});
  const raw = {raw: {width: info.width, height: info.height, channels: info.channels}};
  await Promise.all([
    writeFileAtomic(idToView(tmpPath, id), await sharp(data, raw).jpeg({quality: 85}).toBuffer()),
    writeFileAtomic(
      idToThumbnail(tmpPath, id),
      await sharp(data, raw).resize({width: 400, withoutEnlargement: true}).jpeg({quality: 80}).toBuffer(),
    ),
  ]);
};

// Page ids are also file names, so they stay unique when pages come in the same millisecond.
let lastId = 0;
export const newPageId = () => (lastId = Math.max(Date.now(), lastId + 1));

/** an image's own resolution, unless it is a camera's 72 (or none): then the book's, when it is exported */
export const ownDpi = (density?: number) => (density && density >= 100 ? Math.round(density) : undefined);

/**
 * Stores a scanned or imported image as a new page, as it is (the bytes of a JPEG stay those bytes), with its copy
 * for the screen and its thumbnail. `dpi`: its resolution, when known (else the image's own, if it says).
 */
export const savePage = async (tmpPath: string, image: Uint8Array, dpi?: number): Promise<Page> => {
  // the header only; a photo's EXIF orientation is how it is seen (the page shows it so, sharp turns it so)
  const metadata = await sharp(image).metadata();
  const {density} = metadata;
  const {width, height} = metadata.autoOrient ?? metadata;
  if (!width || !height) throw new Error("Unsupported image");
  const id = newPageId();
  await Promise.all([fs.writeFile(idToPng(tmpPath, id), image), writeCopies(tmpPath, id, image)]);
  const resolution = dpi ?? ownDpi(density);
  return {id, original: {width, height}, ...(resolution && {dpi: resolution})};
};

/** Creates the copies for the screen and the thumbnails of pages saved before the app made them. */
export const createMissingCopies = async (tmpPath: string, pages: Page[]) => {
  const files = new Set(await fs.readdir(tmpPath));
  const ids = new Set(pages.map((page) => page.id));
  for (const id of ids) {
    if ([idToView, idToThumbnail].every((name) => files.has(basename(name(tmpPath, id))))) continue;
    await writeCopies(tmpPath, id, idToPng(tmpPath, id)).catch((e) =>
      console.error(`Could not create the copies of page ${id}`, e),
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

/** the crop of a turned image that it reaches out of: white where there is no image, as big as asked all the same */
const cropPast = async (turned: Sharp, grey: boolean, {left, top, width, height}: ProcessPage["crop"]) => {
  // sharp cuts only within the image, whose exact size once turned is known only when it is drawn
  const {data, info} = await (grey ? turned.toColourspace("b-w") : turned).raw().toBuffer({resolveWithObject: true});
  const [x0, x1] = [left, left + width].map((x) => Math.max(0, Math.min(info.width, x)));
  const [y0, y1] = [top, top + height].map((y) => Math.max(0, Math.min(info.height, y)));
  if (x0 === x1 || y0 === y1) return sharp({create: {width, height, channels: 3, background: white}});
  return sharp(data, {raw: {width: info.width, height: info.height, channels: info.channels}})
    .extract({left: x0, top: y0, width: x1 - x0, height: y1 - y0})
    .extend({
      left: x0 - left,
      top: y0 - top,
      right: left + width - x1,
      bottom: top + height - y1,
      background: white,
    });
};

/** Straightens, rotates, crops and adjusts the contrast of a page for export. */
export const renderPage = async (tmpPath: string, page: ProcessPage) => {
  const image = await pageImage(tmpPath, page);
  const metadata = await image.metadata();
  const {width, height} = metadata.autoOrient ?? metadata;
  const turned = image
    // Opaque output: pdfkit splits an alpha channel out pixel by pixel in JavaScript.
    .flatten({background: white})
    .rotate(page.rotate, {background: white});
  const {crop, rotate, contrast} = page;
  const box = getPixelsByAngle(0, 0, width, height, rotate);
  // a pixel to spare: sharp may round the turned image's size otherwise
  const within =
    crop.left >= 0 &&
    crop.top >= 0 &&
    crop.left + crop.width <= box.maxX - box.minX - 1 &&
    crop.top + crop.height <= box.maxY - box.minY - 1;
  const cropped = within ? turned.extract(crop) : await cropPast(turned, (metadata.channels ?? 3) <= 2, crop);
  // cut within, a 16-bit image stays one, its middle grey 257 times as large
  const middle = within && metadata.depth === "ushort" ? 128 * 257 : 128;
  return cropped.linear(contrast, middle - middle * contrast);
};
