// How an app is drawn on this device (client/layout.ts), kept in this device's storage under the app's name, for an
// app with no store of its own for it: `createViewPrefs(appKey("view", "<app>"))`, then `installLayout(prefs)` at
// start and `viewMenuItems(prefs.get(), prefs.set)` (ui/viewMenu.ts) in the app's main menu. An app drawn otherwise
// until the user changes it gives its own defaults (`createViewPrefs(key, {uiScale: 1.25})`: bigger).
import {useSyncExternalStore} from "react";
import {isPhone} from "../ui/device.ts";
import {isCornerSize, readCornersBy} from "./corners.ts";
import type {ViewPrefs, ViewSource} from "./layout.ts";
import {UI_SCALES} from "./scale.ts";

/** a phone's corners by default: a common rounding; elsewhere none */
export const defaultCorners = () => (isPhone() ? 32 : 0);

/** a size the menu steps through */
const isScale = (value: unknown): value is number =>
  typeof value === "number" && value >= UI_SCALES[0] && value <= UI_SCALES[UI_SCALES.length - 1];

/** what was kept, made sound (anything missing or wrong: the default — the app's own `defaults`, else the kit's;
 * anything else kept left out, so a setting no longer read changes nothing) */
export const readViewPrefs = (value: unknown, corners = 0, defaults: Partial<ViewPrefs> = {}): ViewPrefs => {
  const saved = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof ViewPrefs, unknown>>;
  return {
    uiScale: isScale(saved.uiScale) ? saved.uiScale : isScale(defaults.uiScale) ? defaults.uiScale : 1,
    layout:
      saved.layout === "landscape" || saved.layout === "portrait" ? saved.layout : (defaults.layout ?? "portrait"),
    corners: isCornerSize(saved.corners) ? saved.corners : corners,
    cornersBy: readCornersBy(saved.cornersBy),
  };
};

export type ViewPrefsStore = ViewSource & {
  /** what to set, or how from what they are */
  set: (change: Partial<ViewPrefs> | ((prefs: ViewPrefs) => Partial<ViewPrefs>)) => void;
  /** the prefs in a component, following changes */
  use: () => ViewPrefs;
};

/** `defaults`: the app's own, where the device has kept nothing else (else the kit's: 100%) */
export const createViewPrefs = (storageKey: string, defaults: Partial<ViewPrefs> = {}): ViewPrefsStore => {
  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? "null") as unknown;
    } catch {
      return null;
    }
  };
  let prefs = readViewPrefs(load(), defaultCorners(), defaults);
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const get = () => prefs;
  return {
    get,
    subscribe,
    set: (change) => {
      prefs = {...prefs, ...(typeof change === "function" ? change(prefs) : change)};
      try {
        localStorage.setItem(storageKey, JSON.stringify(prefs));
      } catch {
        // no storage: for this page only
      }
      for (const listener of listeners) listener();
    },
    use: () => useSyncExternalStore(subscribe, get, get),
  };
};
