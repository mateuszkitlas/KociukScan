import {defaultPageProps, type Book, type ExportFormat, type FullPage, type Page} from "./types.ts";

export type State = StateCommon & StateUnion;

export type StateCommon = {
  tmpPath: string;
  cPageIdx?: number;
  book: Book;
  allowPageResize: boolean;
  /** the scanner chosen in the settings (none: the first one found) */
  device?: string;
};

export type StateUnion =
  | {kind: "scanning one" | "scanning many" | "nothing"}
  | {
      kind: "exporting";
      format: ExportFormat;
      processedPages: number;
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
