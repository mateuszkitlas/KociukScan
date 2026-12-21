// The way back to the launcher, the last item of every app's main menu (ui/MainMenu.tsx): /launcher/ on the page's
// own origin (through the launcher or its tunnel), which an app's own port sends on to the launcher's (server/app.ts).
import type {MenuItem} from "./Menu.tsx";

/** the launcher's page, from any app */
export const LAUNCHER_PATH = "/launcher/";

export const launcherItem = (): MenuItem => ({
  label: "Launcher",
  description: "Every app on this computer: their state, restarts, errors, the tunnel",
  keep: false,
  // a link: a middle press opens it in another tab
  href: LAUNCHER_PATH,
  action: () => window.location.assign(LAUNCHER_PATH),
});
