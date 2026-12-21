// A photo's edit : turned by quarters and by a small angle, mirrored, cropped, with rectangles
// covering what should not show. The crop and the covers are in the turned photo's own terms (0 to 1 of its width and
// height, after mirroring and turning, before cropping). Every change is as it is seen: a quarter turn turns the photo
// shown, crop and covers with it (`turnQuarter`), the mirror swaps its left and right, the turn's sense with them
// (`mirrorEdit`); a small turn leaves them where they are. The crop's frame is moved and sized by its parts
// (`dragFrame`). A page taken at an angle is straightened (`straighten`, the Perspective tool; the drawing itself:
// perspective.ts): four corners in the photo shown made a rectangle — its sides as the corners' are, or a sheet of
// paper's 1 : √2 (A, B), the proportion kept with it —, the edit so far kept under it (`straightened`) and the rest —
// turns, crop, covers — started again on the rectangle. Each change is a step undone and done again (`EditHistory`).
import {straightSize, type Point, type Proportion, type Quad} from "./perspective.ts";

/** a rectangle, 0 to 1 of the turned photo's width and height */
export type Rect = {x: number; y: number; w: number; h: number};
/** a cover: its rectangle and the colour it is filled with (the paper's around it) */
export type Cover = Rect & {color: string};

/** a photo straightened (the Perspective tool): the edit it was made from (drawn whole: its crop left out), the
 * quadrilateral of that photo (0 to 1 of it as turned) made a rectangle, the rectangle's proportion (as the sides
 * are, or a sheet of paper's) and its size (px) */
export type Straightened = {edit: PhotoEdit; quad: Quad; proportion: Proportion; width: number; height: number};

export type PhotoEdit = {
  /** the photo straightened first: what this edit turns, crops and covers is that rectangle (none: the photo) */
  straightened: Straightened | null;
  /** quarter turns clockwise */
  quarter: 0 | 1 | 2 | 3;
  /** a small turn, degrees, clockwise (a page photographed askew) */
  angle: number;
  mirror: boolean;
  crop: Rect | null;
  covers: Cover[];
};

export const NO_EDIT: PhotoEdit = {straightened: null, quarter: 0, angle: 0, mirror: false, crop: null, covers: []};

/** whether an edit changes anything */
export const edited = (edit: PhotoEdit) =>
  edit.straightened !== null ||
  edit.quarter !== 0 ||
  edit.angle !== 0 ||
  edit.mirror ||
  edit.crop !== null ||
  edit.covers.length > 0;

/** whether the photo shown is mirrored: its edit's mirror, with those of the edits it was straightened from */
export const mirrored = (edit: PhotoEdit): boolean =>
  edit.mirror !== (edit.straightened !== null && mirrored(edit.straightened.edit));

const radians = (edit: PhotoEdit) => ((edit.quarter * 90 + edit.angle) * Math.PI) / 180;

/** the turned photo's size: what holds the whole photo turned (its corners filled with the paper's colour) */
export const turnedSize = (width: number, height: number, edit: PhotoEdit) => {
  const a = radians(edit);
  const [cos, sin] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  return {width: Math.round(width * cos + height * sin), height: Math.round(width * sin + height * cos)};
};

/** a rectangle as the photo is turned a quarter: clockwise (1) or back (-1) */
export const quarterRect = <R extends Rect>(r: R, by: 1 | -1): R =>
  by === 1 ? {...r, x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w} : {...r, x: r.y, y: 1 - r.x - r.w, w: r.h, h: r.w};

/** a rectangle as the photo is mirrored (its left and right swapped) */
export const mirroredRect = <R extends Rect>(r: R): R => ({...r, x: 1 - r.x - r.w});

/** the photo shown turned a quarter, clockwise (1) or back (-1): its crop and covers turned with it */
export const turnQuarter = (edit: PhotoEdit, by: 1 | -1): PhotoEdit => ({
  ...edit,
  quarter: ((edit.quarter + by + 4) % 4) as PhotoEdit["quarter"],
  crop: edit.crop && quarterRect(edit.crop, by),
  covers: edit.covers.map((cover) => quarterRect(cover, by)),
});

/** the photo shown mirrored: its turn the other way (the mirror is under the turn), its crop and covers mirrored */
export const mirrorEdit = (edit: PhotoEdit): PhotoEdit => ({
  ...edit,
  mirror: !edit.mirror,
  quarter: ((4 - edit.quarter) % 4) as PhotoEdit["quarter"],
  angle: edit.angle ? -edit.angle : 0,
  crop: edit.crop && mirroredRect(edit.crop),
  covers: edit.covers.map(mirroredRect),
});

/** the small turn's bounds and step (degrees) */
export const ANGLE_LIMIT = 15;
export const ANGLE_STEP = 0.25;
/** a small turn as it may be: within the bounds, on the step */
export const angleOf = (angle: number) =>
  Math.max(-ANGLE_LIMIT, Math.min(ANGLE_LIMIT, Math.round(angle / ANGLE_STEP) * ANGLE_STEP)) || 0;
