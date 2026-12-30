// An app's main menu: the ☰ at the toolbar's right opens a panel at the window's right edge, the whole height (a phone:
// the whole screen), as Gmail's, YouTube's or Material's drawer — a native modal <dialog>, so the browser keeps it over
// everything (a page on the whole screen too), keeps the focus in it, closes it on Escape; a press beside it closes it
// too, and the system's Back (an entry in the page's history while it is open, client/back.ts: the browser's own close
// request for a <dialog> is not there for Back everywhere — Firefox's installed app on Android left the page for an
// empty dark screen). The app's items as they are (ui/Menu.tsx MenuItem), drawn without submenus: a submenu a section
// under its name; in a section, a few choices of which one is taken (a language, a layout) a row of buttons, the one
// taken pressed; a thing on or off a switch; a section of `tiles`, its actions as icons over their labels, side by side;
// other actions rows (in a section's section, a row of buttons: − 100% +). A
// switch or a choice keeps it open (asked again, the items redrawn); any other action closes it first, then runs (so a
// dialog it opens is not inside it), and `keep: true` keeps it open, `keep: false` closes it even for a switch. Its
// last item is the way back to the launcher (ui/launcherItem.ts), but on the launcher's own page. The ☰ is always the
// toolbar's last item, at its right (every app, the user's word): in a toolbar that scrolls sideways it stays there
// while the rest scrolls under it (`data-part="main-menu"`, ui/Toolbar.module.css).
import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import {createPortal} from "react-dom";
import {openState, whenSettled} from "../client/back.ts";
import {layerRoot} from "./floating.ts";
import {Icon} from "./Icon.tsx";
import {launcherItem} from "./launcherItem.ts";
import {followVisualViewport} from "./pinch.ts";
import {Swatch, type MenuItem} from "./Menu.tsx";
import menuStyles from "./Menu.module.css";
import styles from "./MainMenu.module.css";

type Action = Extract<MenuItem, {action: () => void}>;
type Group = Extract<MenuItem, {items: MenuItem[]}>;

const isAction = (item: MenuItem): item is Action => "action" in item;
const isGroup = (item: MenuItem): item is Group => "items" in item;

/** whether pressing it keeps the panel open: a switch or a choice does, unless it says not; `keep: true` always */
const keepsOpen = (item: Action) => item.keep === true || (item.checked !== undefined && item.keep !== false);

/** a submenu's items that are one of a few to take (each with `checked`, at most one taken) */
const isChoice = (items: MenuItem[]) => {
  const actions = items.filter(isAction);
  return (
    actions.length >= 2 &&
    actions.length === items.length &&
    actions.every((item) => item.checked !== undefined && !item.render) &&
    actions.filter((item) => item.checked).length <= 1
  );
};

const titleOf = (item: Action) => (typeof item.description === "string" ? item.description : undefined);

const Label = ({item}: {item: Action | Group}) =>
  "render" in item && item.render ? item.render() : <span translate={item.own ? "no" : undefined}>{item.label}</span>;

/** an action as a row: its label, a switch when it is on or off, its hint (a key) at the right */
const Row = ({item, run}: {item: Action; run: (item: Action) => void}) => {
  const inside = (
    <>
      {item.swatch !== undefined && <Swatch color={item.swatch} checked={item.checked} />}
      <Label item={item} />
      {item.hint && <span className={styles.hint}>{item.hint}</span>}
      {item.checked !== undefined && item.swatch === undefined && (
        <span className={styles.switch} data-on={item.checked || undefined} aria-hidden="true" />
      )}
    </>
  );
  if (item.href) {
    return (
      <a
        className={styles.row}
        href={item.href}
        title={titleOf(item)}
        data-usage={item.label}
        onClick={(event: ReactMouseEvent) => {
          // another tab asked for (Ctrl, ⌘, Shift, the middle button): the browser's own
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          run(item);
        }}
      >
        {inside}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={styles.row}
      disabled={item.disabled}
      title={titleOf(item)}
      data-usage={item.label}
      role={item.checked !== undefined ? "switch" : undefined}
      aria-checked={item.checked}
      onClick={() => run(item)}
    >
      {inside}
    </button>
  );
};

/** a choice whose labels are short enough to sit side by side (else a row each, a dot for the one taken) */
const SIDE_BY_SIDE = 16;

/** a few things to take, one of them taken: a row of buttons, or (longer labels) a row each */
const Choices = ({items, run}: {items: Action[]; run: (item: Action) => void}) =>
  items.every((item) => item.label.length <= SIDE_BY_SIDE || item.render) ? (
    <Buttons items={items} run={run} />
  ) : (
    <div role="radiogroup" data-column="">
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          className={styles.row}
          role="radio"
          aria-checked={Boolean(item.checked)}
          disabled={item.disabled}
          title={titleOf(item)}
          data-usage={item.label}
          onClick={() => run(item)}
        >
          <span className={styles.dot} data-on={item.checked || undefined} aria-hidden="true" />
          <Label item={item} />
        </button>
      ))}
    </div>
  );

