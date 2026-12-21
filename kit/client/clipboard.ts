// The clipboard : copying works anywhere, by the
// clipboard API (https pages and localhost; the tunnel is https) or, where there is none, the old way, and says so in
// a notice with the text's beginning (ui/notify.ts: every copy confirmed so); reading it (`pasteText`) only by the
// API, and only if the browser lets the page (it may ask the user first, or refuse).
import {notify} from "../ui/notify.ts";
import {excerpt} from "./format.ts";

/**
 * puts text on the clipboard: by the clipboard API, or where there is none (http) the old way, a selected field;
 * whether it is there. Said in a notice (`noticeCopied`), unless `quiet` (a copy the app says otherwise)
 */
export const copyText = async (value: string, {quiet = false}: {quiet?: boolean} = {}) => {
  let copied: boolean;
  try {
    await navigator.clipboard.writeText(value);
    copied = true;
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    copied = document.execCommand("copy");
    field.remove();
  }
  if (copied && !quiet) noticeCopied(value);
  return copied;
};

/** a copy said in a notice, with what was copied as it begins: for one copyText did not make (a field's own copy,
 * Ctrl+C, that puts another text on the clipboard) */
export const noticeCopied = (value: string) => {
  const start = excerpt(value);
  if (start) notify("Copied: “{text}”", {text: start});
  else notify("Copied");
};

/** the clipboard's text; null when the browser does not give it (no clipboard API: http; refused; not text) */
export const pasteText = async (): Promise<string | null> => {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
};
