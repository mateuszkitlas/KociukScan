# KociukScan

A desktop app for scanning books on a flatbed scanner and turning the scans into a
clean PDF or DjVu. Built with Electron, React and TypeScript, and the user interface of
[app-kit](https://github.com/mateuszkitlas/app-kit) (in `kit/`, a git submodule): its toolbar,
buttons, icons, selects, dialogs, status bar and look. Scanning goes through
[scanner-to-buffer](https://github.com/mateuszkitlas/scanner-to-buffer), image
processing through [sharp](https://sharp.pixelplumbing.com/), PDF output through
[PDFKit](https://pdfkit.org/) and DjVu output through [DjVuLibre](https://djvu.sourceforge.net/).

## Features

- **Scan** one page, or **scan many** in a loop with a beep and a configurable pause
  between pages, so you can turn the page while it waits.
- **Import** existing page images (PNG, JPEG, …) or a **PDF** (the settings' Project): drop
  the files or pick them. PDF pages are rendered with [pdf.js](https://mozilla.github.io/pdf.js/)
  at the DPI from the settings, so you can re-crop and straighten an existing scan.
- **Straighten** each page by turning it in 0.25º/0.5º steps, or by 90º/180º.
- **Crop** with one frame size for the whole book. You move the frame on each page,
  and a page without its own position inherits it from the page two before, so left
  and right pages line up.
- **Contrast** correction for the whole book.
- **Duplicate**, **delete** and **re-scan** single pages.
- **Export** to PDF or DjVu, with progress and the time left. The file is written only
  when every page is done, so stopping an export leaves no half-written book.

The project (page list, crop and rotation) is saved automatically and restored on the
next start.

## Requirements

- Node.js and npm (tested with Node 25); the build uses Vite and runs on Electron 45
- For DjVu export, DjVuLibre's `c44` and `djvm` tools: `sudo apt install djvulibre-bin`
  on Debian/Ubuntu, `brew install djvulibre` on macOS, or the DjVuLibre installer on Windows
- A scanner supported by scanner-to-buffer:
  - Linux: SANE (`scanimage` must find your scanner)
  - Windows: WIA
  - macOS: see the scanner-to-buffer README

## Getting started

```bash
git submodule update --init   # the kit, in kit/
npm ci
npm run build
npm start
```

`npm run build` type-checks and makes three builds with Vite (`vite.config.ts`): the window's page in
`dist/renderer/`, the main process `dist/main.js`, and `dist/preload.cjs`, the only way the page reaches the
main process (it has no Node of its own). During development, run `npm run watch` in one terminal and
`npm start` in another; restart the app to pick up changes. `npm run lint` lints with the kit's ESLint and
Prettier settings, `npm run typecheck` checks the types.

If Electron stops at once with "The SUID sandbox helper binary was found, but is not configured correctly",
give its sandbox helper to root once:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

Scanned pages, their thumbnails and the project file (`book.json`) are stored in `dist/tmp/`.

## Usage

The window: the toolbar at the top, the pages at the left, the current page in the middle, the settings in the
sidebar at the right (drag its edge to make it wider or narrower), and the status bar at the bottom.

1. In the settings' **Scanner**: press the magnifier to look for scanners and choose one (or leave "The first
   one found"), choose the resolution, and the **pause** that "scan many" waits between pages.
2. Scan pages with the circle (one page) or the triangle (many pages, one after another; press it again
   to stop).
3. Click a page at the left. Drag the crop frame into place (tick **The crop frame can be resized** in
   the settings to change its size), and straighten the page with the turn buttons or the arrow keys.
   A page number in red is a page with no changes of its own yet: it takes them from the page two before.
4. Press **PDF** or **DjVu** to export. While it runs, the status bar shows how far it is and the time
   left, and the button stops it.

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
src/backend   Electron main process: scanning, image processing, PDF and DjVu export; the preload
src/frontend  React UI (runs in the window), made of the kit's components
src/native    types and helpers shared by both sides
kit           app-kit (git submodule): the UI components, styles, fonts, TypeScript and ESLint settings
static        the window's icon and the font PDFKit needs, copied next to the main process
index.html    the window's page
```
