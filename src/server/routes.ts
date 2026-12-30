// kociukscan as a server (`pnpm dev`, the launcher): the Vite server's API (kit/server/api.ts) runs the same service as
// the Electron app (src/backend/service.ts), with the book in the checkout's data/book, and its pages (a browser
// on the computer, a phone) reach it over HTTP:
//
//   POST /api/call/<name>   ← [args]        → {value}: one of the service's endpoints (scanning on this computer's
//                                              scanners, exporting, the book)
//   GET  /api/events                        → server-sent events, each {channel, args}: what the service tells the
//                                              pages (pages added, the book changed elsewhere, progress)
//   GET  /api/pages/<id>.png | .view.jpg | .thumb.jpg → a page's image, its copy for the screen, its thumbnail
//                                              (kept for good: they never change)
//   POST /api/import?name=<file name>[&from=camera] ← the file → {value}: written to disk as it comes, then its pages imported
//                                              (a PDF, a DjVu, an image: a phone's camera's photo too); those pages
//   GET  /api/exports/<file>                → the book last exported, downloaded
import {createReadStream, createWriteStream, promises as fs} from "node:fs";
import type {ServerResponse} from "node:http";
import {join} from "node:path";
import {Transform} from "node:stream";
import {pipeline} from "node:stream/promises";
import type {Route} from "../../kit/server/api.ts";
import {answer, readJsonBody, startEventStream} from "../../kit/server/http.ts";
import {extensionOf} from "../backend/import.ts";
import {createService, type Service} from "../backend/service.ts";
import type {ExportFormat} from "../native/types.ts";
import {toError} from "../native/utils.ts";

/** the endpoints a page may call over HTTP (not importFiles with paths: a page names no files on this computer) */
const callable = [
  "init",
  "abortImport",
  "scanOne",
  "scanMany",
  "scanAbort",
  "exportBook",
  "abortExport",
  "listDevices",
  "setBook",
  "stats",
] as const satisfies (keyof Service)[];

const HEARTBEAT_MS = 25_000;
const BODY_LIMIT = 20 * 1024 * 1024;
/** the largest file sent to be imported (a book's scans as a PDF are the biggest) */
const IMPORT_LIMIT = 2 * 1024 * 1024 * 1024;

/** a book whose pages each have a whole number as their id */
export const pagesNumbered = (book: unknown): boolean => {
  const pages = (book as {pages?: unknown} | null)?.pages;
  return (
    Array.isArray(pages) &&
    pages.every((page) => Number.isSafeInteger((page as {id?: unknown} | null)?.id) && (page as {id: number}).id >= 0)
  );
};

/** a book whose resolution is a number, or not said: scanner-to-buffer puts it in a PowerShell script on Windows, where
 * a text could run commands */
export const dpiNumbered = (book: unknown): boolean => {
  const dpi = (book as {dpi?: unknown} | null)?.dpi;
  return dpi === undefined || typeof dpi === "number";
};

/** a scanner's name as SANE or WIA give it: scanner-to-buffer puts it in a PowerShell script's double quotes on
 * Windows, and PowerShell reads the typographic “ ” „ as those quotes too */
export const deviceNamed = (device: unknown): boolean =>
  device === undefined ||
  device === null ||
  (typeof device === "string" && !/["\u201c\u201d\u201e`$\p{Cc}]/u.test(device));

/** passes the bytes on, failing past `limit` (a body that would fill the disk) */
export const capped = (limit: number) => {
  let size = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      done(size > limit ? new Error("too big") : null, chunk);
    },
  });
};

/** what an image is, from its first bytes (a page keeps a JPEG or a PNG as it came, under ".png") */
export const imageType = (head: Buffer) =>
  head[0] === 0xff && head[1] === 0xd8
    ? "image/jpeg"
    : head.subarray(0, 4).toString("latin1") === "\x89PNG"
      ? "image/png"
      : head.subarray(8, 12).toString("latin1") === "WEBP"
        ? "image/webp"
        : head.subarray(0, 3).toString("latin1") === "GIF"
          ? "image/gif"
          : head.subarray(4, 12).toString("latin1").startsWith("ftypavi")
            ? "image/avif"
            : undefined;

/**
 * answers with what `work` gives, however long it takes: every `beat` ms a space comes first (JSON allows it), as a
 * browser gives up on an answer of which nothing comes (Firefox after 5 minutes). Its status is sent by then, so an
 * error comes as {error} with 200
 */
export const answerLate = async (response: ServerResponse, work: Promise<unknown>, beat: number) => {
  const beats = setInterval(() => {
    if (response.destroyed) return;
    if (!response.headersSent) {
      response.writeHead(200, {"Content-Type": "application/json", "Cache-Control": "no-store"});
    }
    response.write(" ");
  }, beat);
  try {
    const value = await work;
    if (!response.headersSent) return answer(response, 200, {value});
    response.end(JSON.stringify({value}));
  } catch (error) {
    if (!response.headersSent) throw error;
    response.end(JSON.stringify({error: toError(error).message}));
  } finally {
    clearInterval(beats);
  }
  return true;
};

