// The arithmetic of a grid dragged into another order (DragGrid.tsx): the item the pointer is over (or nearest to,
// either way: a grid's rows, a column's items), whether the items are laid in rows, and on which side of the one it
// is over the dragged one goes.

type Box = {left: number; top: number; right: number; bottom: number};

/** the box a point is in, else the nearest (−1: none) */
export const nearestIndex = (boxes: readonly Box[], x: number, y: number) => {
  let best = -1;
  let bestDistance = Infinity;
  boxes.forEach(({left, top, right, bottom}, i) => {
    const dx = x < left ? left - x : x > right ? x - right : 0;
    const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) [best, bestDistance] = [i, distance];
  });
  return best;
};

/** whether the items run across, in rows (the first two side by side), rather than down a column */
export const inRows = (boxes: readonly Box[]) =>
  boxes.length > 1 && Math.abs(boxes[0].top - boxes[1].top) < Math.abs(boxes[0].left - boxes[1].left);

/** the side of the item at `onto` the one at `from` goes: after it when it comes from before it */
export const sideOf = (from: number, onto: number) => (from < onto ? "after" : "before");
