// The Electron app's endpoints: the service (service.ts) with the book in dist/tmp, the system's dialogs for where
// an export goes and which files to import, a file the page made imported (a camera's photo), the export opened when
// written, and the window closed.
import {promises as fs} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {dialog, ipcMain, webContents} from "electron";
import open from "open";
import type {ExportFormat} from "../native/types.ts";
import {registerEndpoints, type AnyFun, type SRecord} from "../native/utils.ts";
import {importFormats} from "./import.ts";
import type {ImportSource} from "../native/stats.ts";
import {createService} from "./service.ts";

const formats: Record<ExportFormat, {name: string; extension: string}> = {
  pdf: {name: "PDF document", extension: "pdf"},
  djvu: {name: "DjVu document", extension: "djvu"},
};

/** where the book goes, chosen in the system's dialog */
const askWhere = async (format: ExportFormat) => {
  const {name, extension} = formats[format];
  const {canceled, filePath} = await dialog.showSaveDialog({
    defaultPath: `Book.${extension}`,
    filters: [{name, extensions: [extension, extension.toUpperCase()]}],
  });
  return canceled ? undefined : filePath;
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
  // dist/: the book in dist/tmp, the font beside the main process
  const root = app.getAppPath();
  const service = await createService({
    dataPath: join(root, "tmp"),
    fontPath: join(root, "blank.ttf"),
    send: (channel, ...args) => webContents.getAllWebContents().forEach((wc) => wc.send(channel, ...args)),
    exportTo: askWhere,
  });
  return {
    ...service,
    /** pages from files (none given: chosen in the system's dialog) */
    importFiles: async (paths?: string[], from: ImportSource = "file") => {
      const files = paths?.length ? paths : await askFiles();
      return files.length ? service.importFiles(files, from) : [];
    },
    /** a file the page made, which is nowhere on this computer (a camera's photo), imported: written into a folder of
     * its own a moment, by its kind (the name's extension; the rest of it not used) */
    importBytes: async (name: string, bytes: Uint8Array, from: ImportSource = "file") => {
      const extension = name.match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toLowerCase() ?? "jpg";
      const dir = await fs.mkdtemp(join(tmpdir(), "kociukscan-made-"));
      try {
        const path = join(dir, `made.${extension}`);
        await fs.writeFile(path, bytes);
        return await service.importFiles([path], from);
      } finally {
        await fs.rm(dir, {recursive: true, force: true});
      }
    },
    /** the book written where the user says, then opened */
    exportBook: async (format: ExportFormat) => {
      const written = await service.exportBook(format);
      if (!written) return;
      await open(written.path);
      const {file, bytes, pages} = written;
      return {file, bytes, pages};
    },
    closeApp: async () => {
      await service.saved();
      app.exit();
    },
  } satisfies SRecord<AnyFun>;
};

export const registerMainEndpoints = async (app: Electron.App) =>
  registerEndpoints({
    add: (channel, listener) => ipcMain.handle(channel, listener),
    endpoints: await endpoints(app),
  });

/** what the page may call (in the launcher's server all but closeApp and importBytes: its uploads are /api/import) */
export type MainEndpoints = Awaited<ReturnType<typeof endpoints>>;
