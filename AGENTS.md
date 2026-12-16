## What this is

KociukScan: books scanned on a flatbed scanner or with a phone's camera, made into a PDF or DjVu. Two ways, one page
(`src/frontend/`) over one service (`src/backend/service.ts`): an Electron app, and the Vite server in app-kit's
launcher under `/kociukscan/` (`src/server/routes.ts`), whose book is in `data/book/`, for the kit's admins only
(vite.config.ts: the kit's `adminsOnly`, anyone else through the tunnel refused; the Electron app's dist/ and a book
exported into the root are never served). `kit/` is app-kit, a git
submodule with its own AGENTS.md. README.md is the user's: what it does, how to install it. The repository is public:
nothing of anyone's scans or data in it (app-kit is private, so only the submodule's address and commit show).

The user's phone runs Firefox for Android: no ImageCapture, so a camera's photo is a frame of the stream, and Firefox
cuts the stream to the ideal size asked; hence `ASKED` (src/frontend/cameras.ts): the camera's full resolution, as
the user wants. Still to do: the texts in English and Polish only (`src/i18n/pl.ts`; no Ukrainian or Belarusian
here, the user's choice), chosen in the main menu by a Language item of the app's own listing just these two (the
kit's `languageItem` lists all four).

## Finding things

`CODEMAP.md` lists every source file with its first comment's first sentence and its exports; the kit's is
`kit/CODEMAP.md`. Search them for a word (`grep -i <word> CODEMAP.md kit/CODEMAP.md`) rather than reading them whole.
Neither is in git: each checkout makes its own (`node kit/scripts/codemap.mjs`, 0.1 s, both maps; `pnpm install`,
`pnpm rebase` and `pnpm merge` make them again): missing, or after changes of your own, run it. README's "Project layout" says
what each folder holds. Whether code is used: `pnpm knip`.

## Branches and worktrees

The app in use runs from **main** in the launcher's checkout: nothing is written there by hand. Work in a worktree
(`git worktree add .claude/worktrees/<name> -b feature/<name> origin/main`, then `git submodule update --init` and
`pnpm install`), landed with `pnpm rebase` and `pnpm merge` when the user says so.

## Commands

- `pnpm dev` — the Vite server (a free port, `/kociukscan/`), its book in the worktree's own `data/`
- checks: `pnpm typecheck`, `pnpm lint` (no warnings), `pnpm test` (the routes on a real HTTP server), `pnpm smoke`,
  `pnpm knip`
- `pnpm build`, `pnpm start` — the Electron app (three Vite builds: vite.config.ts)
- `pnpm errors`, `pnpm inspect check|shot` — the app's errors from every device; the running page in Chromium

## Conventions

- Both ways are kept working: what the page needs of the computer is an endpoint of the service, reached over Electron's
  bridge or HTTP (`src/frontend/backend.ts`); a page over HTTP names no files on the computer
- The kit's buttons, fields and dialogs, never the browser's own, unstyled; desktop and phone both
- A commit's first line says what changed in at most 72 characters, the rest in its body
