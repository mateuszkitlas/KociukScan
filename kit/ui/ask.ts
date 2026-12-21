// The app's own questions in place of the browser's confirm, prompt and alert (which a phone shows in its own way,
// stop the page while open, and cannot be styled): a Dialog, answered by a promise.
//
//   if (await askConfirm("Delete the type “Verse”?", {ok: "Delete", danger: true})) …
//   const name = await askText("The ratio's name", {initial: "16:9"});   // null: cancelled
//   const text = await askText("What should change?", {multiline: true});
//   await tell("The browser did not allow it");
//
// Drawn in a root of their own (ui/askHost.tsx), made on the first question: an app mounts nothing for them. No JSX
// here, and the dialogs loaded only then: an app's state modules may ask, and Node's tests still load them.
import {importCode} from "../client/loadCode.ts";
import type {Question} from "./Asked.tsx";

let questions: Question[] = [];
// its code not come, the questions wait for the next one to try again
const host = importCode(() => import("./askHost.tsx").then((module) => module.mountAsks()));

const show = () => {
  host().then(
    (render) => render(questions, done),
    () => {},
  );
};

const put = (question: Question) => {
  questions = [...questions, question];
  show();
};

const done = (question: Question) => {
  questions = questions.filter((q) => q !== question);
  show();
};

/** yes or no; `danger`: what it does cannot be undone (its button in the accent) */
export const askConfirm = (text: string, options: {title?: string; ok?: string; danger?: boolean} = {}) =>
  new Promise<boolean>((answer) =>
    put({
      kind: "confirm",
      text,
      title: options.title ?? "Sure?",
      ok: options.ok ?? "OK",
      danger: options.danger,
      answer,
    }),
  );

/** a text typed in, or null when cancelled; `multiline`: several lines (Enter a new line, Ctrl+Enter the answer; its
 * placeholder given translated, t(): the kit leaves a textarea's alone) */
export const askText = (
  text: string,
  options: {title?: string; ok?: string; initial?: string; placeholder?: string; multiline?: boolean} = {},
) =>
  new Promise<string | null>((answer) =>
    put({
      kind: "text",
      text,
      title: options.title ?? "",
      ok: options.ok ?? "OK",
      initial: options.initial ?? "",
      placeholder: options.placeholder,
      multiline: options.multiline,
      answer,
    }),
  );

/** something to know, until it is closed */
export const tell = (text: string, options: {title?: string} = {}) =>
  new Promise<void>((answer) => put({kind: "tell", text, title: options.title ?? "", answer}));
