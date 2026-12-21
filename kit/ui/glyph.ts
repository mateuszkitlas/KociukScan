// An icon's drawing as SVG text, both ways: read into the few shapes an icon is drawn with (anything else left out:
// no script, style, link or colour of its own gets onto the page), and written again as an icon's SVG. The kit's
// glyphs are kept so (ui/icons.json, drawn by ui/Icon.tsx). No React here:
// a script may check the glyphs without the packages.

/** `text`: a <text>'s words */
export type GlyphPart = {tag: string; attrs: Record<string, string>; children: GlyphPart[]; text?: string};

/** the shapes an icon is drawn with, and the animations it may move by, under SVG's own names */
const TAGS = new Map(
  ["g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "text", "animate", "animateTransform"].map(
    (tag) => [tag.toLowerCase(), tag],
  ),
);
/** their attributes, as SVG names them, and as React does */
export const ATTRS: Record<string, string> = {
  d: "d",
  cx: "cx",
  cy: "cy",
  r: "r",
  rx: "rx",
  ry: "ry",
  x: "x",
  y: "y",
  x1: "x1",
  y1: "y1",
  x2: "x2",
  y2: "y2",
  width: "width",
  height: "height",
  points: "points",
  transform: "transform",
  opacity: "opacity",
  fill: "fill",
  stroke: "stroke",
  "stroke-width": "strokeWidth",
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  "stroke-dasharray": "strokeDasharray",
  "fill-rule": "fillRule",
  "font-size": "fontSize",
  "font-weight": "fontWeight",
  "font-family": "fontFamily",
  "text-anchor": "textAnchor",
  textLength: "textLength",
  lengthAdjust: "lengthAdjust",
  attributeName: "attributeName",
  type: "type",
  values: "values",
  from: "from",
  to: "to",
  by: "by",
  dur: "dur",
  begin: "begin",
  repeatCount: "repeatCount",
  keyTimes: "keyTimes",
  keySplines: "keySplines",
  calcMode: "calcMode",
  additive: "additive",
};
/** what an animation may change: a shape's own attributes, never a link or an event */
const ANIMATED = new Set(Object.keys(ATTRS).filter((name) => !(name in {attributeName: 1, type: 1})));
/** React's names back to SVG's (a drawing read from the page's own icon) */
const SVG_NAMES = Object.fromEntries(Object.entries(ATTRS).map(([svg, react]) => [react.toLowerCase(), svg]));
/** the colours an icon has: the text's, the page's accent, or none (the rest of the palette stays the page's) */
const COLOURS = new Set(["none", "currentcolor", "var(--accent)"]);
/** an animation's lists (values, key times) are split by semicolons */
const LISTS = new Set(["values", "keyTimes", "keySplines"]);

