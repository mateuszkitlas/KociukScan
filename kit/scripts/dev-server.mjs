// The dev server the launcher starts (kit/scripts/dev.mjs): one per checkout, on a port in 3000–4000. While it runs, its
// `{port, pid}` is in the checkout's .dev/lock, where the launcher finds it. Paths are from the current folder, the app's.
import {mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {join} from "node:path";

export const PORTS = {first: 3000, last: 4000};

/** where a dev server says it runs */
const LOCK = join(".dev", "lock");

/** whether a dev server may use `port` */
export const allowedPort = (port) => Number.isInteger(port) && port >= PORTS.first && port <= PORTS.last;

/** this checkout's running dev server, `{port, url, pid}`, or null */
export const devServer = () => {
  try {
    const {port, pid} = JSON.parse(readFileSync(LOCK, "utf8"));
    process.kill(pid, 0); // throws once that process is gone: a killed server leaves its lock behind
    return {port, url: `http://localhost:${port}`, pid};
  } catch {
    return null; // no lock there, or a stale one
  }
};

/** records this checkout's dev server (kit/scripts/dev.mjs, while it runs) */
export const writeLock = (port, pid) => {
  mkdirSync(".dev", {recursive: true});
  writeFileSync(LOCK, JSON.stringify({port, pid}));
};

export const removeLock = () => rmSync(LOCK, {force: true});

/** touched by an app's dev server while it is asked (server/app.ts, at most every SEEN_EVERY ms): the launcher stops
 * a server that nothing has asked for a while */
export const SEEN = join(".dev", "seen");
export const SEEN_EVERY = 60_000;

export const markSeen = () => {
  mkdirSync(".dev", {recursive: true});
  writeFileSync(SEEN, "");
};

/** whether nothing listens on `port`, tried on every address (as Vite listens) */
const free = (port) =>
  new Promise((done) => {
    const server = createServer();
    server.once("error", () => done(false));
    server.once("listening", () => server.close(() => done(true)));
    server.listen(port);
  });

/** the first port in the range that nothing listens on */
export const freePort = async () => {
  for (let port = PORTS.first; port <= PORTS.last; port++) if (await free(port)) return port;
  throw new Error(`No free port in ${PORTS.first}–${PORTS.last}`);
};
