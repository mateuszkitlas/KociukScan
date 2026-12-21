// Tabs over pages: a row of them (`TabBar`), each a word, or an icon with the chosen one's name beside it (`icons`);
// the chosen one marked by the accent's line. At a panel's bottom (`bottom`: a phone's, in reach of the thumb) the
// mark is over it. In a toolbar's row (`toolbar`: an app of a few pages, no bar of tabs of its own), as a browser's
// tabs: each its icon and its name, as tall as the row's controls, the chosen one raised on a field's ground under the
// accent's line; they give way (their names cut short) before the row does. Another tab chosen is an entry in the page's history (client/back.ts): the system's Back goes back
// to the one before, Forward to it again (`history={false}`: not these tabs); the entries of tabs no longer drawn are
// skipped.
import {useEffect, useRef, type CSSProperties, type ReactNode} from "react";
import {openBack} from "../client/back.ts";
import {Icon, type IconName} from "./Icon.tsx";
import {useLatest} from "./useLatest.ts";
import styles from "./Tabs.module.css";

export type TabItem<K extends string> = {
  key: K;
  label: string;
  icon?: IconName;
  title?: string;
  usage?: string;
};

export const TabBar = <K extends string>({
  tabs,
  active,
  onChoose,
  icons,
  bottom,
  small,
  toolbar,
  label,
  className,
  children,
  history = true,
}: {
  tabs: readonly TabItem<K>[];
  /** the chosen one (null: none, a panel shut) */
  active: K | null;
  /** a tab pressed (the chosen one too: a panel may shut then) */
  onChoose: (key: K) => void;
  /** each an icon, the chosen one with its name */
  icons?: boolean;
  bottom?: boolean;
  /** words in small letters, wrapping when they do not fit (tabs within a page) */
  small?: boolean;
  /** in a toolbar's row, as a browser's tabs: each its icon and its name (with `icons`: the chosen one's only) */
  toolbar?: boolean;
  /** the row's name for a screen reader */
  label?: string;
  className?: string;
  /** after the tabs (a close button) */
  children?: ReactNode;
  /** another tab chosen goes into the page's history: Back goes back to the one before (false: it does not) */
  history?: boolean;
}) => {
  const choose = useLatest(onChoose);
  /** the entries of the tabs chosen here, taken back when these tabs are no longer drawn */
  const entries = useRef(new Set<() => void>());
  useEffect(() => {
    const mine = entries.current;
    return () => {
      for (const done of mine) done();
      mine.clear();
    };
  }, []);
  const press = (key: K) => {
    if (history && active !== null && key !== active) {
      const before = active;
      const done = openBack(
        () => {
          entries.current.delete(done);
          choose.current(before);
        },
        () => {
          entries.current.add(done);
          choose.current(key);
        },
      );
      entries.current.add(done);
    }
    onChoose(key);
  };
  return (
    <div
      className={className ? `${styles.tabs} ${className}` : styles.tabs}
      role="tablist"
      aria-label={label}
      data-bottom={bottom || undefined}
      data-icons={icons || undefined}
      data-small={small || undefined}
      data-toolbar={toolbar || undefined}
      style={{"--tabs": tabs.length} as CSSProperties}
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          data-key={tab.key}
          className={styles.tab}
          aria-selected={tab.key === active}
          data-active={tab.key === active || undefined}
          title={tab.title ?? (icons && tab.key !== active ? tab.label : undefined)}
          aria-label={icons ? tab.label : undefined}
          data-usage={tab.usage}
          onClick={() => press(tab.key)}
        >
          {(icons || toolbar) && tab.icon && <Icon name={tab.icon} size={toolbar ? 16 : 14} />}
          {(!icons || !tab.icon || tab.key === active) && <span>{tab.label}</span>}
        </button>
      ))}
      {children}
    </div>
  );
};
