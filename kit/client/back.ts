// The system's Back — Android's button or gesture in an installed app, a browser's ← — closes what is open over the app
// first, the innermost first (a dialog, a question, a menu, a full-screen list, a popover, an overlay on the whole
// screen), then goes back through the tabs chosen, and only then leaves the app. Each is an entry in the
// page's history (history.pushState with the address as it is: the app's prefix, the launcher's address kept): Back
// (popstate) takes the innermost and closes it. One closed any other way (its ×, a choice, Escape) takes its entry back
// (history.go, once for all closed in the same moment; one opened in that moment takes the entry over instead), so
// entries do not pile up; one closed under another still open is skipped when Back comes to it. The page's first entry
// is marked as this page's own (replaceState), and entries a page loaded before left behind (a reload) are skipped too:
// at the first entry the system does what it does (an installed app closes; Firefox's on Android shows an empty dark
// screen instead, left only by killing the app: so whatever is open over the app has its entry, the browser's own close
// request for a native <dialog> is not enough). An entry given `onForward` (a tab chosen) is done again by the system's
// Forward after Back undid it, until something new is opened.
//
//   openBack(onBack, onForward?) → done   an entry: Back calls onBack, Forward after it onForward; done() when it is
//                                         closed otherwise
//   useBack(open, onBack)          the same for a part while `open` (a dialog: while it is drawn)
//   whenSettled(then)              `then` once the entries closed just now are gone back over
//   openState() → {get, set, subscribe}  open or not, kept outside any component, an entry while open (the main menu)
import {useEffect} from "react";
import {useLatest} from "../ui/useLatest.ts";

/** what of the window the stack uses (a test gives its own) */
export type BackWindow = {
  history: Pick<History, "pushState" | "replaceState" | "go" | "state">;
  addEventListener: (type: "popstate", listener: (event: {state: unknown}) => void) => void;
};

type Entry = {id: number; onBack: () => void; onForward?: () => void; dead: boolean};
type Mark = {appKitBack: number; appKitPage: string};

