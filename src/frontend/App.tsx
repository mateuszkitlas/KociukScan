// The window: the toolbar, the page list at the left, the current page, the settings' sidebar at the right
// (its width dragged), the status bar. On a phone (a narrow screen): the toolbar, one of the three (the pages, the
// page, the settings) as the tabs at the bottom choose, the status bar; the camera over it all while it scans.
import {useCallback, useEffect, useState} from "react";
import {count as counted, formatBytes} from "../../kit/client/format.ts";
import {Progress} from "../../kit/ui/Button.tsx";
import {useNarrow} from "../../kit/ui/device.ts";
import {ResizeEdge} from "../../kit/ui/Split.tsx";
import {StatusBar, type StatusItem} from "../../kit/ui/StatusBar.tsx";
import {TabBar, type TabItem} from "../../kit/ui/Tabs.tsx";
import {Tips} from "../../kit/ui/Tooltip.tsx";
import {useLatest} from "../../kit/ui/useLatest.ts";
import {importFiles, pageCount, progressText, run} from "./actions.ts";
import {BOOK_FORMATS} from "../native/types.ts";
import {AppToolbar} from "./AppToolbar.tsx";
import type {InitProps} from "./backend.ts";
import {Camera} from "./Camera.tsx";
import {registerRendererEndpoints, useBookSync} from "./endpoints.ts";
import {useKeyboardShortcuts} from "./keyboard.ts";
import {PageList} from "./MiniPage.tsx";
import {CurrentPage} from "./page.tsx";
import {usePref} from "./prefs.ts";
import {Settings} from "./Settings.tsx";
import {useKociukState, type StatePair} from "./state.ts";
import styles from "./App.module.css";

const SETTINGS_WIDTH = {min: 220, max: 520, initial: 300};
const clampWidth = (width: number) => Math.max(SETTINGS_WIDTH.min, Math.min(SETTINGS_WIDTH.max, width));

const AppStatusBar = ({state, narrow}: StatePair & {narrow: boolean}) => {
  const count = state.book.pages.length;
  const left: StatusItem[] = [{key: "pages", content: pageCount(count)}];
  if (state.cPageFull) left.push({key: "page", content: `Page ${state.cPageFull.idx + 1}`});
  if (state.kind === "scanning one") left.push({key: "scan", content: "Scanning…"});
  if (state.kind === "scanning many")
    left.push({key: "scan", content: `Scanning pages, ${state.book.delay} s apart (▷ again stops)`});
  if (state.sending)
    left.push({key: "sending", content: `Sending ${counted(state.sending, ["photo", "photos", "photos"])}…`});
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
    progress("export", BOOK_FORMATS[state.format].name, state.processedPages, count, state.startedAt);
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
  return <StatusBar left={left} right={right} narrow={narrow} />;
};

/**
 * files dragged over the window (shown) and dropped on it: imported, as the toolbar's Import does. `off`: no drop
 * taken (while the book loads, an import would start into a book not there yet)
 */
const useFileDrop = ({state, set}: StatePair, off = false) => {
  const [over, setOver] = useState(false);
  const idle = useLatest(state.kind === "nothing");
  useEffect(() => {
    if (off) return;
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
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length && idle.current) run(importFiles(set, files));
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [set, idle, off]);
  return over;
};

type PhoneTab = "pages" | "page" | "settings";

const PHONE_TABS: TabItem<PhoneTab>[] = [
  {key: "pages", label: "Pages", icon: "library"},
  {key: "page", label: "Page", icon: "file"},
  {key: "settings", label: "Settings", icon: "inspector"},
];

/** a phone's: one of the pages, the page, the settings, as its tabs at the bottom choose (a page chosen, or its
 * perspective to mark: shown) */
const PhoneBody = (statePair: StatePair) => {
  const [tab, setTab] = useState<PhoneTab>("pages");
  const showPage = useCallback(() => setTab("page"), []);
  // its perspective to be marked: the page shown
  const marking = !!statePair.state.perspective;
  const [seen, setSeen] = useState(marking);
  if (marking !== seen) {
    setSeen(marking);
    if (marking) setTab("page");
  }
  return (
    <>
      <div className={styles.main}>
        {tab === "pages" && <PageList {...statePair} wide onChoose={showPage} />}
        {tab === "page" && <CurrentPage {...statePair} />}
        {tab === "settings" && <Settings {...statePair} />}
      </div>
      <TabBar tabs={PHONE_TABS} active={tab} onChoose={setTab} icons bottom label="What is shown" />
    </>
  );
};

/** `loading`: drawn before the service's book has come, an empty one in its place, neither heard nor sent */
export const App = ({loading, ...props}: InitProps & {loading?: boolean}) => {
  const [state, set] = useKociukState(props);
  const statePair = {state, set};
  const {book, rev} = props;
  useEffect(() => (loading ? undefined : registerRendererEndpoints(set, {book, rev})), [loading, set, book, rev]);
  useBookSync(state, set, loading);
  useKeyboardShortcuts(statePair, loading);
  const dropping = useFileDrop(statePair, loading);
  const narrow = useNarrow();
  const [settingsWidth, setSettingsWidth] = usePref("settings width", SETTINGS_WIDTH.initial, (kept) =>
    typeof kept === "number" ? clampWidth(kept) : undefined,
  );

  return (
    <div className={styles.app} data-dropping={dropping || undefined}>
      <AppToolbar {...statePair} narrow={narrow} />
      {narrow ? (
        <PhoneBody {...statePair} />
      ) : (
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
      )}
      <AppStatusBar {...statePair} narrow={narrow} />
      {state.camera && <Camera {...statePair} />}
      <Tips />
    </div>
  );
};
