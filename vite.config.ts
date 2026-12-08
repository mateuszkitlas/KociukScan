// kociukscan runs two ways, from the same page (src/frontend) and the same service (src/backend/service.ts):
//
// - The Electron app: three builds, one per mode, all into dist/ (whose tmp/ holds its book: never emptied):
//     vite build                 the window's page, into dist/renderer
//     vite build --mode main     the main process (src/backend/index.ts), dist/main.js, with static/ beside it
//     vite build --mode preload  what the page may ask of the main process (src/backend/preload.ts), dist/preload.cjs
// - In the launcher (kit/launcher/: `node kit/scripts/dev.mjs`, the Vite server): the page under the app's prefix
//   (appPlugin), and the service as the server's API (src/server/routes.ts), its book in data/book; from the
//   computer's browser, and from a phone (the tunnel), whose camera is its scanner. Through the tunnel the launcher
//   serves the page as built (kit/launcher/built.ts: this app's `vite build` with APP_KIT_COMMIT given and an
//   --outDir of its own, used once appPlugin has marked it, app-kit-build.json): with APP_KIT_COMMIT, `vite build`
//   builds that page, as the server gives it (by default into dist/web, never over the Electron app's dist/).
import {isAbsolute, join} from "node:path";
import {defineConfig, type Plugin, type UserConfig} from "vite";
import react from "@vitejs/plugin-react";
import {apiPlugin, errorsRoute, suggestionsRoute, usageRoute, versionRoute} from "./kit/server/api.ts";
import {appPlugin, globEscaped} from "./kit/server/app.ts";
import {kociukscanRoutes} from "./src/server/routes.ts";
import {usersOf} from "./kit/server/users.ts";

/** packages and Node's modules stay imports: the main process loads them from node_modules */
const external = (id: string) => !id.startsWith(".") && !isAbsolute(id) && !id.startsWith("\0");

const node = (entry: string, format: "es" | "cjs", fileName: string, publicDir: string | false): UserConfig => ({
  publicDir,
  build: {
    ssr: entry,
    outDir: "dist",
    emptyOutDir: false,
    target: "node24",
    sourcemap: "inline",
    rolldownOptions: {external, output: {format, entryFileNames: fileName}},
  },
});

/** the Electron window's page loads only its own files and the pages' images (the launcher's has its server) */
const electronCsp = (): Plugin => ({
  name: "kociukscan-electron-csp",
  transformIndexHtml: (html) =>
    html.replace(
      "<head>",
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self' file:; img-src 'self' file: data:; style-src 'self' file: 'unsafe-inline'; font-src 'self' file: data:" />`,
    ),
});

export default defineConfig(({command, mode}) => {
  if (mode === "main") return node("src/backend/index.ts", "es", "main.js", "static");
  // a sandboxed preload is a CommonJS script
  if (mode === "preload") return node("src/backend/preload.ts", "cjs", "preload.cjs", false);
  // the launcher's page: served, or built for the tunnel (the launcher's build: APP_KIT_COMMIT given)
  if (command === "serve" || process.env.APP_KIT_COMMIT) {
    const data = join(process.cwd(), "data");
    return {
      plugins: [
        react(),
        appPlugin(), // under its prefix: Vite's base
        apiPlugin("kociukscan-api", () => {
          // who it is (the users of every app of the kit): only an admin uses the book and the scanners (anyone
          // else signed in through the tunnel would read every page, empty the book, take a picture with any scanner:
          // SANE lists the computer's cameras among them)
          const users = usersOf({settingsDir: join(data, "users")});
          return [
            users.adminsOnly,
            ...kociukscanRoutes(data, join(process.cwd(), "static", "blank.ttf")),
            errorsRoute(data),
            suggestionsRoute(data),
            ...users.routes,
            usageRoute(data),
            versionRoute(),
          ];
        }),
      ],
      server: {
        watch: {ignored: ["**/.dev/**", "**/data/**", "**/dist/**"]},
        // never given, by any path: the Electron app's book (dist/tmp: its scans) and builds, a book exported here
        // (Book.pdf, gitignored); the kit's own list (appPlugin) is kept beside these
        fs: {deny: [`${globEscaped(process.cwd())}/dist/**`, `${globEscaped(process.cwd())}/*.{pdf,djvu}`]},
      },
      // built (the launcher gives its own --outDir): beside the Electron app's page, never emptying dist/ (its book)
      build: {outDir: "dist/web", emptyOutDir: true},
    };
  }
  return {
    plugins: [react(), electronCsp()],
    // the page is a file (BrowserWindow.loadFile), its assets beside it
    base: "./",
    build: {
      outDir: "dist/renderer",
      emptyOutDir: true,
      sourcemap: true,
      // its Chromium (Electron's), nothing older
      target: "esnext",
    },
  };
});