/** a small turn as it is said (the tools' tips): "+1.25°", "−0.5°", "0°" */
export const angleText = (angle: number) => `${angle > 0 ? "+" : angle < 0 ? "−" : ""}${Math.abs(angle)}°`;

/** the whole photo */
export const WHOLE: Rect = {x: 0, y: 0, w: 1, h: 1};

/** what of the crop's frame a drag holds: its middle (the frame moved), a side or a corner (it sized) */
export type FramePart = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/**
 * the crop's frame dragged by (dx, dy), 0 to 1 of the photo, held by `part`: kept inside the photo and at least `min`
 * of it wide and high
 */
export const dragFrame = (frame: Rect, part: FramePart, dx: number, dy: number, min = {w: 0.02, h: 0.02}): Rect => {
  if (part === "move") {
    return {
      ...frame,
      x: Math.max(0, Math.min(1 - frame.w, frame.x + dx)),
      y: Math.max(0, Math.min(1 - frame.h, frame.y + dy)),
    };
  }
  let [x0, y0, x1, y1] = [frame.x, frame.y, frame.x + frame.w, frame.y + frame.h];
  if (part.includes("w")) x0 = Math.max(0, Math.min(x1 - min.w, x0 + dx));
  if (part.includes("e")) x1 = Math.min(1, Math.max(x0 + min.w, x1 + dx));
  if (part.includes("n")) y0 = Math.max(0, Math.min(y1 - min.h, y0 + dy));
  if (part.includes("s")) y1 = Math.min(1, Math.max(y0 + min.h, y1 + dy));
  return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
};

/** a crop: none when it keeps the whole photo */
export const cropOf = (frame: Rect): Rect | null =>
  frame.x < 0.001 && frame.y < 0.001 && frame.w > 0.998 && frame.h > 0.998 ? null : frame;

/** the rectangle two points make (0 to 1), kept inside the photo */
export const rectOf = (a: {x: number; y: number}, b: {x: number; y: number}): Rect => {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const [x0, x1] = [clamp(Math.min(a.x, b.x)), clamp(Math.max(a.x, b.x))];
  const [y0, y1] = [clamp(Math.min(a.y, b.y)), clamp(Math.max(a.y, b.y))];
  return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
};

// ---------- the perspective ----------

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** a rectangle's corners, clockwise from its top left (the Perspective tool's to begin with: the crop's, or the whole
 * photo's) */
export const quadOf = (r: Rect): Quad => [
  {x: r.x, y: r.y},
  {x: r.x + r.w, y: r.y},
  {x: r.x + r.w, y: r.y + r.h},
  {x: r.x, y: r.y + r.h},
];

/** whether two quadrilaterals are the same (to a hair) */
export const sameQuad = (a: Quad, b: Quad) =>
  a.every((p, i) => Math.abs(p.x - b[i].x) < 1e-6 && Math.abs(p.y - b[i].y) < 1e-6);

/** one of the quadrilateral's corners put at `to` (0 to 1), kept inside the photo */
export const moveCorner = (quad: Quad, corner: number, to: Point): Quad =>
  quad.map((p, i) => (i === corner ? {x: clamp01(to.x), y: clamp01(to.y)} : p)) as Quad;

/** the quadrilateral's corner nearest to a point (0 to 1), as the photo is shown: `width` × `height` */
export const nearestCorner = (quad: Quad, point: Point, width: number, height: number) => {
  const distance = (p: Point) => Math.hypot((p.x - point.x) * width, (p.y - point.y) * height);
  return quad.reduce((best, p, i) => (distance(p) < distance(quad[best]) ? i : best), 0);
};

/** a quadrilateral (0 to 1) in px of a photo `width` × `height` */
export const quadPixels = (quad: Quad, width: number, height: number) =>
  quad.map(({x, y}) => ({x: x * width, y: y * height})) as Quad;

/**
 * the photo shown straightened: `quad` (0 to 1 of the turned photo; `width` × `height` the photo the edit starts from:
 * the image's, or the rectangle it was straightened into before) made a rectangle, its size from its opposite sides,
 * in their proportion or in a sheet of paper's (`proportion`; never larger than the photo was). A step of its own:
 * the edit so far kept under it (its crop left out: the quadrilateral is what is kept), the turns, crop and covers
 * started again on the rectangle
 */
export const straighten = (
  edit: PhotoEdit,
  quad: Quad,
  width: number,
  height: number,
  proportion: Proportion = "sides",
): PhotoEdit => {
  const turned = turnedSize(width, height, edit);
  const size = straightSize(quadPixels(quad, turned.width, turned.height), turned, proportion);
  return {...NO_EDIT, straightened: {edit: {...edit, crop: null}, quad, proportion, ...size}};
};

