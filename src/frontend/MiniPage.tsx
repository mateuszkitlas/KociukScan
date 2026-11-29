import { memo } from "react";
import { Page } from "../native/types.mjs";
import { Image } from "./Image.js";
import { scaleByPage } from "../native/logic.mjs";
import { SetState } from "./state.mjs";
import { calcScale, idToPng, idToThumbnail, shallowEqual } from "../native/utils.mjs";
import { className, mouse } from "./react.mjs";

type Props = {
  page: Page.Full;
  tmpPath: string;
  /** Crop frame size. */
  width: number;
  height: number;
  contrast: number;
  set: SetState;
};

const MiniPageView = ({ page, tmpPath, width, height, contrast, set }: Props) => {
  const scale = calcScale({ width: 100, height: 100 }, { width, height });
  return (
    <div
      onClick={mouse(() => set({ cPageIdx: page.idx }))}
      {...className("page", { current: page.current })}
    >
      <div style={{ width: width * scale, height: height * scale, overflow: "hidden" }}>
        <div style={{ transform: `scale(${scale})` }}>
          <div
            style={{
              width,
              height,
              marginLeft: (-width * (1 - scale)) / 2,
              marginTop: (-height * (1 - scale)) / 2,
            }}
            children={
              <Image
                src={idToThumbnail(tmpPath, page.id)}
                fallbackSrc={idToPng(tmpPath, page.id)}
                lazy
                scale={scaleByPage(page)}
                contrast={contrast}
                rotate={page.props.rotate}
                width={page.original.width}
                height={page.original.height}
                x={-page.props.x}
                y={-page.props.y}
              />
            }
          />
        </div>
      </div>
      <div className="anchor">
        <div {...className("circle", { touched: page.touched })}>
          <div className="number" children={page.idx + 1} />
        </div>
      </div>
    </div>
  );
};

// fullPages builds new page objects on every change; their fields keep their identity.
export const MiniPage = memo(
  MiniPageView,
  ({ page: a, ...restA }, { page: b, ...restB }) =>
    shallowEqual(a, b) && shallowEqual(restA, restB),
);
