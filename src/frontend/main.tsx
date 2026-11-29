import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {installDevReload} from "../../kit/client/devReload.ts";
import {installErrorReporting} from "../../kit/client/errors.ts";
import {App} from "./App.tsx";
import {backend, connect} from "./backend.ts";
import "./global.css";

// a file dropped anywhere but where the page takes it would open in the window in place of the app
for (const type of ["dragover", "drop"]) window.addEventListener(type, (event) => event.preventDefault());

const props = await connect();
if (backend().kind === "web") {
  // in the launcher: the errors of every device to the computer, and a phone's page kept when the socket drops
  installErrorReporting();
  installDevReload();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App {...props} />
  </StrictMode>,
);
