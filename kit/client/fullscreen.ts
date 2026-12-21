// Fullscreen with the screen kept on while it lasts (a phone that dims in the middle of what is shown is no use).
// It is entered in a press (a browser allows fullscreen only then, and the screen's wake lock is asked for in the same
// press) and left however it is left — Escape, the back gesture, a button, exitFullscreen — the lock given back then.
// A browser drops the lock when the page is hidden; client/wakeLock.ts takes it again when the page shows, so it holds
// for as long as this does.
//
// Where a page cannot be fullscreen (Safari on an iPhone: only a video can; a refused request), `overlay` keeps it a
// session all the same: the screen kept on, the app drawing what is fullscreen over the page itself (an installed app
// is on the whole screen anyway), and the back gesture leaving it (an entry in the page's history while it lasts,
// client/back.ts: what is open over it closed first).
import {openBack} from "./back.ts";
import {keepAwake} from "./wakeLock.ts";

type Session = {
  element: Element;
  release: () => void;
  real: boolean;
  /** an overlay's history entry: taken back when it ends otherwise than by Back */
  leave?: () => void;
};

let session: Session | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** whether this browser lets the page make an element fullscreen */
export const canFullscreen = () =>
  typeof document !== "undefined" && !!document.fullscreenEnabled && "requestFullscreen" in Element.prototype;

/** whether a session is on (`element`: that element's) */
export const isFullscreen = (element?: Element | null) =>
  session !== null && (element === undefined || session.element === element);

/** the element a session is on, or null */
export const fullscreenElement = () => session?.element ?? null;

/** follows sessions starting and ending; returns the unsubscribe */
export const onFullscreenChange = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const end = () => {
  const ended = session;
  if (!ended) return;
  session = null;
  ended.release();
  ended.leave?.();
  changed();
};

if (typeof window !== "undefined") {
  document.addEventListener("fullscreenchange", () => {
    if (session?.real && document.fullscreenElement !== session.element) end();
  });
}

export type FullscreenOptions = {
  /** where the browser cannot make it fullscreen, a session anyway: the app draws the element over the page */
  overlay?: boolean;
  /** the screen turned this way while it lasts (a phone's browser turns it only in its fullscreen; elsewhere the
   * page turns as the phone does) */
  orientation?: "landscape" | "portrait";
};

/** the screen turned as asked, and the release that lets it turn freely again (nothing where it cannot be turned) */
const turned = (orientation: FullscreenOptions["orientation"]): (() => void) => {
  const screenTurn = typeof screen !== "undefined" ? (screen.orientation as ScreenOrientation & Turnable) : undefined;
  if (!orientation || !screenTurn?.lock) return () => {};
  screenTurn.lock(orientation).catch(() => {});
  return () => {
    try {
      screenTurn.unlock?.();
    } catch {
      // never turned
    }
  };
};

/** what TypeScript's DOM types no longer have (lock and unlock are in browsers that turn the screen) */
type Turnable = {lock?: (orientation: string) => Promise<void>; unlock?: () => void};

/**
 * `element` (the whole page by default) fullscreen and the screen kept on; called in a press. Whether it is the
 * browser's fullscreen; without `overlay`, nothing at all when it cannot be
 */
export const enterFullscreen = async (
  element: Element = document.documentElement,
  {overlay = false, orientation}: FullscreenOptions = {},
): Promise<boolean> => {
  if (session?.element === element) return session.real;
  if (session) await exitFullscreen();
  const mine: Session = {element, release: keepAwake("fullscreen"), real: false};
  session = mine;
  changed();
  if (canFullscreen()) {
    try {
      await element.requestFullscreen({navigationUI: "hide"});
      if (session === mine) {
        mine.real = true;
        const release = mine.release;
        const unturn = turned(orientation);
        mine.release = () => {
          unturn();
          release();
        };
      }
      changed();
      return true;
    } catch {
      // refused (no press, a frame without the permission): an overlay, or nothing
    }
  }
  if (session !== mine) return false;
  if (!overlay) {
    end();
    return false;
  }
  // the back gesture ends it (its entry gone with it then)
  mine.leave = openBack(() => {
    mine.leave = undefined;
    if (session === mine) end();
  });
  return false;
};

/** the session ended: out of the browser's fullscreen, the screen let dim */
export const exitFullscreen = async () => {
  if (!session) return;
  if (session.real && document.fullscreenElement) {
    // fullscreenchange ends it
    await document.exitFullscreen().catch(() => end());
    if (session && !document.fullscreenElement) end();
  } else end();
};

/** in or out (a menu's Fullscreen, a key) */
export const toggleFullscreen = (element?: Element, options?: FullscreenOptions) =>
  isFullscreen(element) ? exitFullscreen() : enterFullscreen(element, options);
