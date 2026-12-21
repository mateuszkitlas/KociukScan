// A page's image as the page shows it (`Image`): straightened (its perspective: the image drawn onto the rectangle by
// a CSS matrix, what is outside its quadrilateral cut off), turned, scaled and its contrast changed by CSS, placed so
// its crop frame falls where it should; another address tried when it does not load (a thumbnail not made yet).
import type {ComponentProps, CSSProperties} from "react";
import {getPixelsByAngle, perspectiveCss} from "../native/logic.ts";
import type {Perspective} from "../native/types.ts";

/** an `img`, `fallbackSrc` shown when `src` fails to load (a copy not made yet) */
export const Picture = ({fallbackSrc, ...props}: ComponentProps<"img"> & {fallbackSrc?: string}) => (
  <img
    onError={(e) => {
      const img = e.currentTarget;
      if (fallbackSrc && img.getAttribute("src") !== fallbackSrc) img.src = fallbackSrc;
    }}
    alt=""
    draggable={false}
    {...props}
  />
);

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
  /** the image straightened: then what is turned, scaled and placed is the rectangle */
  perspective?: Perspective;
  scale: number;
  x: number;
  y: number;
}) => {
  const {width, height} = props.perspective ?? props;
  const p = getPixelsByAngle(
    (width * (1 - props.scale)) / 2,
    (height * (1 - props.scale)) / 2,
    width * props.scale,
    height * props.scale,
    props.rotate,
  );
  const placed: CSSProperties = {
    width,
    height,
    transform: `rotate(${props.rotate}deg) scale(${props.scale})`,
    filter: `contrast(${props.contrast})`,
    userSelect: "none",
    marginLeft: -p.minX + props.x,
    marginTop: -p.minY + props.y,
    boxSizing: "border-box",
  };
  const straight = props.perspective && perspectiveCss(props.perspective, props);
  const image = (style: CSSProperties) => (
    <Picture src={props.src} fallbackSrc={props.fallbackSrc} loading={props.lazy ? "lazy" : undefined} style={style} />
  );
  if (!straight) return image(placed);
  return (
    // placed as the image is (inline: its margins never fold into its parent's), what is outside the rectangle cut off
    <div style={{...placed, display: "inline-block", position: "relative", overflow: "hidden"}}>
      {image({
        position: "absolute",
        left: 0,
        top: 0,
        width: props.width,
        height: props.height,
        maxWidth: "none",
        transformOrigin: "0 0",
        transform: straight,
      })}
    </div>
  );
};
