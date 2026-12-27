// The current page, as big as its place allows, with its crop frame to move (and resize); or, while its perspective
// is marked, its image as it came with the page's four corners to drag (Perspective.tsx).
import {useRef} from "react";
import {getPixelsByAngle, scaleByPage} from "../native/logic.ts";
import {imageSize, mergeColor, type FullPage} from "../native/types.ts";
import {calcScale, pick} from "../native/utils.ts";
import {pageImageUrls} from "./backend.ts";
import {Image} from "./Image.tsx";
import {PerspectiveCorners} from "./Perspective.tsx";
import {ResizableDragger} from "./ResizableDragger.tsx";
import type {StatePair} from "./state.ts";
import {useSize} from "../../kit/ui/photoEditorParts.ts";
import styles from "./page.module.css";

const MoveResize = ({
  page,
  set,
  state,
  place,
}: StatePair & {page: FullPage; place: {width: number; height: number}}) => {
  const sbp = scaleByPage(page);
  const size = imageSize(page);
  const boundaries = getPixelsByAngle(0, 0, size.width * sbp, size.height * sbp, page.props.rotate);
  const zoom = calcScale(place, {
    width: boundaries.maxX - boundaries.minX,
    height: boundaries.maxY - boundaries.minY,
  });

  return (
    <>
      <Image
        {...pageImageUrls(page, sbp * zoom * devicePixelRatio)}
        scale={sbp * zoom}
        contrast={mergeColor(page, state.book).contrast}
        rotate={page.props.rotate}
        {...page.original}
        perspective={page.perspective}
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
        props.state.perspective ? (
          // a duplicate has the same id, and corners of its own
          <PerspectiveCorners key={`${page.id}-${page.idx}`} {...props} page={page} />
        ) : (
          <MoveResize {...props} page={page} place={size} />
        )
      ) : (
        <p className={styles.empty}>
          {props.state.book.pages.length ? "Choose a page at the left." : "Scan a page to start."}
        </p>
      )}
    </main>
  );
};
