// The apps' icons drawn here (no icon package):
// 16×16 line glyphs in the manner of VS Code's codicons — a 1 px stroke in the current text colour, square-ish shapes,
// a few filled dots. Their drawings are data, ui/icons.json (each one's SVG elements, a line each, and what it shows),
// a new one is a new entry there.
// `Icon` draws one at any size. One may carry a state in its lower right corner (`corner`: a connection's — off,
// under way, failed, on — or any other icon, small), or a sign over it (`sign`: a plus at the lower right — one added —, a minus, a looped arrow
// — once more —, an arrow out at the upper right — opened elsewhere —, a plus or minus there), what it draws giving way
// around it; the icons that are another with a sign (addLink, openSong…) are made so (`SIGNED`), the other drawn as it
// is alone. One may be drawn in a variant (`variant`: disabled, pressed, turning — ui/iconVariants.ts), as its
// glyph keeps it in ui/icons.json beside its drawing (made on the kit's icons page), else as is (turning: a turning
// ring around it).
import {useId, type ReactNode} from "react";
import GLYPHS from "./icons.json" with {type: "json"};
import {glyphOf} from "./glyph.ts";
import {glyphNodes} from "./glyphNodes.ts";
import {
  CORNER_STATES,
  MARK_NAMES,
  SIGN_NAMES,
  variantLook,
  type IconTurn,
  type IconVariant,
  type VariantLook,
} from "./iconVariants.ts";
import styles from "./Icon.module.css";

export type {IconTurn, IconVariant, VariantLook};
/** the glyphs drawn, by their names */
type Glyph = keyof typeof GLYPHS;
/** the glyphs as the file has them: written as data, so their variants are read with care (ui/iconVariants.ts) */
const ENTRIES = GLYPHS as Record<string, {draw: string[]; variants?: unknown}>;
/** the glyphs that turn (something under way): a look of the page's, not of the drawing */
const TURNING: ReadonlySet<string> = new Set(["loading"]);
/** how much the ring around grows, and how small the one inside it is (a 1 px line kept in both) */
const RING = 1.18;
const INSIDE = 0.6;
const drawings = new Map<Glyph, ReactNode>();
/** a drawing, a glyph's read from its lines the first time it is drawn */
const drawingOf = (glyph: Glyph): ReactNode => {
  let drawing = drawings.get(glyph);
  if (drawing === undefined) {
    const parts = glyphOf(ENTRIES[glyph].draw);
    const nodes = parts ? glyphNodes(parts) : null;
    drawing = TURNING.has(glyph) ? <g className={styles.turning}>{nodes}</g> : <>{nodes}</>;
    drawings.set(glyph, drawing);
  }
  return drawing;
};

/** a variant's own drawing (its lines, ui/icons.json), read the first time it is drawn */
const ownDrawings = new Map<string, ReactNode>();
const variantDrawing = (glyph: Glyph, variant: IconVariant, draw: string[]): ReactNode => {
  const key = `${glyph} ${variant}`;
  if (!ownDrawings.has(key)) {
    const parts = glyphOf(draw);
    ownDrawings.set(key, parts ? <>{glyphNodes(parts)}</> : null);
  }
  return ownDrawings.get(key);
};

/** a drawing turning: a ring around it turns, it drawn small (work under way on it), or it turns whole about the
 * box's middle */
const turned = (drawing: ReactNode, turn: IconTurn | undefined): ReactNode => {
  if (turn === "whole") return <g className={styles.whole}>{drawing}</g>;
  if (turn !== "ring") return drawing;
  const scaled = (scale: number, inside: ReactNode) => (
    <g transform={`translate(8 8) scale(${scale}) translate(-8 -8)`} strokeWidth={1 / scale}>
      {inside}
    </g>
  );
  return (
    <>
      {scaled(RING, drawingOf("loading"))}
      {scaled(INSIDE, drawing)}
    </>
  );
};

/** a sign drawn over an icon, what the icon draws giving way around it: a plus in its lower right corner (one added),
 * a minus there (one taken out), a looped arrow there (once more), an arrow out of its upper right corner (opened elsewhere), a plus or a minus there (more,
 * less: the text's size) */
export type IconSign = (typeof SIGN_NAMES)[number];

const SIGNS: Record<IconSign, string> = {
  add: "M12.5 10v5M10 12.5h5",
  remove: "M10 12.5h5",
  open: "m10.5 5.5 4-4M11 1.5h3.5V5",
  more: "M11 5.5h4M13 3.5v4",
  again: "M10 12.5a2.5 2.5 0 1 0 2.5-2.5M13.7 8.8 12.5 10l1.2 1.2",
  less: "M11 5.5h4",
};

/** the icons that are another with a sign over it (the other drawn as it is alone); a third
 * part moves the other aside, [x, y], where what the sign clears would cut its middle (a head, a pin's dot) into a C */
