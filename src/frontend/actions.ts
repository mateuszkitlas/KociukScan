// What the toolbar, the settings and the keys do with the book: scanning, deleting, exporting.
import {askConfirm} from "../../kit/ui/ask.ts";
import type {ExportFormat} from "../native/types.ts";
import type {SetState, StatePair} from "./state.ts";

export const formatNames: Record<ExportFormat, string> = {pdf: "PDF", djvu: "DjVu"};

/** one page from the scanner, added at the end */
export const scanOne = async ({state, set}: StatePair) => {
  set({kind: "scanning one"});
  try {
    const page = await set.invoke("scanOne", state.device);
    set.pages((pages) => [...pages, page]);
  } finally {
    set({kind: "nothing"});
  }
};

/** pages one after another, `book.delay` apart, until stopped (each comes as the newPage broadcast) */
export const scanMany = async ({state, set}: StatePair) => {
  set({kind: "scanning many"});
  try {
    await set.invoke("scanMany", state.device);
  } finally {
    set({kind: "nothing"});
  }
};

/** a new scan in place of page `idx` (its own changes go: it inherits them as a new page does) */
export const scanAgain = async ({state, set}: StatePair, idx: number) => {
  if (!(await askConfirm(`Scan page ${idx + 1} again? The new scan replaces it.`, {title: "Scan again", ok: "Scan"})))
    return;
  set({kind: "scanning one"});
  try {
    const page = await set.invoke("scanOne", state.device);
    set.pages((pages) => pages.with(idx, page));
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

/** asks where to save the book (the main process's dialog), then writes it there */
export const exportBook = async (set: SetState, format: ExportFormat) => {
  set({kind: "exporting", format, processedPages: 0, startedAt: Date.now(), exported: undefined});
  try {
    const exported = await set.invoke("exportBook", format);
    if (exported) set({exported});
  } finally {
    set({kind: "nothing"});
  }
};

/** pages from PDF, DjVu or image files (none given: chosen in the main process's dialog), added as they come */
export const importFiles = async (set: SetState, paths?: string[]) => {
  set({kind: "importing", done: 0, total: 0, startedAt: Date.now()});
  try {
    await set.invoke("importFiles", paths);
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
