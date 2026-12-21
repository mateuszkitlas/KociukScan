// A phone's rounded screen corners kept empty (client/layout.ts), a size for each way the app is shown: upright or on
// its side, fullscreen or not, installed or in a browser's tab, since each leaves the screen's corners to the app
// differently (a browser's bars cover the upper ones, fullscreen none).

/** how the app is shown now: its layout, fullscreen or not, installed or in the browser */
export type CornersCase = `${"portrait" | "landscape"} ${"fullscreen" | "window"} ${"installed" | "browser"}`;

/** a corner of the app (of its frame: the page turned, the frame's) */
export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export const CORNER_NAMES: Corner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

/** a case's empty squares: their size (CSS px) and the corners that have one */
export type CornersSet = {size: number; at: Corner[]};

/** what was chosen for each case (a case not chosen yet: `cornersFor`'s default) */
export type CornersBy = Partial<Record<CornersCase, CornersSet>>;

const LAYOUTS = ["portrait", "landscape"] as const;
const MODES = ["fullscreen", "window"] as const;
const PLACES = ["installed", "browser"] as const;
export const CORNERS_CASES: CornersCase[] = LAYOUTS.flatMap((layout) =>
  MODES.flatMap((mode) => PLACES.map((place): CornersCase => `${layout} ${mode} ${place}`)),
);

export const cornersCaseOf = ({
  layout,
  fullscreen,
  installed,
}: {
  layout: "portrait" | "landscape";
  fullscreen: boolean;
  installed: boolean;
}): CornersCase => `${layout} ${fullscreen ? "fullscreen" : "window"} ${installed ? "installed" : "browser"}`;

/** the largest square a corner keeps (CSS px) */
export const CORNER_MAX = 80;
/** how much the menu's Smaller and Larger change a size (CSS px) */
const CORNER_STEP = 2;
/** a size given when a corner is chosen while none is (CSS px): a common rounding */
export const CORNER_FIRST = 32;

/** a size within reason */
export const isCornerSize = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= CORNER_MAX;

/** a size a step smaller or larger, kept within reason */
export const stepCorner = (size: number, step: -1 | 1) =>
  Math.min(CORNER_MAX, Math.max(0, Math.round(size / CORNER_STEP) * CORNER_STEP + step * CORNER_STEP));

/** what was kept, made sound: the cases known, their sizes within reason (a bare size, as kept before the corners
 * were chosen one by one: all four) */
export const readCornersBy = (value: unknown): CornersBy => {
  if (!value || typeof value !== "object") return {};
  const saved = value as Record<string, unknown>;
  const read = (entry: unknown): CornersSet | undefined => {
    if (isCornerSize(entry)) return {size: entry, at: CORNER_NAMES};
    const {size, at} = (entry ?? {}) as Partial<CornersSet>;
    if (!isCornerSize(size) || !Array.isArray(at)) return undefined;
    return {size, at: CORNER_NAMES.filter((corner) => at.includes(corner))};
  };
  return Object.fromEntries(
    CORNERS_CASES.flatMap((key) => {
      const entry = read(saved[key]);
      return entry ? [[key, entry]] : [];
    }),
  );
};

/** a case's squares: those chosen for it, else `corners`' size (the one size kept before there were cases, or the
 * default) in every corner where nothing but the app covers the screen's, so none in a browser's tab, whose bars do,
 * and none at the top fullscreen upright, where the status bar hidden leaves nothing rounded to the app */
export const cornersFor = ({corners, cornersBy}: {corners: number; cornersBy: CornersBy}, key: CornersCase) =>
  cornersBy[key] ??
  ({
    size: corners,
    at: key.endsWith("window browser")
      ? []
      : key.startsWith("portrait fullscreen")
        ? ["bottom-left", "bottom-right"]
        : CORNER_NAMES,
  } satisfies CornersSet);

/** a case's squares with one corner turned on or off (one turned on while the size is none: a common size) */
export const toggleCorner = ({size, at}: CornersSet, corner: Corner): CornersSet =>
  !size
    ? {size: CORNER_FIRST, at: [corner]}
    : at.includes(corner)
      ? {size, at: at.filter((each) => each !== corner)}
      : {size: size || CORNER_FIRST, at: CORNER_NAMES.filter((each) => each === corner || at.includes(each))};

/** a corner's square's size now (0: none) */
export const cornerSize = ({size, at}: CornersSet, corner: Corner) => (at.includes(corner) ? size : 0);

/** whether a case keeps any corner empty */
export const anyCorner = ({size, at}: CornersSet) => size > 0 && at.length > 0;
