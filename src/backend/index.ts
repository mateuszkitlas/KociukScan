// The Electron app's main process: one frameless window with the page (dist/renderer/), the service's endpoints over
// Electron's bridge (endpoints.ts), and the launcher and links opened in the browser instead of in the window.
import {readFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {app, BrowserWindow, shell} from "electron";
import {registerMainEndpoints} from "./endpoints.ts";

/** dist/: this file, the preload, the page in renderer/ and the book in tmp/ */
const here = import.meta.dirname;

/** the launcher's page (app-kit's: every app on this computer), at its port: its registry's, else its default */
const launcherUrl = () => {
  let port = Number(process.env.APP_KIT_LAUNCHER_PORT) || 4000;
  try {
    const registry = JSON.parse(readFileSync(join(homedir(), ".config", "app-kit", "launcher.json"), "utf8"));
    if (typeof registry.port === "number") port = registry.port;
  } catch {
    // no registry: the default
  }
  return `http://localhost:${port}/launcher/`;
};

/** where the page would go instead of itself: the launcher (the main menu's last item) and links, in the browser */
const outside = (url: string) => {
  const {protocol, pathname} = new URL(url);
  if (pathname.endsWith("/launcher/")) void shell.openExternal(launcherUrl());
  else if (protocol === "http:" || protocol === "https:") void shell.openExternal(url);
};

const createWindow = () => {
  const win = new BrowserWindow({
    icon: join(here, "logo512.png"),
    frame: false,
    // the kit's letterbox, until the page's styles come
    backgroundColor: "#0a0907",
    webPreferences: {preload: join(here, "preload.cjs")},
  });
  // the window stays the app's: a file dropped outside the page's own handling would replace it (src/frontend/main.tsx
  // stops that too), and the launcher and links open in the browser
  win.webContents.on("will-navigate", (event, url) => {
    event.preventDefault();
    outside(url);
  });
  win.webContents.setWindowOpenHandler(({url}) => {
    outside(url);
    return {action: "deny"};
  });
  win.setMenuBarVisibility(false);
  void win.loadFile(join(here, "renderer", "index.html"));
};

app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());

// Not awaited at the module's top: Electron emits "ready" only once its entry module has run, so a top-level await
// of it waits forever.
const start = async () => {
  await app.whenReady();
  await registerMainEndpoints(app);
  createWindow();
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
};

void start();
