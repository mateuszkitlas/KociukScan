// How the window is laid out (the settings' width), kept on this computer between starts.
import {useState} from "react";
import {appKey} from "../../kit/client/server.ts";

/** a value kept in localStorage under the app's name (`parse` checks what was kept: undefined, the initial one) */
export const usePref = <T>(name: string, initial: T, parse: (kept: unknown) => T | undefined) => {
  const key = appKey(name, "kociukscan");
  const [value, setValue] = useState<T>(() => {
    try {
      return parse(JSON.parse(localStorage.getItem(key) ?? "null")) ?? initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T) => {
    setValue(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [value, set] as const;
};
