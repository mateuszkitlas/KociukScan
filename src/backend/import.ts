// Pages from files, each page read from its file only when its turn comes (a book of hundreds of pages is never
// in memory whole): an image as it is; a PDF's pages with Poppler, a DjVu's with DjVuLibre, at their own
// resolution and without loss. A scanned PDF page (one image filling it) is taken out as the PDF stores it (a JPEG
// stays the same JPEG), once it is seen to look as the page does; any other PDF page is drawn at the resolution of its
// images.
import {promises as fs} from "node:fs";
import {tmpdir} from "node:os";
import {basename, extname, join} from "node:path";
import sharp from "sharp";
import type {Page} from "../native/types.ts";
import {idToPng, idToThumbnail, idToView} from "../native/utils.ts";
import {ownDpi, savePage} from "./pages.ts";
import {findTools, runTool} from "./tools.ts";
import {inOrder} from "./work.ts";

export interface ImportProgress {
  file: string;
  done: number;
  total: number;
}

export interface ImportJob {
  tmpPath: string;
  /** the file's name as the user knows it (none: its path's) */
  name?: string;
  /** the resolution of a page that does not say its own */
  dpi: number;
  aborted: () => boolean;
  /** a page imported, in the files' order */
  add: (page: Page) => void;
  progress: (progress: ImportProgress) => void;
}

const importFormats = {
  pdf: ["pdf"],
  djvu: ["djvu", "djv"],
  image: ["png", "jpg", "jpeg", "tif", "tiff", "webp", "gif", "avif"],
};

type Kind = keyof typeof importFormats;

/** a sent file's kind, all that is used of its name (none: a photo's) */
export const extensionOf = (name: string) => name.match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toLowerCase() ?? "jpg";

const kindOf = (path: string): Kind => {
  const extension = extname(path).slice(1).toLowerCase();
  return importFormats.pdf.includes(extension) ? "pdf" : importFormats.djvu.includes(extension) ? "djvu" : "image";
};

/** a page as read from its file: the image to store and its resolution */
type Read = {image: Uint8Array; dpi?: number};

/** a file's pages: how many, and one of them read (its temporary files in `dir`, named after `name`) */
type Source = {count: number; read: (idx: number, dir: string, name: string) => Promise<Read>};

const files = async (dir: string, name: string) =>
  (await fs.readdir(dir)).filter((file) => file.startsWith(name)).map((file) => join(dir, file));

const takeFile = async (path: string) => {
  const data = await fs.readFile(path);
  await fs.rm(path, {force: true});
  return new Uint8Array(data);
};

/** a PNG of the image, turned by `rotate` degrees; grey and black-and-white stay one channel (sharp's default is RGB) */
const asPng = async (input: Uint8Array, rotate = 0) => {
  const {channels} = await sharp(input).metadata();
  const image = sharp(input).rotate(rotate);
  return (channels !== undefined && channels <= 2 ? image.toColourspace("b-w") : image).png().toBuffer();
};

// ---------- PDF (Poppler: pdfinfo, pdfimages, pdftoppm) ----------

type PdfPage = {width: number; height: number; rotate: number};
type PdfImage = {page: number; type: string; width: number; height: number; color: string; ppi: number};

/** `pdfinfo -f 1 -l N`: each page's size in points (before its rotation) and rotation */
const pdfPages = (info: string, count: number) => {
  const pages: PdfPage[] = Array.from({length: count}, () => ({width: 0, height: 0, rotate: 0}));
  for (const [, n, w, h] of info.matchAll(/^Page\s+(\d+) size:\s+([\d.]+) x ([\d.]+) pts/gm))
    Object.assign(pages[Number(n) - 1] ?? {}, {width: Number(w), height: Number(h)});
  for (const [, n, r] of info.matchAll(/^Page\s+(\d+) rot:\s+(\d+)/gm))
    Object.assign(pages[Number(n) - 1] ?? {}, {rotate: ((Number(r) % 360) + 360) % 360});
  return pages;
};

/** `pdfimages -list`: every image, the page it is on, its size in pixels and its resolution as placed */
const pdfImages = (list: string): PdfImage[] =>
  list
    .split("\n")
    .slice(2)
    .map((line) => line.trim().split(/\s+/))
    .filter((cols) => cols.length >= 14 && /^\d+$/.test(cols[0]))
    .map((cols) => ({
      page: Number(cols[0]),
      type: cols[2],
      width: Number(cols[3]),
      height: Number(cols[4]),
      color: cols[5],
      ppi: Math.max(Number(cols[12]) || 0, Number(cols[13]) || 0),
    }));

