// Three builds of the Electron app, one per mode, all into dist/ (whose tmp/ holds the scanned book: never emptied):
//   vite build                 the window's page (src/frontend), into dist/renderer
//   vite build --mode main     the main process (src/backend/index.ts), dist/main.js, with static/ beside it
//   vite build --mode preload  what the page may ask of the main process (src/backend/preload.ts), dist/preload.cjs
import {isAbsolute} from "node:path";
import {defineConfig, type UserConfig} from "vite";
import react from "@vitejs/plugin-react";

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

export default defineConfig(({mode}) => {
  if (mode === "main") return node("src/backend/index.ts", "es", "main.js", "static");
  // a sandboxed preload is a CommonJS script
  if (mode === "preload") return node("src/backend/preload.ts", "cjs", "preload.cjs", false);
  return {
    plugins: [react()],
    // the page is a file (BrowserWindow.loadFile), its assets beside it
    base: "./",
    publicDir: false,
    build: {
      outDir: "dist/renderer",
      emptyOutDir: true,
      sourcemap: true,
      // its Chromium (Electron's), nothing older
      target: "esnext",
      // pdf.js (src/frontend/pdfImport.ts), a chunk of its own loaded only when a PDF is imported
      chunkSizeWarningLimit: 2000,
    },
  };
});
