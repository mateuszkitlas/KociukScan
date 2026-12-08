// What the service tells the page (src/backend/service.ts broadcasts it), and the book kept the same on every page
// open on it (the Electron window; in the launcher, a browser and a phone at once).
import {useEffect} from "react";
import type {ImportProgress} from "../backend/import.ts";
import type {Book, Page} from "../native/types.ts";
import type {AnyFun, SRecord} from "../native/utils.ts";
import {backend, ToldError} from "./backend.ts";
import type {SetState} from "./state.ts";

export const beep = () => {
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

/** this page among the others open on the book */
const clientId = Math.random().toString(36).slice(2);

/** the book as this page last sent it or heard it: what came from elsewhere is not sent back */
let synced = "";

/** the book from elsewhere (the service, another page) taken as this page's */
const takeBook = (set: SetState, book: Book) => {
  synced = JSON.stringify(book);
  set({book});
};

/** sends the book whenever this page changes it */
export const useBookSync = (book: Book, set: SetState, paused?: boolean) =>
  useEffect(() => {
    if (paused) return;
    const json = JSON.stringify(book);
    if (json === synced) return;
    synced = json;
    // not reached: told; the next change sends the whole book again
    set.invoke("setBook", book, clientId).catch((e: unknown) => {
      if (!(e instanceof ToldError)) throw e;
    });
  }, [book, set, paused]);

const endpoints = (set: SetState) =>
  ({
    /** a page the service added to the book: scanned (a beep), imported, photographed */
    pageAdded: (page: Page, scanned?: boolean) => {
      if (scanned) beep();
      set.pages((pages) => (pages.some((p) => p.id === page.id) ? pages : [...pages, page]));
    },
    /** the book as another page changed it (none: as the service has it) */
    book: (book: Book, from?: string) => {
      if (from !== clientId) takeBook(set, book);
    },
    exportProgress: (processedPages: number) => set((rs) => (rs.kind === "exporting" ? {...rs, processedPages} : {})),
    importProgress: ({file, done, total}: ImportProgress) =>
      set((rs) =>
        rs.kind === "importing"
          ? {...rs, file, done, total, startedAt: rs.file === file ? rs.startedAt : Date.now()}
          : {},
      ),
  }) satisfies SRecord<AnyFun>;

export type RendererEndpoints = ReturnType<typeof endpoints>;

/** listens to the service; the function returned stops */
export const registerRendererEndpoints = (set: SetState, initial: Book) => {
  synced = JSON.stringify(initial);
  const stops = Object.entries(endpoints(set) as SRecord<AnyFun>).map(([channel, listener]) =>
    backend().on(channel, listener),
  );
  // what it missed while it could not hear: the book as it is now
  stops.push(
    backend().onReconnect(() =>
      set.invoke("init").then(
        ({book}) => takeBook(set, book),
        () => undefined, // told; the next reconnection asks again
      ),
    ),
  );
  return () => stops.forEach((stop) => stop());
};
