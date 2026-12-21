// The apps' buttons: a word button (`Button`, uppercase on a field's ground), a button that is only an icon
// (`IconButton`: square, as tall and wide as its line, css/base.css), the copy of a text to the clipboard
// (`CopyButton`: its hover what it copies; a notice says it is there, client/clipboard.ts; beside a field that is
// empty, with `onPaste`, Paste instead), a button that asks for files (`FileButton`: the browser's own field hidden, its words unstyled) and a bar
// of how far something has come (`Progress`).
// A button of two states says so with `pressed` (aria-pressed: an icon pulses while on, css/base.css).
import {useRef, useState, type ReactNode} from "react";
import {copyText, pasteText} from "../client/clipboard.ts";
import {tell} from "./ask.ts";
import {
  Icon,
  type IconCorner,
  type IconMark,
  type IconName,
  type IconSign,
  type IconTurn,
  type IconVariant,
} from "./Icon.tsx";
import styles from "./Button.module.css";

type Common = {
  onClick?: () => void;
  title?: string;
  disabled?: boolean;
  /** a button of two states: on */
  pressed?: boolean;
  /** the button's `data-usage` (an app's usage log) */
  usage?: string;
  className?: string;
  /** the pointer over it, or the focus on it (before its title shows) */
  onHover?: () => void;
};

export const Button = ({
  children,
  onClick,
  title,
  disabled,
  pressed,
  usage,
  className,
  active,
  small,
  type = "button",
  tip,
  onHover,
}: Common & {
  children: ReactNode;
  /** the chosen one of a few (the accent's ground) */
  active?: boolean;
  /** tighter, for a row of fields */
  small?: boolean;
  type?: "button" | "submit";
  /** its hover when it is not its title (what a copy copies) */
  tip?: string;
}) => (
  <button
    type={type}
    className={[styles.button, small && styles.small, className].filter(Boolean).join(" ")}
    data-active={active || undefined}
    data-usage={usage}
    aria-pressed={pressed}
    aria-label={tip !== undefined ? title : undefined}
    title={tip ?? title}
    disabled={disabled}
    onClick={onClick}
    onPointerEnter={onHover}
    onFocus={onHover}
  >
    {children}
  </button>
);

/**
 * a button that asks for files: the browser's own field hidden (its words are the browser's, unstyled), the files
 * chosen given as a list (the same file chosen again is a choice too); `capture` a phone's camera at once. The kit's
 * word button, an icon alone (`icon`, as IconButton: its title its name), or the app's own look (`className`: the
 * button is then only that)
 */
