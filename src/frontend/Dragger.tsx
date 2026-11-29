import {Icon, type IconName} from "../../kit/ui/Icon.tsx";

/** A part of the crop frame, dragged within the page's place (the element it is positioned in). */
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
      }}
      onMouseDown={(e) => {
        // Moves the element directly while dragging and reports where it ended up on release,
        // which may be outside the element when a filter held it back.
        if (e.button !== 0) return;
        e.stopPropagation();
        const el = e.currentTarget;
        const place = (el.offsetParent ?? document.body).getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const offsetX = e.clientX - rect.left + place.left;
        const offsetY = e.clientY - rect.top + place.top;
        let moved = false;
        const onMove = (e: MouseEvent) => {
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
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          if (moved) {
            onMouseUp({x: parseFloat(el.style.left) / zoom, y: parseFloat(el.style.top) / zoom});
          }
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      }}
    >
      <Icon name={icon} />
    </div>
  );
};
