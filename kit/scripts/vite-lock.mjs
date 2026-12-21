// Vite 8.4 keeps a lock of its own, one dev server and one build per project, and refuses a second; older Vites
// refuse the option that turns it off. The launcher's servers and builds keep their own (.dev/lock, a folder per commit).
import {readFileSync} from "node:fs";
import {join} from "node:path";

/** Whether a Vite of this version has the lock (and so `--bypass-lock`). */
export const hasLock = (version) => {
  const [major, minor] = String(version).split(".").map(Number);
  return major > 8 || (major === 8 && minor >= 4);
};

/** `["--bypass-lock"]` for the Vite in this folder (its package's own), else none. */
export const bypassLock = (viteDir) => {
  try {
    return hasLock(JSON.parse(readFileSync(join(viteDir, "package.json"), "utf8")).version) ? ["--bypass-lock"] : [];
  } catch {
    return [];
  }
};
