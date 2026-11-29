import { ReactElement, useEffect, useState } from "react";
import { Icon } from "./icon.js";
import { cssVar } from "./cssVars.mjs";
import { DivIB } from "./btn.js";

export function Select<T>(props: {
  options: T[];
  onChange: (newValue: T) => void;
  value: T;
  onRender: (val: T) => ReactElement;
  onKey: (val: T) => React.Key;
}) {
  const [hoverKey, setHoverKey] = useState<React.Key>();
  const selectedKey = props.onKey(props.value);
  const [expanded, setExpanded] = useState<Record<"top" | "left" | "width", number>>();
  const border = {
    borderWidth: 1,
    borderStyle: "solid",
    borderRadius: 3,
  } satisfies React.CSSProperties;
  // Any click closes the list, including one on an option (after its own handler).
  useEffect(() => {
    if (!expanded) return;
    const collapse = () => {
      setExpanded(undefined);
      setHoverKey(undefined);
    };
    document.addEventListener("click", collapse);
    return () => document.removeEventListener("click", collapse);
  }, [expanded]);
  return (
    <>
      <div
        onClick={e => {
          const t = e.currentTarget;
          setExpanded({
            top: t.offsetTop + t.offsetHeight + 2,
            left: t.offsetLeft,
            width: t.offsetWidth,
          });
        }}
        style={{
          borderColor: cssVar("selectBorder"),
          ...border,
          padding: 3,
          color: cssVar("selectColor"),
          display: "inline-block",
          cursor: "pointer",
        }}
      >
        <DivIB
          style={{ verticalAlign: "middle", margin: "0 5px 1px 3px" }}
          children={props.onRender(props.value)}
        />
        <Icon name="chevron-down" display="inline-block" verticalAlign="middle" />
      </div>
      {expanded && (
        <div
          style={{
            position: "absolute",
            maxHeight: 300,
            ...expanded,
            borderColor: cssVar("focusedBorder"),
            ...border,
            cursor: "pointer",
            backgroundColor: cssVar("dropdownBackground"),
            zIndex: 1,
          }}
        >
          {props.options
            .map(v => ({
              key: props.onKey(v),
              children: props.onRender(v),
              v,
            }))
            .map(({ key, children, v }) => (
              <div
                key={key}
                onClick={() => props.onChange(v)}
                children={children}
                onMouseOver={() => setHoverKey(key)}
                style={{
                  padding: "3px 0 4px 6px",
                  color: cssVar("selectColor"),
                  backgroundColor:
                    hoverKey === key || (key === selectedKey && hoverKey === undefined)
                      ? cssVar("dropdownSelectedBackground")
                      : undefined,
                }}
              />
            ))}
        </div>
      )}
    </>
  );
}