/** the resolution a page drawn is compared with its image at, and how far apart a pixel may be: a scan drawn by Poppler
 * and one made smaller by sharp differ by up to 32 of 255, a scan with a short note or a thin line over it by 66 */
const COMPARED_DPI = 75;
const COMPARED_APART = 48;

/** whether the image (as the page would show it) looks as the page drawn at COMPARED_DPI (a PNG's bytes) */
const looksAs = async (image: Uint8Array, drawn: Uint8Array) => {
  const {width, height} = await sharp(drawn).metadata();
  // blurred, as each draws the edges its own way
  const pixels = async (input: Uint8Array) => {
    const {data, info} = await sharp(input)
      .autoOrient()
      .flatten({background: "#ffffff"})
      .resize({width, height, fit: "fill", kernel: "linear"})
      .toColourspace("srgb")
      .raw()
      .toBuffer({resolveWithObject: true});
    const {channels} = info;
    return sharp(data, {raw: {width, height, channels}}).blur(1.5).toColourspace("srgb").raw().toBuffer();
  };
  const [a, b] = await Promise.all([pixels(image), pixels(drawn)]);
  return a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) <= COMPARED_APART);
};

/** whether an image has no colour (looked for in a smaller copy: its channels, the same all over, stay the same) */
const colourless = async (image: Uint8Array) => {
  const {data, info} = await sharp(image)
    .resize({width: 1000, withoutEnlargement: true})
    .raw()
    .toBuffer({resolveWithObject: true});
  if (info.channels < 3) return true;
  for (let i = 0; i < data.length; i += info.channels)
    if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) return false;
  return true;
};

/** the most pixels sharp takes in an image */
const MOST_PIXELS = 0x3fff ** 2;

const near = (a: number, b: number) => Math.abs(a - b) <= 0.02 * Math.max(a, b);

const pdfSource = async (path: string, file: string, fallbackDpi: number): Promise<Source> => {
  const tools = await findTools(["pdfinfo", "pdfimages", "pdftoppm"], "PDF import", "pdf");
  const count = Number((await runTool(tools.pdfinfo, [path])).match(/^Pages:\s+(\d+)/m)?.[1] ?? 0);
  if (!count) throw new Error(`${file} has no pages.`);
  const pages = pdfPages(await runTool(tools.pdfinfo, ["-f", "1", "-l", String(count), path]), count);
  const images = pdfImages(await runTool(tools.pdfimages, ["-list", path]));
  return {
    count,
    read: async (idx, dir, name) => {
      const n = String(idx + 1);
      /** the page as it shows (within its crop box, as every viewer has it) */
      const draw = async (dpi: number) => {
        const out = join(dir, `${name}drawn`);
        const which = ["-r", String(dpi), "-f", n, "-l", n, "-png", "-singlefile", "-cropbox"];
        await runTool(tools.pdftoppm, [...which, path, out]);
        return takeFile(`${out}.png`);
      };
      const page = pages[idx];
      const onPage = images.filter((image) => image.page === idx + 1);
      const pictures = onPage.filter((image) => image.type === "image");
      const scan = pictures.length === 1 && onPage.length === 1 && page.width > 0 ? pictures[0] : undefined;
      // the image fills the page: its resolution as placed is the page's size in its pixels
      const dpi = scan && Math.round((scan.width * 72) / page.width);
      if (scan && dpi && near(dpi, (scan.height * 72) / page.height) && near(dpi, scan.ppi)) {
        // as stored: a JPEG as the same JPEG, anything else decoded into a PNG (a CMYK JPEG too: which way round its
        // inks are only the PDF says)
        const jpeg = scan.color === "cmyk" ? [] : ["-j"];
        await runTool(tools.pdfimages, ["-png", ...jpeg, "-f", n, "-l", n, path, join(dir, name)]);
        const [taken] = await files(dir, name);
        if (!taken) throw new Error(`pdfimages gave nothing for page ${n} of ${file}`);
        const stored = await takeFile(taken);
        // the page turned by the PDF: the image too (then a PNG, so nothing is lost)
        const image = page.rotate ? await asPng(stored, page.rotate) : stored;
        // text over it, the image turned or its colours inverted by the PDF: only the page drawn tells
        if (await looksAs(image, await draw(COMPARED_DPI))) return {image, dpi};
      }
      // drawn as it shows, at its images' resolution
      const wanted = Math.min(1200, Math.max(72, ...pictures.map((image) => image.ppi), fallbackDpi));
      const most = 72 * Math.sqrt(MOST_PIXELS / (page.width * page.height || 1));
      const drawDpi = wanted < most ? Math.round(wanted) : Math.max(1, Math.floor(most) - 1);
      const drawn = await draw(drawDpi);
      const gray = pictures.length > 0 && pictures.every((image) => image.color === "gray");
      const image =
        gray && (await colourless(drawn)) ? await sharp(drawn).toColourspace("b-w").png().toBuffer() : drawn;
      return {image, dpi: drawDpi};
    },
  };
};

