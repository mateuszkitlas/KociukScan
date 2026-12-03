// Files written safely: whole or not at all (`writeFileAtomic`), and a JSON file saved in the background, one write
// at a time and only the newest value (`jsonFile`: the book).
import {promises as fs} from "fs";
import {jsonSafeParse} from "../native/utils.ts";

/** Replaces the file in one step, so a crash mid-write never leaves it truncated. */
export const writeFileAtomic = async (path: string, data: string | Uint8Array) => {
  const tmp = `${path}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, path);
};

/** A JSON file saved in the background: one write at a time, and only the newest value. */
export const jsonFile = <T>(path: string) => {
  let pending: string | undefined;
  let saving = Promise.resolve();
  return {
    load: (fallback: T) =>
      fs.readFile(path, "utf8").then(
        (text) => jsonSafeParse(text, fallback),
        () => fallback,
      ),
    save: (value: T) => {
      const idle = pending === undefined;
      pending = JSON.stringify(value);
      if (!idle) return;
      saving = saving
        .then(() => {
          const data = pending as string;
          pending = undefined;
          return writeFileAtomic(path, data);
        })
        .catch((e) => console.error(`Could not save ${path}`, e));
    },
    /** Resolves once everything saved so far is on disk. */
    saved: () => saving,
  };
};
