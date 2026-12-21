// The app's errors go to the server (`errorsRoute` in kit/server/api.ts: POST /api/errors → data/errors.jsonl), from any
// device — the phone above all, where there are no developer tools at hand.
// Caught: uncaught errors, rejected promises nobody handled, the app's own files that did not load (another site's:
// `failedLoad`), React's errors (pass `reportError` to createRoot's
// onUncaughtError, onCaughtError, onRecoverableError), and what the code reports itself (`reportError(e, source)`:
// use it in a `catch` that shows the user a failure). The same error again is counted, not sent again; a page sends
// at most MAX_SENT. Sending never throws, and its own failures are never reported (no loops). Errors before the app's
// modules load are caught by a small script in index.html , until `installErrorReporting` takes over. A
// browser driven by a program (a test, an AI's browser) sends nothing: its errors are its driver's to see.
import {isHeld, outdated} from "./devReload.ts";
import {apiUrl, appHeaders, appKey, beaconUrl} from "./server.ts";

type Report = {
  kind: string;
  message: string;
  stack?: string;
  source?: string;
  time: string;
  url: string;
  ua: string;
  count: number;
  context: Record<string, unknown>;
};

const ENDPOINT = "/api/errors";
/** where they go: the address in use (kit/client/server.ts); a server that is another app refuses them */
const endpoint = () => apiUrl(ENDPOINT);
const MAX_SENT = 100;
const FLUSH_MS = 2000;
/** browser noise, not the app's errors */
const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/];

/**
 * what to say of a resource that did not load (a script, a stylesheet, a picture): its address, or null for another
 * site's (Google's script, a picture at a link) — whoever asked for one tells the user if it matters, and the app's
 * log is for the app's own
 */
export const failedLoad = (element: {tagName: string; src?: string; href?: string}, here: string): string | null => {
  const address = element.src || element.href || "";
  try {
    if (address && new URL(address, here).origin !== new URL(here).origin) return null;
  } catch {
    // an address that cannot be read: said as it is
  }
  return `a ${element.tagName.toLowerCase()} did not load: ${address}`;
};

/** a file of the app's own code that did not load (a script, a stylesheet, a module imported later) */
export const codeNotLoaded = (message: string) =>
  /^a (script|link) did not load: |dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    message,
  );

/** a browser driven by a program, not a person: WebDriver and Playwright set `navigator.webdriver`; Claude's own
 * browser (no WebGL2 in it) and a headless Chrome say so in their user agent */
export const automated = (userAgent: string, webdriver = false) =>
  webdriver || /\bClaude\/|HeadlessChrome/.test(userAgent);

/** a reload for missing code not repeated within this long: one that did not help is an error to report */
const RELOAD_GUARD_MS = 60_000;

/** whether the page may reload for code that did not load, given when it last did (ms, or null: never) */
export const mayReloadForCode = (last: number | null, now: number) =>
  last === null || !Number.isFinite(last) || now - last < 0 || now - last >= RELOAD_GUARD_MS;

/**
 * a page older than the last build asks for files the build replaced: it loads once again, unless it is held (a
 * recording) or it did so a moment ago (the guard in sessionStorage keeps a file that is really missing from looping)
 */
export const reloadForCode = (): boolean => {
  try {
    if (isHeld()) return false;
    const key = appKey("code-reload");
    const kept = sessionStorage.getItem(key);
    const now = Date.now();
    if (!mayReloadForCode(kept === null ? null : Number(kept), now)) return false;
    sessionStorage.setItem(key, String(now));
    location.reload();
    return true;
  } catch {
    return false;
  }
};

const queue: Report[] = [];
/** errors already queued or sent on this page, by their message and first stack line: counted again, not sent */
const seen = new Map<string, Report>();
let sent = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** what the app was doing, from `installErrorReporting`: small, none of the user's data */
let appContext: () => Record<string, unknown> = () => ({});

