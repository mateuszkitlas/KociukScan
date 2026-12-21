// A field of several lines (`TextArea`) that a phone may edit on the whole screen: a pencil beside it opens the same
// text in a window of its own (Dialog `fullOnPhone`), the field filling what the keyboard leaves, larger, the caret
// where it was in the field (else at the end) and the keyboard up at once; its × gives the field back with the caret
// there, the keyboard down. What is typed goes to `onChange` as it is typed, from either field. On a desktop the
// field alone.
import {useCallback, useLayoutEffect, useRef, useState, type Ref, type TextareaHTMLAttributes} from "react";
import {IconButton} from "./Button.tsx";
import {useNarrow} from "./device.ts";
import {Dialog} from "./Dialog.tsx";
import styles from "./TextArea.module.css";

/** where the caret and the words chosen are */
type Chosen = {from: number; to: number};

/**
 * a textarea the app styles (`className`), and on a phone a pencil beside it that edits its text on the whole screen
 * under `wholeScreen` (that window's title; the field's placeholder in it too). Its other attributes (placeholder,
 * onKeyDown, spellCheck, translate, data-…) go to both fields
 */
export const TextArea = ({
  value,
  onChange,
  wholeScreen,
  noWholeScreen,
  className,
  ref,
  rows,
  autoFocus,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  /** the whole screen's title: what is written there */
  wholeScreen?: string;
  /** no pencil on a phone: in a window too small for the whole screen to help */
  noWholeScreen?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}) => {
  const narrow = useNarrow();
  const [whole, setWhole] = useState(false);
  // the field's own font family, so a monospace field (an SVG's code) stays monospace on the whole screen
  const [font, setFont] = useState<string>();
  const field = useRef<HTMLTextAreaElement | null>(null);
  // where the caret was in the field when the pencil was pressed (the press takes the focus), and in the whole
  // screen's when it closes
  const chosen = useRef<Chosen | null>(null);
  const wholeField = useRef<HTMLTextAreaElement>(null);
  const fieldRef = useCallback(
    (element: HTMLTextAreaElement | null) => {
      field.current = element;
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );
  // opened: the keyboard up at once, the caret where it was (a field never used: at the end)
  useLayoutEffect(() => {
    const element = wholeField.current;
    if (!whole || !element) return;
    element.focus({preventScroll: true});
    const at = chosen.current ?? {from: element.value.length, to: element.value.length};
    element.setSelectionRange(at.from, at.to);
  }, [whole]);
  const own = {
    ...rest,
    value,
    onChange: (event: {target: HTMLTextAreaElement}) => onChange(event.target.value),
  };

  const $field = (
    <textarea
      {...own}
      ref={fieldRef}
      className={className}
      rows={rows}
      autoFocus={autoFocus}
      onBlur={(event) => {
        chosen.current = {from: event.target.selectionStart, to: event.target.selectionEnd};
        rest.onBlur?.(event);
      }}
    />
  );
  if (!narrow || noWholeScreen) return $field;

  const close = () => {
    setWhole(false);
    const at = chosen.current;
    // the field's caret where it was left, without its focus (that would bring the keyboard back up)
    if (at) field.current?.setSelectionRange(at.from, at.to);
  };
  return (
    <div className={styles.box} data-part="text-area">
      {$field}
      <IconButton
        icon="edit"
        title="Edit on the whole screen"
        usage="text whole screen"
        className={styles.pencil}
        disabled={rest.readOnly || rest.disabled}
        onClick={() => {
          if (field.current) setFont(getComputedStyle(field.current).fontFamily);
          setWhole(true);
        }}
      />
      {whole && (
        <Dialog fullOnPhone title={wholeScreen || "Edit"} onClose={close}>
          <textarea
            {...own}
            ref={wholeField}
            className={styles.whole}
            style={{fontFamily: font}}
            data-part="text-area-whole"
            enterKeyHint="enter"
            onSelect={(event) => {
              const target = event.currentTarget;
              chosen.current = {from: target.selectionStart, to: target.selectionEnd};
            }}
          />
        </Dialog>
      )}
    </div>
  );
};
