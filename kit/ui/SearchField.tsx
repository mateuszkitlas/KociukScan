// A search field, as the apps' searches and filters have it: a magnifier (`icon={false}`: none), what is typed, and
// at its far right a × while there is something typed, which empties it and leaves the focus in it (Escape too, unless
// the field's own `onKeyDown` takes Escape, as a find bar's that folds it, or `escape={false}`, as a menu's, which
// Escape closes). The box (its height, border, ground) is its place's (`className`): the × as tall as it, square. The
// input's other attributes (`id`, `name`, `role="combobox"`, `aria-*`, `autoComplete`, `inputMode`…) go to it as given.
// With `suggestions` (what to offer for what is typed now) a list under it while it has the focus, on a phone too (above
// it when the keyboard leaves no room under it): ↑ ↓ go through it, Enter or Tab takes one (the field's whole text becomes its `text`, the focus kept),
// Escape closes it first.
import {useLayoutEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent} from "react";
import {createPortal} from "react-dom";
import {layerRoot, pageZoom, placeBeside} from "./floating.ts";
import {Icon} from "./Icon.tsx";
import styles from "./SearchField.module.css";

/** a row offered under the field: what it shows, a hint beside it, and the field's whole text once taken */
export type QuerySuggestion = {label: string; hint?: string; text: string};

export const SearchField = ({
  value,
  onChange,
  placeholder = "Search…",
  label,
  icon = true,
  escape = true,
  autoFocus,
  onKeyDown,
  className,
  suggestions = [],
  ...rest
}: Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "placeholder" | "type" | "autoFocus" | "onKeyDown" | "className" | "aria-label"
> & {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** what a screen reader says (the placeholder if none) */
  label?: string;
  /** the magnifier before it */
  icon?: boolean;
  /** Escape empties it (false: what it is in takes Escape) */
  escape?: boolean;
  autoFocus?: boolean;
  /** its keys, before its own: one prevented (`preventDefault`) is not the field's */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** its box */
  className?: string;
  /** what to offer under it for what is typed now (none: no list) */
  suggestions?: QuerySuggestion[];
}) => {
  const own = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLLabelElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  // Escape closed the list: shut until something else is typed
  const [shut, setShut] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<{left: number; top: number; width: number} | null>(null);
  const open = focused && shut !== value && suggestions.length > 0;
  const chosen = Math.min(at, suggestions.length - 1);
  const shown = suggestions.map((s) => s.text).join("\n");
  useLayoutEffect(() => {
    if (!open || !box.current) return;
    const rect = box.current.getBoundingClientRect();
    const size = list.current?.getBoundingClientRect() ?? {width: rect.width, height: 0};
    setPlace({...placeBeside(rect, size, "below", 2), width: rect.width / pageZoom()});
  }, [open, shown]);
  const clear = () => {
    onChange("");
    own.current?.focus();
  };
  const take = (suggestion: QuerySuggestion) => {
    onChange(suggestion.text);
    setAt(0);
    own.current?.focus();
  };
  /** the list's keys: ↑ ↓ through it, Enter or Tab takes one, Escape closes it; true when one was its */
  const listKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return false;
    if (event.key === "ArrowDown") setAt((chosen + 1) % suggestions.length);
    else if (event.key === "ArrowUp") setAt((chosen - 1 + suggestions.length) % suggestions.length);
    else if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) take(suggestions[chosen]);
    else if (event.key === "Escape") setShut(value);
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  return (
    <label ref={box} className={className ? `${styles.field} ${className}` : styles.field} data-part="search">
      {icon && <Icon name="search" />}
      <input
        {...rest}
        ref={own}
        type="search"
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        {...(suggestions.length > 0 && {role: "combobox", "aria-expanded": open, "aria-autocomplete": "list" as const})}
        onFocus={(event) => {
          setFocused(true);
          rest.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          rest.onBlur?.(event);
        }}
        onChange={(event) => {
          setAt(0);
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (listKeys(event)) return;
          onKeyDown?.(event);
          if (event.defaultPrevented || !escape || event.key !== "Escape" || value === "") return;
          // emptied, and nothing around it closed by this Escape
          event.preventDefault();
          event.stopPropagation();
          clear();
        }}
      />
      {value !== "" && (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear the search"
          title="Clear the search"
          data-usage="search clear"
          // the focus stays in the field (a phone's keyboard stays up)
          onMouseDown={(event) => event.preventDefault()}
          onClick={clear}
        >
          <Icon name="close" />
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={list}
            className={styles.list}
            role="listbox"
            style={place ? {left: place.left, top: place.top, minWidth: place.width} : {left: -9999, top: 0}}
            // a press on the list keeps the field's focus (a phone's keyboard stays up)
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
          >
            {suggestions.map((suggestion, i) => (
              <button
                key={suggestion.text}
                type="button"
                role="option"
                aria-selected={i === chosen}
                className={styles.option}
                tabIndex={-1}
                onPointerEnter={() => setAt(i)}
                onClick={() => take(suggestion)}
              >
                {/* what goes into the field, as it is typed (never translated); the hint the app's words */}
                <span className={styles.label} translate="no">
                  {suggestion.label}
                </span>
                {suggestion.hint && <span className={styles.hint}>{suggestion.hint}</span>}
              </button>
            ))}
          </div>,
          layerRoot(),
        )}
    </label>
  );
};
