// Places dragged wider or narrower. `ResizeEdge`: the line beside a place of its own size (a panel's width, a
// timeline's height), dragged across: `sign` says whether the size grows with the pointer (1: the place is before
// the line) or against it (-1: after it). Live, the size follows the pointer; else a guide line shows where it will
// be and the size is set when let go (a new size that remakes a canvas: once). A double click: `reset`; with the
// keys, the arrows by `step`. `Split`: N places sharing a row or a column, the lines between them dragged, each
// place's share kept (they add up to 1), none below `min` of it; a double click shares them evenly.
import {
  Children,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {moveShare} from "./split.ts";
import styles from "./Split.module.css";

export type Axis = "x" | "y";

const ARROWS: Record<Axis, Record<string, number>> = {
  x: {ArrowLeft: -1, ArrowRight: 1},
  y: {ArrowUp: -1, ArrowDown: 1},
};

/** a press on a line followed until let go: `move` told how far it went (px along the axis) */
const useDrag = (axis: Axis, move: (delta: number, done: boolean) => void) => {
  const start = useRef<number | null>(null);
  const at = (event: PointerEvent) => (axis === "x" ? event.clientX : event.clientY);
  return {
    dragging: () => start.current !== null,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = at(event);
      },
      onPointerMove: (event: PointerEvent) => {
        if (start.current === null) return;
        event.stopPropagation();
        move(at(event) - start.current, false);
      },
      onPointerUp: (event: PointerEvent) => {
        if (start.current === null) return;
        event.stopPropagation();
        move(at(event) - start.current, true);
        start.current = null;
      },
      onPointerCancel: () => {
        if (start.current !== null) move(0, true);
        start.current = null;
      },
    },
  };
};

export const ResizeEdge = ({
  axis,
  size,
  onSize,
  sign = 1,
  clamp = (value) => value,
  live,
  reset,
  step = 40,
  title = "Drag to make it bigger or smaller",
  label,
  usage,
  className,
}: {
  /** "x": a line across a row, dragged sideways (a width); "y": across a column (a height) */
  axis: Axis;
  size: number;
  onSize: (size: number) => void;
  /** 1: the size grows with the pointer (the place before the line); -1: against it (after) */
  sign?: 1 | -1;
  /** the size kept within its bounds */
  clamp?: (size: number) => number;
  /** the size follows the pointer (else set when let go, a guide line showing where) */
  live?: boolean;
  /** a double click's size */
  reset?: number;
  /** the arrow keys' step */
  step?: number;
  title?: string;
  label?: string;
  usage?: string;
  className?: string;
}) => {
  const [guide, setGuide] = useState<number | null>(null);
  const from = useRef(size);
  const sized = (delta: number) => Math.round(clamp(from.current + sign * delta));
  const drag = useDrag(axis, (delta, done) => {
    const next = sized(delta);
    if (live || done) onSize(next);
    setGuide(live || done ? null : (next - from.current) * sign);
  });
  return (
    <div
      className={className ? `${styles.edge} ${className}` : styles.edge}
      data-axis={axis}
      role="separator"
      // a menu open stays open while the layout is sized (ui/floating.ts)
      data-keeps-menus=""
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(size)}
      aria-label={label}
      tabIndex={0}
      title={title}
      data-usage={usage}
      {...drag.handlers}
      onPointerDown={(event) => {
        from.current = size;
        drag.handlers.onPointerDown(event);
      }}
      onDoubleClick={reset === undefined ? undefined : () => onSize(clamp(reset))}
      onKeyDown={(event: KeyboardEvent) => {
        const direction = ARROWS[axis][event.key];
        if (!direction) return;
        event.preventDefault();
        event.stopPropagation();
        onSize(Math.round(clamp(size + sign * direction * step)));
      }}
    >
      {guide !== null && (
        <div
          className={styles.guide}
          style={axis === "x" ? {transform: `translateX(${guide}px)`} : {transform: `translateY(${guide}px)`}}
        />
      )}
    </div>
  );
};

export const Split = ({
  axis,
  shares,
  onShares,
  min = 1 / 6,
  children,
  className,
  title = "Drag to share the room otherwise (a double click: evenly)",
  usage,
}: {
  /** "x": side by side (a row); "y": one over another (a column) */
  axis: Axis;
  shares: readonly number[];
  onShares: (shares: number[]) => void;
  /** the smallest share a place keeps */
  min?: number;
  children: ReactNode;
  className?: string;
  title?: string;
  usage?: string;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const places = Children.toArray(children);
  const from = useRef<readonly number[]>(shares);
  const [moving, setMoving] = useState<number | null>(null);
  const drag = useDrag(axis, (delta, done) => {
    if (moving === null || !box.current) return;
    const whole = axis === "x" ? box.current.clientWidth : box.current.clientHeight;
    if (whole > 0 && delta) onShares(moveShare(from.current, moving, delta / whole, min));
    if (done) setMoving(null);
  });
  const style = (share: number): CSSProperties => ({flexGrow: share, flexBasis: 0});
  return (
    <div ref={box} className={className ? `${styles.split} ${className}` : styles.split} data-axis={axis}>
      {places.map((place, i) => (
        <div key={i} className={styles.place} style={style(shares[i] ?? 1 / places.length)}>
          {place}
          {i < places.length - 1 && (
            <div
              className={styles.edge}
              data-axis={axis}
              data-between=""
              data-keeps-menus=""
              role="separator"
              aria-orientation={axis === "x" ? "vertical" : "horizontal"}
              aria-valuenow={Math.round((shares[i] ?? 0) * 100)}
              tabIndex={0}
              title={title}
              data-usage={usage}
              {...drag.handlers}
              onPointerDown={(event) => {
                from.current = shares;
                setMoving(i);
                drag.handlers.onPointerDown(event);
              }}
              onDoubleClick={() => onShares(places.map(() => 1 / places.length))}
              onKeyDown={(event) => {
                const direction = ARROWS[axis][event.key];
                if (!direction) return;
                event.preventDefault();
                event.stopPropagation();
                onShares(moveShare(shares, i, direction * 0.05, min));
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
};
