// The export's arithmetic, the page's and the service's alike: the scale a page is shown at (850 px wide), each page
// as the exporter renders it (`processPages`: its crop in its own pixels, its resolution, turn and contrast) and the
// box a turned page takes (`getPixelsByAngle`).
import {mergeColor, type Book} from "./types.ts";
import {fullPages} from "./state.ts";

export const scaleByPage = (page: {original: {width: number}}) => 850 / page.original.width;

/** One page of the book as the exporter renders it, in the page image's own pixels. */
export interface ProcessPage {
  id: number;
  /** its pixels per inch: the page's own, or the book's */
  dpi: number;
  rotate: number;
  contrast: number;
  crop: {left: number; top: number; width: number; height: number};
}

export const processPages = (book: Book): ProcessPage[] =>
  fullPages(book.pages).map((page) => {
    const scale = scaleByPage(page);
    return {
      id: page.id,
      dpi: page.dpi ?? book.dpi,
      rotate: page.props.rotate,
      contrast: mergeColor(page, book).contrast,
      crop: {
        left: Math.floor(page.props.x / scale),
        top: Math.floor(page.props.y / scale),
        width: Math.floor(book.width / scale),
        height: Math.floor(book.height / scale),
      },
    };
  });

/** the box a width × height rectangle at x, y takes once turned by `angle` degrees about its middle */
export const getPixelsByAngle = (x: number, y: number, width: number, height: number, angle: number) => {
  const radians = (angle * Math.PI) / 180;
  const sin = Math.sin(radians);
  const cos = Math.cos(radians);
  const w2 = width / 2;
  const h2 = height / 2;
  const f = (a: number, b: number) => ({
    x: x + w2 - w2 * cos * a + h2 * sin * b,
    y: y + h2 - w2 * sin * a - h2 * cos * b,
  });
  const z = [f(1, 1), f(-1, 1), f(-1, -1), f(1, -1)]; // [tl, tr, br, bl]
  return {
    minX: Math.min(...z.map((x) => x.x)),
    minY: Math.min(...z.map((x) => x.y)),
    maxX: Math.max(...z.map((x) => x.x)),
    maxY: Math.max(...z.map((x) => x.y)),
  };
};
