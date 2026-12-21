// Menus: a dropdown under a button, and a context menu at the pointer (right click). Items may open submenus: on
// hover beside the menu with a mouse; with a finger (or a narrow screen) a tap opens one in the menu's place, with
// a way back. An item may show a preview beside the menu on hover. A `row` menu is a line of icons (its items'
// `icon`; the label and the description their title), for a few actions known by their pictures. A menu that opens
// to the left (`left`: a button at the window's right edge) has its right edge at x and its submenus on its left.
// A menu that `stay`s open (the main menu, ui/MainMenu.tsx) is not closed by its items (one with `keep: false` is);
// any menu closes when a dialog opens (ui/Dialog.tsx), so an item that opens one needs nothing of its own.
// A menu may be searched (`search`: a field over its items, which keeps only those having what is typed, ↑ ↓ and
// Enter to take one) and end in a row that makes a new one (`add`: told what was typed, "" when nothing). An item
// may draw itself (`render`, in place of its label; the label still what it is searched and named by). Labels are
// translated as they are drawn (client/translate.ts), and searched as shown and as written; one that is the user's
// own (a project's name) says so (`own`) and is left as it is. A menu may take the whole screen (`full`: a Select on a
// phone): its name and × in a bar at the top, its items filling the rest, its search field at the bottom — over the
// keyboard, where the thumb is — the frame's height (client/layout.ts: what the keyboard leaves) and its safe areas.
import {useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject} from "react";
import {createPortal} from "react-dom";
import {translated, useLanguage} from "../client/i18n.ts";
import {plainFold} from "./combo.ts";
import {SearchField} from "./SearchField.tsx";
import {pageZoom, placeAt, useDismiss, layerRoot} from "./floating.ts";
import {useBack} from "../client/back.ts";
import {ClipboardButtons} from "./Button.tsx";
import {Icon, type IconName} from "./Icon.tsx";
import {Tooltip} from "./Tooltip.tsx";
import styles from "./Menu.module.css";

/** a finger: no keyboard shortcuts in the menus (no room to waste on them) */
const COARSE = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export type MenuItem =
  | {
      label: string;
      action: () => void;
      disabled?: boolean;
      /** short, on the right (a key) */
      hint?: string;
      /** longer, in a tooltip on hover */
      description?: ReactNode;
      checked?: boolean;
      /** a square of this colour before the label, the check inside it instead of a column of its own (null: an empty,
       * dashed square, for a "none") */
      swatch?: string | null;
      /** shown in place of the label in a `row` menu */
      icon?: IconName;
      /** the menu stays open (a way back from a submenu); in a menu that stays open, false closes it */
      keep?: boolean;
      /** a picture beside the menu while the pointer is on the item (a mouse only) */
      preview?: () => ReactNode;
      /** drawn in place of the label */
      render?: () => ReactNode;
      /** the label is the user's own (a name): never translated */
      own?: boolean;
      /** an address it goes to: a link, so a middle press (or Ctrl and a press) opens it in another tab; a plain press
       * goes there (`action`, when the keys choose it) */
      href?: string;
    }
  | {
      label: string;
      items: MenuItem[];
      disabled?: boolean;
      own?: boolean;
      /** in the main menu (ui/MainMenu.tsx), a section of tiles: each action its icon over its label, side by side */
      tiles?: boolean;
    }
  | {separator: true};

/** a colour's square (a menu item's, a Select's chosen one) */
export const Swatch = ({color, checked}: {color: string | null; checked?: boolean}) => (
  <span className={styles.swatch} data-empty={color === null || undefined} style={{background: color ?? undefined}}>
    {checked ? "✓" : ""}
  </span>
);

/** the width a preview needs beside the menu */
const PREVIEW_ROOM = 250;
/** how long the pointer rests on another row before an open submenu gives way to it */
const SUBMENU_LEAVE_MS = 300;

/** submenus open in place (a finger, a narrow screen) rather than beside */
const IN_PLACE = typeof window !== "undefined" ? window.matchMedia("(pointer: coarse), (max-width: 767px)") : null;
const inPlace = () => IN_PLACE?.matches ?? false;

/** a field over the items, keeping those that have what is typed (`fold`: how texts are made alike) */
export type MenuSearch = {placeholder?: string; fold?: (text: string) => string};
/** a last row that makes a new one: `label` what ("New page"), `onAdd` told what was typed */
export type MenuAdd = {label: string; onAdd: (typed: string) => void};
/** the whole screen: `title` in its bar (a Select's name) */
export type MenuFull = {title?: string};

