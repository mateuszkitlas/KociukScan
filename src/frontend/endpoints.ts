// What the main process tells the page (src/backend/broadcast.ts sends it).
import {tell} from "../../kit/ui/ask.ts";
import type {Page} from "../native/types.ts";
import type {AnyFun, SRecord} from "../native/utils.ts";
import type {SetState} from "./state.ts";

const beep = () => {
  const context = new AudioContext();
  const o = context.createOscillator();
  o.type = "sine";
  o.connect(context.destination);
  o.start();
  setTimeout(() => {
    o.stop();
    void context.close();
  }, 300);
};

const endpoints = (set: SetState) =>
  ({
    /** a page of "Scan many" */
    newPage: (page: Page) => {
      beep();
      set.pages((pages) => [...pages, page]);
    },
    exportProgress: (processedPages: number) => set((rs) => (rs.kind === "exporting" ? {...rs, processedPages} : {})),
    error: (message: string) => void tell(message, {title: "Error"}),
  }) satisfies SRecord<AnyFun>;

export type RendererEndpoints = ReturnType<typeof endpoints>;

/** listens to the main process; the function returned stops */
export const registerRendererEndpoints = (set: SetState) => {
  const stops = Object.entries(endpoints(set) as SRecord<AnyFun>).map(([channel, listener]) =>
    window.kociukscan.on(channel, listener),
  );
  return () => stops.forEach((stop) => stop());
};
