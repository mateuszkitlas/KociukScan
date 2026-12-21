// The export's arithmetic, the page's and the service's alike: the scale a page is shown at (850 px wide), each page
// as the exporter renders it (`processPages`: straightened, its crop in its own pixels, its resolution, turn and
// contrast), the box a turned page takes (`getPixelsByAngle`), a page straightened (`straightened`; drawn so by
// CSS: `perspectiveCss`), and whether its smaller copy for the screen is as sharp as it is shown (`viewFits`).
import {homography, straightSize, type Point, type Quad} from "../../kit/ui/perspective.ts";
import {quadOf, quadPixels, sameQuad, WHOLE} from "../../kit/ui/photoEdit.ts";
import {imageSize, mergeColor, type Book, type Page, type Perspective} from "./types.ts";
import {fullPages} from "./state.ts";

/** the scale a page is shown at: its image (straightened, else as it came) 850 px wide */
export const scaleByPage = (page: Pick<Page, "original" | "perspective">) => 850 / imageSize(page).width;

/**
 * the longest side of a page's copy for the screen (src/backend/pages.ts): a page shown whole on a phone or a computer
 * needs no more, and it is a tenth of a camera's photo to send and to decode
 */
export const VIEW_SIDE = 2048;

/** the screen copy's pixels per pixel of the image as it came */
export const viewScale = ({width, height}: {width: number; height: number}) =>
  Math.min(1, VIEW_SIDE / Math.max(width, height));

/** the homography taking a page's quadrilateral (px of its image) onto its rectangle; none with three corners on a line */
const toRectangle = ({quad, width, height}: Perspective, original: {width: number; height: number}) =>
  homography(quadPixels(quad, original.width, original.height), quadOf({x: 0, y: 0, w: width, h: height}));

/**
 * how much a straightened page's image is stretched at the most (the rectangle's pixels per pixel of the image as it
 * came): the homography's largest local scale, looked for over a grid of the quadrilateral's points
 */
export const stretchOf = (perspective: Perspective, original: {width: number; height: number}) => {
  const corners = quadPixels(perspective.quad, original.width, original.height);
  const h = toRectangle(perspective, original);
  if (!h) return Infinity;
  const [a, b, c, d, e, f, g, k, i] = h;
  const lerp = (p: Point, q: Point, t: number) => ({x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t});
  const STEPS = 4;
  let most = 0;
  for (let row = 0; row <= STEPS; row++) {
    for (let column = 0; column <= STEPS; column++) {
      const [s, t] = [column / STEPS, row / STEPS];
      const {x, y} = lerp(lerp(corners[0], corners[1], s), lerp(corners[3], corners[2], s), t);
      const w = g * x + k * y + i;
      const [u, v] = [(a * x + b * y + c) / w, (d * x + e * y + f) / w];
      // the Jacobian's entries, and its largest singular value
      const [ux, uy, vx, vy] = [(a - u * g) / w, (b - u * k) / w, (d - v * g) / w, (e - v * k) / w];
      const sum = ux * ux + uy * uy + vx * vx + vy * vy;
      const det = ux * vy - uy * vx;
      most = Math.max(most, Math.sqrt((sum + Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2));
    }
  }
  return most;
};

/**
 * whether a page's copy for the screen shows it as sharp as its image would: `shown` is the device pixels per pixel of
 * the image as it is worked on (the rectangle, when straightened; else the image as it came)
 */
export const viewFits = (page: Pick<Page, "original" | "perspective">, shown: number) =>
  shown * (page.perspective ? stretchOf(page.perspective, page.original) : 1) <= viewScale(page.original);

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
  if (sameQuad(quad, quadOf(WHOLE))) return undefined;
  return {quad, ...straightSize(quadPixels(quad, original.width, original.height), original)};
};

/**
 * the CSS transform (its origin the image's top left corner) that draws a page's image (`original`, px) straightened:
 * its quadrilateral onto the rectangle (a homography as a 4×4 matrix: x and y as the 3×3, z left alone); none when it
 * cannot be (three corners on a line)
 */
export const perspectiveCss = (perspective: Perspective, original: {width: number; height: number}) => {
  const h = toRectangle(perspective, original);
  if (!h) return undefined;
  const [a, b, c, d, e, f, g, k, i] = h;
  // matrix3d is column by column
  return `matrix3d(${[a, d, 0, g, b, e, 0, k, 0, 0, 1, 0, c, f, 0, i].join(", ")})`;
};
