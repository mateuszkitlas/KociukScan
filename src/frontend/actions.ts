// What the toolbar, the settings and the keys do with the book: scanning (with the computer's scanner, or with a
// camera: a phone's, a computer's), importing, deleting, exporting.
import {count, formatTime} from "../../kit/client/format.ts";
import {holdPage} from "../../kit/client/devReload.ts";
import {askConfirm} from "../../kit/ui/ask.ts";
import {isPhone} from "../../kit/ui/device.ts";
import {replacePage, type PageAt} from "../native/state.ts";
import {BOOK_FORMATS, type ExportFormat} from "../native/types.ts";
import {backend, ToldError} from "./backend.ts";
import {isCamera} from "./cameras.ts";
import type {SetState, StatePair} from "./state.ts";

/** an action started by a press: what went wrong it has told already (ToldError); anything else is a fault, left to be
 * reported (the kit's client/errors.ts) */
export const run = (action: Promise<unknown>) =>
  void action.catch((e: unknown) => {
    if (!(e instanceof ToldError)) throw e;
  });

/** the page may show a camera's picture itself (a secure context: https, localhost, the Electron app's window) */
export const canStream = () => typeof navigator.mediaDevices?.getUserMedia === "function";

/**
 * a camera to scan with: wherever the page may show its picture (a computer's browser on localhost or through the
 * tunnel, the Electron app, a phone through the tunnel), and a phone's on any address (on plain http, the launcher's
 * in the local network, its photos are taken in the camera app)
 */
export const hasCamera = () => canStream() || (backend().kind === "web" && isPhone());

/** one page from the scanner (or the camera), added at the end */
export const scanOne = async ({state, set}: StatePair) => {
  if (isCamera(state.device)) return set({kind: "scanning one", camera: {mode: "one"}});
  set({kind: "scanning one"});
  try {
    await set.invoke("scanOne", state.device); // the service adds it (the pageAdded broadcast)
  } finally {
    set({kind: "nothing"});
  }
};

/** pages one after another, `book.delay` apart, until stopped (each comes as the pageAdded broadcast) */
export const scanMany = async ({state, set}: StatePair) => {
  if (isCamera(state.device)) return set({kind: "scanning many", camera: {mode: "many"}});
  set({kind: "scanning many"});
  try {
    await set.invoke("scanMany", state.device);
  } finally {
    set({kind: "nothing"});
  }
};

/** "Scan many" stopped: the scanner after the page it scans, the camera at once */
export const stopScanning = ({state, set}: StatePair) => {
  if (state.camera) set({kind: "nothing", camera: undefined});
  else run(set.invoke("scanAbort"));
};

/** a new scan (or photo) in place of a page, whose changes go (the new one inherits them as any new page does) */
export const scanAgain = async ({state, set}: StatePair, {id, idx}: PageAt) => {
  if (!(await askConfirm(`Scan page ${idx + 1} again? The new scan replaces it.`, {title: "Scan again", ok: "Scan"})))
    return;
  if (isCamera(state.device)) return set({kind: "scanning one", camera: {mode: "one", replace: {id, idx}}});
  set({kind: "scanning one"});
  try {
    const page = await set.invoke("scanOne", state.device, false);
    set.pages((pages) => replacePage(pages, {id, idx}, page));
  } finally {
    set({kind: "nothing"});
  }
};

/** "1 page", "2 pages" */
export const pageCount = (pages: number) => count(pages, ["page", "pages", "pages"]);

export const deletePage = async (set: SetState, {id, idx}: PageAt) => {
  if (!(await askConfirm(`Delete page ${idx + 1}?`, {title: "Delete the page", ok: "Delete", danger: true}))) return;
  set.pages.del({id, idx});
  set({cPageIdx: undefined});
};

export const deleteAllPages = async (set: SetState, pages: number) => {
  const text = `Delete all ${pageCount(pages)}? The book starts again empty.`;
  if (!(await askConfirm(text, {title: "Delete all pages", ok: "Delete", danger: true}))) return;
  set.book({pages: []});
  set({cPageIdx: undefined});
};

/** writes the book (the Electron app asks where; the launcher's server keeps it), then gives it to the user */
export const exportBook = async (set: SetState, format: ExportFormat) => {
  set({kind: "exporting", format, processedPages: 0, startedAt: Date.now(), exported: undefined});
  try {
    const exported = await set.invoke("exportBook", format);
    if (exported) {
      set({exported});
      backend().exported(exported);
    }
  } finally {
    set({kind: "nothing"});
  }
};

/** what Import takes: PDF, DjVu and images */
export const IMPORTED = [
  ...Object.values(BOOK_FORMATS).flatMap(({type, extensions}) => [...extensions.map((e) => `.${e}`), type]),
  "image/*",
].join(",");

/** files chosen in the system's picker (none: cancelled) */
export const pickFiles = (accept: string) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = accept;
    input.addEventListener("change", () => resolve([...(input.files ?? [])]));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });

/** the files' pages, added as they come (none given: chosen first) */
export const importFiles = async (set: SetState, given?: File[]) => {
  // back from the picker, a page with new code waiting would load it, and the files chosen would be gone
  const release = holdPage({soft: true});
  try {
    const files = given ?? (await pickFiles(IMPORTED));
    if (!files.length) return;
    set({kind: "importing", done: 0, total: 0, startedAt: Date.now()});
    try {
      await set.upload(files);
    } finally {
      set({kind: "nothing"});
    }
  } finally {
    release();
  }
};

/** "3/11, 0:12 left (0.1 s a page)" */
export const progressText = (processed: number, all: number, startedAt: number) => {
  const elapsed = (Date.now() - startedAt) / 1000;
  if (elapsed <= 0 || processed <= 0) return `${processed}/${all}`;
  const perPage = Math.round((elapsed / processed) * 10) / 10;
  const seconds = Math.round(((all - processed) / processed) * elapsed);
  return `${processed}/${all}, ${formatTime(seconds)} left (${perPage} s a page)`;
};
