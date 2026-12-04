// The sidebar at the right: the scanner (which one: the computer's scanners, a phone's camera, a computer's cameras;
// its resolution, the pause of "Scan many"), how the pages look (contrast, the crop frame), the export (how DjVu
// encodes), and the project (all its pages deleted).
import {useEffect, useState, type ReactNode} from "react";
import {Button, IconButton} from "../../kit/ui/Button.tsx";
import {isPhone} from "../../kit/ui/device.ts";
import {Select, type SelectOption} from "../../kit/ui/Select.tsx";
import type {DjvuEncoding} from "../native/types.ts";
import {canStream, deleteAllPages, hasCamera, run} from "./actions.ts";
import {backend} from "./backend.ts";
import {CAMERA, cameraChoices, isCamera, type CameraInfo} from "./cameras.ts";
import type {StatePair} from "./state.ts";
import styles from "./Settings.module.css";

const Section = ({title, children}: {title: string; children: ReactNode}) => (
  <section className={styles.section}>
    <h2 className={styles.title}>{title}</h2>
    {children}
  </section>
);

const Field = ({label, title, children}: {label: string; title?: string; children: ReactNode}) => (
  <div className={styles.field} title={title}>
    <span className={styles.label}>{label}</span>
    <span className={styles.control}>{children}</span>
  </div>
);

const Note = ({children}: {children: ReactNode}) => <p className={styles.note}>{children}</p>;

const DPIS = [150, 200, 300];

/** the scanners found (null: being looked for, undefined: not looked for yet) */
type Devices = string[] | null | undefined;

/** the cameras the browser lists (none if it does not) */
const listCameras = async (): Promise<CameraInfo[]> =>
  (await navigator.mediaDevices.enumerateDevices().catch(() => []))
    .filter((device) => device.kind === "videoinput")
    .map(({deviceId, label}) => ({deviceId, label}));

/**
 * a computer's cameras, as the browser lists them (a phone's is the one the browser opens: none listed; none where
 * the page may not use one): listed again as they are plugged in and out, and once one has been used (`used`: the
 * browser names them only then). `name` opens one a moment, so that the browser names them all
 */
const useCameras = (used: boolean) => {
  const listed = canStream() && !isPhone();
  const [found, setFound] = useState<CameraInfo[]>([]);
  useEffect(() => {
    if (!listed) return;
    let gone = false;
    const list = () => void listCameras().then((cameras) => !gone && setFound(cameras));
    list();
    navigator.mediaDevices.addEventListener("devicechange", list);
    return () => {
      gone = true;
      navigator.mediaDevices.removeEventListener("devicechange", list);
    };
  }, [listed, used]);
  const name = async () => {
    if (!listed || !found.length || found.some((camera) => camera.label)) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: false, video: true});
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      return; // not let: they stay unnamed
    }
    setFound(await listCameras());
  };
  return {listed, found, name};
};

