import { useEffect } from "react";
import { SetState } from "./state.mjs";

/** Keyboard shortcuts listed in the README. Holding an arrow repeats it; D and Delete do not. */
export const useKeyboardShortcuts = (set: SetState) =>
  useEffect(() => {
    const onKeyDown = ({ code, shiftKey, ctrlKey, repeat }: KeyboardEvent) => {
      const step = ctrlKey ? 5 : 1;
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
        case "Delete-":
          if (!repeat) {
            set(rs =>
              rs.cPageFull ? { modal: { kind: "deletePage", pageIdx: rs.cPageFull.idx } } : {},
            );
          }
          return;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [set]);
