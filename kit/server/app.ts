// Who an app is and where it is served: every app answers under a path of its own (its prefix, "/my-app/"), so that
// the launcher can serve them all on one port, behind the one tunnel. The app's package.json says it:
//
//   "appKit": {"name": "my-app", "prefix": "/my-app/"}     (name: default the package's name; prefix: the name's slug)
//
// An app whose prefix changed lists its old ones, `"formerPrefixes": ["/old-name/"]`: the launcher sends an address
// under one on to the same path under the prefix (301), so bookmarks and an installed page keep working.
//
// and the launcher may give it another prefix and name (its registry, ~/.config/app-kit/launcher.json), passed to the
// dev server as APP_KIT_PREFIX and APP_KIT_NAME (a second checkout of an app listed there, "my-app-2" at
// "/my-app-2/"). An app's vite.config.ts takes it with `appPlugin()`: Vite's `base` is the prefix (the page, its modules and the update socket are all under it) and the page knows the app's name
// (`import.meta.env.APP_KIT_NAME`), which it checks at the address it talks to (kit/client/server.ts; the server
// answers GET <prefix>api/whoami, kit/server/api.ts).
//
// The app in use runs from its checkout on main (the launcher's); the work is done in
// worktrees of it, each with a dev server of its own (`pnpm dev`). A development one is told apart on the page: DEV in
// its title, on its icons and in its manifest (kit/server/devMark.ts). Which one this is: APP_KIT_DEV ("1", "0"; the
// launcher's are "0"); without it a checkout not on main is a development one.
import {execFileSync} from "node:child_process";
import {existsSync, readFileSync, readdirSync, realpathSync, writeFileSync} from "node:fs";
import {join, posix, resolve, sep} from "node:path";
import type {Plugin} from "vite";
import {SEEN_EVERY, markSeen} from "../scripts/dev-server.mjs";
import {toSlug} from "./slug.ts";
import {markHtml, markManifest, markPng, markSvg} from "./devMark.ts";
import {tunnelHosts} from "./tunnel.ts";

export type AppIdentity = {
  /** the app's name, which its server says (GET api/whoami) and its pages check */
  name: string;
  /** the path it is served under: "/my-app/" */
  prefix: string;
  /** a development checkout: DEV on its page (absent: the one in use) */
  dev?: boolean;
  /** the prefixes it had before ("/old-name/"): sent on to its prefix by the launcher */
  formerPrefixes?: string[];
};

/** the launcher's own prefix: no app may take it */
export const LAUNCHER_PREFIX = "/launcher/";
/** the launcher's port when its registry names none */
export const LAUNCHER_PORT = 4000;

/**
 * where a page opened at an app's own port finds the launcher: its port (APP_KIT_LAUNCHER_PORT, which the launcher
 * gives the dev servers it starts; else its default) on the host the page used. A page that came through the
 * launcher (its port, the tunnel) has it at LAUNCHER_PREFIX on its own origin and never asks here
 */
export const launcherAddress = (host: string | undefined, env: Record<string, string | undefined> = process.env) => {
  const port = Number(env.APP_KIT_LAUNCHER_PORT) || LAUNCHER_PORT;
  let hostname = "localhost";
  try {
    if (host) hostname = new URL(`http://${host}`).hostname;
  } catch {
    // not a host: the default
  }
  return `http://${hostname}:${port}${LAUNCHER_PREFIX}`;
};

/** an app's name: lowercase letters, digits and -, starting with a letter */
export const isAppName = (name: unknown): name is string =>
  typeof name === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(name);

/** a prefix: one path segment between slashes ("/my-app/"), not the launcher's */
export const isPrefix = (prefix: unknown): prefix is string =>
  typeof prefix === "string" && /^\/[a-z0-9][a-z0-9._-]{0,39}\/$/.test(prefix) && prefix !== LAUNCHER_PREFIX;

/** what is typed for a prefix ("my-app", "/my-app", "my-app/") as one, or null when it cannot be one */
export const toPrefix = (text: string): string | null => {
  const prefix = `/${text.trim().replace(/^\/+|\/+$/g, "")}/`;
  return isPrefix(prefix) ? prefix : null;
};

/** an app's identity from its package.json (as parsed) and the environment's APP_KIT_NAME and APP_KIT_PREFIX; throws
 * when wrong */
