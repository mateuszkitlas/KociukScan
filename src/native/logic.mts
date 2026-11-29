import { Book, Color, Page } from "./types.mjs";
import { State } from "./state.mjs";

export const scaleByPage = (page: Page) => 850 / page.original.width;

/** One page of the book as the exporter renders it, in the page image's own pixels. */
export interface ProcessPage {
  id: number;
  rotate: number;
  contrast: number;
  crop: { left: number; top: number; width: number; height: number };
}

export const processPages = (book: Book): ProcessPage[] =>
  State.fullPages(book.pages).map(page => {
    const scale = scaleByPage(page);
    return {
      id: page.id,
      rotate: page.props.rotate,
      contrast: Color.merge(page, book).contrast,
      crop: {
        left: Math.floor(page.props.x / scale),
        top: Math.floor(page.props.y / scale),
        width: Math.floor(book.width / scale),
        height: Math.floor(book.height / scale),
      },
    };
  });