const Scanner = ({state, set}: StatePair) => {
  const [devices, setDevices] = useState<Devices>();
  const cameras = useCameras(!!state.camera);
  const found = [...new Set([...(devices ?? []), ...(state.device && !isCamera(state.device) ? [state.device] : [])])];
  const web = backend().kind === "web";
  const options: SelectOption<string>[] = [
    {
      value: "",
      label: web ? "The computer's first scanner" : "The first one found",
      description: "Whichever scanner answers first",
    },
    ...found.map((device) => ({value: device, label: device, description: web ? "The computer's" : undefined})),
    ...(cameras.listed
      ? cameraChoices(cameras.found, state.device)
      : hasCamera()
        ? [{value: CAMERA, label: "This device's camera", description: "A photo of each page, sent to the computer"}]
        : []),
  ];
  const detect = async () => {
    setDevices(null);
    const [scanners] = await Promise.all([set.invoke("listDevices").catch(() => undefined), cameras.name()]);
    setDevices(scanners);
  };
  const delay = state.book.delay;
  return (
    <Section title="Scanner">
      <Field label="Device">
        <Select
          className={styles.grow}
          value={state.device ?? ""}
          options={options}
          label="Scanner"
          onChange={(device) => set({device: device || undefined})}
        />
        <IconButton
          icon="search"
          title={
            cameras.listed
              ? "Look for scanners, and the cameras' names"
              : web
                ? "Look for the computer's scanners"
                : "Look for scanners"
          }
          disabled={devices === null}
          onClick={() => void detect()}
        />
      </Field>
      {devices === null && <Note>Looking for scanners…</Note>}
      {devices?.length === 0 && <Note>No scanner found. Is it plugged in and on?</Note>}
      <Field label="Resolution">
        <Select
          className={styles.grow}
          value={state.book.dpi}
          options={DPIS.map((dpi) => ({value: dpi, label: `${dpi} DPI`}))}
          label="Resolution"
          onChange={(dpi) => set.book({dpi})}
        />
      </Field>
      <Note>The higher the resolution, the sharper the pages, and the longer each scan takes.</Note>
      <Field label="Pause" title="How long Scan many waits after a page, to turn to the next one">
        <IconButton
          icon="minus"
          title="A second shorter"
          disabled={delay <= 0}
          onClick={() => set.book((book) => ({delay: Math.max(0, book.delay - 1)}))}
        />
        <span className={styles.value}>{delay} s</span>
        <IconButton icon="add" title="A second longer" onClick={() => set.book((book) => ({delay: book.delay + 1}))} />
      </Field>
    </Section>
  );
};

const DJVU_ENCODINGS: SelectOption<DjvuEncoding>[] = [
  {
    value: "color",
    label: "Colour or grey (c44)",
    description: "Wavelets (IW44): photos and pictures keep their tones; the biggest files",
  },
  {
    value: "bw",
    label: "Black and white (cjb2)",
    description: "Each page black and white (JB2), cut at the middle grey: far smaller for text",
  },
  {
    value: "bw-lossy",
    label: "Black and white, lossy (cjb2 -lossy)",
    description: "As black and white, letters that look alike drawn the same: smaller still",
  },
];

/** `width`: the sidebar's (none: the whole width, a phone's) */
export const Settings = ({state, set, width}: StatePair & {width?: number}) => {
  const count = state.book.pages.length;
  return (
    <aside className={styles.settings} style={width ? {width} : {flex: 1}} data-area="settings">
      <Scanner state={state} set={set} />
      <Section title="Pages">
        <Field label="Contrast" title="The whole book's; a page may add its own">
          <input
            className={styles.range}
            type="range"
            min="1"
            max="2"
            step="0.05"
            value={state.book.color.contrast}
            aria-label="Contrast"
            onChange={(e) => set.book.color({contrast: parseFloat(e.target.value)})}
          />
          <span className={styles.value}>{state.book.color.contrast.toFixed(2)}</span>
        </Field>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={state.allowPageResize}
            onChange={(e) => set({allowPageResize: e.target.checked})}
          />
          The crop frame can be resized (on every page)
        </label>
      </Section>
      <Section title="Export">
        <Field label="DjVu" title="How the DjVu export encodes the pages">
          <Select
            className={styles.grow}
            value={state.book.djvu ?? "color"}
            options={DJVU_ENCODINGS}
            label="DjVu encoding"
            onChange={(djvu) => set.book({djvu})}
          />
        </Field>
        <Note>Each page keeps its own resolution: scanned at, or as its file had it.</Note>
      </Section>
      <Section title="Project">
        <Note>
          {count === 1 ? "1 page" : `${count} pages`}, kept in {state.tmpPath}
        </Note>
        <div className={styles.buttons}>
          <Button onClick={() => run(deleteAllPages(set, count))} disabled={!count || state.kind !== "nothing"}>
            Delete all pages
          </Button>
        </div>
      </Section>
    </aside>
  );
};
