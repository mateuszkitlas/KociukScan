import { promises as fs } from "fs";
import { basename } from "path";
import sharp from "sharp";
import { ProcessPage } from "../native/logic.mjs";
import { Page } from "../native/types.mjs";
import { idToPng, idToThumbnail } from "../native/utils.mjs";
import { writeFileAtomic } from "./files.mjs";

const white = "#ffffff";

// The page list shows pages about 80 CSS pixels wide; 400 leaves room for HiDPI and small crops.
const writeThumbnail = async (tmpPath: string, id: number, image: string | Uint8Array) =>
  writeFileAtomic(
    idToThumbnail(tmpPath, id),
    await sharp(image)
      .flatten({ background: white })
      .resize({ width: 400, withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer(),
  );

/** Stores a scanned or imported image as a new page, with a thumbnail for the page list. */
export const savePage = async (tmpPath: string, id: number, image: Uint8Array): Promise<Page> => {
  const { width, height } = await sharp(image).metadata(); // reads the header only
  if (!width || !height) throw new Error("Unsupported image");
  await Promise.all([
    fs.writeFile(idToPng(tmpPath, id), image),
    writeThumbnail(tmpPath, id, image),
  ]);
  return { id, original: { width, height } };
};

/** Creates thumbnails for pages saved before the app made them. */
export const createMissingThumbnails = async (tmpPath: string, pages: Page[]) => {
  const files = new Set(await fs.readdir(tmpPath));
  const ids = new Set(pages.map(page => page.id));
  for (const id of ids) {
    if (files.has(basename(idToThumbnail(tmpPath, id)))) continue;
    await writeThumbnail(tmpPath, id, idToPng(tmpPath, id)).catch(e =>
      console.error(`Could not create the thumbnail of page ${id}`, e),
    );
  }
};

/** Rotates, crops and adjusts the contrast of a page for export. */
export const renderPage = (tmpPath: string, page: ProcessPage) =>
  sharp(idToPng(tmpPath, page.id))
    // Opaque output: pdfkit splits an alpha channel out pixel by pixel in JavaScript.
    .flatten({ background: white })
    .rotate(page.rotate, { background: white })
    .extract(page.crop)
    .linear(page.contrast, 128 - 128 * page.contrast);