const SIGNED = {
  addTag: ["tag", "add"],
  addImage: ["image", "add"],
  addAttachment: ["attachment", "add"],
  addLink: ["link", "add"],
  addPerson: ["person", "add"],
  /** an item added to a list (a field, a property of a thing) */
  addItem: ["list", "add"],
  /** a line added to a conversation */
  addTalk: ["talk", "add"],
  /** put on the playlist */
  addToPlaylist: ["playlist", "add"],
  /** sent, and a new one begun at once */
  sendNew: ["send", "again"],
  selectAdd: ["selectOne", "add"],
  selectRemove: ["selectOne", "remove"],
  openSong: ["note", "open"],
  /** a session opened in the Claude app */
  openClaude: ["claude", "open"],
  /** a person (an artist) opened where it is edited */
  openPerson: ["person", "open", [-2.5, 1.5]],
  /** a place opened where it is edited */
  openPlace: ["place", "open", [-2.5, 1]],
  /** everything in the bin: the trash with many (KociukScan: delete all pages) */
  textBigger: ["text", "more"],
  textSmaller: ["text", "less"],
} as const satisfies Record<string, readonly [Glyph, IconSign] | readonly [Glyph, IconSign, readonly [number, number]]>;

export type IconName = Glyph | keyof typeof SIGNED;

/** the icon drawn under it, its sign, and how far the icon is moved aside for it */
const parts = (name: IconName): [Glyph, IconSign | undefined, readonly [number, number] | undefined] => {
  if (!(name in SIGNED)) return [name as Glyph, undefined, undefined];
  const [base, sign, aside] = SIGNED[name as keyof typeof SIGNED] as readonly [
    Glyph,
    IconSign,
    (readonly [number, number])?,
  ];
  return [base, sign, aside];
};

/** every icon, the drawn ones first, then those that are another with a sign (`base`: that other); the kit's icons
 * page lists them (icons/). Not a component: a change here reloads the page rather than refreshing it, which is rare */
// eslint-disable-next-line react-refresh/only-export-components
export const ICON_LIST: readonly {name: IconName; base: IconName | null}[] = [
  ...Object.keys(GLYPHS).map((name) => ({name: name as IconName, base: null})),
  ...Object.keys(SIGNED).map((name) => ({name: name as IconName, base: parts(name as IconName)[0]})),
];

/** what an icon's state adds: struck out in the accent (gone, off), or an arrow coming into it (arriving) */
export type IconMark = (typeof MARK_NAMES)[number];

/** a state in an icon's lower right corner, a connection's: off (a cross in a ring), under way (turning), failed (a red
 * disc, its ! cut out), on (a green disc, its tick cut out) */
export type IconCorner = (typeof CORNER_STATES)[number];

/** the corner's middle and its disc; what the icon draws keeps 1 clear around it */
const CORNER = {x: 12.5, y: 12.5, r: 3.5};
/** another icon in the corner: where its box begins and how small it is, its lines still 1 thick (a glyph's 1.5–14.5
 * land within the box's edge) */
const SMALL = {at: 8.5, scale: 0.47};
const STATES: readonly string[] = CORNER_STATES;
/** whether a name is an icon's (a variant's corner may show one) */
const isIcon = (name: string) => Object.hasOwn(GLYPHS, name) || Object.hasOwn(SIGNED, name);

/** what an icon's glyph has saved as its variants; an app's picture drawn by Icon (its `drawing`) has no glyph */
const savedOf = (name: IconName) =>
  Object.hasOwn(ENTRIES, parts(name)[0]) ? ENTRIES[parts(name)[0]].variants : undefined;
/** how an icon is drawn in a variant: as its glyph has it saved, else the default */
// eslint-disable-next-line react-refresh/only-export-components
export const variantOf = (name: IconName, variant: IconVariant): VariantLook =>
  variantLook(savedOf(name), variant, isIcon);

/** an icon as it is drawn, its sign too, unmasked (in a corner, or a mask's shape) */
const drawn = (name: IconName) => {
  const [base, sign, aside] = parts(name);
  return (
    <>
      {aside ? <g transform={`translate(${aside[0]} ${aside[1]})`}>{drawingOf(base)}</g> : drawingOf(base)}
      {sign && <path d={SIGNS[sign]} />}
    </>
  );
};

/** another icon drawn small in the corner (`room`: as the shape the icon gives way to, 1 clear around it) */
const small = (name: IconName, room?: boolean) => (
  <g
    transform={`translate(${SMALL.at} ${SMALL.at}) scale(${SMALL.scale})`}
    strokeWidth={(room ? 3 : 1) / SMALL.scale}
    {...(room ? {stroke: "black", color: "black"} : {})}
  >
    {drawn(name)}
  </g>
);
/** a mask's room: the whole box, and what a stroke at its edge takes */
const ROOM = {x: -1, y: -1, width: 18, height: 18, maskUnits: "userSpaceOnUse"} as const;