/** the proportion the Perspective tool shows chosen: the one the photo shown was straightened with, until another is
 * chosen on it (`chosen`: the last chosen, and the straightening it was chosen on); a photo not straightened, the last
 * chosen (an undo or a redo shows what each straightening was made with, a turn on it keeps it) */
export const proportionShown = (edit: PhotoEdit, chosen: {proportion: Proportion; on: Straightened | null}) =>
  edit.straightened && edit.straightened !== chosen.on ? edit.straightened.proportion : chosen.proportion;

/** the output's size: the turned photo's, cropped */
export const outputSize = (width: number, height: number, edit: PhotoEdit) => {
  const turned = turnedSize(width, height, edit);
  const crop = edit.crop ?? {x: 0, y: 0, w: 1, h: 1};
  return {
    width: Math.max(1, Math.round(turned.width * crop.w)),
    height: Math.max(1, Math.round(turned.height * crop.h)),
  };
};

/**
 * the photo drawn as edited into `context` (sized `outputSize`, or a scale of it: `scale`): mirrored and turned about
 * its middle, cropped, covered; `ground` fills what turning uncovers
 */
export const drawEdit = (
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  width: number,
  height: number,
  edit: PhotoEdit,
  {scale = 1, ground = "#ffffff", crop = true}: {scale?: number; ground?: string; crop?: boolean} = {},
) => {
  const turned = turnedSize(width, height, edit);
  const cut = crop && edit.crop ? edit.crop : {x: 0, y: 0, w: 1, h: 1};
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = ground;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.scale(scale, scale);
  // the crop's corner to the origin, then the turned photo's middle where it belongs
  context.translate(-cut.x * turned.width, -cut.y * turned.height);
  context.translate(turned.width / 2, turned.height / 2);
  // mirrored first, then turned: a turn is as it is seen, mirrored or not
  context.rotate(radians(edit));
  if (edit.mirror) context.scale(-1, 1);
  context.drawImage(image, -width / 2, -height / 2, width, height);
  context.restore();
  // the covers, in the turned photo's terms
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.scale(scale, scale);
  context.translate(-cut.x * turned.width, -cut.y * turned.height);
  for (const cover of edit.covers) {
    context.fillStyle = cover.color;
    context.fillRect(cover.x * turned.width, cover.y * turned.height, cover.w * turned.width, cover.h * turned.height);
  }
  context.restore();
};

/** the colour of a rectangle's edge in an image's pixels — each channel's median, so the strokes of what is written
 * there do not darken it: the paper around what is covered */
export const edgeColor = (data: Uint8ClampedArray, width: number, height: number, rect: Rect): string => {
  const [x0, y0] = [Math.floor(rect.x * width), Math.floor(rect.y * height)];
  const [x1, y1] = [
    Math.min(width - 1, Math.ceil((rect.x + rect.w) * width)),
    Math.min(height - 1, Math.ceil((rect.y + rect.h) * height)),
  ];
  const channels: number[][] = [[], [], []];
  const take = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) channels[c].push(data[i + c]);
  };
  for (let x = x0; x <= x1; x++) {
    take(x, y0);
    take(x, y1);
  }
  for (let y = y0; y <= y1; y++) {
    take(x0, y);
    take(x1, y);
  }
  if (!channels[0].length) return "#ffffff";
  const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  return `#${channels.map((values) => median(values).toString(16).padStart(2, "0")).join("")}`;
};

// ---------- undo and redo ----------

/** the edit as it is, the steps that led to it (the oldest first) and those undone (the next to do again first) */
export type EditHistory = {past: PhotoEdit[]; now: PhotoEdit; future: PhotoEdit[]};

export const NO_HISTORY: EditHistory = {past: [], now: NO_EDIT, future: []};

const sameEdit = (a: PhotoEdit, b: PhotoEdit) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** a change made: a step (what was undone before it gone); one that changes nothing is none */
export const stepTo = (history: EditHistory, next: PhotoEdit): EditHistory =>
  sameEdit(history.now, next) ? history : {past: [...history.past, history.now], now: next, future: []};

/** the last step undone (nothing to undo: as it is) */
export const undoEdit = (history: EditHistory): EditHistory =>
  history.past.length
    ? {
        past: history.past.slice(0, -1),
        now: history.past[history.past.length - 1],
        future: [history.now, ...history.future],
      }
    : history;

/** the last step undone done again */
export const redoEdit = (history: EditHistory): EditHistory =>
  history.future.length
    ? {past: [...history.past, history.now], now: history.future[0], future: history.future.slice(1)}
    : history;

/** the straightenings a history's edits stand on (their photos kept; any other's let go) */
export const straightenings = (history: EditHistory) => {
  const all = new Set<Straightened>();
  for (const edit of [...history.past, history.now, ...history.future])
    for (let at = edit.straightened; at; at = at.edit.straightened) all.add(at);
  return all;
};
