// Where the page finds its server, and that it is its own. Every app is served under a prefix of its own
// ("/my-app/", kit/server/app.ts), all of them on one port behind the launcher , and the launcher's
// registry can give a prefix to another app while a page is open (on a phone, for hours, in the background). So the
// page does not take an address on trust: it asks it who answers (GET <address>api/whoami → {app}) and uses it only
// when it is its own app; every call says which app it means (X-App), and a server that is another app refuses it
// (421, kit/server/api.ts), so nothing of this app is ever written into another. That refusal lets a call go without
// waiting for the check (`goesAtOnce`): through the tunnel a check is a phone's round trip more, at each load and
// each time the page shows again.
//
// The addresses, in order: where the page came from (its own prefix, always first), then the backups the user added
// in the app's settings (`setBackups`), kept on this device. The first that answers as this app is used:
// on this page's origin it is simply called (another prefix: "/my-app-old/"); on another origin (the desktop's
// address on the LAN, the tunnel from the desktop) the page cannot call it (its cookies, CORS), so it says the app is
// there and offers to go (`status: "elsewhere"`). When another app answers at every address, calls are refused here
// (`status: "wrong"`) until one is right again. A server that does not answer at all is only offline: calls go and
// fail as they would, and the page knows the computer is away (`away`, kept while it is checked again: every 15 s
// then, while the page is shown) until it answers again.
//
// On a free ngrok address the tunnel answers a browser's GET with its own warning page (ERR_NGROK_6024) until its
// "Visit Site" sets a cookie; the service worker takes that page for the computer away, so an installed app never
// showed it and seemed offline for good. The page sets that cookie itself before each check (`tunnelWarningCookie`).
import {useSyncExternalStore} from "react";

export type AddressCheck = {
  address: string;
  /** "ok": this app answers; "other": another app (`app`); "none": no answer (or not one of ours) */
  state: "ok" | "other" | "none";
  app: string | null;
};

export type ServerStatus = "unknown" | "checking" | "ok" | "elsewhere" | "wrong" | "offline";

export type ServerState = {
  /** the address calls go to: on this page's origin, ending in "/" */
  address: string;
  status: ServerStatus;
  /** the address on another origin where this app answers, when the page's own do not ("elsewhere") */
  elsewhere: string | null;
  /** the last check of each address, in order */
  checks: AddressCheck[];
  /** when it was checked last (ms), 0: never */
  checkedAt: number;
  /** no address answered at the last check (the computer away, or this device offline); kept while it is checked
   * again */
  away: boolean;
};

/** an address checked this long ago is checked again at the next call */
const FRESH_MS = 60_000;
/** how often the addresses are checked again while none answers */
const AWAY_MS = 15_000;
const WHOAMI_TIMEOUT_MS = 5000;

// ---------- pure ----------

/**
 * what is typed for an address, as one ending in "/": a full URL ("https://x.dev/my-app") or a path on the page's
 * own origin ("/my-app-old", "my-app-old"); null when it cannot be one
 */
export const normalizeAddress = (text: string, page: string): string | null => {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) return null;
  try {
    const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
    const url = new URL(absolute ? typed : `/${typed.replace(/^\/+/, "")}`, page);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.search = "";
    url.hash = "";
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return url.href;
  } catch {
    return null;
  }
};

/** the address with a path ("/api/x") under it */
export const joinAddress = (address: string, path: string) => address + path.replace(/^\/+/, "");

/** what an address answered to GET api/whoami, for `app` */
export const readAnswer = (address: string, app: string, answer: unknown): AddressCheck => {
  const who = answer && typeof answer === "object" ? (answer as {app?: unknown}).app : undefined;
  if (typeof who !== "string") return {address, state: "none", app: null};
  return {address, state: who === app ? "ok" : "other", app: who};
};

/**
 * whether a call goes now, beside a check of the addresses (`last`: the last check's outcome, "unknown" before one
 * ended): to an address that answered as this app then, or before any to the page's own, which has just served it
 */
