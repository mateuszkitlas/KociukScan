// An app's toolbar: one row the whole width, at the top; on a phone (`narrow`) docked at the screen's bottom, in reach
// of the thumb, unless the app places it itself (`bottom` given: over a status bar, say). Docked, it
// is fixed there and the page's #root keeps its height empty under the rest (--docked-toolbar, css/base.css), whatever
// the app's layout.
// Its controls are one height, --tool (an icon's button square at it, css/base.css): 28 px. A phone's safe areas and rounded corners are kept empty at the edge it is at (`lowest`: it is
// the app's lowest row, so it takes the bottom corners). `scroll`: on a narrow screen the row scrolls sideways
// rather than squeezing its controls. Inside it: its title (`ToolbarTitle`), the room that pushes what follows to
// the right (`ToolbarSpacer`) and a thin line between groups (`ToolbarSeparator`). `inner`: a widget's own toolbar (a
// tab's, over what it shows): inside the window, so no screen edges to keep, and its presses counted where it is.
import {useLayoutEffect, useRef, type ReactNode} from "react";
import styles from "./Toolbar.module.css";

export const Toolbar = ({
  children,
  narrow,
  bottom,
  lowest,
  scroll,
  inner,
  className,
}: {
  children: ReactNode;
  /** the phone's (bigger controls) */
  narrow?: boolean;
  /** at the app's bottom, placed there by the app (unset: docked at the screen's bottom on a phone, else at the top) */
  bottom?: boolean;
  /** at the bottom and nothing under it: the screen's bottom corners and safe area are its (a docked one's always) */
  lowest?: boolean;
  /** the row scrolls when it does not fit */
  scroll?: boolean;
  /** a widget's own (a tab's): no screen edges, no `data-area` of its own (its presses are its widget's) */
  inner?: boolean;
  className?: string;
}) => {
  const docked = bottom === undefined && !!narrow && !inner;
  const atBottom = bottom ?? docked;
  const own = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = own.current;
    if (!docked || !bar) return;
    const root = document.documentElement;
    const keep = () => root.style.setProperty("--docked-toolbar", `${bar.offsetHeight}px`);
    keep();
    const watch = new ResizeObserver(keep);
    watch.observe(bar);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--docked-toolbar");
    };
  }, [docked]);
  return (
    <header
      ref={own}
      className={className ? `${styles.toolbar} ${className}` : styles.toolbar}
      data-area={inner ? undefined : "toolbar"}
      data-inner={inner || undefined}
      data-narrow={narrow || undefined}
      data-bottom={atBottom || undefined}
      data-lowest={(atBottom && (lowest ?? docked)) || undefined}
      data-docked={docked || undefined}
      data-scroll={scroll || undefined}
    >
      {children}
    </header>
  );
};

/** the app's name, with the accent's square after it; a name, so never translated */
export const ToolbarTitle = ({children}: {children: ReactNode}) => (
  <span className={styles.title} translate="no">
    {children}
  </span>
);

/** the room between: what follows goes to the right */
export const ToolbarSpacer = () => <span className={styles.spacer} />;

/** a thin line between groups of controls */
export const ToolbarSeparator = () => <span className={styles.separator} role="separator" />;
