// kociukscan runs two ways, from the same page (src/frontend) and the same service (src/backend/service.ts):
//
// - The Electron app: three builds, one per mode, all into dist/ (whose tmp/ holds its book: never emptied):
//     vite build                 the window's page, into dist/renderer
//     vite build --mode main     the main process (src/backend/index.ts), dist/main.js, with static/ beside it
//     vite build --mode preload  what the page may ask of the main process (src/backend/preload.ts), dist/preload.cjs
// - In the launcher (kit/launcher/: `node kit/scripts/dev.mjs`, the Vite server): the page under the app's prefix
//   (appPlugin), and the service as the server's API (src/server/routes.ts), its book in data/book; from the
//   computer's browser, and from a phone (the tunnel), whose camera is its scanner.
import {isAbsolute, join} from "node:path";
import {defineConfig, type Plugin, type UserConfig} from "vite";
import react from "@vitejs/plugin-react";
import {apiPlugin, errorsRoute, suggestionsRoute, versionRoute} from "./kit/server/api.ts";
import {appPlugin} from "./kit/server/app.ts";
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
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self' file:; img-src 'self' file: data:; style-src 'self' file: 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' file: data: https://fonts.gstatic.com" />`,
    ),
});

export default defineConfig(({command, mode}) => {
  if (mode === "main") return node("src/backend/index.ts", "es", "main.js", "static");
  // a sandboxed preload is a CommonJS script
  if (mode === "preload") return node("src/backend/preload.ts", "cjs", "preload.cjs", false);
  if (command === "serve") {
    const data = join(process.cwd(), "data");
    return {
      plugins: [
        react(),
        appPlugin(), // under its prefix: Vite's base
        apiPlugin("kociukscan-api", () => [
          ...kociukscanRoutes(data, join(process.cwd(), "static", "blank.ttf")),
          errorsRoute(data),
          suggestionsRoute(data),
          // who it is (the users of every app of the kit), for what only an admin sees
          ...usersOf({settingsDir: join(data, "users")}).routes,
          versionRoute(),
        ]),
      ],
      server: {watch: {ignored: ["**/.dev/**", "**/data/**", "**/dist/**"]}},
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
