import {join} from "node:path";
import {app, BrowserWindow} from "electron";
import {registerMainEndpoints} from "./endpoints.ts";

/** dist/: this file, the preload, the page in renderer/ and the book in tmp/ */
const here = import.meta.dirname;

const createWindow = () => {
  const win = new BrowserWindow({
    icon: join(here, "logo512.png"),
    frame: false,
    // the kit's letterbox, until the page's styles come
    backgroundColor: "#0a0907",
    webPreferences: {preload: join(here, "preload.cjs")},
  });
  // a file dropped outside the page's own handling would replace the app (src/frontend/main.tsx stops it too)
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.openDevTools();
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
