// Where a dragged window (ui/Dialog.tsx) may go: anywhere, as long as its title bar stays on the screen to be caught
// again.

export type Offset = {x: number; y: number};

/** how much of the title bar's width stays on the screen at least, in pixels */
export const KEEP_VISIBLE = 64;

/**
 * the offset from its centred place, clamped so the title bar stays reachable: its top edge on the screen, at most
 * `keep` pixels of it beside the screen's edges. `box` is where the window stands with no offset
 */
export const clampOffset = (
  offset: Offset,
  box: {left: number; top: number; width: number},
  barHeight: number,
  view: {width: number; height: number},
  keep = KEEP_VISIBLE,
): Offset => {
  const reach = Math.min(keep, box.width);
  const x = Math.min(view.width - reach - box.left, Math.max(reach - box.width - box.left, offset.x));
  const y = Math.min(view.height - barHeight - box.top, Math.max(-box.top, offset.y));
  return {x, y};
};
