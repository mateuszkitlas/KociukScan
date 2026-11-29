import { Book, ExportFormat, Page } from "./types.mjs";

export type State = State.Common & State.Union;
export namespace State {
  export type Common = {
    tmpPath: string;
    cPageIdx?: number;
    book: Book;
    allowPageResize: boolean;
    device?: string;
    modal?:
      | SettingsModal
      | { kind: "deletePage" | "reScanPage"; pageIdx: number }
      | { kind: "error"; message: string };
  };

  export type Union =
    | { kind: "scanning one" | "scanning many" | "nothing" }
    | {
        kind: "exporting";
        format: ExportFormat;
        processedPages: number;
        startedAt: number;
      };

  /** A page without its own props inherits them from the page two before (same side of the book). */
  export const fullPages = (pages: Page[], cPageIdx?: number) => {
    const full: Page.Full[] = [];
    pages.forEach((page, idx) => {
      const props = page.props ?? full[idx - 2]?.props ?? Page.defaultProps;
      full.push({ ...page, props, touched: !!page.props, idx, current: cPageIdx === idx });
    });
    return full;
  };
}

export interface SettingsModal {
  kind: "settings";
  devices?: null | string[];
  modal?: { kind: "deleteProject" } | { kind: "importPages" };
}