const sendFile = async (response: ServerResponse, path: string, headers: Record<string, string>) => {
  const file = await fs.open(path).catch(() => undefined);
  if (!file) return answer(response, 404, {error: "no such file"});
  try {
    const head = Buffer.alloc(12);
    await file.read(head, 0, 12, 0);
    const {size} = await file.stat();
    const type = imageType(head);
    response.writeHead(200, {"Content-Length": String(size), ...(type && {"Content-Type": type}), ...headers});
  } finally {
    await file.close();
  }
  await pipeline(createReadStream(path), response);
  return true;
};

const exportTypes: Record<ExportFormat, string> = {pdf: "application/pdf", djvu: "image/vnd.djvu"};

/** the routes, with the book in `data`/book (the checkout's data/, gitignored) and PDFKit's font in `fontPath`;
 * `beat`: how often something is sent where there is nothing to say (ms) */
export const kociukscanRoutes = (data: string, fontPath: string, beat = HEARTBEAT_MS): Route[] => {
  const dataPath = join(data, "book");
  const uploads = join(data, "uploads");
  const exports = join(data, "exports");

  // the pages listening (each one's GET /api/events)
  const listening = new Set<ServerResponse>();
  const send = (channel: string, ...args: unknown[]) => {
    const event = `data: ${JSON.stringify({channel, args})}\n\n`;
    for (const response of listening) response.write(event);
  };
  setInterval(() => {
    for (const response of listening) response.write(": still here\n\n");
  }, beat).unref();

  const service: Promise<Service> = createService({
    dataPath,
    fontPath,
    send,
    exportTo: async (format) => {
      await fs.mkdir(exports, {recursive: true});
      return join(exports, `Book.${format}`);
    },
  });
  service.catch(() => undefined); // said by each call, which awaits it

  const call: Route = async (request, response, url) => {
    const name = url.pathname.match(/^\/api\/call\/(\w+)$/)?.[1];
    if (!name) return false;
    if (request.method !== "POST") return answer(response, 405, {error: "POST"});
    if (!(callable as readonly string[]).includes(name)) return answer(response, 404, {error: `no ${name} here`});
    const body = await readJsonBody(request, BODY_LIMIT);
    const args: unknown[] = Array.isArray(body) ? body : [];
    // a book's pages are named by numbers, which become files' names (src/native/utils.ts idToPng): nothing else
    if (name === "setBook" && !pagesNumbered(args[0])) {
      return answer(response, 400, {error: "a book's pages, each with a whole number as its id"});
    }
    if (name === "setBook" && !dpiNumbered(args[0])) {
      return answer(response, 400, {error: "a book's resolution, a number"});
    }
    // the format becomes the export's file name (Book.<format>): one of the formats, never a path out of exports/
    if (name === "exportBook" && !Object.hasOwn(exportTypes, String(args[0]))) {
      return answer(response, 400, {error: "pdf or djvu"});
    }
    if ((name === "scanOne" || name === "scanMany") && !deviceNamed(args[0])) {
      return answer(response, 400, {error: "a scanner's name"});
    }
    const endpoint = (await service)[name as (typeof callable)[number]] as (...args: unknown[]) => unknown;
    const work = async () => {
      const value = await endpoint(...args);
      if (name !== "exportBook" || !value) return value;
      // where it is on this computer is not the page's: it downloads it by name
      const {file, bytes, pages} = value as {file: string; bytes: number; pages: number};
      return {file, bytes, pages};
    };
    return answerLate(response, work(), beat);
  };

  const events: Route = (request, response, url) => {
    if (url.pathname !== "/api/events") return false;
    startEventStream(response);
    listening.add(response);
    request.on("close", () => listening.delete(response));
    return true;
  };

  const pages: Route = async (request, response, url) => {
    const file = url.pathname.match(/^\/api\/pages\/(\d+(?:\.thumb\.jpg|\.view\.jpg|\.png))$/)?.[1];
    if (!file) return false;
    await service; // its folder made
    return sendFile(response, join(dataPath, file), {"Cache-Control": "private, max-age=31536000, immutable"});
  };

  const upload: Route = async (request, response, url) => {
    if (url.pathname !== "/api/import") return false;
    if (request.method !== "POST") return answer(response, 405, {error: "POST"});
    // its kind is its extension (src/backend/import.ts); the rest of the name is only shown
    const name = url.searchParams.get("name") ?? "";
    const extension = extensionOf(name);
    const {importFiles, importStops} = await service;
    // stopped while the file comes: not imported
    const stops = importStops();
    await fs.mkdir(uploads, {recursive: true});
    const path = join(uploads, `${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`);
    try {
      try {
        await pipeline(request, capped(IMPORT_LIMIT), createWriteStream(path));
      } catch (error) {
        if ((error as Error).message === "too big") return answer(response, 413, {error: "too big"});
        throw error;
      }
      const from = url.searchParams.get("from") === "camera" ? "camera" : "file";
      return await answerLate(response, importFiles([path], from, {stops, name}), beat);
    } finally {
      await fs.rm(path, {force: true});
    }
  };

  const download: Route = async (request, response, url) => {
    const match = url.pathname.match(/^\/api\/exports\/(Book\.(pdf|djvu))$/);
    if (!match) return false;
    const [, file, format] = match;
    return sendFile(response, join(exports, file), {
      "Content-Type": exportTypes[format as ExportFormat],
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    });
  };

  return [call, events, pages, upload, download];
};
