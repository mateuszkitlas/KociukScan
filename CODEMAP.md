# Code map

Made by kit/scripts/codemap.mjs from the files as they are (kept up to date by the pre-commit): each source file, its lines, what its first comment says, what it exports. The kit's own: kit/CODEMAP.md. Search it for a word (grep -i) rather than reading it whole; a file's own first comment says more; AGENTS.md, and the docs/ it lists, say how things work.

## src/backend/
- `endpoints.ts` (81): The Electron app's endpoints: the service (service.ts) with the book in dist/tmp, the system's dialogs for where an export goes and which… — registerMainEndpoints, MainEndpoints
- `export.ts` (151) — exportBook
- `files.ts` (37) — writeFileAtomic, jsonFile
- `import.ts` (224): Pages from files, each page read from its file only when its turn comes (a book of hundreds of pages is never in memory whole):… — ImportProgress, ImportJob, importFormats, importFiles
- `index.ts` (63)
- `pages.ts` (65) — newPageId, savePage, createMissingThumbnails, renderPage
- `preload.ts` (20): What the window's page may do with the main process, and nothing else (it has no Node of its own):… — Bridge
- `service.ts` (150): What the app does on the computer, the same in the Electron app and in the launcher's server:… — ServiceHost, createService, Service
- `tools.ts` (62): The command-line programs the app runs: DjVuLibre (DjVu export and import) and Poppler (PDF import). — findTools, runTool
- `work.ts` (39) — parallelPages, inOrder

## src/frontend/
- `App.module.css` (51): the window (App.tsx): the toolbar, the row of the page list, the page and the settings, the status bar
- `App.tsx` (164): The window: the toolbar, the page list at the left, the current page, the settings' sidebar at the right (its width dragged), the status… — App
- `AppToolbar.tsx` (169): The row at the top: scanning (the computer's scanner, or this device's camera), importing, the current page (duplicated, deleted, scanned… — AppToolbar
- `Camera.module.css` (88): the camera over the whole screen (Camera.tsx): its picture, and a bar with the shutter at the bottom
- `Camera.tsx` (270): This device's camera as the scanner (a phone's, in the launcher's page).… — Camera
- `Dragger.tsx` (87) — Dragger
- `Image.tsx` (49) — Image
- `Keys.module.css` (24): the keyboard's shortcuts (Keys.tsx): the keys, then what they do
- `Keys.tsx` (29): The keyboard's shortcuts, as the main menu shows them (src/frontend/keyboard.ts does them). — Keys
- `MiniPage.tsx` (101): The page list at the left: each page cropped as it will be exported, its number marked while it has no changes of its own (it inherits the… — PageList
- `PageList.module.css` (77): the page list at the left (MiniPage.tsx)
- `ResizableDragger.tsx` (89) — ResizableDragger
- `Settings.module.css` (93): the settings' sidebar (Settings.tsx): sections one under another, scrolled when they do not fit
- `Settings.tsx` (172): The sidebar at the right: the scanner (which one, its resolution, the pause of "Scan many"), how the pages look (contrast, the crop frame),… — Settings
- `actions.ts` (139): What the toolbar, the settings and the keys do with the book: scanning (with the computer's scanner, or with this device's camera),… — formatNames, run, CAMERA, canStream, hasCamera, scanOne, scanMany, stopScanning, replacePage, scanAgain, +7
- `backend.ts` (150): The computer the page works with, and how it reaches it: the Electron app's main process (its preload's bridge, src/backend/preload.ts), or… — Backend, backend, connect, ToldError, invoke, InitProps
- `endpoints.ts` (85): What the service tells the page (src/backend/service.ts broadcasts it), and the book kept the same on every page open on it (the Electron… — beep, useBookSync, RendererEndpoints, registerRendererEndpoints
- `global.css` (3)
- `keyboard.ts` (53) — useKeyboardShortcuts
- `main.tsx` (32)
- `page.module.css` (15): the current page's place (page.tsx): the crop frame's handles are placed in it
- `page.tsx` (78): The current page, as big as its place allows, with its crop frame to move (and resize). — CurrentPage
- `prefs.ts` (21): How the window is laid out (the settings' width), kept on this computer between starts. — usePref
- `react.ts` (26) — usePartialState
- `state.ts` (98) — StatePair, SetState, useKociukState
- `view.ts` (7): How the app is drawn on this device (the kit's client/layout.ts):… — view

## src/native/
- `logic.ts` (52) — scaleByPage, ProcessPage, processPages, getPixelsByAngle
- `state.ts` (44) — State, StateCommon, StateUnion, fullPages
- `types.ts` (68) — Book, DjvuEncoding, Color, mergeColor, Page, PageProps, FullPage, defaultPageProps, ExportFormat, ExportResult
- `utils.ts` (110): eslint-disable-next-line @typescript-eslint/no-explicit-any — AnyFun, SRecord, URecord, satisfies, safe, jsonSafeParse, pick, arrayGet, validIndex, idToPng, +9

## src/server/
- `routes.ts` (193): kociukscan in the launcher (kit/launcher/): the Vite server's API (kit/server/api.ts) runs the same service as the Electron app… — pagesNumbered, capped, imageType, kociukscanRoutes
