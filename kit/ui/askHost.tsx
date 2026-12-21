// The root the questions of ui/ask.ts are drawn in: made at the body on the first question.
import {createRoot} from "react-dom/client";
import {Asked, type Question} from "./Asked.tsx";

/** each question's key while it is open (one answered leaves the others as they are) */
const keys = new WeakMap<Question, number>();
let made = 0;

export const mountAsks = () => {
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  return (questions: Question[], done: (question: Question) => void) => {
    for (const question of questions) if (!keys.has(question)) keys.set(question, ++made);
    root.render(
      <>
        {questions.map((question) => (
          <Asked key={keys.get(question)} question={question} onDone={done} />
        ))}
      </>,
    );
  };
};
