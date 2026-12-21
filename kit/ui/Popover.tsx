// A small window at a button (a status bar's item, the toolbar's queue): above it or under it, kept inside the
// window, drawn at the body (a bar cuts what overflows it), placed again whenever its size changes (what it shows
// often comes later: "Asking the computer…", then the list) so it never grows out of the window. On a phone
// (`useNarrow`, as a dialog's fullOnPhone) the whole screen, its name in a bar with a close button. Open while it is
// pressed; a press elsewhere or Escape closes it (not a press in a dialog opened from it, which it holds).
import {useLayoutEffect, useRef, useState, type ReactNode, type RefObject} from "react";
import {createPortal} from "react-dom";
import {useNarrow} from "./device.ts";
import {placeBeside, useDismiss, layerRoot} from "./floating.ts";
import {Icon} from "./Icon.tsx";
import styles from "./Popover.module.css";
import {useBack} from "../client/back.ts";

export type PopoverSide = "above" | "below";

/** the window itself, at `anchor`, until `onClose` */
export const Popover = ({
  anchor,
  onClose,
  side = "above",
  label,
  className,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  side?: PopoverSide;
  /** its name: for a screen reader, and in its bar on a phone */
  label?: string;
  className?: string;
  children: ReactNode;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const full = useNarrow();

  // placed before it is drawn, and again as its size changes (its content arriving, the window resized): straight on
  // the element, so a ResizeObserver's answer (after layout, before paint) moves it in the same frame
  useLayoutEffect(() => {
    const own = box.current;
    if (full || !own) return;
    const place = () => {
      const at = anchor.current?.getBoundingClientRect();
      if (!at) return;
      const {left, top} = placeBeside(at, own.getBoundingClientRect(), side);
      own.style.left = `${left}px`;
      own.style.top = `${top}px`;
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(own);
    window.addEventListener("resize", place);
    return () => {
      resized.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor, side, full]);

  // the system's Back closes it (client/back.ts)
  useBack(true, onClose);
  useDismiss(
    onClose,
    (target) => !!box.current?.contains(target) || !!anchor.current?.contains(target),
    // a dialog opened from inside it (it holds the dialog: closing it would close that too)
    {holdsDialogs: true},
  );

  const inner = (
    <div
      ref={full ? undefined : box}
      className={className ? `${styles.window} ${className}` : styles.window}
      data-full={full || undefined}
      role={full ? undefined : "dialog"}
      aria-label={full ? undefined : label}
    >
      {children}
    </div>
  );
  return createPortal(
    full ? (
      <div ref={box} className={styles.full} data-frame-fixed="" role="dialog" aria-label={label}>
        <div className={styles.fullBar}>
          <span>{label}</span>
          <button type="button" className={styles.fullClose} aria-label="Close" title="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {inner}
      </div>
    ) : (
      inner
    ),
    layerRoot(),
  );
};

/** a button with its window: `content` is made only while it is open (what it shows is asked for then) */
export const PopoverButton = ({
  label,
  title,
  usage,
  content,
  side,
  className,
  windowClass,
  onOpen,
}: {
  label: ReactNode;
  title: string;
  usage?: string;
  content: () => ReactNode;
  side?: PopoverSide;
  /** the button's, in place of the kit's plain look */
  className?: string;
  /** the window's (on a phone, what fills the screen under its bar) */
  windowClass?: string;
  /** told when it opens and closes */
  onOpen?: (open: boolean) => void;
}) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const change = (next: boolean) => {
    setOpen(next);
    onOpen?.(next);
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className ?? styles.button}
        aria-expanded={open}
        title={title}
        data-usage={usage}
        onClick={() => change(!open)}
      >
        {label}
      </button>
      {open && (
        <Popover anchor={button} side={side} label={title} className={windowClass} onClose={() => change(false)}>
          {content()}
        </Popover>
      )}
    </>
  );
};
