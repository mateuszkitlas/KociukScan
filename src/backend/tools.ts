// The command-line programs the app runs: DjVuLibre (DjVu export and import) and Poppler (PDF import).
import {execFile} from "node:child_process";
import {constants, promises as fs} from "node:fs";
import {basename, delimiter, dirname, join} from "node:path";
import {promisify} from "node:util";
import {has, toError} from "../native/utils.ts";

// Apps started from the desktop get a short PATH, and the Windows installers leave it alone.
const extraToolDirs: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ["/opt/homebrew/bin", "/usr/local/bin"],
  win32: [
    "C:\\Program Files\\DjVuLibre",
    "C:\\Program Files (x86)\\DjVuLibre",
    "C:\\Program Files\\poppler\\Library\\bin",
  ],
};

const findTool = async (name: string) => {
  const file = process.platform === "win32" ? `${name}.exe` : name;
  const dirs = [...(process.env.PATH ?? "").split(delimiter), ...(extraToolDirs[process.platform] ?? [])];
  for (const dir of dirs.filter(Boolean)) {
    const path = join(dir, file);
    if (
      await fs.access(path, constants.X_OK).then(
        () => true,
        () => false,
      )
    )
      return path;
  }
};

const install = {
  djvu:
    "DjVuLibre. Install it and try again: sudo apt install djvulibre-bin (Linux), brew install djvulibre (macOS) " +
    "or the DjVuLibre installer (Windows).",
  pdf:
    "Poppler's tools. Install them and try again: sudo apt install poppler-utils (Linux), brew install poppler " +
    "(macOS) or Poppler for Windows.",
  sane:
    "SANE's scanimage. Install it and try again: sudo apt install sane-utils (Linux) or brew install sane-backends " +
    "(macOS).",
};

/** each tool's path, or an error saying what `what` needs and how to install it */
export const findTools = async <N extends string>(names: N[], what: string, from: keyof typeof install) => {
  const paths = await Promise.all(names.map(findTool));
  const missing = names.filter((_, i) => !paths[i]);
  if (missing.length) throw new Error(`${what} needs ${install[from]} (Missing: ${missing.join(", ")}.)`);
  return Object.fromEntries(names.map((name, i) => [name, paths[i] as string])) as Record<N, string>;
};

/** scanimage where scanner-to-buffer, which runs it by its name, finds it: run without it, it ends the whole process */
export const needScanimage = async () => {
  if (process.platform === "win32") return; // WIA there
  const {scanimage} = await findTools(["scanimage"], "Scanning", "sane");
  const [path, dir] = [process.env.PATH ?? "", dirname(scanimage)];
  if (!path.split(delimiter).includes(dir)) process.env.PATH = `${path}${delimiter}${dir}`;
};

const execFileAsync = promisify(execFile);

/** runs a tool and gives what it printed; its error output says what went wrong */
export const runTool = async (path: string, args: string[], cwd?: string) => {
  try {
    const {stdout} = await execFileAsync(path, args, {cwd, maxBuffer: 64 * 1024 * 1024});
    return stdout;
  } catch (e) {
    const stderr = has(e, "stderr", "string") ? e.stderr.trim() : "";
    throw new Error(`${basename(path)} failed: ${stderr || toError(e).message}`);
  }
};
