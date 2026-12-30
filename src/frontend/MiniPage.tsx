// The page list at the left: each page cropped as it will be exported, its number marked while it has no changes
// of its own (it inherits the page's two before), the current one in the accent; a page dragged to another place
// (a finger: held a moment first) puts the book in that order (DragGrid.tsx), which the service keeps.
import {memo, useEffect, useRef} from "react";
import {scaleByPage} from "../native/logic.ts";
import {mergeColor, type FullPage} from "../native/types.ts";
import {calcScale, shallowEqual} from "../native/utils.ts";
import {backend} from "./backend.ts";
import {DragGrid} from "./DragGrid.tsx";
import {Image} from "./Image.tsx";
import type {SetState, StatePair} from "./state.ts";
import styles from "./PageList.module.css";

type Props = {
  page: FullPage;
  /** its thumbnail, and its image while the thumbnail is not there */
  src: string;
  fallbackSrc: string;
  /** Crop frame size. */
  width: number;
  height: number;
  contrast: number;
  set: SetState;
  /** a page pressed, the one shown already too */
  onChoose?: () => void;
};

/** the largest a page is drawn in the list */
const BOX = 100;

const MiniPageView = ({page, src, fallbackSrc, width, height, contrast, set, onChoose}: Props) => {
  const scale = calcScale({width: BOX, height: BOX}, {width, height});
  const button = useRef<HTMLButtonElement>(null);
  // the arrow keys move to a page that may be out of sight
  const current = page.current;
  const name = page.touched ? `Page ${page.idx + 1}` : `Page ${page.idx + 1}: as the page two before it`;
  useEffect(() => {
    if (current) button.current?.scrollIntoView({block: "nearest"});
  }, [current]);
  return (
    <button
      ref={button}
      type="button"
      className={styles.page}
      data-current={page.current || undefined}
      aria-current={page.current || undefined}
      title={`${name}. Drag: to another place`}
      onClick={() => {
        set({cPageIdx: page.idx});
        onChoose?.();
      }}
    >
      <div style={{width: width * scale, height: height * scale, overflow: "hidden"}}>
        <div style={{transform: `scale(${scale})`}}>
          <div
            style={{
              width,
              height,
              marginLeft: (-width * (1 - scale)) / 2,
              marginTop: (-height * (1 - scale)) / 2,
            }}
          >
            <Image
              src={src}
              fallbackSrc={fallbackSrc}
              lazy
              scale={scaleByPage(page)}
              contrast={contrast}
              rotate={page.props.rotate}
              width={page.original.width}
              height={page.original.height}
              perspective={page.perspective}
              x={-page.props.x}
              y={-page.props.y}
            />
          </div>
        </div>
      </div>
      <span className={styles.number} data-inherits={!page.touched || undefined}>
        {page.idx + 1}
      </span>
    </button>
  );
};

// fullPages builds new page objects on every change; their fields keep their identity.
const MiniPage = memo(
  MiniPageView,
  ({page: a, ...restA}, {page: b, ...restB}) => shallowEqual(a, b) && shallowEqual(restA, restB),
);

/** `wide`: the whole width (a phone's), the pages in rows; `onChoose`: a page pressed (always the same function) */
export const PageList = ({state, set, wide, onChoose}: StatePair & {wide?: boolean; onChoose?: () => void}) => (
  <nav className={styles.list} aria-label="Pages" data-area="pages" data-wide={wide || undefined}>
    <DragGrid
      keys={state.fullPages.map((p) => `${p.id}-${p.idx}`)}
      onMove={set.pages.move}
      item={(idx) => {
        const p = state.fullPages[idx];
        return (
          <MiniPage
            page={p}
            src={backend().thumbUrl(p.id)}
            fallbackSrc={backend().pageUrl(p.id)}
            width={state.book.width}
            height={state.book.height}
            contrast={mergeColor(p, state.book).contrast}
            set={set}
            onChoose={onChoose}
          />
        );
      }}
    />
    {!state.fullPages.length && <p className={styles.empty}>No pages yet: scan one, or import them (the toolbar).</p>}
  </nav>
);
