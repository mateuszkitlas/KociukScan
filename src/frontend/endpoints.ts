// What the service tells the page (src/backend/service.ts broadcasts it), and the book kept the same on every page
// open on it (the Electron window; in the launcher, a browser and a phone at once).
import {useEffect} from "react";
import type {ImportProgress} from "../backend/import.ts";
import type {Book, Page} from "../native/types.ts";
import {indexNow} from "../native/state.ts";
import type {AnyFun, SRecord} from "../native/utils.ts";
import {run} from "./actions.ts";
import {backend} from "./backend.ts";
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

/** the service's last change this page has heard of (state.rev, once React has drawn it) */
let heard = 0;

type Sent = {book: Book; rev: number};

/** the newest book to send, while one before it is on its way */
let unsent: Sent | undefined;
let sending = false;

/** the book from elsewhere (the service, another page) taken as this page's, unless this page has a newer one */
const takeBook = (set: SetState, {book, rev}: Sent) => {
  if (rev <= heard) return;
  heard = rev;
  unsent = undefined;
  synced = JSON.stringify(book);
  // the page shown stays the one shown, wherever it is by now
  set(({book: before, cPageIdx, perspective}) => {
    const shown = cPageIdx === undefined ? undefined : before.pages[cPageIdx];
    const idx = shown && cPageIdx !== undefined ? indexNow(book.pages, {id: shown.id, idx: cPageIdx}) : -1;
    return {book, rev, cPageIdx: idx < 0 ? undefined : idx, perspective: idx >= 0 && perspective};
  });
};

/** books sent one at a time and only the newest, so that an older one never comes after it */
const sendBook = async (set: SetState, sent: Sent) => {
  unsent = sent;
  if (sending) return;
  sending = true;
  while (unsent) {
    const {book, rev}: Sent = unsent;
    unsent = undefined;
    try {
      const newer = await set.invoke("setBook", book, clientId, rev);
      if (newer) takeBook(set, newer);
    } catch {
      synced = ""; // told; sent again with the next change, or once the service is reached again
    }
  }
  sending = false;
};

/** sends the book whenever this page changes it */
export const useBookSync = ({book, rev}: Sent, set: SetState, paused?: boolean) =>
  useEffect(() => {
    if (paused) return;
    const json = JSON.stringify(book);
    if (json === synced) return;
    synced = json;
    void sendBook(set, {book, rev});
  }, [book, rev, set, paused]);

/** whether the computer's scanner scans many: this page may have been opened, or away, meanwhile */
const takeScanning = (set: SetState, many: boolean) =>
  set((rs) =>
    rs.camera || rs.kind !== (many ? "nothing" : "scanning many")
      ? rs
      : {...rs, kind: many ? "scanning many" : "nothing"},
  );

/** what this page missed while it could not hear: all as it is now */
const refresh = (set: SetState) =>
  run(
    set.invoke("init").then(({scanningMany, ...now}) => {
      takeScanning(set, scanningMany);
      // a change that did not reach the service: sent now, and if another page changed the book since, its book comes back
      if (!synced) set(({book}) => ({book: {...book}}));
      else if (now.rev > heard) takeBook(set, now);
    }),
  );

const endpoints = (set: SetState) =>
  ({
    /** a page the service added to the book: scanned (a beep), imported, photographed */
    pageAdded: (page: Page, scanned: boolean, rev: number) => {
      if (scanned) beep();
      if (rev <= heard) return;
      if (rev > heard + 1) return refresh(set); // one before it was missed
      heard = rev;
      set(({book}) => ({
        rev,
        book: book.pages.some((p) => p.id === page.id) ? book : {...book, pages: [...book.pages, page]},
      }));
    },
    /** the book as a page changed it: another one, or this one (which may have changed it again since) */
    book: (book: Book, from: string | undefined, rev: number) => {
      if (from !== clientId) return takeBook(set, {book, rev});
      if (rev <= heard) return;
      if (rev > heard + 1) return refresh(set);
      heard = rev;
      set({rev});
    },
    /** the computer's scanner has stopped scanning many */
    scanningMany: (many: boolean) => takeScanning(set, many),
    exportProgress: (processedPages: number) =>
      set((rs) =>
        rs.kind === "exporting" ? {...rs, processedPages, startedAt: processedPages ? rs.startedAt : Date.now()} : {},
      ),
    importProgress: ({file, done, total}: ImportProgress) =>
      set((rs) =>
        rs.kind === "importing"
          ? {...rs, file, done, total, startedAt: rs.file === file ? rs.startedAt : Date.now()}
          : {},
      ),
  }) satisfies SRecord<AnyFun>;

export type RendererEndpoints = ReturnType<typeof endpoints>;

/** listens to the service; the function returned stops */
export const registerRendererEndpoints = (set: SetState, initial: Sent) => {
  synced = JSON.stringify(initial.book);
  heard = initial.rev;
  const stops = Object.entries(endpoints(set) as SRecord<AnyFun>).map(([channel, listener]) =>
    backend().on(channel, listener),
  );
  stops.push(backend().onReconnect(() => refresh(set)));
  refresh(set); // since `initial` came
  return () => stops.forEach((stop) => stop());
};
