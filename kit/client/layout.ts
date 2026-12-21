// How an app is drawn on this device (an app's main menu sets it: ui/viewMenu.ts): the interface's size, a phone's
// layout, a phone's rounded screen corners.
//
// A phone's layout, upright or on its side, whichever way the screen is. Where the browser lets a page turn the
// screen (installed, or fullscreen) it is turned; where it does not — a browser tab, or the system holding the phone
// upright — the whole page is drawn turned by a quarter (the body rotated in CSS), so the phone is held the other way.
//
// The interface's size (any device) is the same trick: the body drawn scaled, on a frame that much smaller or bigger
// in CSS px; an app drawn bigger than the kit's on some device gives its own size (`base`: 1.4 on a
// computer, say), which the menu's then multiplies; a phone draws every app 1.4 times bigger again (client/scale.ts),
// the one phone size for all apps in place of each its own, unless the app turns it off (`phoneScale: false`: an
// interface dense enough to need the room). Ctrl/⌘+wheel (and a trackpad's pinch) steps it, as the menu's Smaller and Larger do, in place of the
// browser's own zoom; where the app takes that wheel for itself (preventDefault: a zoomed view), it stays the app's.
//
// The corners: empty squares in the app's corners, those chosen, of the size chosen (css/base.css: --corner-top-left…,
// which an app's edges pad by), so a phone's rounded screen corners hide nothing; chosen for each way the app is shown
// (upright or on its side × fullscreen or not × installed or in a browser's tab: client/corners.ts), the one for now
// taken as it changes.
//
// The app then lives in the frame: its code measures with getBoundingClientRect, clientX/clientY,
// window.innerWidth/innerHeight and devicePixelRatio, and finds what is under a point with
// document.elementFromPoint/elementsFromPoint, so while turned or scaled those answer in the frame's coordinates (the events are rewritten when they come in, before any listener of the app sees them; the pixel
// ratio grows with the scale, so the stage still draws one raster pixel per screen pixel). Menus, dialogs and
// tooltips are in the body, so they turn and scale with it. CSS sizes the frame with --frame-width/--frame-height,
// never vw/vh.
import {isPhone} from "../ui/device.ts";
import {CORNER_NAMES, cornerSize, cornersCaseOf, cornersFor, type CornersBy, type CornersSet} from "./corners.ts";
import {reportError} from "./errors.ts";
import {installKeepTyping} from "./keepTyping.ts";
import {fromFrame, rectToFrame, rotationFor, toFrame, type Rotation} from "./rotation.ts";
import {drawnScale, stepScale, wheelSteps} from "./scale.ts";
import {keyboardBoxCover, measureKeyboardItself, virtualKeyboard} from "./virtualKeyboard.ts";

/** how the app is drawn on this device */
export type ViewPrefs = {
  /** 1: as designed */
  uiScale: number;
  /** a phone's layout, whichever way the screen is */
  layout: "portrait" | "landscape";
  /** a phone's rounded screen corners: the empty squares' size in CSS px (0: none), where `cornersBy` has none for
   * how the app is shown now (a browser's tab not fullscreen: none) */
  corners: number;
  /** the corners and their size chosen for each way the app is shown (client/corners.ts) */
  cornersBy: CornersBy;
};

/** where an app keeps them (its own store; or createViewPrefs, client/view.ts) */
export type ViewSource = {
  get: () => ViewPrefs;
  subscribe: (listener: () => void) => unknown;
  set: (change: Partial<ViewPrefs>) => void;
};

let rotation: Rotation = 0;
let scale = 1;
const framed = () => rotation !== 0 || scale !== 1;

/** the screen's own size (the patched window.innerWidth/innerHeight answer in the turned frame) */
const own = (key: "innerWidth" | "innerHeight") => {
  const descriptor =
    Object.getOwnPropertyDescriptor(window, key) ?? Object.getOwnPropertyDescriptor(Window.prototype, key);
  const get = descriptor?.get;
  return get
    ? () => get.call(window) as number
    : () => (key === "innerWidth" ? document.documentElement.clientWidth : document.documentElement.clientHeight);
};
let realWidth = () => window.innerWidth;
let realHeight = () => window.innerHeight;
let realRatio = () => window.devicePixelRatio;

