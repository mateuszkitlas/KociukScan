// What kind of screen and pointer the app runs on, from CSS media queries, as React hooks that follow changes (a
// phone turned, a window resized, a mouse plugged into a tablet).
import {useSyncExternalStore} from "react";

/** narrower than this: the phone layout (the panels as a bottom sheet) */
export const NARROW_PX = 768;

const NARROW = `(max-width: ${NARROW_PX - 1}px)`;
const COARSE = "(pointer: coarse)";
/** a phone on its side: a touch screen that is low and wider than high (the panels as a sheet on the right) */
const PHONE_LANDSCAPE = "(pointer: coarse) and (max-height: 540px) and (orientation: landscape)";

/** one list per query, kept: React asks for its value at every render of every component that reads it */
const lists = new Map<string, MediaQueryList>();
const media = (query: string) => {
  if (typeof window === "undefined") return null;
  let list = lists.get(query);
  if (!list) lists.set(query, (list = window.matchMedia(query)));
  return list;
};

/** whether a CSS media query holds, following changes */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (listener) => {
      const list = media(query);
      list?.addEventListener("change", listener);
      return () => list?.removeEventListener("change", listener);
    },
    () => media(query)?.matches ?? false,
    () => false,
  );

/** the phone layout, upright or on its side (a phone has it whichever way its screen is) */
export const useNarrow = () => useMedia(`${NARROW}, ${PHONE_LANDSCAPE}`) || isPhone();
/**
 * a phone on its side: the panels go to the right of the main view. `chosen`: the layout the app lets a phone pick
 * (the page is turned when the screen is the other way); without it, and on a touch screen of another size, by
 * the screen's shape
 */
export const useLandscapePhone = (chosen?: "portrait" | "landscape") => {
  const sideways = useMedia(PHONE_LANDSCAPE);
  return chosen && isPhone() ? chosen === "landscape" : sideways;
};
/** a finger, not a mouse: bigger handles */
export const useCoarse = () => useMedia(COARSE);

/** a phone (or a small tablet): a touch screen that is small on its shorter side */
export const isPhone = () => {
  if (typeof window === "undefined") return false;
  return !!media(COARSE)?.matches && Math.min(window.screen.width, window.screen.height) < NARROW_PX;
};
