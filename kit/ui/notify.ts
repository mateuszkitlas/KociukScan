// A short word that something was done (a text copied, a file saved): a notice in the window's lower right corner,
// gone by itself after a moment — the way the apps confirm what a press did, rather than a button that says "Copied"
// for a while. Nothing waits for it and it takes no focus; a screen reader reads it when it can (a polite live
// region). Several stand one over another, the newest lowest (the same again takes the place of the one shown); they
// stay while the pointer is on them or the page is not seen, and a press on one puts it away. Above the bars along
// the window's bottom (a status bar, a phone's toolbar and tabs) and its safe areas, over dialogs and menus.
//
//   notify("Saved");
//   notify("Copied: “{text}”", {text: excerpt(copied)});   // a value is the user's own: shown as it is
//   notify("There is a new version: reload", {}, {icon: "loop", title: "Reload", run: () => location.reload()});
//
// The text is English with its translation in the dictionaries, as any other (`{names}` for its values). Drawn in a
// root of its own (ui/noticeHost.tsx, ui/Notices.tsx), made on the first notice: an app mounts nothing. No JSX here:
// an app's state modules may notify, and Node's tests still load them (without a page, kept and timed, not drawn).

import type {IconName} from "./Icon.tsx";

/** what a notice offers to do: an icon button beside its text (`title` in English, translated) */
export type NoticeAction = {icon: IconName; title: string; run: () => void};

/** a notice: its text (English; `{names}` filled by `values`, the user's own), going away once `leaving` */
export type Notice = {
  id: number;
  text: string;
  values: Record<string, string>;
  leaving: boolean;
  action?: NoticeAction;
};

/** how long a notice stays, and how long it takes to go (ms; ui/Notices.module.css fades it so long) */
export const NOTICE_MS = 2500;
/** how long one offering an action stays: time to read it and reach its button */
export const ACTION_MS = 10_000;
export const LEAVE_MS = 200;
/** what is left of its time once it is let go (the pointer off it, the page seen again), at least */
export const AGAIN_MS = 1000;
/** shown at once at most: a new one sends the oldest away */
export const MOST = 4;

let notices: readonly Notice[] = [];
let made = 0;
const listeners = new Set<() => void>();
/** each notice's time: what is left of it, since when it runs (null: held) */
const clocks = new Map<number, {left: number; since: number | null; timer?: ReturnType<typeof setTimeout>}>();
/** why the notices stay now: the pointer on them, the page not seen */
const holds = new Set<"pointer" | "hidden">();

const put = (next: readonly Notice[]) => {
  notices = next;
  for (const listener of listeners) listener();
};

const run = (id: number) => {
  const clock = clocks.get(id);
  if (!clock || clock.since !== null || holds.size) return;
  clock.since = Date.now();
  clock.timer = setTimeout(() => dismissNotice(id), clock.left);
};

const stop = (id: number) => {
  const clock = clocks.get(id);
  if (!clock || clock.since === null) return;
  clearTimeout(clock.timer);
  clock.left = Math.max(AGAIN_MS, clock.left - (Date.now() - clock.since));
  clock.since = null;
};

const hold = (why: "pointer" | "hidden", on: boolean) => {
  const was = holds.size > 0;
  if (on) holds.add(why);
  else holds.delete(why);
  if (!was && holds.size) for (const id of clocks.keys()) stop(id);
  if (was && !holds.size) for (const id of clocks.keys()) run(id);
};

let drawn = false;
/** the root they are drawn in, made once (ui/noticeHost.tsx); the page hidden holds them */
const draw = () => {
  if (drawn || typeof document === "undefined") return;
  drawn = true;
  document.addEventListener("visibilitychange", () => hold("hidden", document.hidden));
  hold("hidden", document.hidden);
  import("./noticeHost.tsx").then(
    (module) => module.mountNotices(),
    // its part of the bundle did not come (offline): tried again at the next one
    () => (drawn = false),
  );
};

const sameValues = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([name, value]) => b[name] === value);

/** a notice: `text` in English (its translation in the dictionaries), its `{names}` filled by `values` — the user's
 * own (a name, what was copied), shown as they are */
export const notify = (text: string, values: Record<string, string | number> = {}, action?: NoticeAction) => {
  const given = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)]));
  // the same again (a button pressed twice): in place of the one shown, anew
  const same = notices.filter((n) => !n.leaving && n.text === text && sameValues(n.values, given));
  for (const n of same) {
    clearTimeout(clocks.get(n.id)?.timer);
    clocks.delete(n.id);
  }
  const kept = notices.filter((n) => !same.includes(n));
  const notice: Notice = {id: ++made, text, values: given, leaving: false, ...(action && {action})};
  clocks.set(notice.id, {left: action ? ACTION_MS : NOTICE_MS, since: null});
  put([...kept, notice]);
  run(notice.id);
  // too many: the oldest go
  const staying = notices.filter((n) => !n.leaving);
  for (const n of staying.slice(0, Math.max(0, staying.length - MOST))) dismissNotice(n.id);
  draw();
};

/** a notice put away now (its time is up, or it was pressed): it fades, then is gone */
export const dismissNotice = (id: number) => {
  const clock = clocks.get(id);
  if (!clock) return;
  clearTimeout(clock.timer);
  clocks.delete(id);
  put(notices.map((n) => (n.id === id ? {...n, leaving: true} : n)));
  setTimeout(() => put(notices.filter((n) => n.id !== id)), LEAVE_MS);
};

/** the notices now, the oldest first */
export const noticesNow = () => notices;

/** told each time they change; gives what stops it */
export const onNotices = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** the pointer on them (they stay) or off them (their time runs again, at least `AGAIN_MS`) */
export const holdNotices = (on: boolean) => hold("pointer", on);

type Box = {top: number; left: number; width: number; height: number};

/**
 * how high from the frame's bottom the bars along it reach under the notices' corner (its right `corner` px): a bar
 * whose bottom is the frame's, another whose bottom is that one's top, and so on (a toolbar over a status bar); one
 * elsewhere (a panel's own, higher up; one only on the left) is not under them
 */
export const barsHeight = (bars: readonly Box[], frame: {width: number; height: number}, corner = 360) => {
  let edge = frame.height;
  for (;;) {
    const under = bars.filter(
      (bar) =>
        bar.height > 0 &&
        bar.top < edge - 1 &&
        bar.top + bar.height >= edge - 2 &&
        bar.left + bar.width > frame.width - corner,
    );
    if (!under.length) return frame.height - edge;
    edge = Math.min(...under.map((bar) => bar.top));
  }
};
