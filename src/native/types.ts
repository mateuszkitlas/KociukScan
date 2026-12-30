// The book as it is kept (book.json: in data/book/ in the launcher, dist/tmp/ in the Electron app): its pages (each
// its image's size, resolution, perspective and own settings), the crop frame's size, the resolution, the contrast,
// the delay of Scan many and DjVu's encoding; a page with what it inherits (`FullPage`), the export's formats and
// what it wrote.
import type {Quad} from "../../kit/ui/perspective.ts";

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

/** an empty book, its settings the ones it starts with */
export const newBook = (): Book => ({delay: 5, pages: [], width: 400, height: 400, dpi: 200, color: {contrast: 1}});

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
  /** straightened: a page photographed at an angle made a rectangle (none: its image as it came). Its own, never
   * inherited (each photo has its own angle) */
  perspective?: Perspective;
}

/**
 * a page's image straightened (the kit's Perspective: ui/perspective.ts): the quadrilateral of the page in it (0 to
 * 1 of the image as it is shown, turned as its EXIF says; clockwise from the top left) made the rectangle of
 * `width` × `height` px. The page's turn, crop and contrast are then the rectangle's
 */
export interface Perspective {
  quad: Quad;
  width: number;
  height: number;
}

/** the size of a page's image as it is worked on: straightened, else as it came */
export const imageSize = (page: Pick<Page, "original" | "perspective">) => {
  const {width, height} = page.perspective ?? page.original;
  return {width, height};
};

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

/** the formats a book is exported to, and imported from; each one's key is the extension its export is given */
export type ExportFormat = "pdf" | "djvu";

export const BOOK_FORMATS: Record<ExportFormat, {name: string; type: string; extensions: string[]}> = {
  pdf: {name: "PDF", type: "application/pdf", extensions: ["pdf"]},
  djvu: {name: "DjVu", type: "image/vnd.djvu", extensions: ["djvu", "djv"]},
};

export const isExportFormat = (value: unknown): value is ExportFormat =>
  typeof value === "string" && Object.hasOwn(BOOK_FORMATS, value);

/** an export's file name */
export const exportName = (format: ExportFormat) => `Book.${format}`;

/** a book written: where, how big */
export interface ExportResult {
  file: string;
  bytes: number;
  pages: number;
}

/** what a page is told of a book written: not where it is on the computer */
export const exportResult = ({file, bytes, pages}: ExportResult): ExportResult => ({file, bytes, pages});
