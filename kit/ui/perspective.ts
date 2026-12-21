// A photo's perspective straightened (the photo editor's Perspective tool: photoEdit.ts): a page taken
// at an angle, its four corners marked, drawn again as the rectangle it is. The homography that takes four points to
// four others (an 8×8 system solved), and the quadrilateral drawn into the rectangle by it: each of the rectangle's
// pixels taken from the photo's point it comes from (the inverse mapping), between the four pixels round it (bilinear).
// Its size: the quadrilateral's opposite sides' average lengths, as they are (a page shot at a steep angle comes out
// a little stretched or squeezed), or a sheet of paper's proportion, A and B (ISO 216: A4, A5, B5…), 1 : √2, upright or
// lying as those sides are, as large as they make it (`straightSize`).

export type Point = {x: number; y: number};
/** four corners round it, clockwise as shown (y down): top left, top right, bottom right, bottom left */
export type Quad = [Point, Point, Point, Point];
/** a 3×3 matrix, row by row */
export type Matrix = number[];
/** an image's pixels, RGBA row by row (ImageData's) */
export type Pixels = {data: Uint8ClampedArray; width: number; height: number};

/** a linear system (each row its coefficients, then its value) solved, by elimination with the largest pivot; null when
 * it has no single answer */
const solve = (rows: number[][]): number[] | null => {
  const n = rows.length;
  const a = rows.map((row) => [...row]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    if (!(Math.abs(a[pivot][c]) > 1e-12)) return null;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    for (let r = 0; r < n; r++) {
      const factor = a[r][c] / a[c][c];
      if (r === c || !factor) continue;
      for (let k = c; k <= n; k++) a[r][k] -= factor * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
};

/** whether three of four points are on a line (or two the same), to a hair of their size */
const flat = (points: readonly Point[]) => {
  const size = Math.max(...points.map(({x, y}) => Math.max(Math.abs(x), Math.abs(y))), 1e-9);
  for (let i = 0; i < 4; i++) {
    const [p, q, r] = [points[i], points[(i + 1) % 4], points[(i + 2) % 4]];
    if (Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)) <= 1e-9 * size * size) return true;
  }
  return false;
};

/** the homography taking each of four points to the same one of four others (its last 1); null when three of either
 * are on a line */
export const homography = (from: readonly Point[], to: readonly Point[]): Matrix | null => {
  if (flat(from) || flat(to)) return null;
  // u = (h0 x + h1 y + h2) / (h6 x + h7 y + 1), v = (h3 x + h4 y + h5) / (h6 x + h7 y + 1)
  const rows: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [{x, y}, {x: u, y: v}] = [from[i], to[i]];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  const h = solve(rows);
  return h && [...h, 1];
};

/** a point mapped by a homography */
export const mapPoint = (h: Matrix, {x, y}: Point): Point => {
  const w = h[6] * x + h[7] * y + h[8];
  return {x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w};
};

/** whether four corners make a quadrilateral to straighten: convex, round it clockwise as shown, none on a line */
export const convex = (quad: Quad) =>
  quad.every((p, i) => {
    const [q, r] = [quad[(i + 1) % 4], quad[(i + 2) % 4]];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 1e-9;
  });

/** the rectangle's proportion: its sides as the quadrilateral's are ("sides"), or a sheet of paper's, A and B alike
 * (ISO 216: A4 210 × 297 mm, B5 176 × 250), 1 : √2 ("paper") */
export type Proportion = "sides" | "paper";

/**
 * the rectangle a quadrilateral (px) is straightened into: its opposite sides' average lengths, made smaller as they
 * are (the shape kept) to be no larger than `most` either way. As a sheet of paper ("paper"): 1 : √2 (to the pixel),
 * lying when those sides make it wider than high, else upright, as large as they make it (the same area)
 */
export const straightSize = (quad: Quad, most: {width: number; height: number}, proportion: Proportion = "sides") => {
  const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
  const width = (length(quad[0], quad[1]) + length(quad[3], quad[2])) / 2;
  const height = (length(quad[0], quad[3]) + length(quad[1], quad[2])) / 2;
  if (proportion === "paper") {
    const lying = width > height;
    const [mostShort, mostLong] = lying ? [most.height, most.width] : [most.width, most.height];
    // its short side, the long one √2 times it
    let short = Math.max(
      1,
      Math.round(Math.min(Math.sqrt((width * height) / Math.SQRT2), mostShort, mostLong / Math.SQRT2)),
    );
    // rounded up past the most it may be
    while (short > 1 && Math.round(short * Math.SQRT2) > mostLong) short--;
    const long = Math.round(short * Math.SQRT2);
    return lying ? {width: long, height: short} : {width: short, height: long};
  }
  const k = Math.min(1, most.width / width, most.height / height);
  return {width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k))};
};

/** where a straightened rectangle's points (px, its corner at 0,0) come from in the photo: the homography taking its
 * corners to the quadrilateral's (px of the photo) */
export const warpMatrix = (quad: Quad, width: number, height: number) =>
  homography(
    [
      {x: 0, y: 0},
      {x: width, y: 0},
      {x: width, y: height},
      {x: 0, y: height},
    ],
    quad,
  );

/**
 * rows `from` to `to` (not included) of `out` drawn from `source`: each pixel's middle mapped by `h` (warpMatrix) into
 * the source, its colour between the source's four pixels round there (bilinear; past the source's edge, its edge's)
 */
export const warpRows = (source: Pixels, out: Pixels, h: Matrix, from: number, to: number) => {
  const {data: src, width: sw, height: sh} = source;
  const {data: dst, width: dw} = out;
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = h;
  for (let y = from; y < Math.min(to, out.height); y++) {
    const py = y + 0.5;
    // the row's first pixel's middle; each next one step along x
    let u = h0 * 0.5 + h1 * py + h2;
    let v = h3 * 0.5 + h4 * py + h5;
    let w = h6 * 0.5 + h7 * py + h8;
    for (let x = 0, o = y * dw * 4; x < dw; x++, o += 4, u += h0, v += h3, w += h6) {
      // the source's pixels' middles are at .5
      let sx = u / w - 0.5;
      let sy = v / w - 0.5;
      sx = sx < 0 ? 0 : sx > sw - 1 ? sw - 1 : sx;
      sy = sy < 0 ? 0 : sy > sh - 1 ? sh - 1 : sy;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = x0 + 1 < sw ? i00 + 4 : i00;
      const i01 = y0 + 1 < sh ? i00 + sw * 4 : i00;
      const i11 = x0 + 1 < sw ? i01 + 4 : i01;
      for (let k = 0; k < 4; k++) {
        const top = src[i00 + k] + (src[i10 + k] - src[i00 + k]) * fx;
        const bottom = src[i01 + k] + (src[i11 + k] - src[i01 + k]) * fx;
        dst[o + k] = top + (bottom - top) * fy;
      }
    }
  }
};
