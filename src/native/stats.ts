// What was done with the app, counted (kept in stats.json beside the book, so a new book starts no new count): pages
// scanned, photographed and imported, books exported, time at the scanner; in all and by day, for the main menu's
// Statistics (src/frontend/StatsDialog.tsx).

/** where imported pages came from: a file, or a camera's photo */
export type ImportSource = "file" | "camera";

export type Tally = {
  /** pages from the computer's scanner (scanned again too) */
  scanned: number;
  /** pages from a camera */
  photographed: number;
  /** pages from files */
  imported: number;
  pdf: number;
  djvu: number;
  /** pages written in the exports */
  exportedPages: number;
  /** time the scanner worked: a page scanned, or many until stopped */
  scanningMs: number;
};

export type Stats = {
  /** when counting began */
  since: number;
  total: Tally;
  /** by local day, "YYYY-MM-DD" */
  days: Record<string, Tally>;
};

/** the days kept: a year and a little, enough for the dialog's spans */
export const KEPT_DAYS = 400;

export const emptyTally = (): Tally => ({
  scanned: 0,
  photographed: 0,
  imported: 0,
  pdf: 0,
  djvu: 0,
  exportedPages: 0,
  scanningMs: 0,
});

export const emptyStats = (now = Date.now()): Stats => ({since: now, total: emptyTally(), days: {}});

export const dayKey = (ms: number) => {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

export const addTally = (a: Tally, b: Partial<Tally>): Tally => {
  const sum = {...a};
  for (const key of Object.keys(sum) as (keyof Tally)[]) sum[key] += b[key] ?? 0;
  return sum;
};

/** `add` counted now: in all and in today's, the oldest days past KEPT_DAYS dropped */
export const count = (stats: Stats, add: Partial<Tally>, now = Date.now()): Stats => {
  const today = dayKey(now);
  const days = {...stats.days, [today]: addTally(stats.days[today] ?? emptyTally(), add)};
  const keys = Object.keys(days).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - KEPT_DAYS))) delete days[old];
  return {...stats, total: addTally(stats.total, add), days};
};

/** the last `n` days' (today one of them) summed */
export const lastDays = (stats: Stats, n: number, now = Date.now()): Tally => {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (n - 1));
  const from = dayKey(start.getTime());
  return Object.entries(stats.days)
    .filter(([day]) => day >= from)
    .reduce((sum, [, tally]) => addTally(sum, tally), emptyTally());
};

/** a stats.json as read: what is missing or not a number taken as nothing (an older file, one edited by hand) */
export const readStats = (value: unknown, now = Date.now()): Stats => {
  const tally = (raw: unknown) => {
    const out = emptyTally();
    for (const key of Object.keys(out) as (keyof Tally)[]) {
      const n = (raw as Partial<Record<keyof Tally, unknown>> | null)?.[key];
      if (typeof n === "number" && Number.isFinite(n) && n >= 0) out[key] = n;
    }
    return out;
  };
  const raw = value as Partial<Stats> | null;
  if (!raw || typeof raw !== "object") return emptyStats(now);
  const days: Record<string, Tally> = {};
  for (const [day, t] of Object.entries(raw.days ?? {})) if (/^\d{4}-\d\d-\d\d$/.test(day)) days[day] = tally(t);
  return {since: typeof raw.since === "number" ? raw.since : now, total: tally(raw.total), days};
};
