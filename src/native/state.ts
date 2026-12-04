// The app's state, the page's and the service's alike (`State`: the book, the page shown, the scanner, the last
// export, and what goes on: scanning, importing, exporting), and each page's settings as it has them or inherits them
// from the page two before, on the same side of the book (`fullPages`).
import {defaultPageProps, type Book, type ExportFormat, type ExportResult, type FullPage, type Page} from "./types.ts";

export type State = StateCommon & StateUnion;

export type StateCommon = {
  tmpPath: string;
  cPageIdx?: number;
  book: Book;
  allowPageResize: boolean;
  /** the scanner chosen in the settings (none: the first one found) */
  device?: string;
  /** the last book written, for its size */
  exported?: ExportResult;
  /** a camera open as the scanner: one page (in place of page `replace`), or many */
  camera?: {mode: "one" | "many"; replace?: number};
  /** the current page's perspective being marked: its four corners dragged (none: its crop frame) */
  perspective?: boolean;
};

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
