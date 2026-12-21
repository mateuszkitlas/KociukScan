// The browser's VirtualKeyboard API (Chrome): in fullscreen, what the visualViewport says of a phone's keyboard falls
// short of it by a bar, so there the keyboard is told to cover the page and its own box is the measure.

type VirtualKeyboard = EventTarget & {overlaysContent: boolean; readonly boundingRect: DOMRect};

/** the browser's virtual keyboard, where it has the API */
export const virtualKeyboard = () => (navigator as Navigator & {virtualKeyboard?: VirtualKeyboard}).virtualKeyboard;

/** the keyboard's own box measured, rather than the visualViewport: in fullscreen only, as outside it the page is
 * made smaller for the keyboard as it should be */
export const measureKeyboardItself = () => {
  const keyboard = virtualKeyboard();
  if (keyboard) keyboard.overlaysContent = Boolean(document.fullscreenElement);
};

/** how much of a window `height` px high the keyboard covers, by its own box; null when it is not measured so */
export const keyboardBoxCover = (height: number) => {
  const keyboard = virtualKeyboard();
  if (!keyboard?.overlaysContent) return null;
  const box = keyboard.boundingRect;
  return box.height > 0 ? Math.max(0, height - box.y) : 0;
};
