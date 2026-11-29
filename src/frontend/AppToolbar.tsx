// The row at the top: scanning (the computer's scanner, or this device's camera), importing, the current page
// (duplicated, deleted, scanned again, turned), export, and in the Electron app close. On a phone it scrolls.
import {Button, IconButton} from "../../kit/ui/Button.tsx";
import type {IconName} from "../../kit/ui/Icon.tsx";
import {Toolbar, ToolbarSeparator, ToolbarSpacer, ToolbarTitle} from "../../kit/ui/Toolbar.tsx";
import type {ExportFormat} from "../native/types.ts";
import {
  CAMERA,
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
import type {StatePair} from "./state.ts";
import styles from "./App.module.css";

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
      onClick={running ? () => void set.invoke("abortExport") : () => void exportBook(set, format)}
    >
      {running ? `Stop ${name}` : name}
    </Button>
  );
};

export const AppToolbar = (props: StatePair & {narrow: boolean}) => {
  const {state, set, narrow} = props;
  const idle = state.kind === "nothing";
  const page = state.cPageFull;
  const camera = state.device === CAMERA;
  return (
    <Toolbar className={styles.toolbar} narrow={narrow} scroll={narrow}>
      {!narrow && <ToolbarTitle>KociukScan</ToolbarTitle>}
      <IconButton
        icon="record"
        title={camera ? "Take a photo of a page" : "Scan a page"}
        pressed={state.kind === "scanning one"}
        disabled={!idle}
        onClick={() => void scanOne(props)}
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
        onClick={state.kind === "scanning many" ? () => stopScanning(props) : () => void scanMany(props)}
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
        onClick={state.kind === "importing" ? () => void set.invoke("abortImport") : () => void importFiles(set)}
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
        onClick={() => page && void deletePage(set, page.idx)}
      />
      <IconButton
        icon="redo"
        title="Scan the page again"
        disabled={!page || !idle}
        onClick={() => page && void scanAgain(props, page.idx)}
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
      <ToolbarSpacer />
      <ExportButton {...props} format="pdf" />
      <ExportButton {...props} format="djvu" />
      {backend().kind === "electron" && (
        <>
          <ToolbarSeparator />
          <IconButton icon="close" title="Close KociukScan" onClick={() => void set.invoke("closeApp")} />
        </>
      )}
    </Toolbar>
  );
};
