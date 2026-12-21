// Keeps the screen on while something long runs (an export, playing): a phone that dims and locks stops the page,
// and may take its graphics away. The Screen Wake Lock API, where there is one; the browser drops the lock when
// the page is hidden, so it is taken again when the page shows.
type Sentinel = {release: () => Promise<void>};
type WakeLockApi = {request: (type: "screen") => Promise<Sentinel>};

const holders = new Set<string>();
let sentinel: Sentinel | null = null;
let asking = false;

const api = (): WakeLockApi | null =>
  typeof navigator !== "undefined" ? ((navigator as Navigator & {wakeLock?: WakeLockApi}).wakeLock ?? null) : null;

const take = async () => {
  const lock = api();
  if (!lock || sentinel || asking || !holders.size || document.visibilityState !== "visible") return;
  asking = true;
  try {
    sentinel = await lock.request("screen");
    // the browser may let it go (the page hidden): taken again when it shows
    (sentinel as Sentinel & {addEventListener?: (t: string, f: () => void) => void}).addEventListener?.(
      "release",
      () => (sentinel = null),
    );
    if (!holders.size) void release();
  } catch {
    // refused (no user gesture yet, power saving): the screen may dim
  } finally {
    asking = false;
  }
};

const release = async () => {
  const held = sentinel;
  sentinel = null;
  await held?.release().catch(() => {});
};

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void take();
  });
}

/** keeps the screen on until the returned function is called; `reason` names the holder (several may hold it) */
export const keepAwake = (reason: string): (() => void) => {
  holders.add(reason);
  void take();
  return () => {
    holders.delete(reason);
    if (!holders.size) void release();
  };
};
