export interface Book {
  pages: Page[];
  /** seconds between two scans of "Scan many" */
  delay: number;
  /** the crop frame's size, the same on every page */
  width: number;
  height: number;
  dpi: number;
  color: Color;
}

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
