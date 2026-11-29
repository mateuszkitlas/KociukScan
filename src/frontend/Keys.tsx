// The keyboard's shortcuts, as the main menu shows them (src/frontend/keyboard.ts does them).
import {Dialog} from "../../kit/ui/Dialog.tsx";
import styles from "./Keys.module.css";

const KEYS: [string, string][] = [
  ["← →", "Turn the page by 0.25°"],
  ["↑ ↓", "The page before, the page after"],
  ["Shift + arrows", "Move the crop frame"],
  ["Shift + Ctrl + arrows", "Move the crop frame 5 times as far"],
  ["D", "Duplicate the page"],
  ["Delete", "Delete the page"],
  ["Ctrl + wheel", "The interface bigger or smaller"],
];

export const Keys = ({onClose}: {onClose: () => void}) => (
  <Dialog title="Keyboard shortcuts" onClose={onClose}>
    <dl className={styles.keys}>
      {KEYS.map(([keys, what]) => (
        <div key={keys} className={styles.key}>
          <dt>
            <kbd>{keys}</kbd>
          </dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  </Dialog>
);
