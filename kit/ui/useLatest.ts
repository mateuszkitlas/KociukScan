// The latest value of a prop, for a listener added once. A listener that is added again whenever its callback
// changes misses the event that changed it: App's Escape re-renders the panels at once (a key is a discrete event),
// and a menu's or picker's listener removed and added again during that dispatch is never called for it.
import {useLayoutEffect, useRef} from "react";

export const useLatest = <T>(value: T) => {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
};
