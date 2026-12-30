// The book written as a PDF (pdfkit: each page a PNG at its own size in points) or a DjVu (each page by c44, or by
// cjb2 in black and white as the book's `djvu` says, then joined by djvm), its pages straightened, turned, cropped
// and their contrast changed a few at a time (pages.ts `renderPage`, work.ts), how far told, stopped when asked.
import {createWriteStream, promises as fs} from "node:fs";
import {tmpdir} from "node:os";
import {basename, join} from "node:path";
import {finished} from "node:stream/promises";
import pdfkit from "pdfkit";
import sharp, {type Sharp} from "sharp";
import {processPages, type ProcessPage} from "../native/logic.ts";
import type {Book, DjvuEncoding, ExportFormat, ExportResult} from "../native/types.ts";
import {renderPage} from "./pages.ts";
import {findTools, runTool} from "./tools.ts";
import {inOrder} from "./work.ts";

interface ExportJob {
  tmpPath: string;
  /** PDFKit's default font, so it does not try to load its bundled Helvetica. */
  fontPath: string;
  book: Book;
  aborted: () => boolean;
  /** how many pages are done */
  progress: (done: number) => void;
}

/** the job's pages rendered a few at a time, added in order, how many are done told */
const renderInOrder = <T>(
  job: ExportJob,
  render: (page: ProcessPage, idx: number) => Promise<T>,
  add: (result: T, page: ProcessPage) => void,
  stop: () => boolean = job.aborted,
) => inOrder(processPages(job.book), render, add, stop, job.progress);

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
      job,
      async (page) => (await renderPage(job.tmpPath, page)).png().toBuffer(),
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

/** what encodes a page: the program, its own arguments, and the image as it reads it */
const encoders: Record<
  DjvuEncoding,
  {tool: "c44" | "cjb2"; args: string[]; toInput: (image: Sharp) => Promise<Buffer>}
> = {
  color: {tool: "c44", args: [], toInput: toPnm},
  bw: {tool: "cjb2", args: [], toInput: toPbm},
  "bw-lossy": {tool: "cjb2", args: ["-lossy"], toInput: toPbm},
};

/** the resolutions the programs take: a page of more is drawn at their most, as big on paper */
const MOST_DPI = {c44: 4800, cjb2: 1200};
const LEAST_DPI = 25;

/** the DjVu's writer, once its programs are found */
const djvuWriter = async (encoding: DjvuEncoding) => {
  const {tool, args, toInput} = encoders[encoding];
  const tools = await findTools([tool, "djvm"], "DjVu export", "djvu");
  return (path: string, job: ExportJob) =>
    writeDjvu(path, job, tools.djvm, async (page, input, djvu) => {
      const dpi = Math.max(LEAST_DPI, Math.min(MOST_DPI[tool], Math.round(page.dpi)));
      const drawn = await renderPage(job.tmpPath, page);
      const width = Math.max(1, Math.round((page.crop.width * dpi) / page.dpi));
      const image = dpi < Math.round(page.dpi) ? sharp(await drawn.png().toBuffer()).resize({width}) : drawn;
      await fs.writeFile(input, await toInput(image));
      await runTool(tools[tool], ["-dpi", String(dpi), ...args, input, djvu]);
      await fs.rm(input);
    });
};

const writeDjvu = async (
  path: string,
  job: ExportJob,
  djvm: string,
  encode: (page: ProcessPage, input: string, djvu: string) => Promise<void>,
) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "kociukscan-"));
  try {
    const pageFiles: string[] = [];
    const complete = await renderInOrder(
      job,
      async (page, idx) => {
        const name = String(idx).padStart(5, "0");
        await encode(page, join(dir, `${name}.pnm`), join(dir, `${name}.djvu`));
        return `${name}.djvu`;
      },
      (file) => pageFiles.push(file),
    );
    // Relative page names keep the command line short (Windows allows 32k characters).
    if (complete) await runTool(djvm, ["-c", path, ...pageFiles], dir);
    return complete;
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
};

/**
 * Writes the book where `exportTo` says (asked only once the tools are there). The file is replaced only when every
 * page is done. Returns what was written, and where (nothing: cancelled or stopped).
 */
export const exportBook = async (
  format: ExportFormat,
  job: ExportJob,
  exportTo: (format: ExportFormat) => Promise<string | undefined>,
): Promise<(ExportResult & {path: string}) | undefined> => {
  if (!job.book.pages.length) throw new Error("There are no pages to export.");
  const write = format === "djvu" ? await djvuWriter(job.book.djvu ?? "color") : writePdf; // before the question where
  const filePath = await exportTo(format);
  if (!filePath) return;
  const partPath = `${filePath}.part`;
  try {
    const complete = await write(partPath, job);
    if (!complete) return;
    await fs.rename(partPath, filePath);
  } finally {
    await fs.rm(partPath, {force: true}).catch(() => undefined);
  }
  const {size} = await fs.stat(filePath);
  return {file: basename(filePath), bytes: size, pages: job.book.pages.length, path: filePath};
};
