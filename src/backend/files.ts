// Files written safely: whole or not at all (`writeFileAtomic`), and a JSON file saved in the background, one write
// at a time and only the newest value (`jsonFile`: the book).
import {promises as fs} from "fs";
import {has, jsonSafeParse} from "../native/utils.ts";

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
    /** what the file has (`fallback`: there is no file yet) */
    load: async (fallback: T) => {
      let text;
      try {
        text = await fs.readFile(path, "utf8");
      } catch (e) {
        if (has(e, "code") && e.code === "ENOENT") return fallback;
        // there, but not read: taken for none, the next save would write over it
        throw e;
      }
      const value = jsonSafeParse<T>(text);
      if (value) return value;
      const aside = `${path}.damaged-${Date.now()}`;
      await fs.rename(path, aside);
      console.error(`${path} is damaged: kept as ${aside}`);
      return fallback;
    },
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