/** the stack over `win`'s history (`page`: this page load's mark, so another's entries are known) */
export const backStack = (win: BackWindow, page: string) => {
  const stack: Entry[] = [];
  let next = 1;
  /** entries Back undid that Forward does again, the nearest first (as the browser's forward entries are) */
  let ahead: Entry[] = [];
  /** entries closed at the top, to be gone back over (once, after what closes in the same moment) */
  let pending = 0;
  /** traversals of ours whose popstate is not the user's Back */
  let ours = 0;
  /** what waits for them (`whenSettled`) */
  let waiting: (() => void)[] = [];
  const mark = (id: number): Mark => ({appKitBack: id, appKitPage: page});
  /** where a history state is: this page's level (0: its first entry, or anything not ours), or "stale": another
   * page load's */
  const levelOf = (state: unknown): number | "stale" => {
    const m = state as Partial<Mark> | null;
    if (typeof m?.appKitBack !== "number") return 0;
    return m.appKitPage === page ? m.appKitBack : "stale";
  };

  win.history.replaceState({...(win.history.state as object | null), ...mark(0)}, "");

  const flush = () => {
    if (!pending) return;
    const count = pending;
    pending = 0;
    stack.splice(stack.length - count, count);
    ours++;
    win.history.go(-count);
  };

  win.addEventListener("popstate", ({state}) => {
    if (ours > 0) {
      ours--;
      if (ours) return;
      const settled = waiting;
      waiting = [];
      return settled.forEach((then) => then());
    }
    const level = levelOf(state);
    // another page load's entry: on past it, as Back would have gone
    if (level === "stale") return win.history.go(-1);
    const top = stack[stack.length - 1];
    // Forward to an entry Back undid: done again, with any it passed by
    if (level > 0 && ahead.some((entry) => entry.id === level)) {
      while (ahead.length && ahead[0].id <= level) {
        const entry = ahead.shift()!;
        stack.push(entry);
        entry.onForward!();
      }
      return;
    }
    // forward to an entry no longer open (a browser's →): back where it was
    if (level > 0 && !stack.some((entry) => entry.id === level) && (!top || level > top.id)) {
      ours++;
      return win.history.go(-1);
    }
    // what is over where Back came to: closed, the innermost first (one, unless entries were skipped)
    let closed = 0;
    while (stack.length && stack[stack.length - 1].id > level) {
      const entry = stack.pop()!;
      if (!entry.dead) {
        closed++;
        entry.onBack();
        if (entry.onForward) ahead.unshift(entry);
      }
    }
    // only skipped ones: Back goes on to the next that is open (never past the first entry)
    if (!closed && level > 0) return win.history.go(-1);
    // one closed, and where Back came to closed already: gone back over, so the next Back is not lost on it
    let dead = 0;
    for (let i = stack.length - 1; i >= 0 && stack[i].dead; i--) dead++;
    if (closed && dead) {
      stack.splice(stack.length - dead, dead);
      ours++;
      win.history.go(-dead);
    }
  });

  const openBack = (onBack: () => void, onForward?: () => void) => {
    const entry: Entry = {id: next++, onBack, onForward, dead: false};
    // the browser's forward entries are cut by a new one
    ahead = [];
    if (pending) {
      // the top entry, closed a moment ago and not gone back over yet: this one takes it over (closed ones under it
      // stay, to be skipped)
      stack.pop();
      pending = 0;
      stack.push(entry);
      win.history.replaceState(mark(entry.id), "");
    } else {
      stack.push(entry);
      win.history.pushState(mark(entry.id), "");
    }
    return () => {
      if (entry.dead || !stack.includes(entry)) return;
      entry.dead = true;
      // the top ones closed: gone back over (in a moment, with any closed with them)
      let dead = 0;
      for (let i = stack.length - 1; i >= 0 && stack[i].dead; i--) dead++;
      if (dead > pending) {
        pending = dead;
        queueMicrotask(flush);
      }
    };
  };

  /** a browser goes back over an entry in its own time (Firefox): one opened before that would be the one it takes */
  const whenSettled = (then: () => void) => {
    let done = false;
    const once = () => {
      if (!done) then();
      done = true;
    };
    if (ours || pending) waiting.push(once);
    // a browser that never says it went back does not keep it waiting for good
    setTimeout(once, ours || pending ? 500 : 0);
  };

  return {openBack, whenSettled, depth: () => stack.length};
};

const PAGE = Math.random().toString(36).slice(2);
const stack = typeof window === "undefined" ? null : backStack(window as unknown as BackWindow, PAGE);

/** an entry for something open: Back calls `onBack` (to close it), Forward after it `onForward` (to open it again);
 * the function given back is called when it is closed any other way */
export const openBack = (onBack: () => void, onForward?: () => void): (() => void) =>
  stack?.openBack(onBack, onForward) ?? (() => {});

/** calls `then` once the entries closed just now are gone back over (none: at once, after this press) */
export const whenSettled = (then: () => void) => void stack?.whenSettled(then);

/** a part's entry while `open`: Back calls the latest `onBack` */
export const useBack = (open: boolean, onBack: () => void) => {
  const latest = useLatest(onBack);
  useEffect(() => {
    if (!open) return;
    return openBack(() => latest.current());
  }, [open, latest]);
};

/**
 * whether something is open, kept outside any component (the main menu's panel: still open when the app is drawn
 * anew), with an entry while it is: Back closes it; closed otherwise, its entry taken back. `open`: the stack's
 * openBack (a test gives its own)
 */
export const openState = (open: (onBack: () => void) => () => void = openBack) => {
  let isOpen = false;
  /** its entry taken back (none once Back has taken it) */
  let done: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    if (next === isOpen) return;
    isOpen = next;
    const closing = done;
    done = next
      ? open(() => {
          done = undefined;
          set(false);
        })
      : undefined;
    closing?.();
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => isOpen,
    set,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
};
