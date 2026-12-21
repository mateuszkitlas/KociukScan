// An icon's variants: how it is drawn while its button is disabled, pressed, or while work goes on (turning). Each is
// kept beside the icon's drawing in ui/icons.json (`variants`): a look (a
// corner, a sign, a mark, faint, a turn) and, if redrawn, a drawing of its own. Read here for ui/Icon.tsx,
// so a variant written as data cannot break what draws it.
import {glyphLines, glyphOf, parseGlyph} from "./glyph.ts";

export const VARIANTS = ["disabled", "pressed", "turning"] as const;
export type IconVariant = (typeof VARIANTS)[number];

/** the corner's states (ui/Icon.tsx draws them), the signs over an icon, and the marks its state adds */
export const CORNER_STATES = ["off", "loading", "error", "ok"] as const;
export const SIGN_NAMES = ["add", "remove", "open", "more", "less", "again"] as const;
export const MARK_NAMES = ["struck", "coming"] as const;
/** what turns: a ring around the icon drawn small (work under way on it), or the whole icon about its middle */
export const TURNS = ["ring", "whole"] as const;
export type IconTurn = (typeof TURNS)[number];

/** a variant as ui/icons.json keeps it: each field left out when not used */
export type VariantLook = {
  /** its own drawing's lines (a glyph's), in place of the icon's */
  draw?: string[];
  /** a state or another icon's name in its lower right corner */
  corner?: string;
  sign?: (typeof SIGN_NAMES)[number];
  mark?: (typeof MARK_NAMES)[number];
  faint?: true;
  turn?: IconTurn;
};

/** with nothing saved, what a variant looks like: turning has the ring, the others are the icon as it is */
const DEFAULTS: Record<IconVariant, VariantLook> = {disabled: {}, pressed: {}, turning: {turn: "ring"}};

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

export const isVariant = (value: unknown): value is IconVariant => isOneOf(VARIANTS, value);

/** a variant read from what the file (or a request) has, only what it may hold kept (`isIcon`: whether a name is an
 * icon a corner may show); null when it is not an object */
export const readVariant = (raw: unknown, isIcon: (name: string) => boolean): VariantLook | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const {draw, corner, sign, mark, faint, turn} = raw as Record<string, unknown>;
  const look: VariantLook = {};
  if (Array.isArray(draw) && draw.every((line) => typeof line === "string") && glyphOf(draw))
    look.draw = glyphLines(glyphOf(draw)!);
  if (typeof corner === "string" && (isOneOf(CORNER_STATES, corner) || isIcon(corner))) look.corner = corner;
  if (isOneOf(SIGN_NAMES, sign)) look.sign = sign;
  if (isOneOf(MARK_NAMES, mark)) look.mark = mark;
  if (faint === true) look.faint = true;
  if (isOneOf(TURNS, turn)) look.turn = turn;
  return look;
};

/** what is wrong with a glyph's `variants` as the file has them (each one a variant whose every field is read as
 * written), or null */
export const variantsProblem = (variants: unknown, isIcon: (name: string) => boolean): string | null => {
  if (variants === undefined) return null;
  if (!variants || typeof variants !== "object" || Array.isArray(variants)) return "variants: not an object";
  for (const [name, raw] of Object.entries(variants)) {
    if (!isVariant(name)) return `no variant ${name}`;
    const look = readVariant(raw, isIcon);
    const same =
      look &&
      Object.keys(look).length === Object.keys(raw as object).length &&
      Object.entries(look).every(([key, value]) => JSON.stringify(value) === JSON.stringify((raw as never)[key]));
    if (!same) return `the variant ${name} holds what it may not`;
    if (!Object.keys(look).length) return `the variant ${name} is empty`;
  }
  return null;
};

/** how an icon is drawn in a variant: its saved one (read from its glyph's `variants`), else the default */
export const variantLook = (
  variants: unknown,
  variant: IconVariant,
  isIcon: (name: string) => boolean,
): VariantLook => {
  const saved = variants && typeof variants === "object" ? (variants as Record<string, unknown>)[variant] : undefined;
  return readVariant(saved, isIcon) ?? DEFAULTS[variant];
};

/** a look as it is saved: its drawing's SVG (an AI's edit, "" none) made its lines, an empty one meaning none */
export const savedLook = (look: Omit<VariantLook, "draw">, svg: string, isIcon: (name: string) => boolean) => {
  const parts = svg ? parseGlyph(svg) : null;
  return readVariant({...look, ...(parts ? {draw: glyphLines(parts)} : {})}, isIcon) ?? {};
};

/** a variant set back to the icon's own drawing: its look kept, its drawing taken out (nothing left, an empty look,
 * which takes the variant out) */
export const withoutOwnDrawing = (look: VariantLook): VariantLook => {
  const {draw: _draw, ...rest} = look;
  return rest;
};

/** a glyph's entry with `variant` saved as `look` (an empty look takes the variant out; no variants left, the field
 * goes too) */
export const withVariant = <T extends object>(glyph: T, variant: IconVariant, look: VariantLook): T => {
  const {variants: before, ...rest} = glyph as {variants?: Partial<Record<IconVariant, VariantLook>>};
  const variants = {...before, [variant]: look};
  if (!Object.keys(look).length) delete variants[variant];
  const kept = VARIANTS.filter((v) => variants[v]).map((v) => [v, variants[v]] as const);
  return (kept.length ? {...rest, variants: Object.fromEntries(kept)} : rest) as T;
};
