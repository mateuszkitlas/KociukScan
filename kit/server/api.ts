// The app's small JSON API on this computer: routes in the Vite server (dev and `vite preview`), files in the app's
// `data/` (gitignored). No login here: the dev server answers localhost, and the tunnel sits behind Google sign-in
// (kit/server/tunnel.ts). An app's vite.config.ts:
//
//   import {apiPlugin, errorsRoute, versionRoute} from "./kit/server/api.ts";
//   const data = fileURLToPath(new URL("./data", import.meta.url));
//   plugins: [react(), apiPlugin("my-app", () => [
//     ...ownRoutes(data), errorsRoute(data), versionRoute(),
//   ])],
//   server: {watch: {ignored: ["**/.dev/**", "**/data/**"]}},
//
//   POST /api/errors    ← {errors: Report[]} (kit/client/errors.ts): appended to data/errors.jsonl ,
//                         kind "measure" to data/measures.jsonl; `errorLogOf` says which
//   GET  /api/version   → {version}: the code this server runs (its start and the checkout's commit); a page whose
//                         dev-server socket dropped reloads only when it changed (kit/client/devReload.ts)
//   GET  /api/disk      → how full the disk holding /home is (server/disk.ts), for every app's status bar
//   GET  /api/whoami    → {app, prefix}: which app answers here (kit/server/app.ts), open to any page (CORS), so a
//                         page can tell its own server from another app's before it uses an address
//                         (kit/client/server.ts); always there
//
// The app is served under its prefix (Vite's `base`, `appPlugin` in kit/server/app.ts): "/my-app/api/session"
// reaches the route for "/api/session" (and so does "/api/session" on the app's own port). A request that names
// another app (`X-App: my-app`, as kit/client/server.ts sends) is refused with 421 before any route sees it: a
// page left open while the launcher gave its address to another app does not write into that app.
import {execFileSync} from "node:child_process";
import {appendFileSync, existsSync, mkdirSync, renameSync, statSync} from "node:fs";
import type {IncomingMessage, ServerResponse} from "node:http";
import type {AddressInfo} from "node:net";
import {join} from "node:path";
import type {Connect, Plugin} from "vite";
import {automated, codeNotLoaded} from "../client/errors.ts";
import {appIdentity, type AppIdentity} from "./app.ts";
import {answer, printable, readJsonBody, send} from "./http.ts";
import {signedInEmail} from "./users.ts";
import {diskUsage} from "./disk.ts";

/** a route: answers the request and says so (true), or leaves it to the next (false) */
export type Route = (request: IncomingMessage, response: ServerResponse, url: URL) => Promise<boolean> | boolean;

/** the header a page names the app it means with (a beacon: the query's ?x-app=) */
export const APP_HEADER = "x-app";

/** the path without the app's prefix ("/my-app/api/x" → "/api/x"); others as they are */
export const withoutPrefix = (path: string, prefix: string) =>
  prefix !== "/" && path.startsWith(prefix) ? path.slice(prefix.length - 1) : path;

/** a request from this app's own page, or from no page (a script, a test): no Origin, or one whose host is the one asked */
export const sameOrigin = (request: IncomingMessage): boolean => {
  const origin = request.headers.origin;
  if (origin === undefined) return true;
  const asked = String(request.headers["x-forwarded-host"] ?? request.headers.host ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  try {
    return new URL(origin).host.toLowerCase() === asked;
  } catch {
    // "null": a sandboxed frame, a file
    return false;
  }
};

/**
 * the routes as one handler for /api/… (under the app's prefix or not): the first that answers; none: 404; one that
 * throws: 400 with its message. GET /api/whoami is answered here; a request for another app (X-App) gets 421
 */
export const apiHandler = (routes: Route[], identity?: AppIdentity): Connect.NextHandleFunction => {
  const prefix = identity?.prefix ?? "/";
  const handle = async (request: IncomingMessage, response: ServerResponse, url: URL) => {
    // an answer is what its type says: never guessed from its bytes to be a page or a script (every app is on one origin)
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (url.pathname === "/api/whoami") {
      response.setHeader("Access-Control-Allow-Origin", "*");
      return void send(response, 200, {app: identity?.name ?? null, prefix});
    }
    // a write from another site's page (a form, or a fetch that asks nothing first: the browser lets it go) refused —
    // the browser says where the page was (Origin); it must be where this was asked (the launcher's x-forwarded-host)
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method ?? "GET") && !sameOrigin(request)) {
      return void send(response, 403, {error: "not from this app's page"});
    }
    // the header, or for a beacon (which sends no headers) ?x-app=
    const header = request.headers[APP_HEADER];
    const meant = typeof header === "string" ? header : url.searchParams.get(APP_HEADER);
    if (identity && meant && meant !== identity.name) {
      return void send(response, 421, {error: `this is ${identity.name}, not ${meant}`, app: identity.name});
    }
    for (const route of routes) if (await route(request, response, url)) return;
    // every app's status bar shows it (ui/StatusBar.tsx), so every app's server answers it
    if (url.pathname === "/api/disk" && request.method === "GET") return void send(response, 200, await diskUsage());
    send(response, 404, {error: "no such API"});
  };
  return (request, response, next) => {
    const path = withoutPrefix(request.url ?? "/", prefix);
    if (!path.startsWith("/api/")) return next();
    const url = new URL(path, "http://localhost");
    handle(request, response, url).catch((error: Error) => {
      if (!response.headersSent) send(response, 400, {error: error.message});
      else response.end();
    });
  };
};