type Action = Extract<MenuItem, {action: () => void}>;
const acts = (item: MenuItem | undefined): item is Action => !!item && "action" in item && !item.disabled;

/** the items that have what is typed (in their label as shown, in the language chosen, or as written), those
 * starting with it first; and whether one is just that */
const searched = (items: MenuItem[], typed: string, fold: (text: string) => string) => {
  const query = fold(typed);
  if (!query) return {items, exact: false};
  const starts: MenuItem[] = [];
  const within: MenuItem[] = [];
  let exact = false;
  for (const item of items) {
    if ("separator" in item) continue;
    const labels = [...new Set([item.own ? item.label : translated(item.label), item.label])].map(fold);
    if (labels.includes(query)) exact = true;
    if (labels.some((label) => label.startsWith(query))) starts.push(item);
    else if (
      labels.some((label) => label.includes(query)) ||
      ("hint" in item && item.hint && fold(item.hint).includes(query))
    )
      within.push(item);
  }
  return {items: [...starts, ...within], exact};
};

const MenuList = ({
  items: top,
  onClose,
  x,
  y,
  above,
  beside,
  row,
  left,
  stay,
  search,
  add,
  full,
}: {
  items: MenuItem[];
  onClose: () => void;
  x: number;
  y: number;
  search?: MenuSearch;
  add?: MenuAdd;
  full?: MenuFull;
  /** a submenu: the left edge of the row it is of (no room on its right: it opens left of that) */
  beside?: number;
  /** a button's menu: the button's top, where it opens upward when there is no room under it */
  above?: number;
  row?: boolean;
  /** opens leftward: its right edge at x (a submenu: at the left edge of its row), its submenus on its left */
  left?: boolean;
  /** its items leave it open (unless `keep: false`) */
  stay?: boolean;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  // the row menu's titles are put together here: drawn again in another language
  useLanguage();
  const [position, setPosition] = useState({left: x, top: y});
  const [open, setOpen] = useState<{index: number; row: DOMRect} | null>(null);
  // a submenu open stays open while the pointer is away from this menu's rows (beside it, or over the page); it is
  // left for another row only once the pointer has rested on that one a moment, so a hand going to the submenu across
  // another row, or after the menus moved under it (the interface made bigger), does not lose it
  const leaving = useRef<number | undefined>(undefined);
  const stayHere = () => window.clearTimeout(leaving.current);
  const hoverRow = (i: number, next: (() => void) | null) => {
    stayHere();
    if (open?.index === i) return;
    if (!open) return next?.();
    leaving.current = window.setTimeout(() => (next ? next() : setOpen(null)), SUBMENU_LEAVE_MS);
  };
  useEffect(() => stayHere, []);
  const [preview, setPreview] = useState<{index: number; x: number; y: number; left: boolean} | null>(null);
  /** the submenus opened in place, the innermost last */
  const [path, setPath] = useState<{label: string; items: MenuItem[]; own?: boolean}[]>([]);
  const inner = path[path.length - 1];
  /** an item chosen: the menu closed first (unless it stays), then what the item does */
  const choose = (item: {keep?: boolean; action: () => void}) => {
    if (stay ? item.keep === false : !item.keep) onClose();
    item.action();
  };
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const typed = query.trim();
  const found = inner || !search ? {items: top, exact: false} : searched(top, typed, search.fold ?? plainFold);
  const adding: MenuItem[] =
    add && !inner && !found.exact
      ? [
          ...(found.items.length ? [{separator: true} as const] : []),
          {
            label: typed ? `+ ${add.label} “${typed}”` : `+ ${add.label}…`,
            // the app's word a text of its own (translated as it is anywhere else), what was typed as it is
            render: () => (
              <>
                {"+ "}
                {add.label}
                {typed ? <span translate="no">{` “${typed}”`}</span> : "…"}
              </>
            ),
            action: () => add.onAdd(typed),
          },
        ]
      : [];
  const items: MenuItem[] = inner
    ? [
        {
          label: `‹ ${inner.label}`,
          keep: true,
          render: () => (
            <>
              {"‹ "}
              <span translate={inner.own ? "no" : undefined}>{inner.label}</span>
            </>
          ),
          action: () => setPath(path.slice(0, -1)),
        },
        {separator: true},
        ...inner.items,
      ]
    : [...found.items, ...adding];
  /** the rows the keys go through (the searched menu's), and the one they are at */
  const takeable = items.flatMap((item, i) => (acts(item) ? [i] : []));
  const at = search ? takeable[Math.min(active, takeable.length - 1)] : undefined;
  /** the menu's and its rows' ids: the search field names the highlighted row to a screen reader */
  const menuId = useId();
  const rowId = (i: number) => `${menuId}-${i}`;

  // kept inside the window (the whole screen: where it is)
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (box && !full) setPosition(placeAt(x, y, box, {leftward: left, beside, above}));
  }, [x, y, above, beside, left, path.length, items.length, full]);

  /** a searched menu's field (no magnifier: what it is is plain) */
  const searchField = search && !inner && (
    <SearchField
      className={styles.search}
      icon={false}
      // Escape closes the menu (floating.ts)
      escape={false}
      // the menu was opened to choose: the keys go to the search at once
      autoFocus
      value={query}
      placeholder={search.placeholder ?? "Search…"}
      label={search.placeholder ?? "Search"}
      role="combobox"
      aria-controls={menuId}
      aria-expanded
      aria-autocomplete="list"
      aria-activedescendant={at === undefined ? undefined : rowId(at)}
      autoComplete="off"
      onChange={(text) => {
        setQuery(text);
        setActive(0);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          setActive((i) => Math.max(0, Math.min(takeable.length - 1, Math.min(i, takeable.length - 1) + step)));
        } else if (event.key === "Enter") {
          event.preventDefault();
          const item = at === undefined ? undefined : items[at];
          if (acts(item)) choose(item);
        }
      }}
    />
  );
  return (
    <div
      ref={ref}
      className={styles.menu}
      data-row={row || undefined}
      data-full={full ? "" : undefined}
      data-frame-fixed={full ? "" : undefined}
      style={full ? undefined : position}
      role="menu"
      id={menuId}
    >
      {full && (
        <div className={styles.fullBar}>
          <span>{full.title}</span>
          <button type="button" className={styles.fullClose} aria-label="Close" title="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {searchField &&
        (full ? (
          <div className={styles.fullSearch}>
            {searchField}
            <ClipboardButtons
              value={query}
              onPaste={(text) => {
                setQuery(text);
                setActive(0);
              }}
            />
          </div>
        ) : (
          searchField
        ))}
      {/* one under another: base.css's gap between buttons side by side is not for them (an item in a Tooltip) */}
      <div className={full ? styles.fullItems : styles.items} data-column={row ? undefined : ""}>
        {items.map((item, i) => {
          if ("separator" in item) return <div key={i} className={styles.separator} />;
          if ("items" in item) {
            return (
              <div
                key={i}
                className={styles.submenuHolder}
                onMouseEnter={(event) => {
                  if (inPlace()) return;
                  const row = event.currentTarget.getBoundingClientRect();
                  hoverRow(i, () => setOpen({index: i, row}));
                }}
              >
                <button
                  type="button"
                  className={styles.item}
                  disabled={item.disabled}
                  role="menuitem"
                  onClick={(event) => {
                    if (inPlace()) {
                      setOpen(null);
                      setPath([...path, {label: item.label, items: item.items, own: item.own}]);
                    } else setOpen({index: i, row: event.currentTarget.getBoundingClientRect()});
                  }}
                >
                  <span translate={item.own ? "no" : undefined}>{item.label}</span>
                  <span className={styles.arrow}>▸</span>
                </button>
                {open?.index === i && !item.disabled && (
                  <MenuList
                    items={item.items}
                    onClose={onClose}
                    x={left ? open.row.left + 2 : open.row.right - 2}
                    y={open.row.top - 4}
                    beside={open.row.left}
                    left={left}
                    stay={stay}
                  />
                )}
              </div>
            );
          }
          if (row && item.icon) {
            const label = item.own ? item.label : translated(item.label);
            const title = typeof item.description === "string" ? `${label}: ${translated(item.description)}` : label;
            return (
              <button
                key={i}
                type="button"
                className={styles.item}
                disabled={item.disabled}
                role="menuitem"
                aria-label={label}
                title={title}
                onClick={() => choose(item)}
              >
                <Icon name={item.icon} />
              </button>
            );
          }
          const look = (
            <>
              <span>
                {item.swatch !== undefined ? (
                  <Swatch color={item.swatch} checked={item.checked} />
                ) : (
                  item.checked !== undefined && <span className={styles.check}>{item.checked ? "✓" : ""}</span>
                )}
                {item.render ? item.render() : item.own ? <span translate="no">{item.label}</span> : item.label}
              </span>
              {item.hint && !COARSE && <span className={styles.hint}>{item.hint}</span>}
            </>
          );
          const button = item.href ? (
            <a
              key={i}
              href={item.href}
              className={styles.item}
              role="menuitem"
              id={rowId(i)}
              data-active={i === at || undefined}
              // a plain press goes there (the browser's own): the menu closed; another tab leaves it open
              onClick={(event) => {
                if (!event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) onClose();
              }}
            >
              {look}
            </a>
          ) : (
            <button
              key={i}
              type="button"
              className={styles.item}
              disabled={item.disabled}
              role="menuitem"
              id={rowId(i)}
              data-active={i === at || undefined}
              onMouseEnter={(event) => {
                if (!inPlace()) hoverRow(i, null);
                if (!item.preview || inPlace()) return;
                const row = event.currentTarget.getBoundingClientRect();
                const menu = ref.current!.getBoundingClientRect();
                // beside the menu, on the side with room
                const left = menu.right + PREVIEW_ROOM > window.innerWidth;
                setPreview({index: i, x: left ? menu.left - 6 : menu.right + 6, y: row.top, left});
              }}
              onMouseLeave={() => setPreview(null)}
              onClick={() => choose(item)}
            >
              {look}
            </button>
          );
          return item.description ? (
            <Tooltip key={i} text={item.description} block>
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
      </div>
      {preview && !inner && "action" in (items[preview.index] ?? {}) && (
        <div
          className={styles.preview}
          style={{
            left: preview.x / pageZoom(),
            top: Math.max(4, Math.min(preview.y - 8, window.innerHeight - 180)) / pageZoom(),
            transform: preview.left ? "translateX(-100%)" : undefined,
          }}
        >
          {(items[preview.index] as {preview?: () => ReactNode}).preview?.()}
        </div>
      )}
    </div>
  );
};

/** a menu open at (x, y) until a choice, Escape or a click elsewhere */
export const ContextMenu = ({
  items,
  x,
  y,
  above,
  onClose,
  row,
  left,
  stay,
  owner,
  search,
  add,
  full,
}: {
  items: MenuItem[];
  x: number;
  y: number;
  /** the button's top: no room under it, the menu opens upward from there */
  above?: number;
  onClose: () => void;
  search?: MenuSearch;
  add?: MenuAdd;
  /** the whole screen (a Select on a phone) */
  full?: MenuFull;
  /** the button it was opened by: a press there is the button's own (it closes the menu itself) */
  owner?: RefObject<HTMLElement | null>;
  row?: boolean;
  /** its right edge at x, its submenus on its left */
  left?: boolean;
  /** its items leave it open (unless `keep: false`): Escape, a press elsewhere or a dialog closes it */
  stay?: boolean;
}) => {
  useDismiss(
    onClose,
    (target) => !!(target as HTMLElement).closest?.(`.${styles.menu}`) || !!owner?.current?.contains(target),
    {blur: true},
  );
  // the system's Back closes it (client/back.ts)
  useBack(true, onClose);
  return createPortal(
    <MenuList
      items={items}
      onClose={onClose}
      x={x}
      y={y}
      above={above}
      row={row}
      left={left}
      stay={stay}
      search={search}
      add={add}
      full={full}
    />,
    layerRoot(),
  );
};

/** a button that opens a menu under itself */
export const MenuButton = ({
  label,
  items,
  title,
  caret = true,
  left,
  className,
  usage,
  stay,
  disabled,
}: {
  label: ReactNode;
  items: MenuItem[] | (() => MenuItem[]);
  title?: string;
  /** the ▾ after the label */
  caret?: boolean;
  /** the menu's right edge under the button's, its submenus opening to the left (a button at the right) */
  left?: boolean;
  /** in place of the kit's own look */
  className?: string;
  /** the button's `data-usage` (an app's usage log) */
  usage?: string;
  /** its items leave it open (the main menu) */
  stay?: boolean;
  /** greyed, as the kit's other buttons: nothing to choose now (its menu shut) */
  disabled?: boolean;
}) => {
  const [at, setAt] = useState<{x: number; y: number; above: number} | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className ?? styles.button}
        data-open={at ? true : undefined}
        data-usage={usage}
        aria-haspopup="menu"
        aria-expanded={Boolean(at && !disabled)}
        title={title}
        disabled={disabled}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setAt(at ? null : {x: left ? box.right : box.left, y: box.bottom + 2, above: box.top - 2});
        }}
      >
        {label}
        {caret && <span className={styles.caret}>▾</span>}
      </button>
      {at && !disabled && (
        <ContextMenu
          items={typeof items === "function" ? items() : items}
          x={at.x}
          y={at.y}
          above={at.above}
          onClose={() => setAt(null)}
          left={left}
          stay={stay}
          owner={button}
        />
      )}
    </>
  );
};
