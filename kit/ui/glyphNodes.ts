// A glyph's shapes (ui/glyph.ts) as React elements: how ui/Icon.tsx draws the kit's glyphs, and the icons page an
// AI's edit in an icon's place.
import {createElement, type ReactNode} from "react";
import {ATTRS, type GlyphPart} from "./glyph.ts";

export const glyphNodes = (parts: GlyphPart[]): ReactNode[] =>
  parts.map((part, index) =>
    createElement(
      part.tag,
      {
        key: index,
        ...Object.fromEntries(Object.entries(part.attrs).map(([name, value]) => [ATTRS[name], value])),
      },
      ...(part.text !== undefined ? [part.text] : []),
      ...glyphNodes(part.children),
    ),
  );
