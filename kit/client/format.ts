// Numbers, sizes and times as the apps show them and read them back when typed. Pure, unit-tested.
// Numbers have no float noise, a no-break space between thousands, a "." for decimals.
import {countWords, pluralForm} from "./i18n.ts";

// ---------- numbers ----------

/** a number as typed into a field: without float noise (0.30000000000000004 → 0.3), no separators */
export const plainNumber = (value: number, digits = 6) => {
  if (!Number.isFinite(value)) return String(value);
  // never fewer digits than the whole part has: 12345678 stays 12345678
  const whole = value === 0 ? 1 : Math.floor(Math.log10(Math.abs(value))) + 1;
  return String(Number(value.toPrecision(Math.min(21, Math.max(digits, whole)))));
};

/** what goes between thousands: a space that does not break a line */
export const THOUSANDS = " ";

/** a number shown: as plainNumber, with a space between thousands from 10 000 on (13 000 000) */
export const formatNumber = (value: number, digits = 6) => {
  const text = plainNumber(value, digits);
  if (Math.abs(value) < 10_000 || !/^-?\d+(\.\d+)?$/.test(text)) return text;
  const [whole, fraction] = text.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS) + (fraction ? `.${fraction}` : "");
};

/**
 * a typed number: digits, a "." for the decimals (a minus in front); spaces only separate and mean nothing
 * ("13 000 000"). Anything else (a comma, letters) is not a number: NaN
 */
export const parseNumber = (text: string) => {
  const t = text.replace(/\s/g, "");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
};

/** 1.2k, 3.40M, 1.05G */
export const compact = (value: number) =>
  value >= 1e9
    ? `${(value / 1e9).toFixed(2)}G`
    : value >= 1e6
      ? `${(value / 1e6).toFixed(2)}M`
      : value >= 1e3
        ? `${(value / 1e3).toFixed(1)}k`
        : String(Math.round(value));

/** a 0–1 amount as a percentage: 0.5 → "50%" */
export const percent = (value: number) => `${formatNumber(value * 100, 3)}%`;

/** a file's size: "640 KB", "12 MB", "1.4 GB" */
export const formatBytes = (bytes: number): string => {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
};

// ---------- a position in a recording ----------

/**
 * seconds as a position in a recording: "3:57", "1:02:03" (hours only when there are any); `decimals` of a second
 * ("3:57.4"), cut, not rounded, so a position never shows later than it is
 */
export const formatTime = (seconds: number, decimals = 0) => {
  if (!Number.isFinite(seconds)) return "–";
  const sign = seconds < 0 ? "-" : "";
  const scale = 10 ** decimals;
  const total = Math.floor(Math.abs(seconds) * scale + 1e-6) / scale;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sec = decimals ? s.toFixed(decimals).padStart(decimals + 3, "0") : String(Math.floor(s)).padStart(2, "0");
  return h ? `${sign}${h}:${String(m).padStart(2, "0")}:${sec}` : `${sign}${m}:${sec}`;
};

/** a time of day as hours and minutes ("14:05": a sign-in's end) */
export const formatClock = (ms: number) => {
  const time = new Date(ms);
  return `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
};

/**
 * a day as day.month.year ("09.12.2026"), the same in every browser language: the browser's own (toLocaleString)
 * would be month/day/year in an en-US one
 */
export const formatDate = (ms: number) => {
  const day = new Date(ms);
  return `${String(day.getDate()).padStart(2, "0")}.${String(day.getMonth() + 1).padStart(2, "0")}.${day.getFullYear()}`;
};

/** a day and its time, 24-hour ("09.12.2026 14:05") */
export const formatDateTime = (ms: number) => `${formatDate(ms)} ${formatClock(ms)}`;

/**
 * a typed position: "1:02:03", "62:03", "3:57.4", "237", "1h2m3s", "2m", "90s" → seconds; null when it is not one
 * (minutes or seconds past 59 after a larger unit: "1:75")
 */
export const parseTime = (text: string): number | null => {
  const t = text.trim().replace(",", ".");
  const units = /^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+(?:\.\d+)?)s)?$/i.exec(t);
  if (units && (units[1] || units[2] || units[3])) {
    const [h, m, s] = [units[1], units[2], units[3]].map((v) => Number(v ?? 0));
    if ((units[1] && m > 59) || ((units[1] || units[2]) && s >= 60)) return null;
    return h * 3600 + m * 60 + s;
  }
  const parts = /^(\d+)(?::(\d{1,2}))?(?::(\d{1,2}))?(\.\d+)?$/.exec(t);
  if (!parts) return null;
  const numbers = [parts[1], parts[2], parts[3]].filter((v) => v !== undefined).map(Number);
  if (numbers.slice(1).some((n) => n > 59)) return null;
  const whole = numbers.reduce((sum, n) => sum * 60 + n, 0);
  return whole + (parts[4] ? Number(parts[4]) : 0);
};

// ---------- words ----------

/** a count and its word, as the language chosen has it (client/i18n.ts): English 1 tag, 2 tags; Polish 1 tag, 2–4
 * tagi, 5 tagów (also 12–14, 25…); `forms` the English one, few and many */
export const count = (n: number, forms: [string, string, string]) => {
  // in the language chosen (or the one after it its words are found in), by that language's plural rule
  // (client/i18n.ts)
  const {words, language} = countWords(forms);
  return `${n} ${words[pluralForm(n, language)]}`;
};

/**
 * a text's beginning in one line, to quote it (a notice of what was copied, ui/notify.ts): its spaces and line ends
 * each one space, at most `most` letters (as they are seen: an emoji is not cut in two), cut at a word's end where
 * one is near, "…" after it
 */
export const excerpt = (text: string, most = 48) => {
  const whole = text.trim();
  // enough of it for the line (a long text is not gone through whole)
  const taken = whole.slice(0, most * 4);
  const letters = Array.from(
    new Intl.Segmenter(undefined, {granularity: "grapheme"}).segment(taken.replace(/\s+/g, " ")),
    (part) => part.segment,
  );
  if (letters.length <= most && taken.length === whole.length) return letters.join("");
  let shown = letters.slice(0, most - 1).join("");
  // at a word's end when one is in the last fifth (unless it is cut at one already)
  const space = shown.lastIndexOf(" ");
  if (letters[most - 1] !== " " && space > 0 && space >= shown.length * 0.8) shown = shown.slice(0, space);
  return `${shown.trimEnd()}…`;
};
