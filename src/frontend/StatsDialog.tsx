// What was done with the app, counted (src/native/stats.ts, kept by the service): today, the last 7 and 30 days, and
// in all. Opened by the main menu's Statistics.
import {useEffect, useState} from "react";
import {formatTime} from "../../kit/client/format.ts";
import {Dialog} from "../../kit/ui/Dialog.tsx";
import {dayKey, lastDays, type Stats, type Tally} from "../native/stats.ts";
import {BOOK_FORMATS, type ExportFormat} from "../native/types.ts";
import {run} from "./actions.ts";
import {invoke} from "./backend.ts";
import styles from "./StatsDialog.module.css";

const ROWS: [string, (tally: Tally) => string][] = [
  ["Pages scanned", (t) => String(t.scanned)],
  ["Pages photographed", (t) => String(t.photographed)],
  ["Pages imported", (t) => String(t.imported)],
  ...(Object.keys(BOOK_FORMATS) as ExportFormat[]).map((format): [string, (tally: Tally) => string] => [
    `Exports to ${BOOK_FORMATS[format].name}`,
    (t) => String(t[format]),
  ]),
  ["Pages exported", (t) => String(t.exportedPages)],
  ["Time at the scanner", (t) => formatTime(t.scanningMs / 1000)],
];

export const StatsDialog = ({onClose}: {onClose: () => void}) => {
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    run(invoke(setError)("stats").then(setStats));
  }, []);
  const spans: [string, Tally][] = stats
    ? [
        ["Today", lastDays(stats, 1)],
        ["7 days", lastDays(stats, 7)],
        ["30 days", lastDays(stats, 30)],
        ["All", stats.total],
      ]
    : [];
  return (
    <Dialog title="Statistics" onClose={onClose}>
      {error ? (
        <p className={styles.note}>{error}</p>
      ) : !stats ? (
        <p className={styles.note}>Loading…</p>
      ) : (
        <div className={styles.body}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th />
                {spans.map(([name]) => (
                  <th key={name} className={styles.number}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([name, show]) => (
                <tr key={name}>
                  <th>{name}</th>
                  {spans.map(([span, tally]) => (
                    <td key={span} className={styles.number}>
                      {show(tally)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.note}>Counted since {dayKey(stats.since)}.</p>
        </div>
      )}
    </Dialog>
  );
};
