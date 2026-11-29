// How the app is drawn on this device (the kit's client/layout.ts): the interface's size, Minimal, a phone's layout
// and corners, kept on this device and set in the main menu's View.
import {appKey} from "../../kit/client/server.ts";
import {createViewPrefs} from "../../kit/client/view.ts";

export const view = createViewPrefs(appKey("view", "kociukscan"));