/** a server's own address once it listens, with the app's prefix ("http://localhost:3417/my-app/"), else null */
const ownAddress =
  (server: {address: () => string | AddressInfo | null} | null, prefix: string) => (): string | null => {
    const address = server?.address();
    return address && typeof address === "object" ? `http://localhost:${address.port}${prefix}` : null;
  };

/**
 * the routes in Vite's dev and preview servers, under the app's prefix (`identity`: default from its package.json,
 * kit/server/app.ts); `routes` is called once for each server (each keeps its own state), with the server's own
 * address and prefix (`origin()`: "http://localhost:3417/my-app/", null until it listens), for a route that has the
 * server call itself
 */
export const apiPlugin = (
  name: string,
  routes: (origin: () => string | null) => Route[],
  identity: AppIdentity = appIdentity(),
): Plugin => ({
  name,
  configureServer(server) {
    server.middlewares.use(apiHandler(routes(ownAddress(server.httpServer, identity.prefix)), identity));
  },
  configurePreviewServer(server) {
    server.middlewares.use(apiHandler(routes(ownAddress(server.httpServer, identity.prefix)), identity));
  },
});

/** appends lines to a log in `dir`, moved aside (`<name>.1.jsonl`, the one before dropped) past `max` bytes; true when
 * it was */
const appendLog = (dir: string, name: string, max: number, lines: unknown[]) => {
  mkdirSync(dir, {recursive: true});
  const file = join(dir, `${name}.jsonl`);
  const moved = existsSync(file) && statSync(file).size > max;
  if (moved) renameSync(file, join(dir, `${name}.1.jsonl`));
  appendFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
  return moved;
};

// ---------- errors ----------

/** the error log is moved aside when it grows past this */
const ERRORS_MAX = 5 * 1024 * 1024;
/** at most this many errors in one report, and this many characters in one field */
const ERRORS_PER_POST = 50;
const FIELD_MAX = 8000;
const ERRORS_LIMIT = 1024 * 1024;

/** an error as kept: only text fields, each cut short */
const cleanError = (value: unknown, userAgent: string): Record<string, unknown> | null => {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (typeof input.message !== "string") return null;
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, FIELD_MAX) : undefined);
  return {
    at: new Date().toISOString(),
    time: text(input.time),
    kind: text(input.kind),
    message: text(input.message),
    stack: text(input.stack),
    source: text(input.source),
    url: text(input.url),
    ua: text(input.ua) ?? userAgent.slice(0, 400),
    count: typeof input.count === "number" ? input.count : undefined,
    context: input.context && typeof input.context === "object" ? input.context : undefined,
  };
};

/** a dev server just started: the pages reloaded by its restart ask for its code before it serves it */
const STARTING_MS = 60_000;

/**
 * which log a report goes to: "errors", "measures" (kind "measure": how something fared, not a failure), or null for
 * noise — a browser driven by a program, or the app's code not loaded by the early catcher in index.html in the
 * first minute of this server (`sinceStart` ms), while the dev server restarted
 */
export const errorLogOf = (entry: Record<string, unknown>, sinceStart: number): "errors" | "measures" | null => {
  if (automated(String(entry.ua ?? ""))) return null;
  if (entry.kind === "measure") return "measures";
  if (entry.kind === "early-load" && sinceStart < STARTING_MS && codeNotLoaded(String(entry.message))) return null;
  return "errors";
};

/** POST /api/errors: the app's errors on any device, into `dir`/errors.jsonl, and a line in the server's output */
export const errorsRoute = (dir: string): Route => {
  const started = Date.now();
  return async (request, response, url) => {
    if (url.pathname !== "/api/errors") return false;
    if (request.method !== "POST") return answer(response, 405, {error: "POST"});
    const input = (await readJsonBody(request, ERRORS_LIMIT)) as {errors?: unknown[]};
    const userAgent = String(request.headers["user-agent"] ?? "");
    // who it was, when signed in through the tunnel (server/users.ts)
    const user = signedInEmail(request);
    const errors = (Array.isArray(input.errors) ? input.errors : [])
      .slice(0, ERRORS_PER_POST)
      .map((e) => cleanError(e, userAgent))
      .filter((e): e is Record<string, unknown> => e !== null)
      .map((e) => (user ? {...e, user} : e));
    if (!errors.length) return answer(response, 400, {error: "no errors in it"});
    const logs = {errors: [] as unknown[], measures: [] as unknown[]};
    for (const e of errors) {
      const log = errorLogOf(e, Date.now() - started);
      if (log) logs[log].push(e);
    }
    for (const [name, lines] of Object.entries(logs)) if (lines.length) appendLog(dir, name, ERRORS_MAX, lines);
    // a page's text, never the terminal's escape sequences (the dev server's output: a terminal, the launcher's log)
    for (const e of logs.errors as Record<string, unknown>[])
      console.warn(printable(`[app error] ${String(e.kind)}: ${String(e.message).split("\n")[0]}`));
    return answer(response, 204);
  };
};

// ---------- the code's version ----------

/** the commit the checkout in `dir` is at */
const commitOf = (dir: string) => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: dir,
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
};

/** GET /api/version: when this server started (a restart may run other code: the config, the routes) and the
 * commit of the checkout in `dir` (default: the current folder). The launcher may say when (APP_KIT_BOOT): an app it
 * woke from sleep runs the same code as before it slept, and its open pages stay as they are */
export const versionRoute = (dir = process.cwd()): Route => {
  const boot = process.env.APP_KIT_BOOT || Date.now().toString(36);
  return (request, response, url) =>
    url.pathname === "/api/version" && answer(response, 200, {version: `${boot}-${commitOf(dir)}`});
};