export const goesAtOnce = (last: ServerStatus, address: string, own: string) =>
  last === "ok" || (last === "unknown" && address === own);

/** which address to use, from the checks in order; `own` is the page's own address (used while none is right) */
export const choose = (
  checks: AddressCheck[],
  own: string,
  origin: string,
): Pick<ServerState, "address" | "status" | "elsewhere"> => {
  const first = checks.find((check) => check.state === "ok");
  if (first && new URL(first.address).origin === origin) return {address: first.address, status: "ok", elsewhere: null};
  if (first) return {address: own, status: "elsewhere", elsewhere: first.address};
  return {address: own, status: checks.some((c) => c.state === "other") ? "wrong" : "offline", elsewhere: null};
};

/** ngrok's free addresses, which show the warning page */
const NGROK_FREE = /\.ngrok-free\.(?:app|dev)$|\.ngrok\.(?:app|dev|io)$/i;
/** how long ngrok's own button keeps it */
const WARNING_SKIP_MS = 7 * 24 * 3600_000;

/**
 * the cookie that lets this host's requests past ngrok's warning page (what its "Visit Site" sets), null on an address
 * that is not ngrok's
 */
export const tunnelWarningCookie = (host: string, now: number): string | null =>
  NGROK_FREE.test(host.replace(/:\d+$/, ""))
    ? `abuse_interstitial=${host}; expires=${new Date(now + WARNING_SKIP_MS).toUTCString()}; path=/; SameSite=None; Secure`
    : null;

// ---------- this page ----------

/** past ngrok's warning page from now on, for 7 more days */
const skipTunnelWarning = () => {
  const cookie = tunnelWarningCookie(location.host, Date.now());
  if (cookie) document.cookie = cookie;
};

/** this app's name (appPlugin), "" without it (then nothing is checked) */
export const appName = (): string => import.meta.env?.APP_KIT_NAME ?? "";

/**
 * where this app keeps a thing on the device ("doc" → "my-app:doc"): under its name, so two checkouts of one app
 * served from one address by the launcher ("my-app", "my-app-dev") keep apart
 */
export const appKey = (key: string, fallback = "app") => `${appName() || fallback}:${key}`;

/** the page's own address: its origin and prefix ("https://x.dev/my-app/") */
export const ownAddress = () => new URL(import.meta.env?.BASE_URL ?? "/", location.href).href;

const storageKey = () => `app-kit:${appName() || "app"}:servers`;

/** the backups the user added, on this device */
export const readBackups = (): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey()) ?? "[]") as unknown;
    return Array.isArray(saved) ? saved.filter((a): a is string => typeof a === "string") : [];
  } catch {
    return [];
  }
};

/** the addresses tried, in order: the page's own, then the backups */
export const addresses = () => [...new Set([ownAddress(), ...readBackups()])];

let state: ServerState | null = null;
const current = (): ServerState =>
  (state ??= {address: ownAddress(), status: "unknown", elsewhere: null, checks: [], checkedAt: 0, away: false});
const listeners = new Set<() => void>();
const update = (next: Partial<ServerState>) => {
  state = {...current(), ...next};
  for (const listener of listeners) listener();
};

/** the backups, saved, and every address checked again */
export const setBackups = (list: string[]) => {
  const own = ownAddress();
  const clean = [
    ...new Set(list.map((a) => normalizeAddress(a, location.href)).filter((a): a is string => !!a && a !== own)),
  ];
  try {
    localStorage.setItem(storageKey(), JSON.stringify(clean));
  } catch {
    // no storage: they last until the page is closed
  }
  return checkServer({all: true});
};

const ask = async (address: string, app: string): Promise<AddressCheck> => {
  try {
    const sameOrigin = new URL(address).origin === location.origin;
    const response = await fetch(joinAddress(address, "/api/whoami"), {
      cache: "no-store",
      credentials: sameOrigin ? "same-origin" : "omit",
      signal: AbortSignal.timeout(WHOAMI_TIMEOUT_MS),
    });
    return readAnswer(address, app, response.ok ? await response.json() : null);
  } catch {
    return {address, state: "none", app: null};
  }
};

