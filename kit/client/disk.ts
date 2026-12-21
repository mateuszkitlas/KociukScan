// The disk holding /home on the computer, as the status bar shows it (ui/StatusBar.tsx): asked of the app's server
// (`GET /api/disk`, server/disk.ts) once a minute while a bar shows it and the page is seen, one poll for all bars.
import {useSyncExternalStore} from "react";
import {formatBytes} from "./format.ts";
import {apiJson} from "./api.ts";
import type {DiskUsage} from "../server/disk.ts";

const EVERY_MS = 60_000;
/** less free than this share of the disk: the item in the warning colour */
const LOW = 0.1;

/** the item's words (`short`: a phone's, the icon saying the rest), its tooltip's values, whether the disk is nearly full */
export const diskShown = ({path, used, free, total}: DiskUsage) => ({
  text: `${path} ${formatBytes(used)}`,
  short: used >= 1024 ** 3 ? `${Math.round(used / 1024 ** 3)} GB` : formatBytes(used),
  values: {
    path,
    used: formatBytes(used),
    total: formatBytes(total),
    free: formatBytes(free),
    share: total > 0 ? `${Math.round(((total - free) / total) * 100)}%` : "?",
  },
  low: total > 0 && free / total < LOW,
});

let usage: DiskUsage | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

const ask = async () => {
  if (document.visibilityState === "hidden") return;
  try {
    usage = await apiJson<DiskUsage>("GET", "/api/disk");
  } catch {
    // no server, or one too old to know the route: nothing shown rather than a stale count
    usage = null;
  }
  for (const listener of listeners) listener();
};

const onVisible = () => void ask();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (listeners.size === 1) {
    void ask();
    timer = setInterval(() => void ask(), EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
};

/** the disk's usage, null until the server answers (or when it cannot) */
export const useDiskUsage = (on = true): DiskUsage | null =>
  useSyncExternalStore(
    on ? subscribe : () => () => {},
    () => (on ? usage : null),
    () => null,
  );
