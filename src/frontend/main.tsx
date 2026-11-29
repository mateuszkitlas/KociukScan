import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {installDevReload} from "../../kit/client/devReload.ts";
import {installErrorReporting} from "../../kit/client/errors.ts";
import {installLayout} from "../../kit/client/layout.ts";
import {installTraffic} from "../../kit/client/traffic.ts";
import {App} from "./App.tsx";
import {backend, connect} from "./backend.ts";
import {view} from "./view.ts";
import "./global.css";

// a file dropped anywhere but where the page takes it would open in the window in place of the app
for (const type of ["dragover", "drop"]) window.addEventListener(type, (event) => event.preventDefault());

const props = await connect();
if (backend().kind === "web") {
  // in the launcher: the errors of every device to the computer, and a phone's page kept when the socket drops
  installErrorReporting();
  installDevReload();
  // what the page fetches from the computer counted (the main menu's Traffic…)
  installTraffic();
}

// drawn as this device has it: the interface's size (the main menu's View, Ctrl+wheel), a phone's layout and corners
installLayout(view);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App {...props} />
  </StrictMode>,
);
