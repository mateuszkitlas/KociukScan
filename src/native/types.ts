// The book as it is kept (book.json: in data/book/ in the launcher, dist/tmp/ in the Electron app): its pages (each
// its image's size, resolution and own settings), the crop frame's size, the resolution, the contrast, the delay of
// Scan many and DjVu's encoding; a page with what it inherits (`FullPage`), the export's formats and what it wrote.
export interface Book {
  pages: Page[];
  /** seconds between two scans of "Scan many" */
  delay: number;
  /** the crop frame's size, the same on every page */
  width: number;
  height: number;
  /** the resolution pages are scanned at (and the export's, for pages from before pages kept their own) */
  dpi: number;
  color: Color;
  /** how DjVu export encodes the pages (none: "color") */
  djvu?: DjvuEncoding;
}

/**
 * "color": c44, wavelets (IW44) for colour and grey pages, photos too; "bw": cjb2, each page black and white (JB2),
 * far smaller for text; "bw-lossy": cjb2 -lossy, smaller still (similar letters drawn the same)
 */
export type DjvuEncoding = "color" | "bw" | "bw-lossy";

export interface Color {
  contrast: number;
}

/** a page's colour: its own change added to the book's */
export const mergeColor = (page: Page, book: Book): Color => ({
  contrast: (page.props?.color.contrast ?? 0) + book.color.contrast,
});

export interface Page {
  id: number;
  props?: PageProps;
  original: {width: number; height: number};
  /** its resolution: scanned at, or as its file had it (none: the book's) */
  dpi?: number;
}

export interface PageProps {
  x: number;
  y: number;
  rotate: number;
  color: Color;
}

/** a page with the props it has or inherits (fullPages in state.ts), and where it is */
export interface FullPage extends Page {
  props: PageProps;
  touched: boolean;
  current: boolean;
  idx: number;
}

export const defaultPageProps: PageProps = {
  x: 0,
  y: 0,
  rotate: 0,
  color: {contrast: 0},
};

export type ExportFormat = "pdf" | "djvu";

/** a book written: where, how big */
export interface ExportResult {
  file: string;
  bytes: number;
  pages: number;
}
