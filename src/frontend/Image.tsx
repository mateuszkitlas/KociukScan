// A page's image as the page shows it (`Image`): turned, scaled and its contrast changed by CSS, placed so its crop
// frame falls where it should; another address tried when it does not load (a thumbnail not made yet).
import {getPixelsByAngle} from "../native/logic.ts";

export const Image = (props: {
  rotate: number;
  contrast: number;
  src: string;
  /** Shown when `src` fails to load, e.g. a thumbnail that does not exist yet. */
  fallbackSrc?: string;
  lazy?: boolean;
  /** Size of the original image; `src` may be a smaller copy of it. */
  width: number;
  height: number;
  scale: number;
  x: number;
  y: number;
}) => {
  const p = getPixelsByAngle(
    (props.width * (1 - props.scale)) / 2,
    (props.height * (1 - props.scale)) / 2,
    props.width * props.scale,
    props.height * props.scale,
    props.rotate,
  );
  return (
    <img
      src={props.src}
      onError={(e) => {
        const img = e.currentTarget;
        if (props.fallbackSrc && img.getAttribute("src") !== props.fallbackSrc) {
          img.src = props.fallbackSrc;
        }
      }}
      loading={props.lazy ? "lazy" : undefined}
      alt=""
      style={{
        width: props.width,
        height: props.height,
        transform: `rotate(${props.rotate}deg) scale(${props.scale})`,
        filter: `contrast(${props.contrast})`,
        userSelect: "none",
        marginLeft: -p.minX + props.x,
        marginTop: -p.minY + props.y,
        boxSizing: "border-box",
      }}
      draggable={false}
    />
  );
};
