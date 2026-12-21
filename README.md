# KociukScan

An app for scanning books on a flatbed scanner (or with a camera: a phone's, a computer's) and turning the scans into a
clean PDF or DjVu. It runs two ways, the same app both: as a desktop app (Electron), and as a
local web server, from the computer's browser and from a phone (an app on its home screen), whose camera is then its
scanner. Built with Electron, React and TypeScript, and a copy of the author's own UI library (in `kit/`): its toolbar,
buttons, icons, selects, dialogs, status bar and look. Scanning goes through
[scanner-to-buffer](https://github.com/mateuszkitlas/scanner-to-buffer), image
processing through [sharp](https://sharp.pixelplumbing.com/), PDF output through
[PDFKit](https://pdfkit.org/), DjVu output and input through [DjVuLibre](https://djvu.sourceforge.net/), and PDF
input through [Poppler](https://poppler.freedesktop.org/).

## Features

- **Scan** one page, or **scan many** in a loop with a beep and a configurable pause
  between pages, so you can turn the page while it waits.
- **Import** the pages of a **PDF** or a **DjVu**, or page images (PNG, JPEG, …): the toolbar's import button, or
  drop the files on the window. Each page is read from its file when its turn comes (a big book is never in memory
  whole), at its own resolution and without loss: a scanned PDF page is taken out as the PDF stores it (a JPEG
  stays the very same JPEG), other PDF pages are drawn at the resolution of their images, DjVu pages are decoded
  at full resolution. So you can re-crop and straighten an existing scan, or see how DjVu compresses it.
- **Straighten** each page by turning it in 0.25º/0.5º steps, or by 90º/180º.
- **Crop** with one frame size for the whole book. You move the frame on each page,
  and a page without its own position inherits it from the page two before, so left
  and right pages line up.
- **Perspective**: a page photographed at an angle made a rectangle (the
  toolbar's Perspective: its four corners dragged to the page's, then Straighten); its turn, crop and contrast are then
  the rectangle's. The image is kept as it came, so it can be marked again or put back as it came.
- **Contrast** correction for the whole book.
- **Duplicate**, **delete** and **re-scan** single pages, and put them in another **order** by dragging them in the
  page list (with a finger: held a moment first; one moved at once scrolls the list).
- **Export** to PDF or DjVu, with progress and the time left; the status bar then shows the file's size. The
  file is written only when every page is done, so stopping an export leaves no half-written book. Every page
  keeps its resolution (scanned at, or as its file had it), which gives its size on paper. DjVu pages are encoded
  in colour or grey (c44), or black and white (cjb2, far smaller for text; also lossy), as the settings say.

The project (page list, crop and rotation) is saved automatically and restored on the
next start.

## Requirements

- Node.js and pnpm (tested with Node 25, pnpm 12); the build uses Vite and runs on Electron 45
- For DjVu export and import, DjVuLibre (`c44`, `cjb2`, `djvm`, `ddjvu`, `djvused`): `sudo apt install
  djvulibre-bin` on Debian/Ubuntu, `brew install djvulibre` on macOS, or the DjVuLibre installer on Windows
- For PDF import, Poppler (`pdfinfo`, `pdfimages`, `pdftoppm`): `sudo apt install poppler-utils`, `brew install
  poppler`, or Poppler for Windows
- A scanner supported by scanner-to-buffer:
  - Linux: SANE (`scanimage` must find your scanner)
  - Windows: WIA
  - macOS: see the scanner-to-buffer README

## In a browser, and on a phone

`pnpm dev` runs the app's Vite server, at `/kociukscan/`. The author's launcher (a program of their own, not needed
here) starts the same server with `kit/scripts/dev.mjs` and puts it behind one port and a tunnel with a sign-in. The
page is the desktop app's, and the server runs the same work (`src/server/routes.ts` over `src/backend/service.ts`):
the book is kept on the computer in `data/book/` (the Electron app's stays in `dist/tmp/`), the scanners are the
computer's, imports are sent to it as they are read from the device's disk and imported there, and an export is
written there and downloaded. Every page open on the book (the computer's browser, a phone) sees the others'
changes at once; pages scanned, imported or photographed go into the book on the computer even when no page is open.

On a phone (a narrow touch screen) the window is the toolbar (it scrolls), one of the pages, the page or the
settings (the tabs at the bottom), and the status bar. Its camera is its scanner (the settings' Device: "This
device's camera"; the computer's scanners are there too): the circle takes one photo, the triangle one every pause
seconds while you turn the pages, the arrow imports files from the phone. Each photo goes to the computer at the
largest size the camera gives and comes back as a page. On https (the tunnel) the page shows the camera's picture
itself, its size under the count: in Chrome each photo is the camera's own, at its full resolution; in Firefox (which
takes no photos itself) a frame of the picture, the largest the camera streams. On plain http (the launcher's address
in the local network), where a page may not use the camera, each photo is taken in the phone's camera app, as that
app is set (its JPEG as it is). The crop frame is dragged with a finger.

## Getting started

```bash
pnpm install
pnpm build
pnpm start
```

In a browser: `pnpm dev` (the Vite server; it prints its address, under `/kociukscan/`). For the Electron app: `pnpm build` type-checks and makes three builds with Vite (`vite.config.ts`): the window's page in
`dist/renderer/`, the main process `dist/main.js`, and `dist/preload.cjs`, the only way the page reaches the
main process (it has no Node of its own). During development, run `pnpm watch` in one terminal and
`pnpm start` in another; restart the app to pick up changes. `pnpm lint` lints (ESLint and Prettier),
`pnpm typecheck` checks the types, `pnpm test` runs the tests, `pnpm knip` looks for unused code.

If Electron stops at once with "The SUID sandbox helper binary was found, but is not configured correctly",
give its sandbox helper to root once:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

Scanned pages, their thumbnails and the project file (`book.json`) are stored in `dist/tmp/` (the Electron app) or
`data/book/` (the web server).

## Usage

The window: the toolbar at the top, the pages at the left, the current page in the middle, the settings in the
sidebar at the right (drag its edge to make it wider or narrower), and the status bar at the bottom. The ☰ at the
toolbar's right has the view (the interface's size; Ctrl+wheel steps it too),
Fullscreen, the keyboard's shortcuts and the launcher (from the Electron app: in the browser).

1. In the settings' **Scanner**: press the magnifier to look for scanners and choose one (or leave "The first
   one found"), or a camera of the computer's (a webcam, a phone used as a camera: in the Electron app, and in a
   browser on the computer through the launcher; the browser names them once one has been used, or once the
   magnifier has asked to use one), choose the resolution, and the **pause** that "scan many" waits between pages.
   A camera's picture fills the window: the circle takes a photo, as on a phone.
2. Scan pages with the circle (one page) or the triangle (many pages, one after another; press it again
   to stop), or import them with the arrow into a tray (press it again to stop).
3. Click a page at the left. Drag the crop frame into place (tick **The crop frame can be resized** in
   the settings to change its size), and straighten the page with the turn buttons or the arrow keys.
   A page number in red is a page with no changes of its own yet: it takes them from the page two before.
4. Press **PDF** or **DjVu** to export (the settings' **Export** chooses how DjVu encodes). While it runs, the
   status bar shows how far it is and the time left, and the button stops it; then the file's size.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `←` / `→` | rotate the current page by 0.25º |
| `↑` / `↓` | previous / next page |
| `Shift` + arrows | move the crop frame |
| `Shift` + `Ctrl` + arrows | move the crop frame faster |
| `D` | duplicate the current page |
| `Delete` | delete the current page |

## Project layout

```
src/backend   the work on the computer (service.ts: scanning, import, export, the book) and the Electron app's main
              process and preload around it
src/server    the same service as the web server's API (routes over HTTP, events, uploads, downloads)
src/frontend  React UI (the Electron window, a browser, a phone), made of the kit's components; backend.ts
              reaches the computer either way
src/native    types and helpers shared by both sides
kit           a copy of the author's own UI library, only what this app uses: the UI components, styles, fonts (OFL),
              the web server's small API, TypeScript and ESLint settings
static        the window's icon and the font PDFKit needs, copied next to the main process
index.html    the window's page
public        the web manifest and icons (an app on a phone's home screen)
```

## License

[ISC](LICENSE). The fonts in `kit/css/fonts/` are under the SIL Open Font License (their OFL files beside them).
