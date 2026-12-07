// What the app does on the computer, the same in the Electron app and in the launcher's server: the book kept in
// `dataPath`, scanning (the computer's scanners), importing, exporting, and what was done counted (stats.json). Each host gives it what differs: how the
// pages hear of things (`send`) and where an export goes (`exportTo`: Electron asks with its dialog, the server
// writes into its exports folder).
import {promises as fs} from "node:fs";
import {join} from "node:path";
import * as STB from "scanner-to-buffer";
import type {RendererEndpoints} from "../frontend/endpoints.ts";
import type {Book, ExportFormat, Page} from "../native/types.ts";
import {count, readStats, type ImportSource, type Stats, type Tally} from "../native/stats.ts";
import {genBroadcast, sleep, toError} from "../native/utils.ts";
import {exportBook} from "./export.ts";
import {jsonFile} from "./files.ts";
import {importFiles} from "./import.ts";
import {createMissingThumbnails, savePage} from "./pages.ts";

export interface ServiceHost {
  /** where the book (book.json) and its pages' images are kept */
  dataPath: string;
  /** PDFKit's default font, so it does not try to load its bundled Helvetica */
  fontPath: string;
  /** tells every page */
  send: (channel: string, ...args: unknown[]) => void;
  /** where an export is written (undefined: none, cancelled) */
  exportTo: (format: ExportFormat) => Promise<string | undefined>;
}

const newBook = (): Book => ({delay: 5, pages: [], width: 400, height: 400, dpi: 200, color: {contrast: 1}});

export const createService = async (host: ServiceHost) => {
  const {dataPath} = host;
  const broadcast = genBroadcast<RendererEndpoints>(host.send);
  const state = {
    scanning: undefined as "many" | "one" | undefined,
    abortExport: false,
    abortImport: false,
    book: newBook(),
  };
  await fs.mkdir(dataPath, {recursive: true});
  const bookFile = jsonFile<Book>(join(dataPath, "book.json"));
  state.book = await bookFile.load(state.book);
  const statsFile = jsonFile<unknown>(join(dataPath, "stats.json"));
  let stats = readStats(await statsFile.load(undefined));
  const tally = (add: Partial<Tally>) => {
    stats = count(stats, add);
    statsFile.save(stats);
  };
  createMissingThumbnails(dataPath, state.book.pages).catch((e) =>
    console.error("Could not create missing thumbnails", e),
  );

  /** an image from the computer's scanner, and the resolution it was scanned at */
  const scan = async (device?: string) => {
    const dpi = state.book.dpi;
    try {
      return {image: await STB.scan({dpi, format: "png", device}), dpi};
    } catch (e) {
      // scanimage with no scanner says only that it does not know the scanner's options
      const said = toError(e).message.trim();
      throw new Error(`No scanner scanned on the computer: is it plugged in and on? (${said})`);
    }
  };
  const save = ({image, dpi}: {image: Uint8Array; dpi: number}) => {
    tally({scanned: 1});
    return savePage(dataPath, image, dpi);
  };

  /** the book kept and told to every page but `from` (the page that changed it) */
  const keep = (book: Book, from?: string) => {
    state.book = book;
    bookFile.save(book);
    broadcast("book", book, from);
  };

  // Pages come here (scanned, imported, from a phone's camera) and go into the book at once, whether a page is
  // open or not; each page hears of them. Until a page sends a book that has them, they are kept in it whatever it
  // sends: one that had not heard of them yet would leave them out.
  const fresh = new Map<number, Page>();
  const addPage = (page: Page, scanned = false) => {
    fresh.set(page.id, page);
    state.book = {...state.book, pages: [...state.book.pages, page]};
    bookFile.save(state.book);
    broadcast("pageAdded", page, scanned);
  };

  return {
    init: async () => ({tmpPath: dataPath, book: state.book}),
    /** the files' pages (paths on this computer), each told to the pages as it comes; how many came */
    importFiles: (paths: string[], from: ImportSource = "file") => {
      state.abortImport = false;
      return importFiles(paths, {
        tmpPath: dataPath,
        dpi: state.book.dpi,
        aborted: () => state.abortImport,
        add: (page) => {
          tally(from === "camera" ? {photographed: 1} : {imported: 1});
          addPage(page);
        },
        progress: (progress) => broadcast("importProgress", progress),
      });
    },
    abortImport: () => void (state.abortImport = true),
    /** a page from the scanner, added to the book (`add` false: only made, for a page scanned again) */
    scanOne: async (device?: string, add = true) => {
      if (state.scanning) throw new Error("The scanner is busy.");
      state.scanning = "one";
      const start = Date.now();
      try {
        const page = await save(await scan(device));
        if (add) addPage(page, true);
        return page;
      } finally {
        tally({scanningMs: Date.now() - start});
        state.scanning = undefined;
      }
    },
    scanMany: async (device?: string) => {
      if (state.scanning) throw new Error("The scanner is busy.");
      state.scanning = "many";
      const start = Date.now();
      try {
        while (state.scanning === "many") {
          const scanned = await scan(device);
          // stopped while it scanned: that page is not wanted
          if (state.scanning !== "many") break;
          addPage(await save(scanned), true);
          await sleep(state.book.delay);
        }
      } finally {
        tally({scanningMs: Date.now() - start});
        state.scanning = undefined;
      }
    },
    scanAbort: () => void (state.scanning = undefined),
    /** the book written where the host says; what was written, and where (none: cancelled or stopped) */
    exportBook: async (format: ExportFormat) => {
      state.abortExport = false;
      const written = await exportBook(
        format,
        {
          tmpPath: dataPath,
          fontPath: host.fontPath,
          book: state.book,
          aborted: () => state.abortExport,
          progress: (done) => broadcast("exportProgress", done),
        },
        host.exportTo,
      );
      if (written) tally({[format]: 1, exportedPages: written.pages});
      return written;
    },
    abortExport: () => void (state.abortExport = true),
    listDevices: () => STB.list(),
    /** what was done, counted */
    stats: (): Stats => stats,
    /** the book as a page changed it, kept and told to the others (`from`: the page that changed it) */
    setBook: (book: Book, from?: string) => {
      const has = new Set(book.pages.map((page) => page.id));
      for (const id of has) fresh.delete(id);
      const missing = [...fresh.values()];
      // a page that had not heard of the newest pages: they stay, and it hears the book with them
      if (missing.length) keep({...book, pages: [...book.pages, ...missing]});
      else keep(book, from);
    },
    /** once the book is on disk */
    saved: () => Promise.all([bookFile.saved(), statsFile.saved()]).then(() => {}),
  };
};

export type Service = Awaited<ReturnType<typeof createService>>;
