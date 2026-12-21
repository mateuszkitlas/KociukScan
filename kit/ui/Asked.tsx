// A question of ui/ask.ts in its Dialog: yes or no, a text, or something to know.
import {useState} from "react";
import {Button} from "./Button.tsx";
import {Dialog} from "./Dialog.tsx";
import {TextArea} from "./TextArea.tsx";
import styles from "./Dialog.module.css";

export type Question =
  | {kind: "confirm"; text: string; title: string; ok: string; danger?: boolean; answer: (yes: boolean) => void}
  | {
      kind: "text";
      text: string;
      title: string;
      ok: string;
      initial: string;
      placeholder?: string;
      multiline?: boolean;
      answer: (value: string | null) => void;
    }
  | {kind: "tell"; text: string; title: string; answer: () => void};

const TextAnswer = ({
  question,
  onDone,
}: {
  question: Extract<Question, {kind: "text"}>;
  onDone: (question: Question) => void;
}) => {
  const [value, setValue] = useState(question.initial);
  const answer = (given: string | null) => {
    onDone(question);
    question.answer(given);
  };
  return (
    <Dialog
      title={question.title}
      onClose={() => answer(null)}
      footer={<Button onClick={() => answer(value)}>{question.ok}</Button>}
    >
      <form
        className={styles.ask}
        onSubmit={(event) => {
          event.preventDefault();
          answer(value);
        }}
      >
        <label>
          <span>{question.text}</span>
          {question.multiline ? (
            <TextArea
              wholeScreen={question.title}
              autoFocus
              rows={7}
              value={value}
              placeholder={question.placeholder}
              onChange={setValue}
              // Enter a new line; Ctrl (⌘) and Enter the answer
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  answer(value);
                }
              }}
            />
          ) : (
            <input
              autoFocus
              value={value}
              placeholder={question.placeholder}
              onChange={(event) => setValue(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
        </label>
      </form>
    </Dialog>
  );
};

export const Asked = ({question, onDone}: {question: Question; onDone: (question: Question) => void}) => {
  if (question.kind === "text") return <TextAnswer question={question} onDone={onDone} />;
  const answer = (yes: boolean) => {
    onDone(question);
    if (question.kind === "confirm") question.answer(yes);
    else question.answer();
  };
  return (
    <Dialog
      title={question.title}
      onClose={() => answer(false)}
      footer={
        question.kind === "confirm" ? (
          <Button active={question.danger} onClick={() => answer(true)}>
            {question.ok}
          </Button>
        ) : (
          <Button onClick={() => answer(true)}>OK</Button>
        )
      }
    >
      <p className={styles.askText}>{question.text}</p>
    </Dialog>
  );
};