export const FileButton = ({
  children,
  icon,
  onFiles,
  accept,
  multiple,
  capture,
  title,
  disabled,
  usage,
  className,
}: Omit<Common, "onClick" | "pressed"> & {
  /** its words (none with `icon`) */
  children?: ReactNode;
  /** an icon alone, no words */
  icon?: IconName;
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  capture?: "environment" | "user";
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={className ?? (icon ? styles.icon : styles.button)}
        aria-label={icon ? title : undefined}
        title={title}
        disabled={disabled}
        data-usage={usage}
        onClick={() => input.current?.click()}
      >
        {icon ? <Icon name={icon} /> : children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        capture={capture}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
};

export const IconButton = ({
  icon,
  title,
  onClick,
  disabled,
  pressed,
  usage,
  className,
  size,
  badge,
  mark,
  corner,
  sign,
  gauge,
  gaugeFull,
  tip,
  onHover,
  drawing,
  variant,
  faint,
  turn,
}: Common & {
  icon: IconName;
  /** its name (what a screen reader says), and its hover unless `tip` */
  title: string;
  /** its hover when it is not its name (what a copy copies) */
  tip?: string;
  size?: number;
  badge?: string;
  /** what its state adds to the icon (struck: taken off, as "No crop") */
  mark?: IconMark;
  /** a connection's state in the icon's lower right corner, or another icon there (Icon's `corner`) */
  corner?: IconCorner | IconName;
  /** a sign over the icon (Icon's `sign`) */
  sign?: IconSign;
  /** how much of something is used, from 0 to 1: a ring around the icon filled as far (a month's quota); `gaugeFull`: said in the warning's colour (little or nothing left) */
  gauge?: number;
  gaugeFull?: boolean;
  /** the icon's drawing in place of its own (Icon's `drawing`) */
  drawing?: ReactNode;
  /** the icon in a variant (Icon's `variant`); else its disabled or pressed one while it is so (null: neither) */
  variant?: IconVariant | null;
  /** the icon drawn faint, or turning (Icon's `faint`, `turn`) */
  faint?: boolean;
  turn?: IconTurn;
}) => (
  <button
    type="button"
    className={[styles.icon, gauge !== undefined && styles.gauged, className].filter(Boolean).join(" ")}
    data-full={(gauge !== undefined && gaugeFull) || undefined}
    aria-label={title}
    title={tip ?? title}
    data-usage={usage}
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
    onPointerEnter={onHover}
    onFocus={onHover}
  >
    {gauge !== undefined && (
      // a second svg beside the icon, so the button is still an icon's alone (css/base.css)
      <svg className={styles.gauge} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" />
        <circle
          cx="12"
          cy="12"
          r="11"
          pathLength="100"
          strokeDasharray={`${Math.max(0, Math.min(1, gauge)) * 100} 100`}
        />
      </svg>
    )}
    <Icon
      name={icon}
      size={size}
      badge={badge}
      mark={mark}
      corner={corner}
      sign={sign}
      drawing={drawing}
      variant={variant !== undefined ? variant : disabled ? "disabled" : pressed ? "pressed" : undefined}
      faint={faint}
      turn={turn}
    />
  </button>
);

/** a copy's hover: what it copies, its beginning when it is long */
const TIP_LENGTH = 500;
const tipOf = (text: string) => (text.length > TIP_LENGTH ? `${text.slice(0, TIP_LENGTH)}…` : text);

/**
 * copies `text` (a function: worked out only when the pointer comes over it, it has the focus or it is pressed, as
 * it may be slow); its hover is what it copies, `what` named in its name (a screen reader's), `label` shown beside
 * the icon (else the icon alone). Beside a field the user types in (`onPaste`: what puts a text in it; `text` then a
 * string): while it is empty, Paste instead — the clipboard's text put in (the browser may ask first; refused, it says
 * to paste in the field itself), and Copy again once it has text
 */
export const CopyButton = ({
  text,
  what,
  label,
  className,
  onPaste,
}: {
  text: string | (() => string);
  what?: string;
  label?: string;
  className?: string;
  onPaste?: (text: string) => void;
}) => {
  // a function's text, as it was when last worked out (for the hover)
  const [worked, setWorked] = useState<string | null>(null);
  const given = typeof text === "string" ? text : null;
  if (onPaste && given !== null && !given.trim()) {
    const paste = async () => {
      const given = await pasteText();
      if (given === null)
        return void tell(
          "The browser did not let the page read the clipboard: paste in the field itself (Ctrl+V, or hold a finger on it)",
        );
      if (given.trim()) onPaste(given);
    };
    const title = `Paste from the clipboard${what ? `: ${what}` : ""}`;
    return label ? (
      <Button title={title} usage="paste" onClick={() => void paste()} className={className}>
        <span className={styles.withIcon}>
          <Icon name="paste" size={14} />
          Paste
        </span>
      </Button>
    ) : (
      <IconButton
        icon="paste"
        size={14}
        title={title}
        usage="paste"
        onClick={() => void paste()}
        className={className}
      />
    );
  }
  const value = () => (typeof text === "string" ? text : text());
  // the notice says it is there (client/clipboard.ts)
  const copy = () => {
    const copied = value();
    if (copied.trim()) void copyText(copied);
  };
  const title = `Copy to clipboard${what ? `: ${what}` : ""}`;
  const shown = given ?? worked;
  const tip = shown?.trim() ? tipOf(shown) : undefined;
  const hover = given === null ? () => setWorked(value()) : undefined;
  // a function's text is not known before: it may be empty
  const disabled = given !== null && !given.trim();
  return label ? (
    <Button
      title={title}
      tip={tip}
      onHover={hover}
      usage="copy"
      disabled={disabled}
      onClick={copy}
      className={className}
    >
      <span className={styles.withIcon}>
        <Icon name="copy" size={14} />
        {label}
      </span>
    </Button>
  ) : (
    <IconButton
      icon="copy"
      size={14}
      title={title}
      tip={tip}
      onHover={hover}
      usage="copy"
      disabled={disabled}
      onClick={copy}
      className={className}
    />
  );
};

/** how far something has come: `value` from 0 to 1 */
export const Progress = ({value, title, className}: {value: number; title?: string; className?: string}) => {
  const share = Math.max(0, Math.min(1, value || 0));
  return (
    <span
      className={className ? `${styles.progress} ${className}` : styles.progress}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      title={title}
    >
      <span style={{width: `${share * 100}%`}} />
    </span>
  );
};

/**
 * copy and paste beside a field typed in on a phone's whole screen, both always shown (a
 * searched Select's): copy what is typed (none while it is empty), paste into it
 */
export const ClipboardButtons = ({value, onPaste}: {value: string; onPaste: (text: string) => void}) => (
  <span className={styles.clipboard}>
    <IconButton
      icon="copy"
      title="Copy to clipboard"
      usage="copy"
      disabled={!value.trim()}
      onClick={() => void copyText(value)}
    />
    <IconButton
      icon="paste"
      title="Paste from the clipboard"
      usage="paste"
      onClick={async () => {
        const given = await pasteText();
        if (given === null)
          return void tell(
            "The browser did not let the page read the clipboard: paste in the field itself (Ctrl+V, or hold a finger on it)",
          );
        if (given.trim()) onPaste(given.trim());
      }}
    />
  </span>
);
