// `useSize`: an element's size (its content box, px), following it as it changes.
import {useLayoutEffect, useState, type RefObject} from "react";

export const useSize = (ref: RefObject<HTMLElement | null>) => {
  const [size, setSize] = useState({width: 0, height: 0});
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({width: element.clientWidth, height: element.clientHeight}));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
};
