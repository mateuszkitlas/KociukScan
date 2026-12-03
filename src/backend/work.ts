// Pages worked on a few at a time (`parallelPages`: sharp's threads, a core left over) and taken in their order
// (`inOrder`): the export's and the import's.
import {cpus} from "node:os";

// sharp works on libuv's 4 threads; a page may also run a program of its own (c44, pdftoppm, ddjvu).
export const parallelPages = Math.max(1, Math.min(4, cpus().length - 1));

/**
 * Does `run` for each item, `parallelPages` at a time, and hands the results to `add` in the items' order, telling
 * `progress` how many are done. Returns false when `stop` ended it early.
 */
export const inOrder = async <I, T>(
  items: I[],
  run: (item: I, idx: number) => Promise<T>,
  add: (result: T, item: I) => void | Promise<void>,
  stop: () => boolean,
  progress: (done: number) => void,
) => {
  const queue: Promise<T>[] = [];
  let next = 0;
  const startNext = () => {
    if (next >= items.length) return;
    const idx = next++;
    const result = run(items[idx], idx);
    result.catch(() => undefined); // awaited in order below, so a failure ahead is not unhandled
    queue.push(result);
  };
  try {
    for (let i = 0; i < parallelPages; i++) startNext();
    for (let idx = 0; idx < items.length; idx++) {
      if (stop()) return false;
      await add(await (queue.shift() as Promise<T>), items[idx]);
      startNext();
      progress(idx + 1);
    }
    return true;
  } finally {
    await Promise.allSettled(queue);
  }
};
