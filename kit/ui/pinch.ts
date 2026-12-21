// A layer that covers the window (the main menu's panel) kept on what the phone shows when the page is pinch-zoomed:
// a fixed element stays on the layout viewport, so zoomed in it would be cut off and moved aside.

/** what of the browser's visualViewport is used (a test gives its own) */
export type Visual = {offsetLeft: number; offsetTop: number; scale: number};

/** the panel moved to the visual viewport's corner and made smaller by its scale, so it looks as unzoomed; `zoom` is
 * the panel's own CSS zoom (its lengths, the translation too, are multiplied by it); null when the page is not zoomed */
export const pinchedFrame = (visual: Visual, zoom: number): {x: number; y: number; unscale: number} | null => {
  if (Math.abs(visual.scale - 1) < 0.01 && !visual.offsetLeft && !visual.offsetTop) return null;
  return {x: visual.offsetLeft / zoom, y: visual.offsetTop / zoom, unscale: 1 / visual.scale};
};

/** keeps `element` on the visual viewport while the page is pinch-zoomed (data-pinched and the --pinch-* variables
 * its CSS uses); the function given back stops it */
export const followVisualViewport = (element: HTMLElement): (() => void) => {
  const visual = window.visualViewport;
  if (!visual) return () => {};
  const update = () => {
    const zoom = (element as HTMLElement & {currentCSSZoom?: number}).currentCSSZoom ?? 1;
    const frame = pinchedFrame(visual, zoom);
    element.toggleAttribute("data-pinched", !!frame);
    if (!frame) return;
    element.style.setProperty("--pinch-x", `${frame.x}px`);
    element.style.setProperty("--pinch-y", `${frame.y}px`);
    element.style.setProperty("--pinch-unscale", String(frame.unscale));
  };
  update();
  visual.addEventListener("resize", update);
  visual.addEventListener("scroll", update);
  return () => {
    visual.removeEventListener("resize", update);
    visual.removeEventListener("scroll", update);
  };
};