/** the corner's sign (`id`: the icon's own, for its mask) */
const cornerSign = (corner: IconCorner, id: string) => {
  const {x, y, r} = CORNER;
  if (corner === "loading")
    return <path className={styles.turning} d={`M${x} ${y - 2.75}a2.75 2.75 0 1 1-2.75 2.75`} />;
  if (corner === "off")
    return (
      <>
        <circle cx={x} cy={y} r={r - 0.5} />
        <path d={`M${x - 1.2} ${y - 1.2}l2.4 2.4m0-2.4-2.4 2.4`} />
      </>
    );
  // a disc in its colour, its sign a hole in it
  return (
    <>
      <mask id={`${id}-sign`} {...ROOM}>
        <circle cx={x} cy={y} r={r} fill="white" stroke="none" />
        {corner === "ok" ? (
          <path d={`M${x - 1.6} ${y + 0.1}l1.1 1.1 2.1-2.4`} stroke="black" />
        ) : (
          <>
            <path d={`M${x} ${y - 2}v2.2`} stroke="black" />
            <circle cx={x} cy={y + 1.6} r=".55" fill="black" stroke="none" />
          </>
        )}
      </mask>
      <rect {...ROOM} fill={corner === "ok" ? "var(--ok)" : "var(--warn)"} stroke="none" mask={`url(#${id}-sign)`} />
    </>
  );
};

export const Icon = ({
  name,
  size = 16,
  title,
  faint,
  mark,
  badge,
  corner,
  sign,
  drawing,
  variant,
  turn,
}: {
  name: IconName;
  size?: number;
  title?: string;
  /** drawn faint (not there, or not yet) */
  faint?: boolean;
  mark?: IconMark;
  /** a state in its lower right corner, or another icon there, small (a state's name is the state) */
  corner?: IconCorner | IconName;
  /** a sign over it (an icon of SIGNED has its own; this one instead) */
  sign?: IconSign;
  /** a few characters in its middle (how far a turn goes: "90", ".25") */
  badge?: string;
  /** what it draws instead of its own glyph, its sign, corner and mark still added (the icons page tries an edit so) */
  drawing?: ReactNode;
  /** drawn in a variant, as its glyph has it saved (ui/iconVariants.ts); what is given here besides wins over it
   * (null: as it is, where a variant would be taken by default) */
  variant?: IconVariant | null;
  /** it turns: a ring around it (it drawn small), or it whole */
  turn?: IconTurn;
}) => {
  // its masks' ids, its own on the page
  const id = useId().replace(/[^\w-]/g, "");
  const [base, ownSign, aside] = parts(name);
  const look: VariantLook = variant ? variantOf(base, variant) : {};
  corner ??= look.corner as IconCorner | IconName | undefined;
  mark ??= look.mark;
  faint ??= look.faint;
  turn ??= look.turn;
  const signed = sign ?? look.sign ?? ownSign;
  const state = corner && STATES.includes(corner) ? (corner as IconCorner) : undefined;
  const other = corner && !state ? (corner as IconName) : undefined;
  const own = turned(
    drawing ?? (variant && look.draw ? variantDrawing(base, variant, look.draw) : drawingOf(base)),
    turn,
  );
  const placed = aside ? <g transform={`translate(${aside[0]} ${aside[1]})`}>{own}</g> : own;
  const glyph = faint ? <g opacity={0.4}>{placed}</g> : placed;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      style={{display: "block", flexShrink: 0}}
    >
      {title && <title>{title}</title>}
      {corner || signed ? (
        <>
          {/* what it draws gives way around the corner's state and its sign (1 clear around each) */}
          <mask id={`${id}-room`} {...ROOM}>
            <rect {...ROOM} fill="white" stroke="none" />
            {state && <circle cx={CORNER.x} cy={CORNER.y} r={CORNER.r + 1} fill="black" stroke="none" />}
            {other && small(other, true)}
            {signed && <path d={SIGNS[signed]} stroke="black" strokeWidth={3} />}
          </mask>
          <g mask={`url(#${id}-room)`}>{glyph}</g>
          {signed && <path d={SIGNS[signed]} />}
          {state && cornerSign(state, id)}
          {other && small(other)}
        </>
      ) : (
        glyph
      )}
      {mark === "struck" && <path d="M2.5 13.5 13.5 2.5" stroke="var(--accent)" strokeWidth={1.5} />}
      {mark === "coming" && <path d="M8 1v6M5.5 4.5 8 7l2.5-2.5" stroke="var(--accent)" />}
      {badge && (
        <text
          x="8"
          y="10.1"
          textAnchor="middle"
          fontSize={badge.length > 2 ? 5.5 : 6}
          fill="currentColor"
          stroke="none"
        >
          {badge}
        </text>
      )}
    </svg>
  );
};
