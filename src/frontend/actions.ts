// What the toolbar, the settings and the keys do with the book: scanning (with the computer's scanner, or with a
// camera: a phone's, a computer's), importing, deleting, exporting.
import {askConfirm} from "../../kit/ui/ask.ts";
import {isPhone} from "../../kit/ui/device.ts";
import type {ExportFormat, Page} from "../native/types.ts";
import {backend, ToldError} from "./backend.ts";
import {isCamera} from "./cameras.ts";
import type {SetState, StatePair} from "./state.ts";

export const formatNames: Record<ExportFormat, string> = {pdf: "PDF", djvu: "DjVu"};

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

/** a page in place of page `idx`, its changes gone (it inherits them as a new page does) */
export const replacePage = (set: SetState, idx: number, page: Page) =>
  // a photographed one came at the end too (the service adds what it imports): only in its place
  set.pages((pages) => pages.filter((p) => p.id !== page.id).with(idx, page));

/** a new scan (or photo) in place of page `idx` */
export const scanAgain = async ({state, set}: StatePair, idx: number) => {
  if (!(await askConfirm(`Scan page ${idx + 1} again? The new scan replaces it.`, {title: "Scan again", ok: "Scan"})))
    return;
  if (isCamera(state.device)) return set({kind: "scanning one", camera: {mode: "one", replace: idx}});
  set({kind: "scanning one"});
  try {
    replacePage(set, idx, await set.invoke("scanOne", state.device, false));
  } finally {
    set({kind: "nothing"});
  }
};

export const deletePage = async (set: SetState, idx: number) => {
  if (!(await askConfirm(`Delete page ${idx + 1}?`, {title: "Delete the page", ok: "Delete", danger: true}))) return;
  set.pages.del(idx);
  set({cPageIdx: undefined});
};

export const deleteAllPages = async (set: SetState, count: number) => {
  const text = `Delete all ${count} pages? The book starts again empty.`;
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
export const IMPORTED = ".pdf,.djvu,.djv,application/pdf,image/vnd.djvu,image/*";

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
  const files = given ?? (await pickFiles(IMPORTED));
  if (!files.length) return;
  set({kind: "importing", done: 0, total: 0, startedAt: Date.now()});
  try {
    await set.upload(files);
  } finally {
    set({kind: "nothing"});
  }
};

/** "3/11, 0:12 left (0.1 s a page)" */
export const progressText = (processed: number, all: number, startedAt: number) => {
  const elapsed = (Date.now() - startedAt) / 1000;
  if (elapsed <= 0 || processed <= 0) return `${processed}/${all}`;
  const perPage = Math.round((elapsed / processed) * 10) / 10;
  const seconds = Math.round(((all - processed) / processed) * elapsed);
  const rest = String(seconds % 60).padStart(2, "0");
  return `${processed}/${all}, ${Math.floor(seconds / 60)}:${rest} left (${perPage} s a page)`;
};
