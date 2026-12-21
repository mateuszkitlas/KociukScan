// Help mode: on a touch screen (no hover) a tap shows an element's tip instead of doing what it does
// (ui/Tooltip.tsx: `Tips` shows them, `HelpButton` turns it on and off).
import {useSyncExternalStore} from "react";

let help = false;
const listeners = new Set<() => void>();

/** whether help mode is on, now (a listener's question) */
export const helpOn = () => help;

/** help mode on or off */
export const setHelp = (on: boolean) => {
  if (help === on) return;
  help = on;
  for (const listener of listeners) listener();
};

export const useHelp = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => help,
    () => false,
  );
