// The window: the toolbar, the page list at the left, the current page, the settings' sidebar at the right
// (its width dragged), the status bar.
import {useEffect, useState} from "react";
import {formatBytes} from "../../kit/client/format.ts";
import {Progress} from "../../kit/ui/Button.tsx";
import {ResizeEdge} from "../../kit/ui/Split.tsx";
import {StatusBar, type StatusItem} from "../../kit/ui/StatusBar.tsx";
import {Tips} from "../../kit/ui/Tooltip.tsx";
import {useLatest} from "../../kit/ui/useLatest.ts";
import {formatNames, importFiles, progressText} from "./actions.ts";
import {AppToolbar} from "./AppToolbar.tsx";
import {registerRendererEndpoints} from "./endpoints.ts";
import {useKeyboardShortcuts} from "./keyboard.ts";
import {PageList} from "./MiniPage.tsx";
import {CurrentPage} from "./page.tsx";
import {usePref} from "./prefs.ts";
import {Settings} from "./Settings.tsx";
import {useKociukState, type StatePair} from "./state.ts";
import type {InitProps} from "./utils.ts";
import styles from "./App.module.css";

const SETTINGS_WIDTH = {min: 220, max: 520, initial: 300};
const clampWidth = (width: number) => Math.max(SETTINGS_WIDTH.min, Math.min(SETTINGS_WIDTH.max, width));

const AppStatusBar = ({state}: StatePair) => {
  const count = state.book.pages.length;
  const left: StatusItem[] = [{key: "pages", content: count === 1 ? "1 page" : `${count} pages`}];
  if (state.cPageFull) left.push({key: "page", content: `Page ${state.cPageFull.idx + 1}`});
  if (state.kind === "scanning one") left.push({key: "scan", content: "Scanning…"});
  if (state.kind === "scanning many")
    left.push({key: "scan", content: `Scanning pages, ${state.book.delay} s apart (▷ again stops)`});
  const right: StatusItem[] = [];
  const progress = (key: string, words: string, done: number, total: number, startedAt: number) =>
    right.push({
      key,
      content: (
        <span className={styles.progress}>
          {words}: {progressText(done, total, startedAt)}
          <Progress value={total ? done / total : 0} />
        </span>
      ),
    });
  if (state.kind === "exporting")
    progress("export", formatNames[state.format], state.processedPages, count, state.startedAt);
  else if (state.kind === "importing")
    if (state.file) progress("import", `Importing ${state.file}`, state.done, state.total, state.startedAt);
    else right.push({key: "import", content: "Importing…"});
  else if (state.exported) {
    const {file, bytes, pages} = state.exported;
    right.push({
      key: "exported",
      title: "The book last exported",
      content: `${file}: ${formatBytes(bytes)}, ${formatBytes(bytes / pages)} a page`,
    });
  }
  return <StatusBar left={left} right={right} />;
};

/** files dragged over the window (shown) and dropped on it: imported, as the toolbar's Import does */
const useFileDrop = ({state, set}: StatePair) => {
  const [over, setOver] = useState(false);
  const idle = useLatest(state.kind === "nothing");
  useEffect(() => {
    const files = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const onOver = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = idle.current ? "copy" : "none";
      setOver(idle.current);
    };
    const onLeave = (event: DragEvent) => event.relatedTarget === null && setOver(false);
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      const paths = [...(event.dataTransfer?.files ?? [])]
        .map((file) => window.kociukscan.pathOf(file))
        .filter(Boolean);
      if (paths.length && idle.current) void importFiles(set, paths);
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [set, idle]);
  return over;
};

export const App = (props: InitProps) => {
  const [state, set] = useKociukState(props);
  const statePair = {state, set};
  useEffect(() => registerRendererEndpoints(set), [set]);
  useEffect(() => void set.invoke("setBook", state.book), [state.book, set]);
  useKeyboardShortcuts(statePair);
  const dropping = useFileDrop(statePair);
  const [settingsWidth, setSettingsWidth] = usePref("settings width", SETTINGS_WIDTH.initial, (kept) =>
    typeof kept === "number" ? clampWidth(kept) : undefined,
  );

  return (
    <div className={styles.app} data-dropping={dropping || undefined}>
      <AppToolbar {...statePair} />
      <div className={styles.main}>
        <PageList {...statePair} />
        <CurrentPage {...statePair} />
        <ResizeEdge
          axis="x"
          sign={-1}
          size={settingsWidth}
          clamp={clampWidth}
          reset={SETTINGS_WIDTH.initial}
          title="Drag: the settings wider or narrower"
          label="The settings' width"
          onSize={setSettingsWidth}
        />
        <Settings {...statePair} width={settingsWidth} />
      </div>
      <AppStatusBar {...statePair} />
      <Tips />
    </div>
  );
};
