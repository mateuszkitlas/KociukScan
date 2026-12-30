// The app's state, the page's and the service's alike (`State`: the book, the page shown, the scanner, the last
// export, and what goes on: scanning, importing, exporting), and each page's settings as it has them or inherits them
// from the page two before, on the same side of the book (`fullPages`); a page scanned again put in its place
// (`replacePage`), or taken out (`removePage`).
import {defaultPageProps, type Book, type ExportFormat, type ExportResult, type FullPage, type Page} from "./types.ts";

export type State = StateCommon & StateUnion;

export type StateCommon = {
  tmpPath: string;
  cPageIdx?: number;
  book: Book;
  /** photos taken and not at the computer yet */
  sending: number;
  /** the last change of the book heard of, by the service's number (service.ts): what the book here has in it */
  rev: number;
  allowPageResize: boolean;
  /** the scanner chosen in the settings (none: the first one found) */
  device?: string;
  /** the last book written, for its size */
  exported?: ExportResult;
  /** a camera open as the scanner: one page (in place of page `replace`), or many */
  camera?: {mode: "one" | "many"; replace?: PageAt};
  /** the current page's perspective being marked: its four corners dragged (none: its crop frame) */
  perspective?: boolean;
};

/** a page, and where it was when it was chosen: a duplicate has the same id */
export type PageAt = {id: number; idx: number};

export type StateUnion =
  | {kind: "scanning one" | "scanning many" | "nothing"}
  | {
      kind: "exporting";
      format: ExportFormat;
      processedPages: number;
      startedAt: number;
    }
  | {
      kind: "importing";
      /** the file being read (none yet: being chosen) */
      file?: string;
      done: number;
      total: number;
      startedAt: number;
    };

/** A page without its own props inherits them from the page two before (same side of the book). */
export const fullPages = (pages: Page[], cPageIdx?: number) => {
  const full: FullPage[] = [];
  pages.forEach((page, idx) => {
    const props = page.props ?? full[idx - 2]?.props ?? defaultPageProps;
    full.push({...page, props, touched: !!page.props, idx, current: cPageIdx === idx});
  });
  return full;
};

/** where the page chosen is by now (−1: gone): found again by its id, as pages may be deleted or moved meanwhile */
export const indexNow = (pages: Page[], was: PageAt) =>
  pages[was.idx]?.id === was.id ? was.idx : pages.findIndex((p) => p.id === was.id);

/** The pages without `was` (gone already: as they are). */
export const removePage = (pages: Page[], was: PageAt) => {
  const idx = indexNow(pages, was);
  return idx < 0 ? pages : pages.toSpliced(idx, 1);
};

/**
 * The pages with `page` in place of `was`. When `was` is gone, `page` goes at the end, so that the scan is not lost.
 * The settings go with the old page, but not from the later ones that inherit them: the next of these gets them.
 */
export const replacePage = (pages: Page[], was: PageAt, page: Page) => {
  // a photographed page is at the end already (the service adds what it imports): only in its place
  const others = pages.filter((p) => p.id !== page.id);
  const idx = indexNow(others, was);
  if (idx < 0) return [...others, page];
  const {props} = others[idx];
  const heir = others[idx + 2];
  const pagesNow = others.with(idx, page);
  return props && heir && !heir.props ? pagesNow.with(idx + 2, {...heir, props}) : pagesNow;
};
