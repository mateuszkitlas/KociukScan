import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {App} from "./App.tsx";
import {invoke} from "./utils.ts";
import "./global.css";

// a file dropped anywhere but the import's drop zone would open in the window in place of the app
for (const type of ["dragover", "drop"]) window.addEventListener(type, (event) => event.preventDefault());

const props = await invoke((message) => console.error(message))("init");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App {...props} />
  </StrictMode>,
);
