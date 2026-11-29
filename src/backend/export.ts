import {createWriteStream, promises as fs} from "node:fs";
import {tmpdir} from "node:os";
import {basename, join} from "node:path";
import {finished} from "node:stream/promises";
import {dialog} from "electron";
import open from "open";
import pdfkit from "pdfkit";
import type {Sharp} from "sharp";
import {processPages, type ProcessPage} from "../native/logic.ts";
import type {Book, DjvuEncoding, ExportFormat, ExportResult} from "../native/types.ts";
import {broadcast} from "./broadcast.ts";
import {renderPage} from "./pages.ts";
import {findTools, runTool} from "./tools.ts";
import {inOrder} from "./work.ts";

interface ExportJob {
  tmpPath: string;
  /** PDFKit's default font, so it does not try to load its bundled Helvetica. */
  fontPath: string;
  book: Book;
  aborted: () => boolean;
}

const formats: Record<ExportFormat, {name: string; extension: string}> = {
  pdf: {name: "PDF document", extension: "pdf"},
  djvu: {name: "DjVu document", extension: "djvu"},
};

/** pages rendered a few at a time, added in order, each told to the page */
const renderInOrder = <T>(
  pages: ProcessPage[],
  render: (page: ProcessPage, idx: number) => Promise<T>,
  add: (result: T, page: ProcessPage) => void,
  stop: () => boolean,
) => inOrder(pages, render, add, stop, (done) => broadcast("exportProgress", done));

/** a page's size in points (1/72 inch), from its pixels and resolution */
const points = (pixels: number, dpi: number) => (pixels * 72) / dpi;

const writePdf = async (path: string, job: ExportJob) => {
  const doc = new pdfkit({autoFirstPage: false, font: job.fontPath});
  const out = createWriteStream(path);
  const written = finished(out);
  written.catch(() => undefined); // awaited below
  doc.pipe(out);
  try {
    const complete = await renderInOrder(
      processPages(job.book),
      (page) => renderPage(job.tmpPath, page).png().toBuffer(),
      (png, {crop, dpi}) => {
        const [width, height] = [points(crop.width, dpi), points(crop.height, dpi)];
        doc.addPage({margin: 0, size: [width, height]}).image(png, 0, 0, {width, height});
      },
      () => job.aborted() || out.errored !== null,
    );
    doc.end();
    await written;
    return complete;
  } finally {
    out.destroy();
  }
};

/** Encodes the image as binary PGM (grayscale) or PPM (color), which c44 reads. */
const toPnm = async (image: Sharp) => {
  const {channels} = await image.metadata();
  if (channels !== undefined && channels <= 2) image.toColourspace("b-w");
  const {data, info} = await image.raw().toBuffer({resolveWithObject: true});
  if (info.channels !== 1 && info.channels !== 3) {
    throw new Error(`Unexpected ${info.channels}-channel page image`);
  }
  const header = `P${info.channels === 1 ? 5 : 6}\n${info.width} ${info.height}\n255\n`;
  return Buffer.concat([Buffer.from(header, "ascii"), data]);
};

/** Encodes the image as a binary PBM, black where it is darker than the middle grey, which cjb2 reads. */
const toPbm = async (image: Sharp) => {
  const {data, info} = await image.toColourspace("b-w").raw().toBuffer({resolveWithObject: true});
  const {width, height} = info;
  const row = Math.ceil(width / 8);
  const bits = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const line = y * width;
    for (let x = 0; x < width; x++) if (data[line + x] < 128) bits[y * row + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return Buffer.concat([Buffer.from(`P4\n${width} ${height}\n`, "ascii"), bits]);
};

const djvuTools = (encoding: DjvuEncoding) =>
  encoding === "color"
    ? findTools(["c44", "djvm"], "DjVu export", "djvu")
    : findTools(["cjb2", "djvm"], "DjVu export", "djvu");

const writeDjvu = async (
  path: string,
  job: ExportJob,
  encoding: DjvuEncoding,
  tools: Partial<Record<"c44" | "cjb2" | "djvm", string>>,
) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "kociukscan-"));
  try {
    const pageFiles: string[] = [];
    const complete = await renderInOrder(
      processPages(job.book),
      async (page, idx) => {
        const name = String(idx).padStart(5, "0");
        const djvu = join(dir, `${name}.djvu`);
        const dpi = String(Math.round(page.dpi));
        if (encoding === "color") {
          const pnm = join(dir, `${name}.pnm`);
          await fs.writeFile(pnm, await toPnm(renderPage(job.tmpPath, page)));
          await runTool(tools.c44 as string, ["-dpi", dpi, pnm, djvu]);
          await fs.rm(pnm);
        } else {
          const pbm = join(dir, `${name}.pbm`);
          await fs.writeFile(pbm, await toPbm(renderPage(job.tmpPath, page)));
          await runTool(tools.cjb2 as string, ["-dpi", dpi, ...(encoding === "bw-lossy" ? ["-lossy"] : []), pbm, djvu]);
          await fs.rm(pbm);
        }
        return `${name}.djvu`;
      },
      (file) => pageFiles.push(file),
      job.aborted,
    );
    // Relative page names keep the command line short (Windows allows 32k characters).
    if (complete) await runTool(tools.djvm as string, ["-c", path, ...pageFiles], dir);
    return complete;
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
};

/**
 * Asks where to save the book and writes it there. The file is replaced only when every page is done, and then
 * opened in the default viewer. Returns what was written (nothing: cancelled or stopped).
 */
export const exportBook = async (format: ExportFormat, job: ExportJob): Promise<ExportResult | undefined> => {
  if (!job.book.pages.length) throw new Error("There are no pages to export.");
  const encoding = job.book.djvu ?? "color";
  const tools = format === "djvu" ? await djvuTools(encoding) : undefined; // before the dialog
  const {name, extension} = formats[format];
  const {canceled, filePath} = await dialog.showSaveDialog({
    defaultPath: `Book.${extension}`,
    filters: [{name, extensions: [extension, extension.toUpperCase()]}],
  });
  if (canceled || !filePath) return;
  const partPath = `${filePath}.part`;
  try {
    const complete = tools ? await writeDjvu(partPath, job, encoding, tools) : await writePdf(partPath, job);
    if (!complete) return;
    await fs.rename(partPath, filePath);
  } finally {
    await fs.rm(partPath, {force: true}).catch(() => undefined);
  }
  const {size} = await fs.stat(filePath);
  await open(filePath);
  return {file: basename(filePath), bytes: size, pages: job.book.pages.length};
};
