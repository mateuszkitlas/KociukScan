// The window: the toolbar, the page list at the left, the current page, the settings' sidebar at the right
// (its width dragged), the status bar.
import {useEffect} from "react";
import {Progress} from "../../kit/ui/Button.tsx";
import {ResizeEdge} from "../../kit/ui/Split.tsx";
import {StatusBar, type StatusItem} from "../../kit/ui/StatusBar.tsx";
import {Tips} from "../../kit/ui/Tooltip.tsx";
import {formatNames, progressText} from "./actions.ts";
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
    left.push({key: "scan", content: `Scanning pages, ${state.book.delay} s apart: Stop in the toolbar ends it`});
  const right: StatusItem[] =
    state.kind === "exporting"
      ? [
          {
            key: "export",
            content: (
              <span className={styles.progress}>
                {formatNames[state.format]}: {progressText(state.processedPages, count, state.startedAt)}
                <Progress value={count ? state.processedPages / count : 0} />
              </span>
            ),
          },
        ]
      : [];
  return <StatusBar left={left} right={right} />;
};

export const App = (props: InitProps) => {
  const [state, set] = useKociukState(props);
  const statePair = {state, set};
  useEffect(() => registerRendererEndpoints(set), [set]);
  useEffect(() => void set.invoke("setBook", state.book), [state.book, set]);
  useKeyboardShortcuts(statePair);
  const [settingsWidth, setSettingsWidth] = usePref("settings width", SETTINGS_WIDTH.initial, (kept) =>
    typeof kept === "number" ? clampWidth(kept) : undefined,
  );

  return (
    <div className={styles.app}>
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
