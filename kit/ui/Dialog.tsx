// A modal window (`Dialog`): a title bar with its × and on a touch screen the [?] of help mode (ui/Tooltip.tsx, as a toolbar's is under the backdrop), the body, a footer, over the page in the floating layer (floating.ts); Escape (the
// topmost one's), a press on the backdrop or the system's Back (client/back.ts) closes it, and the menu it was opened
// from shuts. On a desktop its title bar drags it (dialogMove.ts keeps the bar on the
// screen); on a phone it stays put, the whole screen if asked (`fullOnPhone`). A question in one: ask.ts.
import {useEffect, useId, useRef, useState, type PointerEvent, type ReactNode} from "react";
import {createPortal} from "react-dom";
import {useNarrow} from "./device.ts";
import {MODAL_OPENED, layerRoot} from "./floating.ts";
import {useLatest} from "./useLatest.ts";
import {clampOffset, type Offset} from "./dialogMove.ts";
import {useBack} from "../client/back.ts";
import {IconButton} from "./Button.tsx";
import {HelpButton} from "./Tooltip.tsx";
import styles from "./Dialog.module.css";

/**
 * a modal window: Escape or the backdrop closes it (of one opened over another, Escape the top one). `fullOnPhone`: on
 * a phone (`useNarrow`) the whole screen, its safe areas and corners kept empty, rather than a window over the page;
 * `bare`: no title bar and its content edge to edge (no padding), the content laying itself out and closing it (the
 * title still names it, to a screen reader)
 */
export const Dialog = ({
  title,
  children,
  onClose,
  footer,
  wide,
  fullOnPhone,
  bare,
}: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
  fullOnPhone?: boolean;
  bare?: boolean;
}) => {
  const close = useLatest(onClose);
  const box = useRef<HTMLDivElement>(null);
  const heading = useId();
  const narrow = useNarrow();
  const full = narrow && fullOnPhone;
  const [offset, setOffset] = useState<Offset>({x: 0, y: 0});
  const moved = narrow ? {x: 0, y: 0} : offset;
  // the offset again within the screen, once the screen or the window changes size
  const clamp = (next: Offset, current: Offset) => {
    const element = box.current;
    const bar = element?.querySelector("header");
    if (!element || !bar) return next;
    const rect = element.getBoundingClientRect();
    const place = {left: rect.left - current.x, top: rect.top - current.y, width: rect.width};
    return clampOffset(next, place, bar.offsetHeight, {width: window.innerWidth, height: window.innerHeight});
  };
  const latestOffset = useLatest(moved);
  useEffect(() => {
    if (narrow || bare) return;
    const refit = () => setOffset(clamp(latestOffset.current, latestOffset.current));
    const watch = new ResizeObserver(refit);
    if (box.current) watch.observe(box.current);
    window.addEventListener("resize", refit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", refit);
    };
  }, [narrow, bare, latestOffset]);
  const startMove = (event: PointerEvent<HTMLElement>) => {
    if (narrow || event.button !== 0 || (event.target as Element).closest("button")) return;
    event.preventDefault();
    const bar = event.currentTarget;
    bar.setPointerCapture(event.pointerId);
    const from = {x: event.clientX - moved.x, y: event.clientY - moved.y};
    let current = moved;
    const onMove = (move: globalThis.PointerEvent) => {
      current = clamp({x: move.clientX - from.x, y: move.clientY - from.y}, current);
      setOffset(current);
    };
    const onUp = () => {
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onUp);
      bar.removeEventListener("pointercancel", onUp);
    };
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onUp);
    bar.addEventListener("pointercancel", onUp);
  };
  /** the press began on the backdrop (not a text selected in the dialog as far as there) */
  const pressed = useRef(false);
  // the keys are its own: Enter would press again the button it was opened with
  const focused = useRef<Element>(null);
  useEffect(() => {
    const element = box.current!;
    // StrictMode runs this twice: what had the focus is known the first time
    focused.current ??= document.activeElement;
    if (!element.contains(document.activeElement)) element.focus({preventScroll: true});
    return () => {
      const before = focused.current;
      if (!element.isConnected && before instanceof HTMLElement) before.focus({preventScroll: true});
    };
  }, []);
  // the system's Back closes it (client/back.ts)
  useBack(true, () => close.current());
  // the menu it was opened from (one that stays open, the main menu) closes
  useEffect(() => void window.dispatchEvent(new Event(MODAL_OPENED)), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const open = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (event.key === "Escape" && open[open.length - 1] === box.current) close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  return createPortal(
    <div
      className={styles.backdrop}
      data-full={full || undefined}
      data-frame-fixed=""
      // closed once the press ends: gone sooner, the rest of a finger's press goes to what is under it
      onPointerDown={(event) => (pressed.current = event.target === event.currentTarget)}
      onClick={(event) => pressed.current && event.target === event.currentTarget && onClose()}
    >
      <div
        ref={box}
        tabIndex={-1}
        className={wide ? `${styles.dialog} ${styles.wide}` : styles.dialog}
        data-full={full || undefined}
        data-bare={bare || undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        style={moved.x || moved.y ? {transform: `translate(${moved.x}px, ${moved.y}px)`} : undefined}
      >
        {bare ? (
          <h2 id={heading} className={styles.unseen}>
            {title}
          </h2>
        ) : (
          <header className={styles.header} data-movable={narrow ? undefined : true} onPointerDown={startMove}>
            <h2 id={heading}>{title}</h2>
            <span className={styles.tools}>
              <HelpButton />
              <IconButton icon="close" title="Close" usage="dialog close" className={styles.close} onClick={onClose} />
            </span>
          </header>
        )}
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </div>,
    layerRoot(),
  );
};
