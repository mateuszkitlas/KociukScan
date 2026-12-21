// An app's main menu's View items (every app has them): the interface's size, and on a phone its layout (upright or
// on its side) and the empty squares in the screen's rounded corners, which corners and how big (client/layout.ts
// draws it so); and Fullscreen.
import {getLanguage, LANGUAGES, setLanguage} from "../client/i18n.ts";
import {
  anyCorner,
  CORNER_NAMES,
  cornerSize,
  stepCorner,
  toggleCorner,
  type Corner,
  type CornersSet,
} from "../client/corners.ts";
import {cornersApply, cornersCase, cornersShown} from "../client/layout.ts";
import {isFullscreen, toggleFullscreen} from "../client/fullscreen.ts";
import type {ViewPrefs} from "../client/layout.ts";
import {stepScale} from "../client/scale.ts";
import {isPhone} from "./device.ts";
import type {MenuItem} from "./Menu.tsx";

const CORNER_LABELS: Record<Corner, string> = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
};

export const sizeLabel = (scale: number) => `${Math.round(scale * 100)}%`;

/** a change to the prefs: what to set, or how from what they are then (a menu kept open: pressed again and again) */
export type SetViewPrefs = (change: Partial<ViewPrefs> | ((prefs: ViewPrefs) => Partial<ViewPrefs>)) => void;

export const viewMenuItems = (prefs: ViewPrefs, set: SetViewPrefs): MenuItem[] => [
  {
    label: `Interface size ${sizeLabel(prefs.uiScale)}`,
    items: [
      {
        label: "− Smaller",
        keep: true,
        description: "Everything drawn smaller: more fits, harder to hit",
        action: () => set((now) => ({uiScale: stepScale(now.uiScale, -1)})),
      },
      {
        label: "+ Larger",
        keep: true,
        description: "Everything drawn bigger: easier to read and to hit",
        action: () => set((now) => ({uiScale: stepScale(now.uiScale, 1)})),
      },
      {label: "100%", keep: true, description: "As designed", action: () => set({uiScale: 1})},
    ],
  },
  ...(isPhone()
    ? ([
        {
          label: `Layout: ${prefs.layout === "portrait" ? "portrait" : "landscape"}`,
          items: (["portrait", "landscape"] as const).map((value) => ({
            label: value === "portrait" ? "Portrait (upright)" : "Landscape (on its side)",
            checked: prefs.layout === value,
            description:
              value === "portrait"
                ? "The phone held upright"
                : "The phone held on its side (the screen turns, or the app does)",
            action: () => set({layout: value}),
          })),
        },
      ] satisfies MenuItem[])
    : []),
  // the screen's corners (a phone's): which and how big for how the app is shown now, each way its own; the menu
  // kept open, so the corners and the size are set together
  ...(cornersApply() ? [cornersItem(prefs, set)] : []),
];

/** View's Screen corners: each corner on or off, the squares' size a step smaller or larger */
const cornersItem = (prefs: ViewPrefs, set: SetViewPrefs): MenuItem => {
  const shown = cornersShown(prefs);
  const change = (how: (now: CornersSet) => CornersSet) =>
    set((now) => ({cornersBy: {...now.cornersBy, [cornersCase(now.layout)]: how(cornersShown(now))}}));
  return {
    label: anyCorner(shown) ? `Screen corners ${shown.size}` : "Screen corners: none",
    description: "Kept for each: upright or on its side, fullscreen or not, installed or in the browser",
    items: [
      ...CORNER_NAMES.map((corner) => ({
        label: CORNER_LABELS[corner],
        checked: cornerSize(shown, corner) > 0,
        keep: true,
        description: "An empty square in this corner of the screen, so its rounding hides nothing",
        action: () => change((now) => toggleCorner(now, corner)),
      })),
      {
        label: `Size ${shown.size} px`,
        items: [
          {
            label: "− Smaller",
            keep: true,
            description: "The empty squares 2 px smaller",
            action: () => change((now) => ({...now, size: stepCorner(now.size, -1)})),
          },
          {
            label: "+ Larger",
            keep: true,
            description: "The empty squares 2 px larger",
            action: () => change((now) => ({...now, size: stepCorner(now.size, 1)})),
          },
        ],
      },
    ],
  };
};

/** the main menu's Language: the app's texts in English or Polish (client/i18n.ts; each by
 * its own name, never translated) */
export const languageItem = (): MenuItem => ({
  label: "Language",
  items: LANGUAGES.map(({id, name}) => ({
    label: name,
    checked: getLanguage() === id,
    action: () => setLanguage(id),
  })),
});

/** the main menu's Fullscreen (the whole page; the screen kept on while it is: client/fullscreen.ts) */
export const fullscreenItem = (hint?: string): MenuItem => ({
  label: "Fullscreen",
  hint,
  checked: isFullscreen(),
  description: "The app on the whole screen, the screen kept on (Escape or the back gesture leaves it)",
  // the menu closed first: the page on the whole screen would be over it
  keep: false,
  action: () => void toggleFullscreen(),
});