const POINTER_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "pointercancel",
  "pointerover",
  "pointerout",
  "pointerenter",
  "pointerleave",
  "mousedown",
  "mousemove",
  "mouseup",
  "mouseover",
  "mouseout",
  "mouseenter",
  "mouseleave",
  "click",
  "dblclick",
  "auxclick",
  "contextmenu",
  "wheel",
];
const TOUCH_EVENTS = ["touchstart", "touchmove", "touchend", "touchcancel"];

const turned = new WeakSet<object>();

/** an event's (or a touch's) client coordinates, in the turned frame */
const turnPoint = (target: MouseEvent | Touch) => {
  if (turned.has(target)) return;
  turned.add(target);
  const [tx, ty] = toFrame(target.clientX, target.clientY, rotation, realWidth(), realHeight());
  const x = tx / scale;
  const y = ty / scale;
  const values: PropertyDescriptorMap = {
    clientX: {value: x, configurable: true},
    clientY: {value: y, configurable: true},
    pageX: {value: x, configurable: true},
    pageY: {value: y, configurable: true},
  };
  if ("movementX" in target) {
    const [mx, my] = (
      rotation === 90
        ? [target.movementY, -target.movementX]
        : rotation === -90
          ? [-target.movementY, target.movementX]
          : [target.movementX, target.movementY]
    ).map((v) => v / scale);
    Object.assign(values, {
      x: {value: x, configurable: true},
      y: {value: y, configurable: true},
      movementX: {value: mx, configurable: true},
      movementY: {value: my, configurable: true},
    });
  }
  Object.defineProperties(target, values);
};

let installed = false;

const install = () => {
  if (installed) return;
  installed = true;
  realWidth = own("innerWidth");
  realHeight = own("innerHeight");
  const ratio = (
    Object.getOwnPropertyDescriptor(window, "devicePixelRatio") ??
    Object.getOwnPropertyDescriptor(Window.prototype, "devicePixelRatio")
  )?.get;
  realRatio = ratio ? () => ratio.call(window) as number : () => 1;
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    get: () => (rotation ? realHeight() : realWidth()) / scale,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    get: () => (rotation ? realWidth() : realHeight()) / scale,
  });
  Object.defineProperty(window, "devicePixelRatio", {configurable: true, get: () => realRatio() * scale});

  const measure = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const box = measure.call(this);
    if (!framed() || this === document.documentElement) return box;
    const {left, top, width, height} = rectToFrame(box, rotation, realWidth(), realHeight());
    return new DOMRect(left / scale, top / scale, width / scale, height / scale);
  };

  // what is under a point of the frame (a pointer's clientX/clientY, rewritten below): looked for where it is on the
  // screen (a piano's key slid onto, else one up and left of it while scaled up)
  const onScreen = (x: number, y: number) => fromFrame(x * scale, y * scale, rotation, realWidth(), realHeight());
  const elementAt = Document.prototype.elementFromPoint;
  Document.prototype.elementFromPoint = function (this: Document, x: number, y: number) {
    return framed() && this === document ? elementAt.call(this, ...onScreen(x, y)) : elementAt.call(this, x, y);
  };
  const elementsAt = Document.prototype.elementsFromPoint;
  Document.prototype.elementsFromPoint = function (this: Document, x: number, y: number) {
    return framed() && this === document ? elementsAt.call(this, ...onScreen(x, y)) : elementsAt.call(this, x, y);
  };

  // first of all (the window, capturing): the app's listeners get the frame's coordinates. Only what the browser
  // sends: an event the app makes itself (a long press's contextmenu) has them already
  for (const type of POINTER_EVENTS) {
    window.addEventListener(type, (event) => framed() && event.isTrusted && turnPoint(event as MouseEvent), {
      capture: true,
      passive: true,
    });
  }
  for (const type of TOUCH_EVENTS) {
    window.addEventListener(
      type,
      (event) => {
        if (!framed() || !event.isTrusted) return;
        const {touches, targetTouches, changedTouches} = event as TouchEvent;
        for (const list of [touches, targetTouches, changedTouches]) for (const touch of list) turnPoint(touch);
      },
      {capture: true, passive: true},
    );
  }
};