let checking: Promise<ServerState> | null = null;
/** the last check's outcome ("checking" is not one) */
let lastStatus: ServerStatus = "unknown";

/**
 * the addresses asked who answers there, in order up to the first that is this app (`all`: every one, for the
 * settings), and the one to use chosen; one check at a time
 */
export const checkServer = ({all = false} = {}): Promise<ServerState> => {
  const app = appName();
  if (!app) {
    update({status: "ok", checkedAt: Date.now()});
    return Promise.resolve(current());
  }
  checking ??= (async () => {
    skipTunnelWarning();
    update({status: "checking"});
    const list = addresses();
    const checks: AddressCheck[] = [];
    // in order, and no further than the first that answers as this app
    for (const address of list) {
      const check = await ask(address, app);
      checks.push(check);
      if (check.state === "ok" && !all) break;
    }
    const chosen = choose(checks, list[0], location.origin);
    lastStatus = chosen.status;
    update({...chosen, checks, checkedAt: Date.now(), away: chosen.status === "offline"});
    checking = null;
    return current();
  })();
  return checking;
};

/** the state once it is known and fresh (checked again when it is old, or the page was away since); now, beside the
 * check, where the call may go at once (`goesAtOnce`) */
export const serverReady = async (): Promise<ServerState> => {
  const now = current();
  if (now.status !== "checking" && now.checkedAt && Date.now() - now.checkedAt < FRESH_MS) return now;
  const check = checkServer();
  return goesAtOnce(lastStatus, current().address, ownAddress()) ? current() : check;
};

/** an error for a call that is not made: another app answers at this app's address */
export class WrongServerError extends Error {
  constructor(state: ServerState) {
    super(
      state.status === "elsewhere"
        ? `This app answers at ${state.elsewhere}, not here`
        : `Another app answers at ${state.address}`,
    );
    this.name = "WrongServerError";
  }
}

/** whether calls may go (all but another app answering) */
export const mayCall = (s: ServerState) => s.status !== "wrong" && s.status !== "elsewhere";

/** the address in use with the path ("/api/session" → "/my-app/api/session") */
export const apiUrl = (path: string) => joinAddress(current().address, path);

/** the address for a beacon (navigator.sendBeacon: no headers), naming this app in the query instead */
export const beaconUrl = (path: string) =>
  apiUrl(path) + (appName() ? `${path.includes("?") ? "&" : "?"}x-app=${encodeURIComponent(appName())}` : "");

/** the header that names this app in a call (a server that is another app refuses it) */
export const appHeaders = (): Record<string, string> => (appName() ? {"X-App": appName()} : {});

/** a call answered 421 (another app): checked again at once */
export const noteAnswer = (response: Response) => {
  if (response.status === 421) void checkServer();
};

let watching = false;
/** checks now, and again whenever the page comes back to the screen */
export const watchServer = () => {
  if (watching) return;
  watching = true;
  void checkServer();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") update({checkedAt: 0});
    else void checkServer();
  });
  // the computer away: asked again and again, so the page goes back to it as soon as it answers
  setInterval(() => {
    if (current().away && document.visibilityState === "visible") void checkServer();
  }, AWAY_MS);
  window.addEventListener("online", () => void checkServer());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** the server's state in a few words, for a status bar (null while all is well) */
export const serverNotice = (server: ServerState): string | null => {
  if (server.status === "wrong") return "Another app answers at this address";
  if (server.status === "elsewhere") return "This app is at another address";
  return null;
};

/** the state, for the settings and the status bar */
export const useServer = () => useSyncExternalStore(subscribe, current);

/** the state as it is now, outside React */
export const serverNow = current;

/** told whenever the state changes (outside React: the page going back to the computer once it answers) */
export const onServer = subscribe;