/** the screen, and the app's own context */
export const context = (): Record<string, unknown> => {
  try {
    return {
      screen: `${window.innerWidth}×${window.innerHeight}@${window.devicePixelRatio}`,
      standalone: window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches,
      ...appContext(),
    };
  } catch {
    return {};
  }
};

const post = (reports: Report[], beacon = false) => {
  const text = JSON.stringify({errors: reports});
  try {
    if (beacon && navigator.sendBeacon?.(beaconUrl(ENDPOINT), new Blob([text], {type: "application/json"}))) return;
    void fetch(endpoint(), {
      method: "POST",
      headers: {...appHeaders(), "Content-Type": "application/json"},
      body: text,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // nothing more to do: the error stays unreported
  }
};

const flush = (beacon = false) => {
  clearTimeout(timer);
  timer = undefined;
  if (!queue.length) return;
  post(queue.splice(0), beacon);
};

/** sends an error to the server (soon, with others); `source` says where in the app it happened */
export const reportError = (error: unknown, source?: string, kind = "report") => {
  try {
    const e = error instanceof Error ? error : null;
    const message = e ? `${e.name}: ${e.message}` : typeof error === "string" ? error : JSON.stringify(error);
    if (!message || IGNORED.some((r) => r.test(e?.message ?? message))) return;
    // a page older than the last build asks for files the build replaced: the deploy's doing, not the code's
    if (codeNotLoaded(message)) {
      if (!reloadForCode()) void outdated().then((old) => old || add(message, e?.stack, source, kind));
    } else add(message, e?.stack, source, kind);
  } catch {
    // reporting must never break the app
  }
};

const add = (message: string, stack: string | undefined, source: string | undefined, kind: string) => {
  try {
    const key = `${message}\n${stack?.split("\n")[1] ?? ""}`;
    const known = seen.get(key);
    if (known) {
      known.count++;
      // still waiting to go: it goes with its count; already sent: a few more are worth a line now and then
      if (!queue.includes(known) && (known.count === 10 || known.count === 100)) queue.push({...known});
      return;
    }
    if (sent >= MAX_SENT || automated(navigator.userAgent, navigator.webdriver)) return;
    sent++;
    const report: Report = {
      kind,
      message: message.slice(0, 4000),
      stack: stack?.slice(0, 8000),
      source,
      time: new Date().toISOString(),
      url: location.pathname,
      ua: navigator.userAgent,
      count: 1,
      context: context(),
    };
    seen.set(key, report);
    queue.push(report);
    timer ??= setTimeout(() => flush(), FLUSH_MS);
  } catch {
    // reporting must never break the app
  }
};

/**
 * catches what nobody else catches; the queue goes out when the page is left too. `context`: what the app is doing,
 * sent with each error (its mode, what is open, how much is loaded: small, none of the user's data)
 */
export const installErrorReporting = (context?: () => Record<string, unknown>) => {
  if (context) appContext = context;
  // from here on this does it, not the early catcher in index.html
  (window as {__reporting?: boolean}).__reporting = true;
  // capture: a resource that fails to load (an image, a script) does not bubble
  window.addEventListener(
    "error",
    (event) => {
      // a resource that failed to load has no error object: its element says which
      const target = event.target as Element | null;
      if (target && target !== (window as unknown) && "tagName" in target) {
        const said = failedLoad(target as HTMLImageElement & HTMLLinkElement, location.href);
        if (said) reportError(said, "load");
        return;
      }
      reportError(event.error ?? event.message, `${event.filename}:${event.lineno}:${event.colno}`, "error");
    },
    true,
  );
  // Vite's preload of a lazy part's files failed: the page loads again instead of the import throwing
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForCode()) event.preventDefault();
  });
  window.addEventListener("unhandledrejection", (event) => reportError(event.reason, undefined, "rejection"));
  window.addEventListener("pagehide", () => flush(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush(true);
  });
};
