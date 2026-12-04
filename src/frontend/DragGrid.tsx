// Items put in another order by dragging them, laid in rows (a phone's page list) or down a column (a computer's):
// with a mouse anywhere on an item (a press that does not move stays a click), with a finger once held a moment (a
// finger that moves at once scrolls). Where it goes is the item the pointer is over, else the nearest, either way
// (dragGrid.ts): in that one's place, the ones between moved over, shown by a line on that side. Near the top or the
// bottom of what scrolls them the items scroll on while one is dragged. The items are laid out by their container:
// this adds no box of its own (display: contents).
//
// The app's own until a second app needs it: the kit's ui/DragList.tsx is a column of lines, each with a handle, its
// mouse not taking a press on a button — a page here is a button, and a phone's pages are in rows.
import {useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode} from "react";
import {useLatest} from "../../kit/ui/useLatest.ts";
import {inRows, nearestIndex, sideOf} from "./dragGrid.ts";
import styles from "./DragGrid.module.css";

/** a mouse moved this far (px) drags; less, it is a click */
const MOUSE_SLOP = 5;
/** a finger held this long (ms) on an item drags it */
const HOLD_MS = 300;
/** a finger that moves this far (px) before then scrolls instead */
const TOUCH_SLOP = 10;
/** the band at the scroller's top and bottom where a drag scrolls it (px), and its fastest step a frame */
const EDGE_PX = 48;
const SCROLL_PX = 14;

/** what scrolls the element (the nearest ancestor that can) */
const scrollerOf = (element: HTMLElement | null): HTMLElement | null => {
  for (let at = element?.parentElement; at; at = at.parentElement) {
    const {overflowY} = getComputedStyle(at);
    if ((overflowY === "auto" || overflowY === "scroll") && at.scrollHeight > at.clientHeight) return at;
  }
  return null;
};

/** a press on an item, not yet a drag (a mouse not moved, a finger not held) */
type Press = {pointer: number; from: number; x: number; y: number; mouse: boolean};
type Drag = {from: number; onto: number; across: boolean};

export const DragGrid = ({
  keys,
  item,
  onMove,
}: {
  /** each item's React key, in their order */
  keys: readonly string[];
  item: (index: number) => ReactNode;
  /** the item at `from` put at `to` */
  onMove: (from: number, to: number) => void;
}) => {
  // drawn from the state; the listeners read the ref, which is always the latest
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragNow = useRef<Drag | null>(null);
  const show = (next: Drag | null) => {
    dragNow.current = next;
    setDrag(next);
  };
  const grid = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** the window's listeners of the press going on */
  const unlisten = useRef<() => void>(undefined);
  /** the pointer while it drags: what is under it, and the scrolling at the edges */
  const pointer = useRef({x: 0, y: 0});
  /** a drag has just ended: the click its release makes is not a press of the item */
  const swallow = useRef(false);
  const moved = useLatest(onMove);

  const boxes = () =>
    [...(grid.current?.querySelectorAll<HTMLElement>(":scope > [data-drag-index]") ?? [])].map((element) =>
      element.getBoundingClientRect(),
    );
  /** the item at the pointer (else the nearest) as what the dragged one goes onto */
  const follow = (x: number, y: number) => {
    const now = dragNow.current;
    const onto = nearestIndex(boxes(), x, y);
    if (now && onto >= 0 && onto !== now.onto) show({...now, onto});
  };

  const end = () => {
    clearTimeout(hold.current);
    unlisten.current?.();
    unlisten.current = undefined;
    press.current = null;
    show(null);
  };
  const begin = (from: number) => show({from, onto: from, across: inRows(boxes())});

  const move = (event: PointerEvent) => {
    const at = press.current;
    if (!at || event.pointerId !== at.pointer) return;
    pointer.current = {x: event.clientX, y: event.clientY};
    if (!dragNow.current) {
      const far = Math.hypot(event.clientX - at.x, event.clientY - at.y);
      if (at.mouse && far > MOUSE_SLOP) begin(at.from);
      // a finger moving before it is held: the list scrolls, no drag
      else if (!at.mouse && far > TOUCH_SLOP) end();
      return;
    }
    event.preventDefault();
    follow(event.clientX, event.clientY);
  };
  const up = (event: PointerEvent) => {
    if (!press.current || event.pointerId !== press.current.pointer) return;
    const done = dragNow.current;
    if (done) {
      swallow.current = true;
      setTimeout(() => (swallow.current = false));
      if (done.onto !== done.from) moved.current(done.from, done.onto);
    }
    end();
  };
  const listeners = useLatest({move, up, end});

  const start = (from: number, event: ReactPointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    end();
    const mouse = event.pointerType === "mouse";
    press.current = {pointer: event.pointerId, from, x: event.clientX, y: event.clientY, mouse};
    pointer.current = {x: event.clientX, y: event.clientY};
    // a finger: dragged once held still
    if (!mouse) hold.current = setTimeout(() => press.current && begin(from), HOLD_MS);
    // the press goes on outside the item: the window hears it
    const onMove = (e: PointerEvent) => listeners.current.move(e);
    const onUp = (e: PointerEvent) => listeners.current.up(e);
    const onCancel = (e: PointerEvent) => e.pointerId === event.pointerId && listeners.current.end();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    unlisten.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  };

  // A finger's drag keeps the page from scrolling under it. The listener is there before any touch: one added once
  // the finger is down may not stop the scroll (a browser decides at the touch's start whether to wait for the page).
  useEffect(() => {
    const still = (event: TouchEvent) => dragNow.current && event.cancelable && event.preventDefault();
    window.addEventListener("touchmove", still, {passive: false});
    return () => {
      window.removeEventListener("touchmove", still);
      unlisten.current?.();
      clearTimeout(hold.current);
    };
  }, []);

  // while an item is dragged, the items scroll on at their scroller's edges
  const dragging = drag !== null;
  const followed = useLatest(follow);
  useEffect(() => {
    if (!dragging) return;
    const scroller = scrollerOf(grid.current);
    if (!scroller) return;
    let frame = 0;
    const step = () => {
      const {top, bottom} = scroller.getBoundingClientRect();
      const {x, y} = pointer.current;
      const by =
        y < top + EDGE_PX
          ? -SCROLL_PX * Math.min(1, (top + EDGE_PX - y) / EDGE_PX)
          : y > bottom - EDGE_PX
            ? SCROLL_PX * Math.min(1, (y - bottom + EDGE_PX) / EDGE_PX)
            : 0;
      if (by) {
        scroller.scrollTop += by;
        followed.current(x, y);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [dragging, followed]);

  return (
    <div ref={grid} className={styles.grid} data-dragging={dragging || undefined}>
      {keys.map((key, index) => (
        <div
          key={key}
          className={styles.item}
          data-drag-index={index}
          data-dragged={drag?.from === index || undefined}
          data-onto={drag && drag.onto === index && drag.from !== index ? sideOf(drag.from, index) : undefined}
          data-across={drag?.across || undefined}
          onPointerDown={(event) => start(index, event)}
          onClickCapture={(event) => {
            if (!swallow.current) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          // a held finger's menu (an image's: save it, share it) would open over the drag
          onContextMenu={(event) => (press.current || dragNow.current) && event.preventDefault()}
        >
          {item(index)}
        </div>
      ))}
    </div>
  );
};
