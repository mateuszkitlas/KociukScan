// Help texts: one layer (`Tips`, mounted once by an app) shows every element's tip, at once on hover (the browser's
// own `title` waits a second and cannot be styled), under the element (above it near the window's bottom), kept
// inside the window. An element's tip is its `title` (moved to `data-tip` on the first hover, so the browser shows
// nothing of its own; one React sets again is taken again) or what a `Tooltip` around it says (any content).
//
// A touch screen has no hover: there a tip is shown only in help mode, which its [?] (`HelpButton`) turns on and off.
// In help mode a tap on an element shows its tip, at once and until the next tap, and does nothing else.
import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import {placeBeside, layerRoot} from "./floating.ts";
import {isPhone, useCoarse} from "./device.ts";
import {helpOn, setHelp, useHelp} from "./help.ts";
import {Icon} from "./Icon.tsx";
import buttons from "./Button.module.css";
import styles from "./Tooltip.module.css";

const DELAY_MS = 120;

/** what each `Tooltip` says, by its element */
const told = new WeakMap<Element, ReactNode>();
const TIPPED = "[title], [data-tip], [data-tip-host]";

/** a tip of any content: shown on hover (or a tap in help mode) like a `title` */
export const Tooltip = ({text, children, block}: {text: ReactNode; children: ReactNode; block?: boolean}) => {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    told.set(element, text);
    return () => void told.delete(element);
  }, [text]);
  return (
    <span ref={host} className={block ? styles.block : styles.host} data-tip-host="">
      {children}
    </span>
  );
};

/** an element's tip: a Tooltip's, or its `title` (moved to `data-tip`, so the browser shows nothing of its own) */
const tipOf = (element: Element): ReactNode => {
  if (told.has(element)) return told.get(element);
  const title = element.getAttribute("title");
  if (title !== null) {
    if (!element.hasAttribute("aria-label") && !element.textContent?.trim()) element.setAttribute("aria-label", title);
    element.removeAttribute("title");
    if (title) element.setAttribute("data-tip", title);
  }
  return element.getAttribute("data-tip");
};

// ---------- help mode ----------

/** the [?] of a touch screen (nothing with a mouse): help mode on and off */
export const HelpButton = ({className}: {className?: string}) => {
  const on = useHelp();
  const touch = useCoarse() || isPhone();
  if (!touch) return null;
  return (
    <button
      type="button"
      className={className ? `${buttons.icon} ${className}` : buttons.icon}
      data-help-toggle=""
      data-usage="help"
      aria-pressed={on}
      title={
        on
          ? "Help is on: tap an element to see what it is (press again to turn it off)"
          : "Help: then tap an element to see what it is"
      }
      onClick={() => setHelp(!on)}
    >
      <Icon name="help" />
    </button>
  );
};

// ---------- the layer ----------

/** the tip at its element: under it, or above it near the window's bottom; kept inside the window */
const TipBox = ({text, anchor}: {text: ReactNode; anchor: DOMRect}) => {
  const tip = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{left: number; top: number} | null>(null);
  useLayoutEffect(() => {
    if (!tip.current) return;
    setPosition(placeBeside(anchor, tip.current.getBoundingClientRect(), "below", 6));
  }, [anchor, text]);
  return createPortal(
    <div ref={tip} role="tooltip" className={styles.tip} style={position ?? {left: -9999, top: 0}}>
      {text}
    </div>,
    layerRoot(),
  );
};

/** every element's tip (mounted once, by the app) */
export const Tips = () => {
  const [shown, setShown] = useState<{text: ReactNode; box: DOMRect} | null>(null);
  const on = useHelp();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Element | null = null;
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setShown(null);
    };
    // a touch is followed by emulated mouse events: no hover there, so no tip (help mode shows them)
    let touch = false;
    const pointer = (event: PointerEvent) => {
      touch = event.pointerType !== "mouse";
    };
    const over = (event: MouseEvent) => {
      if (touch || helpOn() || !(event.target instanceof Element)) return;
      const element = event.target.closest(TIPPED);
      if (element === current) return;
      hide();
      if (!element) return;
      const text = tipOf(element);
      if (text === null || text === undefined || text === "") return;
      current = element;
      timer = setTimeout(() => setShown({text, box: element.getBoundingClientRect()}), DELAY_MS);
    };
    const press = () => helpOn() || hide();
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("pointermove", pointer, true);
    window.addEventListener("mouseover", over, true);
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("wheel", hide, {capture: true, passive: true});
    window.addEventListener("blur", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("pointermove", pointer, true);
      window.removeEventListener("mouseover", over, true);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("wheel", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const tap = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("[data-help-toggle], [role=tooltip]")) return;
      // what the tap would do is not done
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== "pointerdown") return;
      const element = target.closest(TIPPED);
      const text = element && tipOf(element);
      setShown(element && text ? {text, box: element.getBoundingClientRect()} : null);
    };
    const events = [
      "pointerdown",
      "pointerup",
      "mousedown",
      "mouseup",
      "click",
      "touchstart",
      "touchend",
      "contextmenu",
    ];
    for (const name of events) window.addEventListener(name, tap, true);
    return () => {
      for (const name of events) window.removeEventListener(name, tap, true);
      setShown(null);
    };
  }, [on]);

  // help mode ends with the layer
  useEffect(() => () => setHelp(false), []);

  return shown ? <TipBox text={shown.text} anchor={shown.box} /> : null;
};
