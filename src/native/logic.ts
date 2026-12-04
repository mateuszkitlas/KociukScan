// The export's arithmetic, the page's and the service's alike: the scale a page is shown at (850 px wide), each page
// as the exporter renders it (`processPages`: straightened, its crop in its own pixels, its resolution, turn and
// contrast), the box a turned page takes (`getPixelsByAngle`), and a page straightened (`straightened`; drawn so
// by CSS: `perspectiveCss`).
import {homography, straightSize, type Quad} from "../../kit/ui/perspective.ts";
import {quadPixels} from "../../kit/ui/photoEdit.ts";
import {imageSize, mergeColor, type Book, type Page, type Perspective} from "./types.ts";
import {fullPages} from "./state.ts";

/** the scale a page is shown at: its image (straightened, else as it came) 850 px wide */
export const scaleByPage = (page: Pick<Page, "original" | "perspective">) => 850 / imageSize(page).width;

/** One page of the book as the exporter renders it, in the page image's own pixels. */
export interface ProcessPage {
  id: number;
  /** its image straightened first (the crop is the rectangle's) */
  perspective?: Perspective;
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
      ...(page.perspective && {perspective: page.perspective}),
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

/**
 * a page straightened: the quadrilateral `quad` (0 to 1) of its image (`original`, px) made a rectangle, as big as
 * its opposite sides are long on average (never larger than the image); none when it is the whole image (nothing to
 * straighten)
 */
export const straightened = (quad: Quad, original: {width: number; height: number}): Perspective | undefined => {
  const whole = quad.every(({x, y}, i) => Math.abs(x - [0, 1, 1, 0][i]) < 1e-6 && Math.abs(y - [0, 0, 1, 1][i]) < 1e-6);
  if (whole) return undefined;
  return {quad, ...straightSize(quadPixels(quad, original.width, original.height), original)};
};

/**
 * the CSS transform (its origin the image's top left corner) that draws a page's image (`original`, px) straightened:
 * its quadrilateral onto the rectangle (a homography as a 4×4 matrix: x and y as the 3×3, z left alone); none when it
 * cannot be (three corners on a line)
 */
export const perspectiveCss = ({quad, width, height}: Perspective, original: {width: number; height: number}) => {
  const h = homography(quadPixels(quad, original.width, original.height), [
    {x: 0, y: 0},
    {x: width, y: 0},
    {x: width, y: height},
    {x: 0, y: height},
  ]);
  if (!h) return undefined;
  const [a, b, c, d, e, f, g, k, i] = h;
  // matrix3d is column by column
  return `matrix3d(${[a, d, 0, g, b, e, 0, k, 0, 0, 1, 0, c, f, 0, i].join(", ")})`;
};
