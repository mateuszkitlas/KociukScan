// An app's own drop-down in place of the browser's `<select>` (whose list cannot be styled, explained or reached the
// same on a phone): the chosen option on a button, the others in a menu (ui/Menu.tsx) under it, the chosen one
// checked. An option may have a `description` (a tooltip) and be disabled; `items` replaces the menu's items (with
// submenus) while the options still name the chosen one. An option's `swatch` is a colour's square before it (the
// check inside it), and before the chosen one on the button. `display` replaces what the button shows (a colour, an
// icon), `caret={false}` takes the arrow away. Many options: `search` puts a field over them that keeps those having
// what is typed; `add` ends them in a row that makes a new one (told what was typed). `render` draws an option, on
// the button ("button") and in the list ("list"), in place of its label. On a phone a long list or one with a search takes
// the whole screen, its search field at the bottom over the keyboard (ui/select.ts); a short one drops down under it.
import {useRef, useState, type ReactNode} from "react";
import {ContextMenu, Swatch, type MenuAdd, type MenuItem, type MenuSearch} from "./Menu.tsx";
import {useNarrow} from "./device.ts";
import {selectFullOnPhone} from "./select.ts";
import styles from "./Select.module.css";

export type SelectOption<T extends string | number> = {
  value: T;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
  /** a colour's square before it (null: an empty one) */
  swatch?: string | null;
};

export type SelectProps<T extends string | number> = {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  /** a field over the options (true: as the kit has it) */
  search?: boolean | MenuSearch;
  add?: MenuAdd;
  render?: (option: SelectOption<T>, where: "button" | "list") => ReactNode;
  className?: string;
  items?: MenuItem[];
  display?: ReactNode;
  caret?: boolean;
  title?: string;
  /** its name for a screen reader */
  label?: string;
  disabled?: boolean;
};

export const Select = <T extends string | number>({
  value,
  options,
  onChange,
  className,
  items,
  display,
  caret = true,
  title,
  label,
  disabled,
  search,
  add,
  render,
}: SelectProps<T>) => {
  const [at, setAt] = useState<{x: number; y: number; above: number} | null>(null);
  const narrow = useNarrow();
  const current = options.find((option) => option.value === value);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${styles.select} ${className ?? ""}`}
        data-open={at ? true : undefined}
        title={title}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={at ? true : false}
        disabled={disabled}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setAt(at ? null : {x: box.left, y: box.bottom + 2, above: box.top - 2});
        }}
      >
        {display ??
          (render && current ? (
            <span className={styles.value}>{render(current, "button")}</span>
          ) : (
            <span className={styles.value}>
              {current?.swatch !== undefined && <Swatch color={current.swatch} />}
              {current?.label ?? String(value)}
            </span>
          ))}
        {caret && (
          <span aria-hidden className={styles.caret}>
            ▾
          </span>
        )}
      </button>
      {at && (
        <ContextMenu
          x={at.x}
          y={at.y}
          above={at.above}
          onClose={() => setAt(null)}
          owner={button}
          search={search === true ? {} : search || undefined}
          add={add}
          full={
            narrow && selectFullOnPhone((items ?? options).length, Boolean(search))
              ? {title: label ?? title}
              : undefined
          }
          items={
            items ??
            options.map((option) => ({
              label: option.label,
              description: option.description,
              disabled: option.disabled,
              checked: option.value === value,
              swatch: option.swatch,
              render: render && (() => render(option, "list")),
              action: () => onChange(option.value),
            }))
          }
        />
      )}
    </>
  );
};
