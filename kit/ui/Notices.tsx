// The notices of ui/notify.ts in the window's lower right corner (in a root of their own, ui/noticeHost.tsx), drawn
// where the dialogs are (ui/floating.ts `layerRoot`: what is on the whole screen, when something is), above the bars
// along the window's bottom (measured as each comes: `barsHeight`).
import {useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import {t, useLanguage} from "../client/i18n.ts";
import {layerRoot} from "./floating.ts";
import {IconButton} from "./Button.tsx";
import {Icon} from "./Icon.tsx";
import {barsHeight, dismissNotice, holdNotices, noticesNow, onNotices, type Notice} from "./notify.ts";
import styles from "./Notices.module.css";

/** the kit's bars that may lie along the window's bottom: the status bar, a phone's toolbar and tabs there */
const BARS = '[data-area="status"], [data-area="toolbar"][data-bottom], [role="tablist"][data-bottom]';

/** where an element is in the frame, as it is laid out (the frame turned and scaled is not: client/layout.ts) */
const boxOf = (element: HTMLElement) => {
  let top = 0;
  let left = 0;
  for (let at: HTMLElement | null = element; at; at = at.offsetParent as HTMLElement | null) {
    top += at.offsetTop;
    left += at.offsetLeft;
  }
  return {top, left, width: element.offsetWidth, height: element.offsetHeight};
};

/** how high the bars along the frame's bottom reach (none where the notices are not in the body: a whole screen) */
const lift = (root: Element) => {
  if (root !== document.body) return 0;
  const bars = [...document.querySelectorAll<HTMLElement>(BARS)].filter((bar) => bar.getClientRects().length);
  return barsHeight(bars.map(boxOf), {width: document.body.clientWidth, height: document.body.clientHeight});
};

/** a notice's text in the language chosen, its values (the user's own) as they are */
const Text = ({notice}: {notice: Notice}) => (
  <span className={styles.text}>
    {t(notice.text)
      .split(/(\{\w+\})/)
      .map((part, i) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1];
        return name !== undefined && name in notice.values ? (
          <span key={i} className={styles.value} translate="no">
            {notice.values[name]}
          </span>
        ) : (
          part
        );
      })}
  </span>
);

export const Notices = () => {
  const notices = useSyncExternalStore(onNotices, noticesNow, noticesNow);
  // drawn again in another language
  useLanguage();
  const stack = useRef<HTMLDivElement>(null);
  // the live region there first, empty, a moment before the first notice (one that comes with its region is not read)
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 100);
    return () => clearTimeout(timer);
  }, []);
  const root = layerRoot();
  useLayoutEffect(() => {
    if (notices.length) stack.current?.style.setProperty("--lift", `${lift(root)}px`);
  }, [notices, root]);
  // none left under the pointer: their time runs again
  useEffect(() => {
    if (!notices.length) holdNotices(false);
  }, [notices.length]);
  return createPortal(
    <div
      ref={stack}
      className={styles.stack}
      data-frame-fixed=""
      role="status"
      aria-live="polite"
      data-part="notices"
      onPointerEnter={() => holdNotices(true)}
      onPointerLeave={() => holdNotices(false)}
    >
      {ready &&
        notices.map((notice) => (
          <div
            key={notice.id}
            className={styles.notice}
            data-leaving={notice.leaving || undefined}
            onClick={() => dismissNotice(notice.id)}
          >
            <Icon name={notice.action ? "warning" : "check"} size={14} />
            <Text notice={notice} />
            {notice.action && (
              <IconButton
                icon={notice.action.icon}
                title={t(notice.action.title)}
                // the press goes on to the notice, which puts it away
                onClick={() => notice.action?.run()}
              />
            )}
          </div>
        ))}
    </div>,
    root,
  );
};
