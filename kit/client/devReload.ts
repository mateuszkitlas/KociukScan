// The dev server's socket (Vite's, for updates of the code) drops whenever a phone keeps the page in the background:
// the tunnel closes it. Vite then reloads the whole page as soon as the server answers again — a white screen and
// everything drawn again, though nothing changed. Here a page that lost the socket stays, and reloads only when the
// code on the server is not what it loaded (another commit, or the server started again: /api/version), checked
// when it comes back to the screen and every 20 s while it is shown. While the page is held (`holdPage`: a recording
// going on, which a reload would end) it does not reload: once let go it does, if new code waited; and the browser
// asks before the page is left (Vite's own reload of a changed file too). A soft hold (`holdPage({soft: true})`:
// something playing) only keeps new code from reloading the page meanwhile: nothing is asked before
// leaving, and once let go the new code waits for the page's next return to the screen (not a reload at the pause). A page built by the launcher (what the
// tunnel gives) has no socket: when it comes back to the screen (not more than once a minute)
// and every 10 minutes while it is shown, it asks for its own page again and reloads when that is a build of another
// commit — only once the launcher has built it (until then the page there is the dev server's, which a reload would
// load module by module), as above.
import {apiUrl, appHeaders, ownAddress} from "./server.ts";

/** what holds the page now (each a token of its own); those of them that ask before the page is left */
const holds = new Set<symbol>();
const asks = new Set<symbol>();
/** new code came while the page was held: looked at again once it is let go */
let waited = false;
let checkAgain: (() => void) | null = null;
const asking = (event: BeforeUnloadEvent) => event.preventDefault();

/**
 * the page kept while something goes on that a reload or leaving would lose (a recording): no reload for new code
 * until let go, and the browser asks before the page is left; gives what lets it go
 */
export const holdPage = ({soft = false}: {soft?: boolean} = {}) => {
  const token = Symbol("hold");
  holds.add(token);
  if (!soft) {
    asks.add(token);
    if (asks.size === 1) window.addEventListener("beforeunload", asking);
  }
  return () => {
    if (asks.delete(token) && !asks.size) window.removeEventListener("beforeunload", asking);
    if (!holds.delete(token) || holds.size) return;
    // a soft hold let go: the new code at the page's next return (`waited` stays, the next look reloads)
    if (waited && !soft) {
      waited = false;
      checkAgain?.();
    }
  };
};

/** whether something holds the page now (`holdPage`): a reload would lose it */
export const isHeld = () => holds.size > 0;

const versionNow = async (): Promise<string | null> => {
  try {
    const response = await fetch(apiUrl("/api/version"), {cache: "no-store", headers: appHeaders()});
    return response.ok ? ((await response.json()) as {version: string}).version : null;
  } catch {
    return null;
  }
};

/** the commit a built page says it is of (kit/server/app.ts), or null: not a build */
const commitOf = (html: string) => /<meta name="app-kit-commit" content="([0-9a-f]{40})"/.exec(html)?.[1] ?? null;

/** the commit of the build the page's address gives now, or null (the dev server's page, or no answer); asked with the
 * copy the browser keeps, so an unchanged page is a 304 through the tunnel, not the page again */
const servedBuild = async (): Promise<string | null> => {
  try {
    const response = await fetch(ownAddress(), {cache: "no-cache", headers: {Accept: "text/html"}});
    return response.ok ? commitOf(await response.text()) : null;
  } catch {
    return null;
  }
};

/** whether this page is a build of an older commit than its address gives now, so its code's files may be gone; if so
 * it reloads to the new build, as `watchBuilt` would (unless held) */
export const outdated = async (): Promise<boolean> => {
  const built = document.querySelector<HTMLMetaElement>('meta[name="app-kit-commit"]')?.content;
  if (!built) return false;
  const commit = await servedBuild();
  if (!commit || commit === built) return false;
  checkAgain?.();
  return true;
};

/** a built page (no dev server's socket): reloaded when its address gives a build of another commit */
const watchBuilt = (built: string) => {
  let askedAt = 0;
  let checking = false;
  const check = async (now = false) => {
    if (checking || document.visibilityState !== "visible" || (!now && Date.now() - askedAt < 60_000)) return;
    checking = true;
    askedAt = Date.now();
    const commit = await servedBuild();
    checking = false;
    if (!commit || commit === built) return;
    if (holds.size) waited = true;
    else location.reload();
  };
  checkAgain = () => void check(true);
  document.addEventListener("visibilitychange", () => void check());
  window.addEventListener("focus", () => void check());
  setInterval(() => void check(true), 600_000);
};

export const installDevReload = () => {
  const hot = import.meta.hot;
  if (!hot) {
    // the commit a build of the launcher's is of (kit/server/app.ts)
    const built = document.querySelector<HTMLMetaElement>('meta[name="app-kit-commit"]')?.content;
    if (built && /^[0-9a-f]{40}$/.test(built)) watchBuilt(built);
    return;
  }
  let loaded: string | null = null;
  void versionNow().then((v) => (loaded = v));
  let lost = false;
  let checking = false;

  const check = async () => {
    if (!lost || checking || document.visibilityState !== "visible") return;
    checking = true;
    const now = await versionNow();
    checking = false;
    if (now === null) return;
    if (loaded === null) loaded = now;
    else if (now !== loaded) {
      if (holds.size) waited = true;
      else location.reload();
    }
  };
  checkAgain = () => void check();

  // Vite waits for its listeners before it polls the server and reloads: this one never lets it go on
  hot.on("vite:ws:disconnect", () => {
    lost = true;
    void check();
    return new Promise<void>(() => {});
  });
  document.addEventListener("visibilitychange", () => void check());
  window.addEventListener("focus", () => void check());
  setInterval(() => void check(), 20_000);
};
