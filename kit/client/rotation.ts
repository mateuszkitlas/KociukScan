// The arithmetic of a page turned by a quarter (client/layout.ts): how much to turn it, and where a point or a box of
// the screen is in the turned frame. Pure, for the unit tests.

/** a quarter turn of the page, clockwise (90: the phone is turned with its top to the left), or none */
export type Rotation = 0 | 90 | -90;

/**
 * how much to turn the page for a layout, on this screen now. The screen's side is its orientation's where the browser
 * says it: the window's shape lies while a keyboard is up (an upright phone's window then wider than high)
 */
export const rotationFor = (
  layout: "portrait" | "landscape",
  screen: {width: number; height: number; type?: string},
): Rotation => {
  const landscape = screen.type ? screen.type.startsWith("landscape") : screen.width > screen.height;
  if ((layout === "landscape") === landscape) return 0;
  // upright on a screen that is on its side: turned back the way the phone was turned
  if (layout === "portrait") return screen.type === "landscape-secondary" ? 90 : -90;
  return 90;
};

/** a point of the screen (client coordinates) in the turned frame */
export const toFrame = (x: number, y: number, turn: Rotation, width: number, height: number): [number, number] =>
  turn === 90 ? [y, width - x] : turn === -90 ? [height - y, x] : [x, y];

/** a point of the turned frame back on the screen (client coordinates): `toFrame`'s inverse */
export const fromFrame = (x: number, y: number, turn: Rotation, width: number, height: number): [number, number] =>
  turn === 90 ? [width - y, x] : turn === -90 ? [y, height - x] : [x, y];

/** a box of the screen in the turned frame */
export const rectToFrame = (
  box: {left: number; top: number; width: number; height: number},
  turn: Rotation,
  width: number,
  height: number,
) => {
  if (turn === 90) return {left: box.top, top: width - box.left - box.width, width: box.height, height: box.width};
  if (turn === -90) return {left: height - box.top - box.height, top: box.left, width: box.height, height: box.width};
  return box;
};
