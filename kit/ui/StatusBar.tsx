// The line at the bottom of an app: what it is doing, in short items, one list from the left and one from the right.
// Always one line: the right list gives way first, cut short (its last item, the longest, with an ellipsis). An
// item may be pressed: its `popup` opens a window above it (made only while open; on a phone the whole screen), its
// `onClick` does something; a `wide` one is left out on a phone, a `warn` one is in the warning colour. A phone's
// rounded screen corners are kept empty (the row as tall as them, padded in). Every app's right list starts with how full
// the computer's /home is (client/disk.ts), unless `disk` is false; the app's last item is still the one cut short.
import type {ReactNode} from "react";
import {diskShown, useDiskUsage} from "../client/disk.ts";
import {t, useLanguage} from "../client/i18n.ts";
import {useNarrow} from "./device.ts";
import {Icon} from "./Icon.tsx";
import {PopoverButton} from "./Popover.tsx";
import styles from "./StatusBar.module.css";

export type StatusItem = {
  key: string;
  content: ReactNode;
  title?: string;
  /** a window above it while it is pressed */
  popup?: () => ReactNode;
  onClick?: () => void;
  /** left out on a phone */
  wide?: boolean;
  warn?: boolean;
  usage?: string;
};

const Item = ({item}: {item: StatusItem}) => {
  const common = {"data-wide": item.wide || undefined, "data-warn": item.warn || undefined};
  if (item.popup)
    return (
      <span className={styles.item} {...common}>
        <PopoverButton
          label={item.content}
          title={item.title ?? ""}
          usage={item.usage}
          content={item.popup}
          className={styles.press}
        />
      </span>
    );
  if (item.onClick)
    return (
      <button
        type="button"
        className={`${styles.item} ${styles.press}`}
        title={item.title}
        data-usage={item.usage}
        onClick={item.onClick}
        {...common}
      >
        {item.content}
      </button>
    );
  return (
    <span className={styles.item} title={item.title} {...common}>
      {item.content}
    </span>
  );
};

const DiskItem = () => {
  useLanguage();
  const usage = useDiskUsage();
  const narrow = useNarrow();
  if (!usage) return null;
  const shown = diskShown(usage);
  return (
    <span
      className={styles.item}
      data-part="disk"
      data-warn={shown.low || undefined}
      title={t("Disk with {path}: {used} used of {total} ({share}), {free} free", shown.values)}
    >
      <Icon name="disk" />
      <span translate="no">{narrow ? shown.short : shown.text}</span>
    </span>
  );
};

export const StatusBar = ({
  left,
  right = [],
  narrow,
  className,
  disk = true,
}: {
  left: StatusItem[];
  right?: StatusItem[];
  narrow?: boolean;
  className?: string;
  /** how full the computer's /home is, first in the right list */
  disk?: boolean;
}) => (
  <footer
    className={className ? `${styles.bar} ${className}` : styles.bar}
    data-narrow={narrow || undefined}
    data-area="status"
  >
    {left.map((item) => (
      <Item key={item.key} item={item} />
    ))}
    {(right.length > 0 || disk) && (
      <span className={styles.right}>
        {disk && <DiskItem />}
        {right.map((item) => (
          <Item key={item.key} item={item} />
        ))}
      </span>
    )}
  </footer>
);
