// How the launcher starts the app: `node kit/scripts/dev.mjs --port N` runs its Vite server on that port (none given:
// the first free one in 3000–4000), its `{port, pid}` in .dev/lock while it runs, Vite's own lock bypassed. Other
// options go on to Vite. One per checkout: a second says where the first runs.
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";
import {PORTS, allowedPort, devServer, freePort, removeLock, writeLock} from "./dev-server.mjs";
import {bypassLock} from "./vite-lock.mjs";

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const running = devServer();
if (running) fail(`This checkout's dev server runs already: ${running.url} (pid ${running.pid})`);

const args = process.argv.slice(2);
const options = [];
let wanted = process.env.PORT ? Number(process.env.PORT) : undefined;
for (let i = 0; i < args.length; i++) {
  if (/^\d+$/.test(args[i])) wanted = Number(args[i]);
  else if (args[i] === "-p" || args[i] === "--port") wanted = Number(args[++i]);
  else if (args[i].startsWith("--port=")) wanted = Number(args[i].slice("--port=".length));
  else options.push(args[i]);
}
if (wanted !== undefined && !allowedPort(wanted)) fail(`The port must be in ${PORTS.first}–${PORTS.last}`);
const port = wanted ?? (await freePort());

// found from the current folder, the app's. vite's package.json does not export its bin, so it is found next to it
const vite = dirname(createRequire(join(process.cwd(), "package.json")).resolve("vite/package.json"));
// Vite's own lock is bypassed: .dev/lock is this checkout's, and a stray Vite started by hand (`pnpm dev`) would keep
// the launcher's server down
const command = [join(vite, "bin", "vite.js"), "--port", String(port), "--strictPort", ...bypassLock(vite), ...options];
// Node's compile cache (Vite turns it on) only for the launcher's own servers, which start from the same folder each time
const env = process.env.APP_KIT_DEV === "0" ? process.env : {...process.env, NODE_DISABLE_COMPILE_CACHE: "1"};
const server = spawn(process.execPath, command, {stdio: "inherit", env});
writeLock(port, process.pid);
// passed on (the server stops once, however many it gets: Ctrl+C reaches it from the terminal too)
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => {
  removeLock();
  process.exit(code ?? 1);
});