const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/g;
const ATTR = /([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;

const unescape = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** an attribute kept, under SVG's name, or null */
const kept = (name: string, value: string): [string, string] | null => {
  const svg = name in ATTRS ? name : SVG_NAMES[name.toLowerCase()];
  if (!svg) return null;
  const text = value.trim();
  if ((svg === "fill" || svg === "stroke") && !COLOURS.has(text.toLowerCase())) return null;
  if (svg === "attributeName" && !ANIMATED.has(text)) return null;
  // numbers, path data, lists and transforms: no url(), no words of a script
  const allowed = LISTS.has(svg) ? /^[\w\s.,()+;-]*$/ : /^[\w\s.,()+-]*$/;
  if (!allowed.test(text) || /url|script|expression/i.test(text)) return null;
  return [svg, svg === "fill" || svg === "stroke" ? text.toLowerCase().replace("currentcolor", "currentColor") : text];
};

/** what an icon's <svg> gives its shapes (ui/Icon.tsx); a root's attribute other than these is kept on a group */
const ROOT: Record<string, string> = {
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
};
/** what says nothing of the drawing */
const NOTES = new Set(["title", "desc", "metadata"]);
/** attributes that colour or style a drawing: one left out means it is not drawn as it was */
const PAINT = /^(fill|stroke|style|class|color|opacity|fill-opacity|stroke-opacity|mask|clip-path|filter)$/i;

/** the shapes of the first <svg> in a text, and whether they are all of it (no shape, colour or style left out);
 * null when it has none or draws nothing, or its box is not 16×16 */
const readGlyph = (text: string): {parts: GlyphPart[]; whole: boolean} | null => {
  const source = text.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const root: GlyphPart = {tag: "#root", attrs: {}, children: []};
  const stack: GlyphPart[] = [];
  // the depth inside an element left out (its children go with it)
  let skipped = 0;
  let found = false;
  let whole = true;
  const attrsOf = (rawAttrs: string) => {
    const attrs: Record<string, string> = {};
    for (const [, name, double, single] of rawAttrs.matchAll(ATTR)) {
      const pair = kept(name, unescape(double ?? single ?? ""));
      if (pair) attrs[pair[0]] = pair[1];
      else if (PAINT.test(name)) whole = false;
    }
    return attrs;
  };
  for (const match of source.matchAll(TAG)) {
    const [tagText, closing, rawTag, rawAttrs, selfClosing] = match;
    const tag = rawTag.toLowerCase();
    if (!found) {
      if (tag !== "svg" || closing) continue;
      const box = /viewbox\s*=\s*["']([^"']*)["']/i.exec(rawAttrs)?.[1];
      if (
        box &&
        box
          .trim()
          .split(/[\s,]+/)
          .map(Number)
          .join(" ") !== "0 0 16 16"
      )
        return null;
      found = true;
      // the root's own paint (a filled drawing's fill="currentColor") goes onto a group around its shapes
      const own = Object.entries(attrsOf(rawAttrs)).filter(([name, value]) =>
        name in ROOT ? ROOT[name] !== value : !["x", "y", "width", "height"].includes(name),
      );
      if (own.length) {
        const group: GlyphPart = {tag: "g", attrs: Object.fromEntries(own), children: []};
        root.children.push(group);
        stack.push(root, group);
      } else stack.push(root);
      if (selfClosing) break;
      continue;
    }
    if (closing) {
      if (skipped) skipped--;
      else if (stack.length > 1 && tag !== "svg") stack.pop();
      else if (tag === "svg") break;
      continue;
    }
    if (skipped || !TAGS.has(tag)) {
      if (!skipped && !NOTES.has(tag)) whole = false;
      if (!selfClosing) skipped++;
      continue;
    }
    const part: GlyphPart = {tag: TAGS.get(tag)!, attrs: attrsOf(rawAttrs), children: []};
    if (tag === "text" && !selfClosing) {
      // its words, up to the next tag (a <tspan> in it is left out)
      const from = match.index + tagText.length;
      const words = unescape(source.slice(from, source.indexOf("<", from)).trim());
      if (words) part.text = words;
    }
    stack.at(-1)!.children.push(part);
    if (!selfClosing) stack.push(part);
  }
  const draws = (parts: GlyphPart[]): boolean =>
    parts.some((p) => !["g", "animate", "animateTransform"].includes(p.tag) || draws(p.children));
  return found && draws(root.children) ? {parts: root.children, whole} : null;
};

/** the shapes of the first <svg> in a text (an AI's answer, an icon's markup), anything else left out, or null when
 * it has none or draws nothing; its box must be 16×16 when it says one */
export const parseGlyph = (text: string) => readGlyph(text)?.parts ?? null;

/** the shapes of an SVG drawn wholly as an icon is (an app's picture), or null when it has a colour, a style or a
 * part an icon has not, which is then drawn as an image */
export const exactGlyph = (text: string) => {
  const read = readGlyph(text);
  return read?.whole ? read.parts : null;
};

/** the shapes as SVG markup, one to a line */
export const glyphMarkup = (parts: GlyphPart[], indent = ""): string =>
  parts
    .map((part) => {
      const attrs = Object.entries(part.attrs)
        .map(([name, value]) => ` ${name}="${escape(value)}"`)
        .join("");
      if (part.text !== undefined) return `${indent}<${part.tag}${attrs}>${escape(part.text)}</${part.tag}>`;
      return part.children.length
        ? `${indent}<${part.tag}${attrs}>\n${glyphMarkup(part.children, `${indent}  `)}\n${indent}</${part.tag}>`
        : `${indent}<${part.tag}${attrs}/>`;
    })
    .join("\n");

/** a whole icon's SVG, as ui/Icon.tsx draws one: a 16×16 box, a 1 px round stroke in the text's colour */
export const glyphSvg = (parts: GlyphPart[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">\n${glyphMarkup(parts, "  ")}\n</svg>`;

/** a glyph as ui/icons.json keeps it, its lines of markup, read as shapes (null: they draw nothing) */
export const glyphOf = (draw: readonly string[]) => parseGlyph(`<svg>${draw.join("\n")}</svg>`);

/** shapes as a glyph's lines in ui/icons.json */
export const glyphLines = (parts: GlyphPart[]) => glyphMarkup(parts).split("\n");

/** a new glyph's name, as every glyph's is: a word in camelCase, so it is a name the code can type and write */
export const isGlyphName = (name: string) => /^[a-z][A-Za-z0-9]{0,59}$/.test(name);