/** a keyboard this much higher at least than what the page lost to it: one is up; once up, it is down only below the
 * lower mark (while it slides, what the browser says of the two heights goes back and forth) */
const KEYBOARD_PX = 80;
const KEYBOARD_DOWN_PX = 40;
let keyboardUp = false;

/**
 * how much of the window's height a keyboard covers where the browser does not make the page smaller for it
 * (index.html's interactive-widget=resizes-content, which the kit's appPlugin puts there, is not taken everywhere:
 * Safari), measured by the visualViewport or, in fullscreen, by the keyboard's own box (virtualKeyboard.ts) — what is
 * left of the window above it is then the frame (`--frame-top`, `--frame-height`)
 */
const keyboardCover = () => {
  const visual = window.visualViewport;
  if (!visual || rotation || Math.abs(visual.scale - 1) > 0.01) return 0;
  const covered = keyboardBoxCover(realHeight()) ?? realHeight() - visual.height;
  keyboardUp = covered >= (keyboardUp ? KEYBOARD_DOWN_PX : KEYBOARD_PX);
  return keyboardUp ? covered : 0;
};

/** a style property set only when it changes (each set is the whole page's style looked at again) */
const setProperty = (root: HTMLElement, name: string, value: string) => {
  if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
};

/** the frame's height going back and forth (more than 8 changes in a second): told once, with what the browser
 * said, so a phone's flicker can be followed */
let changes: number[] = [];
let toldFlicker = false;
const watchFlicker = (said: () => Record<string, number | boolean>) => {
  const now = performance.now();
  changes = [...changes.filter((at) => now - at < 1000), now];
  if (changes.length > 8 && !toldFlicker) {
    toldFlicker = true;
    reportError(
      new Error(`the frame changed ${changes.length} times in a second: ${JSON.stringify(said())}`),
      "layout",
    );
  }
};

const apply = (next: Rotation, nextScale: number) => {
  const root = document.documentElement;
  const changed = next !== rotation || nextScale !== scale;
  rotation = next;
  scale = nextScale;
  // the frame the app lives in, in its own CSS px
  const covered = isPhone() ? keyboardCover() : 0;
  const height = `${window.innerHeight - covered / scale}px`;
  if (root.style.getPropertyValue("--frame-height") !== height && root.style.getPropertyValue("--frame-height")) {
    watchFlicker(() => ({
      innerHeight: window.innerHeight,
      visualHeight: Math.round(window.visualViewport?.height ?? 0),
      offsetTop: Math.round(window.visualViewport?.offsetTop ?? 0),
      covered: Math.round(covered),
      keyboard: covered > 0,
    }));
  }
  setProperty(root, "--frame-width", `${window.innerWidth}px`);
  setProperty(root, "--frame-height", height);
  setProperty(root, "--frame-top", `${covered ? Math.round(window.visualViewport?.offsetTop ?? 0) : 0}px`);
  if (root.hasAttribute("data-keyboard") !== covered > 0) root.toggleAttribute("data-keyboard", covered > 0);
  setProperty(root, "--ui-scale", String(scale));
  if (framed()) root.dataset.frame = "";
  else delete root.dataset.frame;
  if (next) root.dataset.rotate = String(next);
  else delete root.dataset.rotate;
  // what measured the window measures again
  if (changed) window.dispatchEvent(new Event("resize"));
};

/** the screen turned to the layout where the browser allows it (installed, or fullscreen); else nothing */
export const lockLayout = (layout: ViewPrefs["layout"]) => {
  if (!isPhone()) return;
  const orientation = screen.orientation as ScreenOrientation & {lock?: (o: string) => Promise<void>};
  orientation?.lock?.(layout).catch(() => {});
};

// once seen installed, installed: its fullscreen is display-mode fullscreen, no longer standalone
let seenInstalled = false;

/** the page is the installed app (its own window, no browser's bars: a PWA started from the home screen) */
export const isInstalled = () =>
  (seenInstalled ||=
    typeof window !== "undefined" &&
    (window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & {standalone?: boolean}).standalone === true));