export const identityOf = (pkg: Record<string, unknown>, env: Record<string, string | undefined> = {}): AppIdentity => {
  const own = (pkg.appKit ?? {}) as {name?: unknown; prefix?: unknown; formerPrefixes?: unknown};
  const name = env.APP_KIT_NAME || own.name || pkg.name;
  if (!isAppName(name)) throw new Error(`Not an app name: ${JSON.stringify(name)} (package.json "appKit.name")`);
  const prefix = env.APP_KIT_PREFIX || own.prefix || `/${toSlug(name)}/`;
  if (!isPrefix(prefix)) throw new Error(`Not a prefix: ${JSON.stringify(prefix)} (like "/${name}/")`);
  const former = Array.isArray(own.formerPrefixes) ? own.formerPrefixes : [];
  const formerPrefixes = former.filter((old): old is string => isPrefix(old) && old !== prefix);
  return {name, prefix, dev: env.APP_KIT_DEV === "1", ...(formerPrefixes.length > 0 && {formerPrefixes})};
};

/** whether the checkout in `dir` is on main (not a git checkout, or git missing: taken as on main) */
const onMain = (dir: string) => {
  try {
    const branch = execFileSync("git", ["branch", "--show-current"], {cwd: dir, encoding: "utf8", stdio: "pipe"});
    return branch.trim() === "main";
  } catch {
    return true;
  }
};

/** the identity of the app in `dir` (default: the current folder, the app's) */
export const appIdentity = (dir = process.cwd(), env: Record<string, string | undefined> = process.env) =>
  identityOf(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Record<string, unknown>, {
    ...env,
    APP_KIT_DEV: env.APP_KIT_DEV || (onMain(dir) ? "0" : "1"),
  });

/** a file of the public folder shown marked DEV: the icons (by their names) and the web manifest */
const marked: [RegExp, string, (file: Buffer) => Buffer | string][] = [
  [/(^|\/)[^/]*(icon|favicon)[^/]*\.svg$/i, "image/svg+xml", (file) => markSvg(file.toString("utf8"))],
  [/(^|\/)[^/]*(icon|favicon)[^/]*\.png$/i, "image/png", markPng],
  [
    /(\.webmanifest|(^|\/)manifest\.json)$/i,
    "application/manifest+json",
    (file) => markManifest(file.toString("utf8")),
  ],
];

/** a path as a glob matches it literally (its * ? [ ] { } ( ) ! escaped) */
export const globEscaped = (path: string) => path.replace(/[*?[\]{}()!]/g, "\\$&");

/** a build made by the launcher (APP_KIT_COMMIT: the commit it is of) is marked so */
const BUILD_MARK = "app-kit-build.json";

/**
 * a phone's keyboard makes the page smaller (as a smaller screen would), instead of lying over what is at the bottom:
 * the viewport's interactive-widget, put into index.html where it has none (client/layout.ts does the same where a
 * browser does not take it)
 */
export const keyboardResizes = (html: string) =>
  html.replace(/(<meta\s+name="viewport"\s+content=")([^"]*)"/, (whole, start: string, content: string) =>
    content.includes("interactive-widget") ? whole : `${start}${content}, interactive-widget=resizes-content"`,
  );

/**
 * the page's own module not loaded (its server restarting: the launcher, a merge's restart; a build replaced): the page
 * asked for again in 3 s, at most 20 times in a row, and not reported as an error (it runs before the app's own early
 * catcher in index.html and keeps it from seeing that one). A tab left open across a restart comes back by itself
 * instead of staying blank ("a script did not load: …/src/main.tsx")
 */
export const ENTRY_RETRY = `(function () {
  var KEY = "app-kit:entry-retries";
  var failed = false;
  var count = function () { try { return Number(sessionStorage.getItem(KEY) || 0); } catch (e) { return 99; } };
  addEventListener("error", function (e) {
    var t = e.target;
    if (!t || t.tagName !== "SCRIPT" || t.type !== "module" || !t.src) return;
    failed = true;
    if (new URL(t.src, location.href).origin !== location.origin || count() >= 20) return;
    e.stopImmediatePropagation();
    try { sessionStorage.setItem(KEY, String(count() + 1)); } catch (x) {}
    setTimeout(function () { location.reload(); }, 3000);
  }, true);
  addEventListener("load", function () { if (failed) return; try { sessionStorage.removeItem(KEY); } catch (x) {} });
})();`;

/**
 * the page blank (nothing in #root, 8 s of it while shown: its modules hang, or what was drawn is gone after an error):
 * a ↻ in its middle that loads the page again, taken away once something is drawn. Drawn here, without the app's
 * styles, icons or translations: none of them may have come
 */
export const BLANK_RELOAD = `(function () {
  var button = null;
  var blank = 0;
  setInterval(function () {
    var root = document.getElementById("root");
    if (!root || document.visibilityState !== "visible") return;
    if (root.childElementCount) {
      blank = 0;
      if (button) button.remove();
      button = null;
      return;
    }
    blank += 1;
    if (blank < 4 || button) return;
    button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Reload");
    button.textContent = "\\u21bb";
    button.style.cssText = "position:fixed;inset:0;margin:auto;width:72px;height:72px;padding:0;border:0;" +
      "background:#1c1813;color:#ede6d8;font:40px/72px sans-serif";
    button.onclick = function () { location.reload(); };
    document.body.appendChild(button);
  }, 2000);
})();`;

