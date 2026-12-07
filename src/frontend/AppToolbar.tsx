// The row at the top: scanning (the computer's scanner, or a camera), importing, the current page
// (duplicated, deleted, scanned again, turned, straightened: its perspective), export, the main menu (the view, fullscreen, the keys,
// the statistics, the launcher), and in the Electron app close. On a phone it scrolls, the main menu kept at its right end (the kit's
// MainMenu) so it is always at hand.
import {useState} from "react";
import {Button, IconButton} from "../../kit/ui/Button.tsx";
import type {IconName} from "../../kit/ui/Icon.tsx";
import {isPhone} from "../../kit/ui/device.ts";
import {MainMenu} from "../../kit/ui/MainMenu.tsx";
import {trafficItem} from "../../kit/ui/trafficItem.ts";
import {Toolbar, ToolbarSeparator, ToolbarSpacer, ToolbarTitle} from "../../kit/ui/Toolbar.tsx";
import {HelpButton} from "../../kit/ui/Tooltip.tsx";
import {fullscreenItem, viewMenuItems} from "../../kit/ui/viewMenu.ts";
import type {ExportFormat} from "../native/types.ts";
import {
  run,
  deletePage,
  exportBook,
  formatNames,
  importFiles,
  scanAgain,
  scanMany,
  scanOne,
  stopScanning,
} from "./actions.ts";
import {backend} from "./backend.ts";
import {isCamera} from "./cameras.ts";
import {Keys} from "./Keys.tsx";
import {StatsDialog} from "./StatsDialog.tsx";
import {view} from "./view.ts";
import type {StatePair} from "./state.ts";
import styles from "./App.module.css";
import {suggestionItem} from "../../kit/ui/suggestions.ts";

const turns: {deg: number; icon: IconName; badge: string; title: string}[] = [
  {deg: -0.5, icon: "turnLeft", badge: ".5", title: "Turn left by 0.5°"},
  {deg: 0.5, icon: "turnRight", badge: ".5", title: "Turn right by 0.5°"},
  {deg: 90, icon: "turnRight", badge: "90", title: "Turn right by 90°"},
  {deg: 180, icon: "turnRight", badge: "180", title: "Turn by 180°"},
];

/** starts the export; while it runs, stops it (its progress is in the status bar) */
const ExportButton = ({state, set, format}: StatePair & {format: ExportFormat}) => {
  const name = formatNames[format];
  const running = state.kind === "exporting" && state.format === format;
  return (
    <Button
      active={running}
      disabled={!running && state.kind !== "nothing"}
      title={running ? `Stop exporting to ${name}` : `Export the book to ${name}`}
      usage={`export ${format}`}
      onClick={running ? () => run(set.invoke("abortExport")) : () => run(exportBook(set, format))}
    >
      {running ? `Stop ${name}` : name}
    </Button>
  );
};

/** the ☰: the view (the kit's: the interface's size, a phone's layout; no Minimal), fullscreen, the keys, the
 * statistics, the traffic; the launcher */
const AppMenu = ({onKeys, onStats}: {onKeys: () => void; onStats: () => void}) => {
  const prefs = view.use();
  return (
    <MainMenu
      title="Menu: the view, fullscreen, the keyboard's shortcuts, statistics; the launcher"
      items={() => [
        {label: "View", items: viewMenuItems(prefs, view.set, {minimal: false})},
        fullscreenItem(),
        ...(isPhone() ? [] : [{label: "Keyboard shortcuts…", keep: false, action: onKeys}]),
        {label: "Statistics…", keep: false, action: onStats},
        // in the launcher only: the desktop app has no server
        ...(backend().kind === "web" ? [trafficItem(), suggestionItem()] : []),
      ]}
    />
  );
};

export const AppToolbar = (props: StatePair & {narrow: boolean}) => {
  const {state, set, narrow} = props;
  const idle = state.kind === "nothing";
  const page = state.cPageFull;
  const camera = isCamera(state.device);
  const [keys, setKeys] = useState(false);
  const [stats, setStats] = useState(false);
  const menu = <AppMenu onKeys={() => setKeys(true)} onStats={() => setStats(true)} />;
  return (
    <Toolbar className={styles.toolbar} narrow={narrow} scroll={narrow}>
      {narrow ? (
        <>
          {/* a touch screen shows what a button does only in help mode */}
          <HelpButton />
          <ToolbarSeparator />
        </>
      ) : (
        <ToolbarTitle>KociukScan</ToolbarTitle>
      )}
      <IconButton
        icon="record"
        title={camera ? "Take a photo of a page" : "Scan a page"}
        pressed={state.kind === "scanning one"}
        disabled={!idle}
        onClick={() => run(scanOne(props))}
      />
      <IconButton
        icon="play"
        title={
          state.kind === "scanning many"
            ? "Stop scanning"
            : camera
              ? "Photograph pages one after another, with a pause between them (Settings) to turn the page"
              : "Scan pages one after another, with a pause between them (Settings) to turn the page"
        }
        pressed={state.kind === "scanning many"}
        disabled={!idle && state.kind !== "scanning many"}
        onClick={state.kind === "scanning many" ? () => stopScanning(props) : () => run(scanMany(props))}
      />
      <IconButton
        icon="download"
        title={
          state.kind === "importing"
            ? "Stop importing (the pages imported so far stay)"
            : "Import pages: a PDF or a DjVu, page by page at full quality, or images (or drop the files on the window)"
        }
        usage="import"
        pressed={state.kind === "importing"}
        disabled={!idle && state.kind !== "importing"}
        onClick={state.kind === "importing" ? () => run(set.invoke("abortImport")) : () => run(importFiles(set))}
      />
      <ToolbarSeparator />
      <IconButton
        icon="duplicate"
        title="Duplicate the page (D)"
        disabled={!page}
        onClick={() => page && set.pages.duplicate(page.idx)}
      />
      <IconButton
        icon="trash"
        title="Delete the page (Delete)"
        disabled={!page}
        onClick={() => page && run(deletePage(set, page.idx))}
      />
      <IconButton
        icon="redo"
        title="Scan the page again"
        disabled={!page || !idle}
        onClick={() => page && run(scanAgain(props, page.idx))}
      />
      <ToolbarSeparator />
      {turns.map(({deg, icon, badge, title}) => (
        <IconButton
          key={deg}
          icon={icon}
          badge={badge}
          title={title}
          disabled={!page}
          onClick={() => set.current.rotate(deg)}
        />
      ))}
      <IconButton
        icon="perspective"
        title={
          state.perspective
            ? "Perspective: the corners left, the page as it is"
            : "Perspective: a page photographed at an angle made a rectangle (its four corners dragged to the page's)"
        }
        usage="perspective"
        pressed={!!state.perspective}
        disabled={!page}
        onClick={() => set({perspective: !state.perspective})}
      />
      <ToolbarSpacer />
      <ExportButton {...props} format="pdf" />
      <ExportButton {...props} format="djvu" />
      {/* the ☰ always the last, at the right (a phone's bar scrolls under it: the kit's MainMenu) */}
      {menu}
      {backend().kind === "electron" && (
        <>
          <ToolbarSeparator />
          <IconButton icon="close" title="Close KociukScan" onClick={() => run(set.invoke("closeApp"))} />
        </>
      )}
      {keys && <Keys onClose={() => setKeys(false)} />}
      {stats && <StatsDialog onClose={() => setStats(false)} />}
    </Toolbar>
  );
};
