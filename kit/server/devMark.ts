// A development checkout's page told apart from the one in use: its title says DEV ("DEV · Audio tags", kept so when
// the page changes it), the manifest's names too (the phone's home screen), and its icons have DEV written on a band
// across their lower part (the favicon's SVG, the PNGs, drawn here with no image package: the PNG is decoded and
// encoded with node:zlib). Applied by `appPlugin` (kit/server/app.ts) when the app runs as the development one.
import {crc32, deflateSync, inflateSync} from "node:zlib";

export const DEV_LABEL = "DEV";
const SEPARATOR = " · ";
/** the band: loud, unlike any app's own colours; the letters in soot */
const BAND = [0x22, 0xd3, 0xee];
const INK = [0x15, 0x12, 0x0e];
const hex = (rgb: number[]) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;

/** the title with DEV before it (once) */
export const markTitle = (title: string) => (title.startsWith(DEV_LABEL) ? title : `${DEV_LABEL}${SEPARATOR}${title}`);

/** keeps document.title marked when the page sets it (`document.title = "My app: working"`) */
const titleKeeper =
  `<script>(function(){var m=function(){var t=document.title;if(t.indexOf(${JSON.stringify(DEV_LABEL)})!==0)` +
  `document.title=${JSON.stringify(DEV_LABEL + SEPARATOR)}+t};m();new MutationObserver(m).observe(document.head,` +
  `{subtree:true,childList:true,characterData:true})})()</script>`;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** index.html: its title, the home screen's title (iOS), and the keeper of the title at the end of the head */
export const markHtml = (html: string) =>
  html
    .replace(/<title>([^<]*)<\/title>/i, (_, title: string) => `<title>${escapeHtml(markTitle(title))}</title>`)
    .replace(
      /(<meta\s+name="apple-mobile-web-app-title"\s+content=")([^"]*)(")/i,
      (_, start: string, title: string, end: string) => start + escapeHtml(markTitle(title)) + end,
    )
    .replace(/<\/head>/i, `${titleKeeper}\n</head>`);

/** the web manifest: its names (an app added to the home screen) */
export const markManifest = (text: string) => {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  for (const key of ["name", "short_name"]) {
    if (typeof manifest[key] === "string") manifest[key] = markTitle(manifest[key]);
  }
  return JSON.stringify(manifest, null, 2);
};

// ---------- the band and its letters ----------

/** the letters, 5×7 cells each */
const GLYPHS: Record<string, string[]> = {
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  V: ["10001", "10001", "10001", "10001", "01010", "01010", "00100"],
};
const GLYPH_W = 5;
const GLYPH_H = 7;
const COLUMNS = DEV_LABEL.length * (GLYPH_W + 1) - 1;

export type DevMark = {
  /** the band, from `top` to the bottom */
  top: number;
  /** each lit cell's corner, and the cells' size (0: too small for letters, the band alone) */
  cells: {x: number; y: number}[];
  cell: number;
};

/**
 * where the band and the letters go on a `width`×`height` picture (from `left`, `upper`: an SVG's viewBox): the
 * band is the lowest third and a bit, the letters across three quarters of the width. `whole`: cells of whole pixels
 * (a PNG; an SVG scales)
 */
export const devMark = (width: number, height: number, whole: boolean, left = 0, upper = 0): DevMark => {
  const top = upper + (whole ? Math.round(height * 0.64) : height * 0.64);
  const band = upper + height - top;
  let cell = Math.min((width * 0.76) / COLUMNS, (band * 0.62) / GLYPH_H);
  if (whole) cell = Math.floor(cell);
  if (cell <= 0 || (whole && cell < 1)) return {top, cells: [], cell: 0};
  const round = (n: number) => (whole ? Math.round(n) : Number(n.toFixed(3)));
  const x0 = round(left + (width - COLUMNS * cell) / 2);
  const y0 = round(top + (band - GLYPH_H * cell) / 2);
  const cells: {x: number; y: number}[] = [];
  [...DEV_LABEL].forEach((letter, index) => {
    GLYPHS[letter].forEach((row, y) => {
      for (let x = 0; x < GLYPH_W; x++) {
        if (row[x] === "1") cells.push({x: round(x0 + (index * (GLYPH_W + 1) + x) * cell), y: round(y0 + y * cell)});
      }
    });
  });
  return {top, cells, cell};
};

/** an SVG with the band and the letters drawn last (over it); as it was when its size cannot be read */
export const markSvg = (svg: string) => {
  const open = /<svg\b[^>]*>/i.exec(svg)?.[0];
  const end = svg.lastIndexOf("</svg>");
  if (!open || end < 0) return svg;
  const box = /viewBox\s*=\s*"([^"]+)"/i
    .exec(open)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const size = (name: string) => Number(new RegExp(`\\b${name}\\s*=\\s*"([\\d.]+)(px)?"`, "i").exec(open)?.[1]);
  const [x, y, w, h] = box?.length === 4 ? box : [0, 0, size("width"), size("height")];
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return svg;
  const mark = devMark(w, h, false, x, y);
  const c = Number(mark.cell.toFixed(3));
  const letters = mark.cells.map((p) => `M${p.x} ${p.y}h${c}v${c}h${-c}z`).join("");
  const drawn =
    `<g data-app-kit="dev"><rect x="${x}" y="${mark.top}" width="${w}" height="${Number((y + h - mark.top).toFixed(3))}" fill="${hex(BAND)}"/>` +
    (letters ? `<path d="${letters}" fill="${hex(INK)}" shape-rendering="crispEdges"/>` : "") +
    "</g>";
  return svg.slice(0, end) + drawn + svg.slice(end);
};

// ---------- PNG ----------

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const chunk = (type: string, data: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
};

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** a PNG's pixels (8 bits a channel, RGB or RGBA, not interlaced), or null for any other kind */
export const decodePng = (png: Buffer) => {
  if (png.length < 33 || !png.subarray(0, 8).equals(SIGNATURE)) return null;
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      const [depth, color, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) return null;
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = color === 6 ? 4 : 3;
    } else if (type === "IDAT") data.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  if (!width || !height || !data.length) return null;
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) return null;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? pixels[out + i - channels] : 0;
      const b = y ? pixels[out - stride + i] : 0;
      const c = y && i >= channels ? pixels[out - stride + i - channels] : 0;
      const predicted =
        filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0;
      pixels[out + i] = (line[i] + predicted) & 0xff;
    }
  }
  return {width, height, channels, pixels};
};

export const encodePng = ({width, height, channels, pixels}: NonNullable<ReturnType<typeof decodePng>>) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  const stride = width * channels;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

/** a PNG with the band and the letters; as it was when it is a kind not read here */
export const markPng = (png: Buffer) => {
  const image = decodePng(png);
  if (!image) return png;
  const {width, height, channels, pixels} = image;
  const fill = (x0: number, y0: number, w: number, h: number, rgb: number[]) => {
    for (let y = Math.max(0, y0); y < Math.min(height, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(width, x0 + w); x++) {
        const at = (y * width + x) * channels;
        pixels[at] = rgb[0];
        pixels[at + 1] = rgb[1];
        pixels[at + 2] = rgb[2];
        if (channels === 4) pixels[at + 3] = 255;
      }
    }
  };
  const mark = devMark(width, height, true);
  fill(0, mark.top, width, height - mark.top, BAND);
  for (const cell of mark.cells) fill(cell.x, cell.y, mark.cell, mark.cell, INK);
  return encodePng(image);
};
