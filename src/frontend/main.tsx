// The page's start: connected to the service (backend.ts: Electron's bridge, or HTTP in the launcher, where the kit's
// error reporting, dev reload and traffic count come too), drawn as the device has it (the layout), then the app
// (App.tsx); a file dropped outside the drop zones never replaces the page.
import {type ReactNode, StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {installDevReload} from "../../kit/client/devReload.ts";
import {installErrorReporting} from "../../kit/client/errors.ts";
import {installLayout} from "../../kit/client/layout.ts";
import {installTraffic} from "../../kit/client/traffic.ts";
import {isPhone} from "../../kit/ui/device.ts";
import {App} from "./App.tsx";
import {backend, connect} from "./backend.ts";
import {view} from "./view.ts";
import "./global.css";

// a file dropped anywhere but where the page takes it would open in the window in place of the app
for (const type of ["dragover", "drop"]) window.addEventListener(type, (event) => event.preventDefault());

// drawn as this device has it: the interface's size (the main menu's View, Ctrl+wheel), a phone's layout and corners;
// on a phone everything 1.4 times the computer's, as the user wants, the menu's size multiplying that
installLayout(view, {base: () => (isPhone() ? 1.4 : 1)});

// the toolbar and an empty book drawn at once, inert, so the first paint does not wait for the book
const root = createRoot(document.getElementById("root")!);
const draw = (app: ReactNode) => root.render(<StrictMode>{app}</StrictMode>);
draw(
  <div inert style={{display: "contents"}}>
    <App
      key="loading"
      loading
      tmpPath=""
      book={{delay: 5, pages: [], width: 400, height: 400, dpi: 200, color: {contrast: 1}}}
    />
  </div>,
);

const props = await connect();
if (backend().kind === "web") {
  // in the launcher: the errors of every device to the computer, and a phone's page kept when the socket drops
  installErrorReporting();
  installDevReload();
  // what the page fetches from the computer counted (the main menu's Traffic…)
  installTraffic();
}

draw(<App key="ready" {...props} />);
