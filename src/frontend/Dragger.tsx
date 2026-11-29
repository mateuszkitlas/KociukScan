import { offset } from "./offset.mjs";
import { IconProps, backgroundImage } from "./icon.js";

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
  icon: IconProps;
  filterX: (x: number) => boolean;
  filterY: (y: number) => boolean;
  onMouseUp: (xy: { x: number; y: number }) => void;
  zoom: number;
}) => {
  return (
    <div
      draggable={false}
      style={{
        position: "absolute",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "center",
        left: css.left * zoom,
        top: css.top * zoom,
        width: css.width * zoom,
        height: css.height * zoom,
        backgroundImage: backgroundImage({ ...icon, color: "#000" }),
        border: "1px dashed #000",
        outline: "1px dashed #fff",
      }}
      onMouseDown={e => {
        // Moves the element directly while dragging and reports where it ended up on release,
        // which may be outside the element when a filter held it back.
        e.stopPropagation();
        const el = e.currentTarget;
        const rect = el.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        let moved = false;
        const onMove = (e: MouseEvent) => {
          const x = e.pageX - offsetX - offset.x;
          const y = e.pageY - offsetY - offset.y;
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
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          if (moved) {
            onMouseUp({ x: parseFloat(el.style.left) / zoom, y: parseFloat(el.style.top) / zoom });
          }
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      }}
    ></div>
  );
};
