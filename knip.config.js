export default {
  $schema: "https://unpkg.com/knip@6/schema.json",
  // knip's Vite plugin does not load vite.config.ts: the file is an entry like the app's other ones; the launcher
  // starts kit/scripts/dev.mjs; kit/client/translate.ts waits for the page's texts in Polish
  entry: [
    "vite.config.ts!",
    "src/backend/index.ts!",
    "src/backend/preload.ts!",
    "kit/scripts/dev.mjs!",
    "kit/client/translate.ts!",
  ],
  vite: {config: []},
  ignoreExportsUsedInFile: true,
  // a copy of a library: what this app does not use of a file it needs stays
  ignoreIssues: {"kit/**": ["exports", "types"]},
};