// ---------- DjVu (DjVuLibre: djvused, ddjvu) ----------

const djvuSource = async (path: string, file: string): Promise<Source> => {
  const tools = await findTools(["djvused", "ddjvu"], "DjVu import", "djvu");
  const count = Number((await runTool(tools.djvused, ["-e", "n", path])).trim());
  if (!count) throw new Error(`${file} has no pages.`);
  return {
    count,
    read: async (idx, dir, name) => {
      // the page at its full resolution, which the TIFF carries
      const tiff = join(dir, `${name}.tiff`);
      await runTool(tools.ddjvu, ["-format=tiff", `-page=${idx + 1}`, path, tiff]);
      const data = await takeFile(tiff);
      const {density} = await sharp(data).metadata();
      return {image: await asPng(data), dpi: density ? Math.round(density) : undefined};
    },
  };
};

/** what a page shows as it is; another format (a TIFF from a scanner) is made a PNG */
const SHOWN = ["jpeg", "png", "webp", "gif", "avif"];

/** an image: one page, but a TIFF's each its own (sharp's `page`), without the small copy some keep of a photo */
const imageSource = async (path: string): Promise<Source> => {
  const longest = async (page: number) => {
    const {width, height} = await sharp(path, {page}).metadata();
    return Math.max(width, height);
  };
  // one that cannot be read says so in its turn
  const {format, pages = 1} = await sharp(path)
    .metadata()
    .catch(() => ({format: undefined, pages: 1}));
  const indexes = [0];
  if (format === "tiff" && pages > 1) {
    const first = await longest(0);
    for (let page = 1; page < pages; page++) {
      const side = await longest(page);
      if (side > 512 || side * 4 > first) indexes.push(page);
    }
  }
  return {
    count: indexes.length,
    read: async (idx) => {
      if (format !== "tiff") {
        const image = new Uint8Array(await fs.readFile(path));
        const {format, density} = await sharp(image).metadata();
        return {image: SHOWN.includes(format ?? "") ? image : await asPng(image), dpi: ownDpi(density)};
      }
      const page = sharp(path, {page: indexes[idx]});
      const {density} = await page.metadata();
      // turned as its tag says, which the PNG has not
      return {image: await asPng(await page.autoOrient().png().toBuffer()), dpi: ownDpi(density)};
    },
  };
};

/** Imports the files' pages one after another (a few at a time); returns the pages that came. */
export const importFiles = async (paths: string[], job: ImportJob) => {
  // a missing tool or a broken file says so before any page comes
  const ready = await Promise.all(
    paths.map(async (path) => {
      const kind = kindOf(path);
      const file = job.name || basename(path);
      const source =
        kind === "pdf" ? pdfSource(path, file, job.dpi) : kind === "djvu" ? djvuSource(path, file) : imageSource(path);
      return {file, kind, source: await source};
    }),
  );
  const dir = await fs.mkdtemp(join(tmpdir(), "kociukscan-import-"));
  const added: Page[] = [];
  try {
    for (const {file, kind, source} of ready) {
      const indexes = Array.from({length: source.count}, (_, idx) => idx);
      // pages read ahead but not added (the import stopped): their files go
      const pending = new Set<Page>();
      job.progress({file, done: 0, total: source.count});
      try {
        const complete = await inOrder(
          indexes,
          async (idx) => {
            const {image, dpi} = await source.read(idx, dir, `p${idx}-`);
            const page = await savePage(job.tmpPath, image, dpi ?? (kind === "image" ? undefined : job.dpi));
            pending.add(page);
            return page;
          },
          (page) => {
            pending.delete(page);
            job.add(page);
            added.push(page);
          },
          job.aborted,
          (done) => job.progress({file, done, total: source.count}),
        );
        if (!complete) break;
      } finally {
        await Promise.all(
          [...pending]
            .flatMap((page) => [idToPng, idToThumbnail, idToView].map((name) => name(job.tmpPath, page.id)))
            .map((path) => fs.rm(path, {force: true})),
        );
      }
    }
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
  return added;
};
