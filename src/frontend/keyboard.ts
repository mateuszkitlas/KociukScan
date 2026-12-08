// The keyboard shortcuts the README lists (`useKeyboardShortcuts`): Up and Down go to another page, Left and Right
// turn it, with Shift they move its crop frame (Ctrl: 5 at a time), D duplicates the page, Delete deletes it; none
// while a field or a dialog has the keys.
import {useEffect} from "react";
import {useLatest} from "../../kit/ui/useLatest.ts";
import {deletePage, run} from "./actions.ts";
import type {StatePair} from "./state.ts";

/** a key the focused element has for itself (a field, a slider), or anything while a dialog is open */
const taken = (event: KeyboardEvent) =>
  event.defaultPrevented ||
  (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]")) ||
  document.querySelector('[role="dialog"][aria-modal="true"]') !== null;

/** Keyboard shortcuts listed in the README. Holding an arrow repeats it; D and Delete do not. */
/** `off`: no key heard (while the book loads) */
export const useKeyboardShortcuts = ({state, set}: StatePair, off = false) => {
  const latest = useLatest(state);
  useEffect(() => {
    if (off) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (taken(event)) return;
      const {code, shiftKey, ctrlKey, repeat} = event;
      const step = ctrlKey ? 5 : 1;
      // the arrows are the page's, not a scroll of the page list (whose page has the focus once pressed)
      if (code.startsWith("Arrow")) event.preventDefault();
      switch (`${code}${shiftKey ? "+" : "-"}`) {
        case "ArrowDown-":
          return set.current.nextPrevPage(1);
        case "ArrowUp-":
          return set.current.nextPrevPage(-1);
        case "ArrowLeft-":
          return set.current.rotate(-0.25);
        case "ArrowRight-":
          return set.current.rotate(0.25);
        case "ArrowDown+":
          return set.current.move(0, step);
        case "ArrowUp+":
          return set.current.move(0, -step);
        case "ArrowLeft+":
          return set.current.move(-step, 0);
        case "ArrowRight+":
          return set.current.move(step, 0);
        case "KeyD-":
          if (!repeat) set.current.duplicate();
          return;
        case "Delete-": {
          const page = latest.current.cPageFull;
          if (!repeat && page) run(deletePage(set, page.idx));
          return;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [set, latest, off]);
};
