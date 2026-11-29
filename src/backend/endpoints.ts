import {promises as fs} from "node:fs";
import {join} from "node:path";
import {dialog, ipcMain} from "electron";
import * as STB from "scanner-to-buffer";
import type {Book, ExportFormat} from "../native/types.ts";
import {type AnyFun, type SRecord, registerEndpoints, sleep} from "../native/utils.ts";
import {broadcast} from "./broadcast.ts";
import {exportBook} from "./export.ts";
import {jsonFile} from "./files.ts";
import {importFiles, importFormats} from "./import.ts";
import {createMissingThumbnails, savePage} from "./pages.ts";

type State = {
  scanning?: "many" | "one";
  abortExport: boolean;
  abortImport: boolean;
  book: Book;
};

const state: State = {
  abortExport: false,
  abortImport: false,
  book: {
    delay: 5,
    pages: [],
    width: 400,
    height: 400,
    dpi: 200,
    color: {contrast: 1},
  },
};

/** the files to import, chosen in the system's dialog */
const askFiles = async () => {
  const all = Object.values(importFormats).flat();
  const {canceled, filePaths} = await dialog.showOpenDialog({
    title: "Import pages",
    properties: ["openFile", "multiSelections"],
    filters: [
      {name: "PDF, DjVu or images", extensions: [...all, ...all.map((e) => e.toUpperCase())]},
      {name: "PDF", extensions: importFormats.pdf},
      {name: "DjVu", extensions: importFormats.djvu},
      {name: "Images", extensions: importFormats.image},
    ],
  });
  return canceled ? [] : filePaths;
};

const endpoints = async (app: Electron.App) => {
  const rootPath = app.getAppPath();
  const tmpPath = join(rootPath, "tmp");
  await fs.mkdir(tmpPath, {recursive: true});
  const bookFile = jsonFile<Book>(join(tmpPath, "book.json"));
  /** a page from the scanner, which says the resolution it was scanned at */
  const scan = async (device?: string) => {
    const dpi = state.book.dpi;
    return {image: await STB.scan({dpi, format: "png", device}), dpi};
  };
  const save = ({image, dpi}: {image: Uint8Array; dpi: number}) => savePage(tmpPath, image, dpi);

  return {
    init: async () => {
      state.book = await bookFile.load(state.book);
      createMissingThumbnails(tmpPath, state.book.pages).catch((e) =>
        console.error("Could not create missing thumbnails", e),
      );
      return {
        tmpPath,
        book: state.book,
      };
    },
    /** pages from files (none given: the user chooses them), told to the page one by one as they come */
    importFiles: async (paths?: string[]) => {
      state.abortImport = false;
      const files = paths?.length ? paths : await askFiles();
      if (!files.length) return 0;
      return importFiles(files, {
        tmpPath,
        dpi: state.book.dpi,
        aborted: () => state.abortImport,
        add: (page) => broadcast("importedPage", page),
        progress: (progress) => broadcast("importProgress", progress),
      });
    },
    abortImport: () => (state.abortImport = true),
    scanOne: async (device?: string) => {
      if (state.scanning) throw "already scanning";
      state.scanning = "one";
      try {
        return await save(await scan(device));
      } finally {
        state.scanning = undefined;
      }
    },
    scanMany: async (device?: string) => {
      if (state.scanning) throw "already scanning";
      state.scanning = "many";
      try {
        while (state.scanning === "many") {
          const scanned = await scan(device);
          if (state.scanning !== "many") break;
          broadcast("newPage", await save(scanned));
          await sleep(state.book.delay);
        }
      } finally {
        state.scanning = undefined;
      }
    },
    scanAbort: () => (state.scanning = undefined),
    exportBook: (format: ExportFormat) => {
      state.abortExport = false;
      return exportBook(format, {
        tmpPath,
        fontPath: join(rootPath, "blank.ttf"),
        book: state.book,
        aborted: () => state.abortExport,
      });
    },
    abortExport: () => (state.abortExport = true),
    listDevices: STB.list,
    setBook: (book: Book) => {
      state.book = book;
      bookFile.save(book);
    },
    closeApp: async () => {
      await bookFile.saved();
      app.exit();
    },
  } satisfies SRecord<AnyFun>;
};

export const registerMainEndpoints = async (app: Electron.App) =>
  registerEndpoints({
    add: (channel, listener) => ipcMain.handle(channel, listener),
    endpoints: await endpoints(app),
  });

export type MainEndpoints = Awaited<ReturnType<typeof endpoints>>;
