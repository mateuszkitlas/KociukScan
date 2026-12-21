// What a phone's keyboard leaves in view of the field typed in: the field with what goes with it (its label, the
// buttons that send it, the rest of its section) in the box that scrolls it — a window's body, whole-screen or not,
// a menu's or a popover's, the page. The one place for every window and page: their own fields need nothing of their
// own. The room above the keyboard is the frame's (client/layout.ts, css/base.css `data-frame-fixed`), which a
// window's title bar and footer stay in. `installKeepTyping()` once (installLayout calls it; a page without it, as
// the launcher's, calls it itself).
import {isPhone} from "../ui/device.ts";
import {virtualKeyboard} from "./virtualKeyboard.ts";

/** a part of a box's content, in its px from the content's top */
export type Span = {top: number; bottom: number};

/**
 * what to show of a field (`field`) in a box `room` px high, its groups innermost first: the largest group that fits,
 * else the field with what follows it in the largest group that fits so, else the field alone; null when not even
 * the field fits (the browser keeps its caret in view)
 */
export const spanToShow = (field: Span, groups: readonly Span[], room: number): Span | null => {
  const fits = (span: Span) => span.bottom - span.top <= room;
  const outward = [...groups].reverse();
  return (
    outward.find(fits) ??
    outward.map((group) => ({top: field.top, bottom: group.bottom})).find(fits) ??
    (fits(field) ? field : null)
  );
};

/** the box's scroll that shows the span, moved as little as it can be */
export const scrollToShow = (scrollTop: number, room: number, span: Span) =>
  span.top < scrollTop ? span.top : span.bottom > scrollTop + room ? span.bottom - room : scrollTop;

/** what brings a keyboard up (a checkbox, a slider or a read-only field does not) */
const TYPED_IN =
  "textarea:not([readonly]), [contenteditable]:not([contenteditable='false']), " +
  "input:not([readonly], [type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=reset], " +
  "[type=file], [type=color], [type=image], [type=hidden])";

/** what a field goes with: its label, its row, its section, its form */
const GROUP = "label, li, tr, section, fieldset, form, [role=group]";

const scrolls = (element: Element) => {
  const {overflowY} = getComputedStyle(element);
  return /auto|scroll|overlay/.test(overflowY) && element.scrollHeight > element.clientHeight + 1;
};

/** the field typed in now, and what goes with it, shown in the box that scrolls it; the boxes around that, the field */
const keepTyping = () => {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !field.matches(TYPED_IN)) return;
  const groups: Element[] = [];
  let box = field.parentElement;
  while (box && box !== document.body && !scrolls(box)) {
    if (box.matches(GROUP)) groups.push(box);
    box = box.parentElement;
  }
  if (box && box !== document.body) {
    const rect = box.getBoundingClientRect();
    // the page's px per the box's own (a CSS zoom, the frame's scale), as getBoundingClientRect answers in them
    const ratio = box.offsetHeight ? rect.height / box.offsetHeight : 1;
    const top = rect.top + box.clientTop * ratio;
    const spanOf = (element: Element): Span => {
      const {top: from, bottom: to} = element.getBoundingClientRect();
      return {top: (from - top) / ratio + box.scrollTop, bottom: (to - top) / ratio + box.scrollTop};
    };
    const span = spanToShow(spanOf(field), groups.map(spanOf), box.clientHeight);
    if (span) box.scrollTop = scrollToShow(box.scrollTop, box.clientHeight, span);
  }
  field.scrollIntoView({block: "nearest"});
};

let installed = false;

/** on a phone, the field typed in kept in view as the keyboard comes up and the frame gets lower, and as another is
 * pressed with the keyboard up */
export const installKeepTyping = () => {
  if (installed || !isPhone()) return;
  installed = true;
  let pending = 0;
  // once a frame, after the frame's own update (installLayout's listeners came first)
  const soon = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      keepTyping();
    });
  };
  window.addEventListener("resize", (event) => event.isTrusted && soon());
  window.visualViewport?.addEventListener("resize", soon);
  virtualKeyboard()?.addEventListener("geometrychange", soon);
  document.addEventListener("focusin", soon);
};
