// A page's perspective marked, as the kit's photo editor marks a photo's (ui/PhotoEditor.tsx: Perspective): the
// page's image as it came, whole, with four corners — at first where the page was straightened before, else the
// image's own — each dragged to a corner of the page (a press elsewhere brings the nearest one there), a thin outline
// joining them, what is outside darkened. Straighten makes that quadrilateral the page: its turn, crop and contrast are
// then the rectangle's, its image kept as it came (marked again, it starts from there; the export draws it,
// src/backend/pages.ts). The page as it came again, or as it was (✕). The arithmetic is the kit's (ui/photoEdit.ts,
// ui/perspective.ts); the toolbar's Perspective shows this in the page's place.
import {useRef, useState, type PointerEvent} from "react";
import {Button, IconButton} from "../../kit/ui/Button.tsx";
import {useNarrow} from "../../kit/ui/device.ts";
import {convex, type Point, type Quad} from "../../kit/ui/perspective.ts";
import {moveCorner, nearestCorner, quadOf, quadPixels, sameQuad, WHOLE} from "../../kit/ui/photoEdit.ts";
import {straightened} from "../native/logic.ts";
import type {FullPage} from "../native/types.ts";
import {pageImageUrls} from "./backend.ts";
import type {StatePair} from "./state.ts";
import {useSize} from "../../kit/ui/photoEditorParts.ts";
import styles from "./Perspective.module.css";

/** room round the image, so that a corner at its edge is taken whole (px) */
const PAD = 18;
/** how far from a corner it is taken (px): a finger's on a phone (the kit's photo editor's) */
const GRIP = 14;
const GRIP_TOUCH = 24;

export const PerspectiveCorners = ({set, page}: StatePair & {page: FullPage}) => {
  const narrow = useNarrow();
  const area = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const room = useSize(area);
  const first = page.perspective?.quad ?? quadOf(WHOLE);
  const [quad, setQuad] = useState<Quad>(first);
  // the corner held: where it was taken, the corners then and before the press
  const grab = useRef<{pointer: number; corner: number; from: Point; start: Quad; before: Quad} | null>(null);

  // the image as big as its place allows, in its middle
  const {width, height} = page.original;
  const scale = Math.max(0, Math.min((room.width - 2 * PAD) / width, (room.height - 2 * PAD) / height));
  const shown = {width: width * scale, height: height * scale};
  const image = pageImageUrls({id: page.id, original: page.original}, scale * devicePixelRatio);
  const crossed = !convex(quad);
  const changed = !sameQuad(quad, first);

  /** a pointer's place on the image, 0 to 1 */
  const at = (event: PointerEvent): Point => {
    const box = stage.current!.getBoundingClientRect();
    return {x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height};
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || !scale) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = at(event);
    // a corner taken where it is; a press elsewhere brings the nearest one there
    const held = (event.target as HTMLElement).closest<HTMLElement>("[data-corner]")?.dataset.corner;
    const corner = held === undefined ? nearestCorner(quad, point, shown.width, shown.height) : Number(held);
    const start = held === undefined ? moveCorner(quad, corner, point) : quad;
    grab.current = {pointer: event.pointerId, corner, from: point, start, before: quad};
    setQuad(start);
  };
  const drag = (event: PointerEvent) => {
    const held = grab.current;
    if (!held || held.pointer !== event.pointerId) return;
    const point = at(event);
    const {x, y} = held.start[held.corner];
    setQuad(moveCorner(held.start, held.corner, {x: x + point.x - held.from.x, y: y + point.y - held.from.y}));
  };
  const letGo = () => void (grab.current = null);
  const cancel = () => {
    if (grab.current) setQuad(grab.current.before);
    grab.current = null;
  };

  const corners = quadPixels(quad, shown.width, shown.height);
  const outline = `M${corners.map(({x, y}) => `${x} ${y}`).join("L")}Z`;
  return (
    <div className={styles.perspective} data-area="perspective">
      <div className={styles.bar}>
        <span>
          {crossed
            ? "The corners are mixed up: each to its own corner of the page"
            : "Drag each corner to a corner of the page"}
        </span>
        <Button
          usage="page straighten"
          disabled={!changed || crossed}
          onClick={() => set.current.straighten(straightened(quad, page.original))}
        >
          Straighten
        </Button>
        <IconButton
          icon="perspective"
          mark="struck"
          title="The page as it came: not straightened"
          usage="page unstraighten"
          disabled={!page.perspective}
          onClick={() => set.current.straighten(undefined)}
        />
        <IconButton icon="close" title="Cancel: the page as it was" onClick={() => set({perspective: false})} />
      </div>
      <div
        ref={area}
        className={styles.area}
        onPointerDown={press}
        onPointerMove={drag}
        onPointerUp={letGo}
        onPointerCancel={cancel}
      >
        {scale > 0 && (
          <div
            ref={stage}
            className={styles.stage}
            style={{
              left: (room.width - shown.width) / 2,
              top: (room.height - shown.height) / 2,
              width: shown.width,
              height: shown.height,
            }}
          >
            <img
              className={styles.image}
              src={image.src}
              onError={(e) => {
                if (image.fallbackSrc && e.currentTarget.getAttribute("src") !== image.fallbackSrc) {
                  e.currentTarget.src = image.fallbackSrc;
                }
              }}
              alt=""
              draggable={false}
            />
            <div
              className={styles.corners}
              style={{["--grip" as string]: `${narrow ? GRIP_TOUCH : GRIP}px`}}
              data-crossed={crossed || undefined}
              title="Drag each corner to a corner of the page"
            >
              <svg className={styles.outline} width={shown.width} height={shown.height}>
                <path className={styles.outside} d={`M0 0H${shown.width}V${shown.height}H0Z${outline}`} />
                <path className={styles.edge} d={outline} />
                <path className={styles.edgeDash} d={outline} />
              </svg>
              {corners.map(({x, y}, i) => (
                <span key={i} className={styles.corner} data-corner={i} style={{left: x, top: y}} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
