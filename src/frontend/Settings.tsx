// The sidebar at the right: the scanner (which one, its resolution, the pause of "Scan many"), how the pages look
// (contrast, the crop frame), and the project (pages imported, or all deleted).
import {useState, type ReactNode} from "react";
import {Button, IconButton} from "../../kit/ui/Button.tsx";
import {Dialog} from "../../kit/ui/Dialog.tsx";
import {Select, type SelectOption} from "../../kit/ui/Select.tsx";
import {deleteAllPages} from "./actions.ts";
import {ImportPages} from "./ImportPages.tsx";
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

const Scanner = ({state, set}: StatePair) => {
  const [devices, setDevices] = useState<Devices>();
  const found = [...new Set([...(devices ?? []), ...(state.device ? [state.device] : [])])];
  const options: SelectOption<string>[] = [
    {value: "", label: "The first one found", description: "Whichever scanner answers first"},
    ...found.map((device) => ({value: device, label: device})),
  ];
  const detect = async () => {
    setDevices(null);
    try {
      setDevices(await set.invoke("listDevices"));
    } catch {
      setDevices(undefined);
    }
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
        <IconButton icon="search" title="Look for scanners" disabled={devices === null} onClick={() => void detect()} />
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

export const Settings = ({state, set, width}: StatePair & {width: number}) => {
  const [importing, setImporting] = useState(false);
  const count = state.book.pages.length;
  return (
    <aside className={styles.settings} style={{width}} data-area="settings">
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
      <Section title="Project">
        <Note>
          {count === 1 ? "1 page" : `${count} pages`}, kept in {state.tmpPath}
        </Note>
        <div className={styles.buttons}>
          <Button onClick={() => setImporting(true)} disabled={state.kind !== "nothing"}>
            Import images or a PDF
          </Button>
          <Button onClick={() => void deleteAllPages(set, count)} disabled={!count || state.kind !== "nothing"}>
            Delete all pages
          </Button>
        </div>
      </Section>
      {importing && (
        <Dialog title="Import pages" onClose={() => setImporting(false)}>
          <ImportPages state={state} set={set} />
        </Dialog>
      )}
    </aside>
  );
};
