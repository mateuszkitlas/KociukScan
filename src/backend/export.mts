import { execFile } from "child_process";
import { constants, createWriteStream, promises as fs } from "fs";
import { cpus, tmpdir } from "os";
import { basename, delimiter, join } from "path";
import { finished } from "stream/promises";
import { promisify } from "util";
import { dialog } from "electron";
import open from "open";
import pdfkit from "pdfkit";
import { Sharp } from "sharp";
import { ProcessPage, processPages } from "../native/logic.mjs";
import { Book, ExportFormat } from "../native/types.mjs";
import { has, toError } from "../native/utils.mjs";
import { broadcast } from "./broadcast.mjs";
import { renderPage } from "./pages.mjs";

interface ExportJob {
  tmpPath: string;
  /** PDFKit's default font, so it does not try to load its bundled Helvetica. */
  fontPath: string;
  book: Book;
  aborted: () => boolean;
}

const formats: Record<ExportFormat, { name: string; extension: string }> = {
  pdf: { name: "PDF document", extension: "pdf" },
  djvu: { name: "DjVu document", extension: "djvu" },
};

// sharp works on libuv's 4 threads; for DjVu each page also runs its own c44 process.
const parallelPages = Math.max(1, Math.min(4, cpus().length - 1));

/**
 * Renders pages, `parallelPages` at a time, and hands the results to `add` in page order.
 * Returns false when `stop` ended it early.
 */
const renderInOrder = async <T,>(
  pages: ProcessPage[],
  render: (page: ProcessPage, idx: number) => Promise<T>,
  add: (result: T, page: ProcessPage) => void,
  stop: () => boolean,
) => {
  const queue: Promise<T>[] = [];
  let next = 0;
  const startNext = () => {
    if (next >= pages.length) return;
    const idx = next++;
    const result = render(pages[idx], idx);
    result.catch(() => undefined); // awaited in order below, so a failure ahead is not unhandled
    queue.push(result);
  };
  try {
    for (let i = 0; i < parallelPages; i++) startNext();
    for (let idx = 0; idx < pages.length; idx++) {
      if (stop()) return false;
      add(await (queue.shift() as Promise<T>), pages[idx]);
      startNext();
      broadcast("exportProgress", idx + 1);
    }
    return true;
  } finally {
    await Promise.allSettled(queue);
  }
};

const writePdf = async (path: string, job: ExportJob) => {
  const doc = new pdfkit({ autoFirstPage: false, font: job.fontPath });
  const out = createWriteStream(path);
  const written = finished(out);
  written.catch(() => undefined); // awaited below
  doc.pipe(out);
  try {
    const complete = await renderInOrder(
      processPages(job.book),
      page => renderPage(job.tmpPath, page).png().toBuffer(),
      (png, { crop }) => doc.addPage({ margin: 0, size: [crop.width, crop.height] }).image(png),
      () => job.aborted() || out.errored !== null,
    );
    doc.end();
    await written;
    return complete;
  } finally {
    out.destroy();
  }
};

// Apps started from the desktop get a short PATH, and the DjVuLibre installer leaves it alone.
const extraToolDirs: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ["/opt/homebrew/bin", "/usr/local/bin"],
  win32: ["C:\\Program Files\\DjVuLibre", "C:\\Program Files (x86)\\DjVuLibre"],
};

const findTool = async (name: string) => {
  const file = process.platform === "win32" ? `${name}.exe` : name;
  const dirs = [
    ...(process.env.PATH ?? "").split(delimiter),
    ...(extraToolDirs[process.platform] ?? []),
  ];
  for (const dir of dirs.filter(Boolean)) {
    const path = join(dir, file);
    if (
      await fs.access(path, constants.X_OK).then(
        () => true,
        () => false,
      )
    )
      return path;
  }
};

const findDjvuTools = async () => {
  const [c44, djvm] = await Promise.all([findTool("c44"), findTool("djvm")]);
  if (!c44 || !djvm) {
    throw new Error(
      "DjVu export needs DjVuLibre. Install it and try again: " +
        "sudo apt install djvulibre-bin (Linux), brew install djvulibre (macOS) " +
        "or the DjVuLibre installer (Windows).",
    );
  }
  return { c44, djvm };
};

const execFileAsync = promisify(execFile);
const runTool = async (path: string, args: string[], cwd?: string) => {
  try {
    await execFileAsync(path, args, { cwd });
  } catch (e) {
    const stderr = has(e, "stderr", "string") ? e.stderr.trim() : "";
    throw new Error(`${basename(path)} failed: ${stderr || toError(e).message}`);
  }
};

/** Encodes the image as binary PGM (grayscale) or PPM (color), which c44 reads. */
const toPnm = async (image: Sharp) => {
  const { channels } = await image.metadata();
  if (channels !== undefined && channels <= 2) image.toColourspace("b-w");
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 1 && info.channels !== 3) {
    throw new Error(`Unexpected ${info.channels}-channel page image`);
  }
  const header = `P${info.channels === 1 ? 5 : 6}\n${info.width} ${info.height}\n255\n`;
  return Buffer.concat([Buffer.from(header, "ascii"), data]);
};

const writeDjvu = async (
  path: string,
  job: ExportJob,
  tools: Awaited<ReturnType<typeof findDjvuTools>>,
) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "kociukscan-"));
  try {
    const pageFiles: string[] = [];
    const complete = await renderInOrder(
      processPages(job.book),
      async (page, idx) => {
        const name = String(idx).padStart(5, "0");
        const pnm = join(dir, `${name}.pnm`);
        await fs.writeFile(pnm, await toPnm(renderPage(job.tmpPath, page)));
        await runTool(tools.c44, ["-dpi", String(job.book.dpi), pnm, join(dir, `${name}.djvu`)]);
        await fs.rm(pnm);
        return `${name}.djvu`;
      },
      file => pageFiles.push(file),
      job.aborted,
    );
    // Relative page names keep the command line short (Windows allows 32k characters).
    if (complete) await runTool(tools.djvm, ["-c", path, ...pageFiles], dir);
    return complete;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
};

/**
 * Asks where to save the book and writes it there. The file is replaced only when every page
 * is done, and then opened in the default viewer.
 */
export const exportBook = async (format: ExportFormat, job: ExportJob) => {
  if (!job.book.pages.length) throw new Error("There are no pages to export.");
  const djvuTools = format === "djvu" ? await findDjvuTools() : undefined; // before the dialog
  const { name, extension } = formats[format];
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: `Book.${extension}`,
    filters: [{ name, extensions: [extension, extension.toUpperCase()] }],
  });
  if (canceled || !filePath) return;
  const partPath = `${filePath}.part`;
  try {
    const complete = djvuTools
      ? await writeDjvu(partPath, job, djvuTools)
      : await writePdf(partPath, job);
    if (!complete) return;
    await fs.rename(partPath, filePath);
  } finally {
    await fs.rm(partPath, { force: true }).catch(() => undefined);
  }
  await open(filePath);
};
