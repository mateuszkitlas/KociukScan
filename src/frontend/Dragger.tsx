// A part of the crop frame dragged with a mouse or a finger (`Dragger`): moved as it goes, where it ended told on
// release; ResizableDragger.tsx puts the frame's middle and its four edges together.
import {Icon, type IconName} from "../../kit/ui/Icon.tsx";

/** A part of the crop frame, dragged (a mouse or a finger) within the page's place (the element it is positioned in). */
export const Dragger = ({
  icon,
  filterX,
  filterY,
  onMouseUp,
  zoom,
  ...css
}: {
  left: number;
  top: number;
  width: number;
  height: number;
  icon: IconName;
  filterX: (x: number) => boolean;
  filterY: (y: number) => boolean;
  onMouseUp: (xy: {x: number; y: number}) => void;
  zoom: number;
}) => {
  return (
    <div
      draggable={false}
      style={{
        position: "absolute",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        left: css.left * zoom,
        top: css.top * zoom,
        width: css.width * zoom,
        height: css.height * zoom,
        color: "#000",
        border: "1px dashed #000",
        outline: "1px dashed #fff",
        cursor: "move",
        // a finger drags it, not the page
        touchAction: "none",
      }}
      onPointerDown={(e) => {
        // Moves the element directly while dragging and reports where it ended up on release,
        // which may be outside the element when a filter held it back.
        if (e.button !== 0) return;
        e.stopPropagation();
        const el = e.currentTarget;
        try {
          // its moves come to it even outside it
          el.setPointerCapture(e.pointerId);
        } catch {
          // a pointer that is already gone: its moves were the last
        }
        const place = (el.offsetParent ?? document.body).getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const offsetX = e.clientX - rect.left + place.left;
        const offsetY = e.clientY - rect.top + place.top;
        let moved = false;
        const onMove = (e: PointerEvent) => {
          const x = e.clientX - offsetX;
          const y = e.clientY - offsetY;
          if (filterX(x / zoom)) {
            el.style.left = `${x}px`;
            moved = true;
          }
          if (filterY(y / zoom)) {
            el.style.top = `${y}px`;
            moved = true;
          }
        };
        const onUp = () => {
          el.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerup", onUp);
          el.removeEventListener("pointercancel", onUp);
          if (moved) {
            onMouseUp({x: parseFloat(el.style.left) / zoom, y: parseFloat(el.style.top) / zoom});
          }
        };
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", onUp);
        el.addEventListener("pointercancel", onUp);
      }}
    >
      <Icon name={icon} />
    </div>
  );
};
