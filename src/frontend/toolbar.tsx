import { ScanningButtons } from "./ScanningButtons.js";
import { StatePair } from "./state.mjs";
import { Btn } from "./btn.js";
import { Icon, IconName } from "./icon.js";
import { ExportFormat } from "../native/types.mjs";
import { mouse } from "./react.mjs";
import { satisfies } from "../native/utils.mjs";

const RotateBtn = (props: {
  set: StatePair["set"];
  deg: number;
  txt: string;
  transform: string;
}) => (
  <div
    title={`Rotate ${180 === props.deg ? "" : props.deg < 0 ? "left " : "right "}by ${props.txt}º`}
    onClick={mouse(() => props.set.current.rotate(props.deg))}
    className="hoverable button"
  >
    <Icon name="rotate" transform={props.transform} />
    <div
      style={{
        display: "inline-block",
        marginLeft: -12,
        fontSize: 7,
        position: "relative",
        top: -5,
        userSelect: "none",
      }}
    >
      {props.txt}
    </div>
  </div>
);

const PageButtons = ({ state, set }: StatePair) => {
  const pageIdx = state.cPageIdx;
  const page = state.cPageFull;
  if (!page || pageIdx === undefined) return null;
  return (
    <>
      <Btn
        onClick={() => set.pages.duplicate(pageIdx)}
        title="Duplicate"
        icon="file-symlink-file"
      />
      <Btn
        onClick={() => set({ modal: { kind: "deletePage", pageIdx } })}
        title="Delete"
        icon="trash"
      />
      <Btn
        onClick={() => set({ modal: { kind: "reScanPage", pageIdx } })}
        title="Scan this page again"
        icon="edit"
      />
      {satisfies<[number, string, string][]>([
        [-0.5, ".5", "scaleX(-1) rotate(260deg)"],
        [0.5, ".5", "rotate(260deg)"],
        [90, "90", ""],
        [180, "180", "rotate(90deg)"],
      ]).map(([deg, txt, transform]) => (
        <RotateBtn {...{ set, txt, deg, transform }} key={deg} />
      ))}
      <input
        title="Contrast"
        type="range"
        min="1"
        max="2"
        step="0.05"
        value={state.book.color.contrast}
        onChange={e => set.book.color({ contrast: parseFloat(e.target.value) })}
        style={{ verticalAlign: "middle", margin: "0 5px" }}
      />
      <label title="Allow resizing the crop frame" style={{ userSelect: "none" }}>
        <input
          type="checkbox"
          checked={state.allowPageResize}
          onChange={e => set({ allowPageResize: e.target.checked })}
          style={{ verticalAlign: "middle" }}
        />
        resize
      </label>
    </>
  );
};

const progressText = (processed: number, all: number, startedAt: number) => {
  const elapsed = (Date.now() - startedAt) / 1000;
  if (elapsed <= 0 || processed <= 0) return `${processed}/${all}`;
  const perPage = Math.round((elapsed / processed) * 10) / 10;
  const seconds = Math.round(((all - processed) / processed) * elapsed);
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return `${processed}/${all} ${minutes}:${rest} (${perPage}s per page)`;
};

const exportButtons: Record<ExportFormat, { label: string; icon: IconName }> = {
  pdf: { label: "PDF", icon: "file-pdf" },
  djvu: { label: "DjVu", icon: "file" },
};

// Btn pulls its label 9px into whatever follows it.
const labelSpace = { paddingRight: 14 };

/** Starts the export, or stops it and shows its progress while it runs. */
const ExportButton = ({ state, set, format }: StatePair & { format: ExportFormat }) => {
  const { label, icon } = exportButtons[format];
  if (state.kind === "exporting" && state.format === format) {
    return (
      <Btn
        style={labelSpace}
        onClick={() => set.invoke("abortExport")}
        title={`Stop exporting to ${label}`}
        icon="stop"
        children={progressText(state.processedPages, state.book.pages.length, state.startedAt)}
      />
    );
  }
  const start = async () => {
    set({ kind: "exporting", format, processedPages: 0, startedAt: Date.now() });
    try {
      await set.invoke("exportBook", format);
    } finally {
      set({ kind: "nothing" });
    }
  };
  return (
    <Btn
      style={labelSpace}
      onClick={state.kind === "nothing" ? start : undefined}
      title={`Export to ${label}`}
      icon={icon}
      children={label}
    />
  );
};

export const Buttons = (props: StatePair) => (
  <div id="toolbar">
    <div>
      <ScanningButtons {...props} />
      <ExportButton {...props} format="pdf" />
      <ExportButton {...props} format="djvu" />
      <PageButtons {...props} />
      <Btn
        onClick={() => props.set({ modal: { kind: "settings" } })}
        title="Settings"
        icon="gear"
      />
    </div>
    <div>
      <Btn onClick={() => props.set.invoke("closeApp")} icon="chrome-close" />
    </div>
  </div>
);
