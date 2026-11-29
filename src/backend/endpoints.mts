import { promises as fs } from "fs";
import { join } from "path";
import { ipcMain } from "electron";
import * as STB from "scanner-to-buffer";
import { Book, ExportFormat } from "../native/types.mjs";
import { AnyFun, SRecord, registerEndpoints, sleep } from "../native/utils.mjs";
import { broadcast } from "./broadcast.mjs";
import { exportBook } from "./export.mjs";
import { jsonFile } from "./files.mjs";
import { createMissingThumbnails, savePage } from "./pages.mjs";

type State = {
  scanning?: "many" | "one";
  abortExport: boolean;
  book: Book;
};

const state: State = {
  abortExport: false,
  book: {
    delay: 5,
    pages: [],
    width: 400,
    height: 400,
    dpi: 200,
    color: { contrast: 1 },
  },
};

// Page ids are also file names, so they stay unique when pages come in the same millisecond.
let lastId = 0;
const newId = () => (lastId = Math.max(Date.now(), lastId + 1));

const endpoints = async (app: Electron.App) => {
  const rootPath = app.getAppPath();
  const tmpPath = join(rootPath, "tmp");
  await fs.mkdir(tmpPath, { recursive: true });
  const bookFile = jsonFile<Book>(join(tmpPath, "book.json"));
  const save = (image: Uint8Array) => savePage(tmpPath, newId(), image);
  const scan = (device?: string) => STB.scan({ dpi: state.book.dpi, format: "png", device });

  return {
    init: async () => {
      state.book = await bookFile.load(state.book);
      createMissingThumbnails(tmpPath, state.book.pages).catch(e =>
        console.error("Could not create missing thumbnails", e),
      );
      return {
        tmpPath,
        book: state.book,
      };
    },
    scanFromFiles: (images: Uint8Array[]) => Promise.all(images.map(image => save(image))),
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
          const image = await scan(device);
          if (state.scanning !== "many") break;
          broadcast("newPage", await save(image));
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
