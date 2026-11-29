// The current page, as big as its place allows, with its crop frame to move (and resize).
import {useLayoutEffect, useRef, useState, type RefObject} from "react";
import {getPixelsByAngle, scaleByPage} from "../native/logic.ts";
import {mergeColor, type FullPage} from "../native/types.ts";
import {calcScale, pick} from "../native/utils.ts";
import {backend} from "./backend.ts";
import {Image} from "./Image.tsx";
import {ResizableDragger} from "./ResizableDragger.tsx";
import type {StatePair} from "./state.ts";
import styles from "./page.module.css";

/** an element's size, as it changes */
const useSize = (ref: RefObject<HTMLElement | null>) => {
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

const MoveResize = ({
  page,
  set,
  state,
  place,
}: StatePair & {page: FullPage; place: {width: number; height: number}}) => {
  const sbp = scaleByPage(page);
  const boundaries = getPixelsByAngle(0, 0, page.original.width * sbp, page.original.height * sbp, page.props.rotate);
  const zoom = calcScale(place, {
    width: boundaries.maxX - boundaries.minX,
    height: boundaries.maxY - boundaries.minY,
  });

  return (
    <>
      <Image
        src={backend().pageUrl(page.id)}
        scale={sbp * zoom}
        contrast={mergeColor(page, state.book).contrast}
        rotate={page.props.rotate}
        {...page.original}
        x={0}
        y={0}
      />
      <ResizableDragger
        zoom={zoom}
        resize={state.allowPageResize}
        boundaries={boundaries}
        cropSize={40}
        set={set.current.crop}
        {...pick(state.book, ["width", "height"])}
        {...pick(page.props, ["x", "y"])}
      />
    </>
  );
};

export const CurrentPage = (props: StatePair) => {
  const place = useRef<HTMLDivElement>(null);
  const size = useSize(place);
  const page = props.state.cPageFull;
  return (
    <main ref={place} className={styles.stage} data-area="page">
      {page && size.width > 0 ? (
        <MoveResize {...props} page={page} place={size} />
      ) : (
        <p className={styles.empty}>
          {props.state.book.pages.length ? "Choose a page at the left." : "Scan a page to start."}
        </p>
      )}
    </main>
  );
};
