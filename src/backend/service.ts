// What the app does on the computer, the same in the Electron app and in the launcher's server: the book kept in
// `dataPath`, scanning (the computer's scanners), importing, exporting, and what was done counted (stats.json). Each host gives it what differs: how the
// pages hear of things (`send`) and where an export goes (`exportTo`: Electron asks with its dialog, the server
// writes into its exports folder).
import {promises as fs} from "node:fs";
import {join} from "node:path";
import * as STB from "scanner-to-buffer";
import type {RendererEndpoints} from "../frontend/endpoints.ts";
import {newBook, type Book, type ExportFormat, type Page} from "../native/types.ts";
import {count, readStats, type ImportSource, type Stats, type Tally} from "../native/stats.ts";
import {genBroadcast, sleep, toError} from "../native/utils.ts";
import {exportBook} from "./export.ts";
import {jsonFile} from "./files.ts";
import {importFiles} from "./import.ts";
import {createMissingCopies, savePage} from "./pages.ts";
import {needScanimage} from "./tools.ts";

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

type ImportSent = {stops?: number; name?: string};

export const createService = async (host: ServiceHost) => {
  const {dataPath} = host;
  const broadcast = genBroadcast<RendererEndpoints>(host.send);
  const state = {
    scanning: false,
    exporting: false,
    abortScan: false,
    abortExport: false,
    scanningMany: false,
    /** how many times an import was stopped: each import looks for a stop since it began */
    importStops: 0,
    book: newBook(),
  };
  await fs.mkdir(dataPath, {recursive: true});
  // Each change of the book has a number, one after another, told with it and kept in book.json beside the book. A page
  // sends its book with the number of the last change it has heard of, so that one that has not heard of the newest (a
  // phone just woken) does not write over them.
  const bookFile = jsonFile<Book & {rev?: number}>(join(dataPath, "book.json"));
  const {rev: started = Date.now(), ...kept} = await bookFile.load(state.book);
  state.book = kept;
  let rev = started;
  /** the last change each page made, since the start */
  const changedBy = new Map<string | undefined, number>();
  /** the pages that came here since the start, and the change each came with */
  const added: {page: Page; rev: number}[] = [];
  const statsFile = jsonFile<unknown>(join(dataPath, "stats.json"));
  let stats = readStats(await statsFile.load(undefined));
  const tally = (add: Partial<Tally>) => {
    stats = count(stats, add);
    statsFile.save(stats);
  };
  createMissingCopies(dataPath, state.book.pages).catch((e) => console.error("Could not create missing copies", e));

  /** an image from the computer's scanner, and the resolution it was scanned at */
  const scan = async (device?: string) => {
    const dpi = state.book.dpi;
    if (process.platform === "linux") await needScanimage(); // elsewhere it scans another way, or not at all
    try {
      return {image: await STB.scan({dpi, format: "png", device}), dpi};
    } catch (e) {
      // scanimage with no scanner says only that it does not know the scanner's options
      const said = toError(e).message.trim();
      throw new Error(`No scanner scanned on the computer: is it plugged in and on? (${said})`);
    }
  };
  /** `work` with the scanner, which does one thing at a time: busy until it ends, a stopped scan's last page too */
  const withScanner = async <T>(work: () => Promise<T>) => {
    if (state.scanning) throw new Error("The scanner is busy.");
    state.scanning = true;
    state.abortScan = false;
    const start = Date.now();
    try {
      return await work();
    } finally {
      tally({scanningMs: Date.now() - start});
      state.scanning = false;
    }
  };
  const save = ({image, dpi}: {image: Uint8Array; dpi: number}) => {
    tally({scanned: 1});
    return savePage(dataPath, image, dpi);
  };

  const change = (book: Book) => {
    state.book = book;
    bookFile.save({...book, rev: ++rev});
  };

  // Pages come here (scanned, imported, from a phone's camera) and go into the book at once, whether a page is
  // open or not; each page hears of them.
  const addPage = (page: Page, scanned = false) => {
    change({...state.book, pages: [...state.book.pages, page]});
    added.push({page, rev});
    broadcast("pageAdded", page, scanned, rev);
  };

  return {
    init: async () => ({tmpPath: dataPath, book: state.book, rev, scanningMany: state.scanningMany}),
    /** the files' pages (paths on this computer), each told to the pages as it comes; those that came. `stops`:
     * `importStops` when it began, when that was before this call (a file sent first); `name`: the user's name of the
     * file, where the path is not (a file sent) */
    importFiles: (paths: string[], from: ImportSource = "file", {stops = state.importStops, name}: ImportSent = {}) =>
      importFiles(paths, {
        tmpPath: dataPath,
        name,
        dpi: state.book.dpi,
        // a camera's photo is not what "Stop importing" (another page's, maybe) is about
        aborted: () => from !== "camera" && state.importStops !== stops,
        add: (page) => {
          tally(from === "camera" ? {photographed: 1} : {imported: 1});
          addPage(page);
        },
        progress: (progress) => broadcast("importProgress", progress),
      }),
    importStops: () => state.importStops,
    abortImport: () => void state.importStops++,
    /** a page from the scanner, added to the book (`add` false: only made, for a page scanned again) */
    scanOne: (device?: string, add = true) =>
      withScanner(async () => {
        const page = await save(await scan(device));
        if (add) addPage(page, true);
        return page;
      }),
    scanMany: (device?: string) =>
      withScanner(async () => {
        state.scanningMany = true;
        try {
          while (!state.abortScan) {
            const scanned = await scan(device);
            // stopped while it scanned: that page is not wanted
            if (state.abortScan) break;
            addPage(await save(scanned), true);
            await sleep(state.book.delay);
          }
        } finally {
          state.scanningMany = false;
          broadcast("scanningMany", false);
        }
      }),
    scanAbort: () => void (state.abortScan = true),
    /** the book written where the host says; what was written, and where (none: cancelled or stopped) */
    exportBook: async (format: ExportFormat) => {
      // two at once would write the same file
      if (state.exporting) throw new Error("The book is being exported already.");
      state.exporting = true;
      state.abortExport = false;
      try {
        const written = await exportBook(
          format,
          {
            tmpPath: dataPath,
            fontPath: host.fontPath,
            book: state.book,
            aborted: () => state.abortExport,
            progress: (done) => broadcast("exportProgress", done),
          },
          async (format) => {
            const path = await host.exportTo(format);
            broadcast("exportProgress", 0); // begun only now: the user may have been long choosing where
            return path;
          },
        );
        if (written) tally({[format]: 1, exportedPages: written.pages});
        return written;
      } finally {
        state.exporting = false;
      }
    },
    abortExport: () => void (state.abortExport = true),
    listDevices: async () => {
      await needScanimage();
      return STB.list();
    },
    /** what was done, counted */
    stats: (): Stats => stats,
    /**
     * the book as a page changed it (`from`: that page; `base`: the last change it had heard of), kept and told to
     * every page. Not kept when another page changed it since: the book as it is, given back
     */
    setBook: (book: Book, from: string | undefined, base: number) => {
      const newer = [...changedBy].some(([who, at]) => who !== from && at > base);
      if (newer || !(base >= started)) return {book: state.book, rev};
      // the pages that came since stay in it
      const has = new Set(book.pages.map((page) => page.id));
      const missing = added.filter((a) => a.rev > base && !has.has(a.page.id)).map((a) => a.page);
      const whole = missing.length ? {...book, pages: [...book.pages, ...missing]} : book;
      // the same (a page added, sent back by each page that heard of it): no change
      if (JSON.stringify(whole) === JSON.stringify(state.book)) return;
      change(whole);
      changedBy.set(from, rev);
      broadcast("book", whole, from, rev);
    },
    /** once the book is on disk */
    saved: () => Promise.all([bookFile.saved(), statsFile.saved()]).then(() => {}),
  };
};

export type Service = Awaited<ReturnType<typeof createService>>;
