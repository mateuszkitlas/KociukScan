## What this is

KociukScan: books scanned on a flatbed scanner or with a phone's camera, made into a PDF or DjVu. Two ways, one page
(`src/frontend/`) over one service (`src/backend/service.ts`): an Electron app, and a Vite server under `/kociukscan/`
(`src/server/routes.ts`), whose book is in `data/book/`. The author's launcher runs that server behind a tunnel, for
its admins only (vite.config.ts: `adminsOnly`, anyone else through the tunnel refused; the Electron app's dist/ and a
book exported into the root are never served). README.md is the user's: what it does, how to install it. The repository
is public: nothing of anyone's scans or data in it.

`kit/` is a copy of the author's own UI library, cut to what this app uses; it is this repository's code, changed here.
The launcher needs of it `kit/scripts/dev.mjs` (it starts the server with it, `--port N`, and reads `.dev/lock`) and
`appPlugin` (`kit/server/app.ts`: the prefix and name from `APP_KIT_*`, a build marked when `APP_KIT_COMMIT` is given).

The user's phone runs Firefox for Android: no ImageCapture, so a camera's photo is a frame of the stream, and Firefox
cuts the stream to the ideal size asked; hence `ASKED` (src/frontend/cameras.ts): the camera's full resolution, as
the user wants. Still to do: the texts in English and Polish only (`src/i18n/pl.ts`; no Ukrainian or Belarusian
here, the user's choice), chosen in the main menu by the
kit's `languageItem`, the page drawn in the language by `installTranslation` (`kit/client/translate.ts`).

## Finding things

Each source file's first comment says what it is for. README's "Project layout" says what each folder holds. Whether
code is used: `pnpm knip`.

## Branches and worktrees

The app in use runs from **main** in the launcher's checkout: nothing is written there by hand. Work in a worktree
(`git worktree add .claude/worktrees/<name> -b feature/<name> origin/main`, then `pnpm install`),
landed when the user says so: rebased on origin/main, checked, pushed to main as a fast-forward.

## Commands

- `pnpm dev` — the Vite server (`/kociukscan/`), its book in the worktree's own `data/`
- checks: `pnpm typecheck`, `pnpm lint` (no warnings), `pnpm test` (the routes on a real HTTP server),
  `pnpm knip`
- `pnpm build`, `pnpm start` — the Electron app (three Vite builds: vite.config.ts)
- the page's errors from every device are in `data/errors.jsonl`

## Conventions

- Both ways are kept working: what the page needs of the computer is an endpoint of the service, reached over Electron's
  bridge or HTTP (`src/frontend/backend.ts`); a page over HTTP names no files on the computer
- The kit's buttons, fields and dialogs, never the browser's own, unstyled; desktop and phone both
- A commit's first line says what changed in at most 72 characters, the rest in its body
