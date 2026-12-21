// The size an element is drawn at, for what is laid over a picture.
import {useLayoutEffect, useState, type RefObject} from "react";

/** an element's size, following it */
export const useSize = (element: RefObject<HTMLElement | null>) => {
  const [size, setSize] = useState({width: 0, height: 0});
  useLayoutEffect(() => {
    const observed = element.current;
    if (!observed) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({width: entry.contentRect.width, height: entry.contentRect.height}),
    );
    observer.observe(observed);
    return () => observer.disconnect();
  }, [element]);
  return size;
};
