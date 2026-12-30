// What the kit's floating parts share (Menu, Popover, Tooltip): where one goes beside what it is
// of, kept inside the window, and how it is dismissed — a press outside it, Escape, the window losing the focus, a
// dialog opening.
//
// Not the browser's Popover API and CSS anchor positioning: an element in the top layer is drawn outside
// the body's transform, and the kit turns and scales the body (client/layout.ts: a phone held the other way, the
// interface's size), so a menu there would be drawn upright and at 100% over a turned, scaled app (measured in
// Chromium 158: the anchor turned, the popover not). They stay in the body, and these do the placing.
import {useEffect} from "react";
import {useLatest} from "./useLatest.ts";

/** a dialog opened (ui/Dialog.tsx sends it): what floats closes, not to stay over it */
export const MODAL_OPENED = "app-kit:modal-opened";

type Box = {left: number; top: number; right: number; bottom: number};
type Size = {width: number; height: number};

/** the room a floating part has: the window (in the turned, scaled frame: client/layout.ts) */
const windowRoom = (): Size => ({width: window.innerWidth, height: window.innerHeight});

/**
 * the page's CSS zoom (the launcher's on a computer): the browser measures in the window's px, but a floating part's
 * left and top are CSS px that the zoom multiplies again, so what is placed is divided by it
 */
export const pageZoom = () => (typeof document === "undefined" ? 1 : document.body?.currentCSSZoom || 1);

/** a place measured in the window's px, as CSS px for a part under the page's zoom */
const unzoomed = (place: {left: number; top: number}, zoom: number) => ({
  left: place.left / zoom,
  top: place.top / zoom,
});

/** how far from the window's edges at least */
/**
 * where the floating parts and the dialogs are put: a panel open in the browser's top layer (the main menu's,
 * ui/MainMenu.tsx: a dropdown or a tip of it over it), over all else, else the element the browser shows on the whole
 * screen when there is one (outside it nothing is drawn), else the body
 */
export const layerRoot = (): Element =>
  [...document.querySelectorAll("dialog[open][data-layer]")].at(-1) ?? document.fullscreenElement ?? document.body;

export const MARGIN = 4;

/** `at` clamped so that `size` from it stays inside `room` (its far edge too, when it fits) */
const clamp = (at: number, size: number, room: number) => Math.max(MARGIN, Math.min(at, room - size - MARGIN));

/**
 * above or below `anchor` (`side`, the other when that one has no room and the other has), from its left edge, `gap`
 * away; kept inside `room` (over its anchor when neither side has room)
 */
export const placeBeside = (
  anchor: Box,
  size: Size,
  side: "above" | "below",
  gap = 4,
  room: Size = windowRoom(),
  zoom = pageZoom(),
) => {
  const above = anchor.top - size.height - gap;
  const below = anchor.bottom + gap;
  const fitsAbove = above >= MARGIN;
  const fitsBelow = below + size.height <= room.height - MARGIN;
  const top = side === "above" ? (fitsAbove || !fitsBelow ? above : below) : fitsBelow || !fitsAbove ? below : above;
  return unzoomed({left: clamp(anchor.left, size.width, room.width), top: clamp(top, size.height, room.height)}, zoom);
};

/**
 * a menu at (x, y): its left edge there, or its right edge (`leftward`); a submenu whose row's left edge is `beside`
 * goes left of the row when there is no room on its right. A button's menu (`above`: the button's top) with no room
 * under it opens upward, its bottom edge there (a phone's toolbar at the screen's bottom). Kept inside `room`
 */
export const placeAt = (
  x: number,
  y: number,
  size: Size,
  {leftward = false, beside, above}: {leftward?: boolean; beside?: number; above?: number} = {},
  room: Size = windowRoom(),
  zoom = pageZoom(),
) => {
  const wanted = leftward
    ? x - size.width
    : beside !== undefined && x + size.width > room.width - MARGIN
      ? beside - size.width + 2
      : x;
  const upward = above !== undefined && y + size.height > room.height - MARGIN && above - size.height >= MARGIN;
  const top = upward ? above - size.height : y;
  return unzoomed({left: clamp(wanted, size.width, room.width), top: clamp(top, size.height, room.height)}, zoom);
};

/**
 * closes a floating part: a press outside it (`inside` says what is not), Escape, a dialog opening, and with `blur`
 * the window losing the focus. `holdsDialogs`: a part whose own buttons open dialogs (a popover's list asking before
 * it deletes) stays open under them, a press in one not outside it. A press on what has `data-keeps-menus` (a split's
 * edge, a layout's widget dragged) is not outside anything
 */
export const useDismiss = (
  onDismiss: () => void,
  inside: (target: Node) => boolean,
  {blur = false, holdsDialogs = false, active = true}: {blur?: boolean; holdsDialogs?: boolean; active?: boolean} = {},
) => {
  const dismiss = useLatest(onDismiss);
  const within = useLatest(inside);
  useEffect(() => {
    if (!active) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.type === "pointerdown") {
        const target = event.target as Node;
        if (within.current(target)) return;
        // what sizes or moves the layout (a split's edge, a widget dragged by its name): a menu open stays open, so
        // the main menu's Edit the layout is still there to be turned off
        if ((target as Element).closest?.("[data-keeps-menus]")) return;
        if (holdsDialogs && (target as Element).closest?.('[role="dialog"][aria-modal="true"]')) return;
      }
      dismiss.current();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", close);
    if (!holdsDialogs) window.addEventListener(MODAL_OPENED, close);
    if (blur) window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", close);
      window.removeEventListener(MODAL_OPENED, close);
      window.removeEventListener("blur", close);
    };
  }, [active, blur, holdsDialogs, dismiss, within]);
};