/** an app's own folders that are never pages nor what they load: its data (credentials, people's names, the tags), the
 * dev server's logs, Claude Code's worktrees, its server tools, its Python */
const PRIVATE_FOLDERS = ["data", ".dev", ".claude", "tools", "analysis"];
/** Vite's own deny list (a list given replaces it) */
const VITE_DENY = [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**"];

/**
 * what git ignores at the top of the app's folder (`root`), its packages (node_modules) but: never committed, so none
 * of the app's own code — a build (dist/), an export (Book.pdf), an old page kept beside it, a token — and never
 * given. Folders end in "/"; none when it is not a git checkout
 */
export const ignoredAtRoot = (root: string): string[] => {
  try {
    const listed = execFileSync(
      "git",
      ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"],
      {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 10_000,
      },
    );
    return listed.split("\0").filter((path) => /^[^/]+\/?$/.test(path) && path !== "node_modules/");
  } catch {
    return [];
  }
};

/**
 * what the dev server never gives of the app's folder `root`, by any path (Vite's fs.deny: its static files, /@fs/…,
 * ?raw, and the page a path without ".html" falls back to): its private folders, the pages beside index.html
 * (`isPrivatePath` says the same of their own addresses), what git ignores there (`ignored`: ignoredAtRoot's)
 */
export const privateGlobs = (root: string, ignored: string[] = ignoredAtRoot(root)): string[] => {
  const at = globEscaped(resolve(root));
  return [
    ...PRIVATE_FOLDERS.map((folder) => `${at}/${folder}/**`),
    `${at}/!(index).html`,
    `${at}/*.htm`,
    ...ignored.map((path) => (path.endsWith("/") ? `${at}/${globEscaped(path)}**` : `${at}/${globEscaped(path)}`)),
  ];
};

/** a path the dev server must not give (under the app's prefix or not): one of its private folders, or a page in its
 * root other than index.html (an old file kept beside it) */
export const isPrivatePath = (url: string, prefix: string): boolean => {
  let path = url.split(/[?#]/)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    return true;
  }
  // as the file server will take it: \\ a /, . and .. walked
  path = posix.normalize(path.replace(/\\/g, "/"));
  if (path.startsWith(prefix)) path = posix.normalize("/" + path.slice(prefix.length));
  const first = path.split("/")[1] ?? "";
  if (PRIVATE_FOLDERS.includes(first)) return true;
  return /^\/[^/]+\.html?$/i.test(path) && path.toLowerCase() !== "/index.html";
};

/** React's own modules in node_modules (pnpm's too) */
export const REACT = /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/;

/** what changes only with the kit: its own modules (under the app's kit/, where it really is, a link followed), and the
 * styles (the app's too: one style sheet, its rules in the order they come in, as the dev server gives them) */
export const kitPart = (root: string): ((id: string) => boolean) => {
  const kit = join(resolve(root), "kit");
  const at = existsSync(kit) ? realpathSync(kit) + sep : null;
  return (id) => (at !== null && id.startsWith(at)) || /\.css(?:$|\?)/.test(id);
};

/**
 * the app's place in Vite: `base` is its prefix, the page gets its name (`import.meta.env.APP_KIT_NAME`) and whether
 * it is the development one (`import.meta.env.APP_KIT_DEV`), the bare address of its own port ("/") goes to the
 * prefix and its /launcher/ to the launcher's port; the tunnel's host is let in (`tunnelHosts`). The development one: DEV in index.html's title, on the public
 * folder's icons and in its manifest. Its .claude/ (worktrees) is not watched; its packages are found from its
 * index.html (`optimizeDeps.entries`, unless it says). Built by the launcher for the tunnel (APP_KIT_COMMIT given),
 * the page says the commit it is of (<meta name="app-kit-commit">, in index.html only, so a commit that changes no
 * code changes no script's name; client/devReload.ts asks for new code by it) and the build is marked as one of this
 * kit's (app-kit-build.json)
 */
export const appPlugin = (identity: AppIdentity = appIdentity()): Plugin => ({
  name: "app-kit",
  config: (config) => ({
    base: identity.prefix,
    // the worktrees in this checkout (Claude Code's, .claude/worktrees/: whole checkouts, their node_modules too) are
    // not this server's code: not watched (a worktree made or taken away reloaded every page of the checkout in use).
    // Its own .claude only: Vite matches the patterns against whole paths, and a worktree's server is itself under one
    server: {
      // Vite answers only hosts it knows: the tunnel's, for when it goes to this server itself (through the launcher
      // the host is the launcher's own)
      allowedHosts: tunnelHosts(),
      watch: {ignored: [`${globEscaped(resolve(config.root ?? process.cwd()))}/.claude/**`]},
      // its private folders, other pages and what git ignores never given, by any path (/@fs/… too); Vite's own list
      // kept
      fs: {deny: [...VITE_DENY, ...privateGlobs(config.root ?? process.cwd())]},
    },
    // the packages it uses found from its own page (unless the app says where to look): Vite looks in every HTML file
    // under the root by default, so in pages that are not the app's too, fails and pre-bundles nothing — every package then found as a page loads, and the page reloaded
    ...(config.optimizeDeps?.entries === undefined && {optimizeDeps: {entries: ["index.html"]}}),
    // the start in a few files, not one per module (each a round trip through the tunnel), cut by how often each
    // changes, as a browser keeps a file till its name changes: React's, the kit's with every start style, the app's
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {name: "react", test: REACT, priority: 3},
              {name: "kit", test: kitPart(config.root ?? process.cwd()), tags: ["$initial"], priority: 2},
              {name: "index", tags: ["$initial"], priority: 1},
            ],
          },
        },
      },
    },
    define: {
      "import.meta.env.APP_KIT_NAME": JSON.stringify(identity.name),
      "import.meta.env.APP_KIT_DEV": JSON.stringify(identity.dev === true),
    },
  }),
  transformIndexHtml: (html, context) => {
    const page = identity.dev ? markHtml(keyboardResizes(html)) : keyboardResizes(html);
    const commit = !context.server && process.env.APP_KIT_COMMIT;
    const retry = {tag: "script", children: ENTRY_RETRY + BLANK_RELOAD, injectTo: "head-prepend" as const};
    return {
      html: page,
      tags: commit
        ? [retry, {tag: "meta", attrs: {name: "app-kit-commit", content: commit}, injectTo: "head" as const}]
        : [retry],
    };
  },
  generateBundle() {
    const commit = process.env.APP_KIT_COMMIT;
    if (commit) this.emitFile({type: "asset", fileName: BUILD_MARK, source: JSON.stringify({commit}) + "\n"});
  },
  // a development checkout's build (the launcher's, for the tunnel) shows its icons and manifest marked DEV, as its dev server
  writeBundle(options) {
    const publicDir = this.environment.config.publicDir;
    if (!identity.dev || !options.dir || !publicDir || !existsSync(publicDir)) return;
    for (const name of readdirSync(publicDir, {recursive: true, encoding: "utf8"})) {
      const how = marked.find(([pattern]) => pattern.test(name.split(sep).join("/")));
      const file = join(options.dir, name);
      if (!how || !existsSync(file)) continue;
      try {
        writeFileSync(file, how[2](readFileSync(file)));
      } catch {
        // not one that can be read here: as it is
      }
    }
  },
  configureServer(server) {
    let seenAt = 0;
    server.middlewares.use((_request, _response, next) => {
      // when it was last asked: a server a finished session left in its worktree is stopped once unused
      if (Date.now() - seenAt >= SEEN_EVERY) {
        seenAt = Date.now();
        try {
          markSeen();
        } catch {
          // a read-only checkout: it is only never stopped as unused
        }
      }
      next();
    });
    server.middlewares.use((request, response, next) => {
      // before all else: the app's private folders and stray pages, never (through the launcher, the tunnel too)
      if (!isPrivatePath(request.url ?? "/", identity.prefix)) return next();
      response.statusCode = 404;
      response.end();
    });
    server.middlewares.use((request, response, next) => {
      // the main menu's Launcher (kit/ui/MainMenu.tsx) at a page opened at this port: on to the launcher's
      const launcher = request.url?.startsWith(LAUNCHER_PREFIX);
      if (request.url !== "/" && !launcher) return next();
      response.statusCode = 302;
      response.setHeader("Location", launcher ? launcherAddress(request.headers.host) : identity.prefix);
      response.end();
    });
    if (!identity.dev) return;
    server.middlewares.use((request, response, next) => {
      const path = (request.url ?? "").split("?")[0];
      const publicDir = server.config.publicDir;
      if (request.method !== "GET" || !publicDir || !path.startsWith(identity.prefix)) return next();
      const name = decodeURIComponent(path.slice(identity.prefix.length));
      const how = marked.find(([pattern]) => pattern.test(name));
      const file = resolve(publicDir, name);
      if (!how || !file.startsWith(publicDir + sep) || !existsSync(file)) return next();
      try {
        const body = how[2](readFileSync(file));
        response.setHeader("Content-Type", how[1]);
        response.setHeader("Cache-Control", "no-cache");
        response.end(body);
      } catch {
        next(); // not one that can be read here: as it is
      }
    });
  },
});
