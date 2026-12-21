// The interface's size (client/layout.ts draws the page scaled): the steps − and + go through, and Ctrl+wheel.

export const UI_SCALES = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6];

/** a phone's screen is small and held farther than its pixels suggest: every app is drawn this much bigger there,
 * under the menu's size (its 100% is then this) */
export const PHONE_SCALE = 1.4;

/** the scale the page is drawn at: the menu's, the app's own `base` on this device, and the phone's */
export const drawnScale = (menu: number, base: number, phone: boolean) => menu * base * (phone ? PHONE_SCALE : 1);

/** the next size up (+1) or down (−1) from `scale`, staying within the steps */
export const stepScale = (scale: number, direction: 1 | -1) => {
  const index = UI_SCALES.findIndex((s) => s >= scale - 1e-9);
  const at = index < 0 ? UI_SCALES.length - 1 : index;
  const exact = Math.abs(UI_SCALES[at] - scale) < 1e-9;
  const next = direction > 0 ? (exact ? at + 1 : at) : at - 1;
  return UI_SCALES[Math.max(0, Math.min(UI_SCALES.length - 1, next))];
};

/** a wheel's way for one step, in px: below any browser's mouse notch, many events of a trackpad's pinch */
const WHEEL_STEP = 40;

/** Ctrl+wheel as steps of the size: a mouse's notch one step each, small deltas (a pinch) added up until they make
 * one. Gives the step an event makes (+1 larger: the wheel away from the user), or 0 */
export const wheelSteps = () => {
  let sum = 0;
  return ({deltaY, deltaMode}: {deltaY: number; deltaMode: number}): 1 | -1 | 0 => {
    // lines (Firefox) and pages count as a notch's way
    const px = deltaMode ? deltaY * WHEEL_STEP : deltaY;
    sum = Math.sign(px) === Math.sign(sum) ? sum + px : px;
    if (Math.abs(sum) < WHEEL_STEP) return 0;
    const step = sum < 0 ? 1 : -1;
    sum = 0;
    return step;
  };
};
