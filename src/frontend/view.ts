// How the app is drawn on this device (the kit's client/layout.ts): the interface's size, a phone's layout and
// corners, kept on this device and set in the main menu's View. Never minimal: the menu has no Minimal (the user's
// word, 2026-12-04), and a device that kept it on has it off.
import {appKey} from "../../kit/client/server.ts";
import {createViewPrefs} from "../../kit/client/view.ts";

export const view = createViewPrefs(appKey("view", "kociukscan"), {minimal: false});
if (view.get().minimal) view.set({minimal: false});