/** actions side by side, touching; one taken pressed */
const Buttons = ({items, run}: {items: Action[]; run: (item: Action) => void}) => (
  <div className={styles.choices}>
    {items.map((item) => (
      <button
        key={item.label}
        type="button"
        className={styles.choice}
        aria-pressed={Boolean(item.checked)}
        disabled={item.disabled}
        title={titleOf(item)}
        data-usage={item.label}
        onClick={() => run(item)}
      >
        {item.swatch !== undefined && <Swatch color={item.swatch} />}
        <Label item={item} />
      </button>
    ))}
  </div>
);

/** a section's actions as tiles, side by side: each its icon over its label */
const Tiles = ({items, run}: {items: Action[]; run: (item: Action) => void}) => (
  <div className={styles.tiles}>
    {items.map((item) => (
      <button
        key={item.label}
        type="button"
        className={styles.tile}
        disabled={item.disabled}
        title={titleOf(item)}
        data-usage={item.label}
        onClick={() => run(item)}
      >
        {item.icon && <Icon name={item.icon} />}
        <Label item={item} />
      </button>
    ))}
  </div>
);

/** the items, at a depth: 0 the panel's own, 1 a section's, 2 a section's section */
const Items = ({items, depth, run}: {items: MenuItem[]; depth: number; run: (item: Action) => void}): ReactNode => {
  if (depth > 0 && isChoice(items)) return <Choices items={items.filter(isAction)} run={run} />;
  // in a section's section, its actions side by side
  if (depth > 1 && items.every(isAction) && items.every((item) => item.checked === undefined)) {
    return <Buttons items={items.filter(isAction)} run={run} />;
  }
  return items.map((item, index) => {
    if ("separator" in item) return <hr key={`rule-${index}`} className={styles.rule} />;
    if (isGroup(item)) {
      return (
        <section key={`section-${index}`} className={depth === 0 ? styles.section : styles.subsection} data-column="">
          <h3 className={styles.heading}>
            <Label item={item} />
          </h3>
          {item.tiles ? (
            <Tiles items={item.items.filter(isAction)} run={run} />
          ) : (
            <Items items={item.items} depth={depth + 1} run={run} />
          )}
        </section>
      );
    }
    return <Row key={item.label} item={item} run={run} />;
  });
};

const Panel = ({items, onClose}: {items: () => MenuItem[]; onClose: () => void}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  // a switch or a choice pressed: the items asked again (what they say may not be the app's state: fullscreen)
  const [, redraw] = useState(0);
  // where it is put, chosen once: once open, layerRoot is the panel itself (its dropdowns go in it)
  const [root] = useState(layerRoot);
  useLayoutEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    const stop = followVisualViewport(element);
    return () => {
      stop();
      if (element.open) element.close();
    };
  }, []);
  const run = (item: Action) => {
    if (keepsOpen(item)) {
      item.action();
      redraw((n) => n + 1);
      return;
    }
    // closed first: what it opens (a dialog) is not inside it; then at once (a press still the user's), its history
    // entry gone back over, else that would take the dialog's
    onClose();
    whenSettled(item.action);
  };
  return createPortal(
    <dialog
      ref={dialog}
      className={styles.panel}
      data-layer=""
      data-area="main menu"
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Escape its own (an app's key listener may take the browser's cancel from it)
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      // a press on the backdrop is the dialog's own (its contents fill it)
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className={styles.inner}>
        <div className={styles.head}>
          <h2>Menu</h2>
          <button type="button" className={styles.close} aria-label="Close" title="Close (Escape)" onClick={onClose}>
            ×
          </button>
        </div>
        <div className={styles.body} data-column="">
          <Items items={items()} depth={0} run={run} />
        </div>
      </div>
    </dialog>,
    root,
  );
};

/** whether the panel is open: outside the component, so that the app drawn anew (another language chosen in it: its
 * toolbar made again) finds it still open; an entry in the page's history while it is, so Back closes it */
const panel = openState();
const usePanelOpen = () => useSyncExternalStore(panel.subscribe, panel.get, () => false);

export const MainMenu = ({
  items,
  title = "Menu",
  className,
  usage = "main menu",
  launcher = true,
}: {
  /** the app's items (asked for when it opens, and again at each render while open) */
  items: () => MenuItem[];
  title?: string;
  className?: string;
  usage?: string;
  /** the way back to the launcher last (the launcher's own page has none) */
  launcher?: boolean;
}) => {
  const open = usePanelOpen();
  const setOpen = panel.set;
  return (
    <span className={styles.place} data-part="main-menu">
      <button
        type="button"
        className={className ?? menuStyles.button}
        data-open={open || undefined}
        data-usage={usage}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title}
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" />
      </button>
      {open && (
        <Panel
          items={() => {
            const own = items();
            if (!launcher) return own;
            return [...own, ...(own.length ? [{separator: true} as const] : []), launcherItem()];
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </span>
  );
};