const isFullscreen = () => !!document.fullscreenElement || window.matchMedia("(display-mode: fullscreen)").matches;

/** the screen's rounded corners kept empty: on a phone only (a computer has none) */
export const cornersApply = () => isPhone();

/** how the app is shown now, for its corners' size (client/corners.ts) */
export const cornersCase = (layout: ViewPrefs["layout"]) =>
  cornersCaseOf({layout, fullscreen: isFullscreen(), installed: isInstalled()});

/** the corners kept empty now (none: not on a phone) */
export const cornersShown = (prefs: Pick<ViewPrefs, "corners" | "cornersBy" | "layout">): CornersSet =>
  cornersApply() ? cornersFor(prefs, cornersCase(prefs.layout)) : {size: 0, at: []};

/** the corners' squares, the screen's size whatever the interface's (a phone only) */
const applyCorners = ({uiScale, ...prefs}: ViewPrefs) => {
  const shown = cornersShown(prefs);
  for (const corner of CORNER_NAMES)
    document.documentElement.style.setProperty(`--corner-size-${corner}`, `${cornerSize(shown, corner) / uiScale}px`);
};

/** Ctrl/⌘+wheel the app did not take: the interface smaller or larger, not the browser's zoom */
const sizeByWheel = (source: ViewSource) => {
  const steps = wheelSteps();
  window.addEventListener(
    "wheel",
    (event) => {
      // last of all (the window, bubbling): the app's own listeners have had it
      if (!(event.ctrlKey || event.metaKey) || event.defaultPrevented) return;
      event.preventDefault();
      const step = steps(event);
      if (step) source.set({uiScale: stepScale(source.get().uiScale, step)});
    },
    {passive: false},
  );
};

/** keeps the page turned to the layout as the screen turns and the layout changes (phones), scaled to the
 * interface's size (any device), its corners kept empty (phones); `source`: where the app keeps them */
export const installLayout = (
  source: ViewSource,
  {
    base = () => 1,
    phoneScale = true,
  }: {
    /** the app's own size on this device, the menu's times it (1: the kit's) */
    base?: () => number;
    /** false: a phone draws the app at a computer's size, not the kit's bigger phone size (client/scale.ts) */
    phoneScale?: boolean;
  } = {},
) => {
  install();
  sizeByWheel(source);
  const phone = isPhone();
  // one update a frame however many events came in it (a keyboard sliding fires resize and scroll on and on)
  let pending = 0;
  const update = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      updateNow();
    });
  };
  const updateNow = () => {
    const prefs = source.get();
    const drawn = {...prefs, uiScale: drawnScale(prefs.uiScale, base(), phone && phoneScale)};
    applyCorners(drawn);
    apply(
      phone ? rotationFor(prefs.layout, {width: realWidth(), height: realHeight(), type: screen.orientation?.type}) : 0,
      drawn.uiScale,
    );
  };
  let last = source.get();
  source.subscribe(() => {
    const now = source.get();
    const same =
      now.layout === last.layout &&
      now.uiScale === last.uiScale &&
      now.corners === last.corners &&
      now.cornersBy === last.cornersBy;
    if (same) return;
    if (now.layout !== last.layout && phone) lockLayout(now.layout);
    last = now;
    update();
  });
  window.addEventListener("resize", (event) => event.isTrusted && update());
  if (phone) {
    window.visualViewport?.addEventListener("resize", update);
    // the browser scrolls what shows to the field typed in: the frame follows it
    window.visualViewport?.addEventListener("scroll", update);
    measureKeyboardItself();
    virtualKeyboard()?.addEventListener("geometrychange", update);
    document.addEventListener("fullscreenchange", () => {
      measureKeyboardItself();
      update();
    });
  }
  screen.orientation?.addEventListener("change", update);
  // fullscreen lets a page turn the screen: to the layout chosen; its corners' size is fullscreen's
  document.addEventListener("fullscreenchange", () => {
    if (phone && document.fullscreenElement) lockLayout(last.layout);
    update();
  });
  if (phone && window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches) {
    lockLayout(last.layout);
  }
  updateNow();
  // after the frame's listeners, so a keyboard come up is measured in the frame it left
  installKeepTyping();
};
