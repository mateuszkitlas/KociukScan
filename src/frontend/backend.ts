// The computer the page works with, and how it reaches it: the Electron app's main process (its preload's bridge,
// src/backend/preload.ts), or the launcher's server (the API under the app's prefix, src/server/routes.ts). Both
// run the same service (src/backend/service.ts); this hides which.
import {holdPage} from "../../kit/client/devReload.ts";
import {download} from "../../kit/client/download.ts";
import {apiUrl, appHeaders, appName, serverReady, watchServer} from "../../kit/client/server.ts";
import type {MainEndpoints} from "../backend/endpoints.ts";
import type {Bridge} from "../backend/preload.ts";
import {viewFits} from "../native/logic.ts";
import type {ImportSource} from "../native/stats.ts";
import type {ExportResult, Page} from "../native/types.ts";
import {fileUrl, genInvoke, idToPng, idToThumbnail, idToView, PAGES_ROUTE, toError} from "../native/utils.ts";

declare global {
  interface Window {
    /** the Electron app's preload; none in a browser */
    kociukscan?: Bridge;
  }
}

type Listener = (...args: unknown[]) => void;

export interface Backend {
  /** the Electron app's window, or a page of the launcher's server (a browser, a phone) */
  kind: "electron" | "web";
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  /** `listener` hears each of the service's broadcasts on `channel`; the function returned stops it */
  on: (channel: string, listener: Listener) => () => void;
  /** called when the server is reached again after it was not (a phone's page in the background): ask what it missed */
  onReconnect: (listener: () => void) => () => void;
  /** a page's image, its copy for the screen (src/backend/pages.ts), and its thumbnail */
  pageUrl: (id: number) => string;
  viewUrl: (id: number) => string;
  thumbUrl: (id: number) => string;
  /** files picked, dropped or photographed, their pages imported (each told as it comes); the pages that came */
  importFiles: (files: File[], from?: ImportSource) => Promise<Page[]>;
  /** a book written, given to the user: the Electron app has opened it, a page downloads it */
  exported: (result: ExportResult) => void;
}

/** `tmpPath()`: init's answer, asked only once it has come; the backend is set before, so the page can be drawn while it loads */
const electronBackend = (bridge: Bridge, tmpPath: () => string): Backend => ({
  kind: "electron",
  invoke: bridge.invoke,
  on: bridge.on,
  onReconnect: () => () => undefined,
  pageUrl: (id) => fileUrl(idToPng(tmpPath(), id)),
  viewUrl: (id) => fileUrl(idToView(tmpPath(), id)),
  thumbUrl: (id) => fileUrl(idToThumbnail(tmpPath(), id)),
  importFiles: async (files, from = "file") => {
    if (!files.length) return [];
    // files on this computer (picked, dropped) are read where they are, all in one import
    const paths = files.map((file) => bridge.pathOf(file));
    if (paths.every(Boolean)) return (await bridge.invoke("importFiles", paths, from)) as Page[];
    // one the page made (a camera's photo) is on no disk: its bytes are sent. One after another, in their order
    const pages: Page[] = [];
    for (const [i, file] of files.entries()) {
      const path = paths[i];
      const added = path
        ? await bridge.invoke("importFiles", [path], from)
        : await bridge.invoke("importBytes", file.name, new Uint8Array(await file.arrayBuffer()), from);
      pages.push(...(added as Page[]));
    }
    return pages;
  },
  exported: () => undefined,
});

/** a JSON answer's value, or its error as one (one that came late has the status sent before it: 200) */
const valueOf = async (response: Response) => {
  const body = (await response.json().catch(() => ({}))) as {value?: unknown; error?: string};
  if (!response.ok || body.error !== undefined)
    throw new Error(body.error ?? `${response.status} ${response.statusText}`);
  return body.value;
};

/** how long after the server refused the stream it is asked for it again (ms) */
const EVENTS_RETRY_MS = 3000;

const webBackend = (): Backend => {
  const listeners = new Map<string, Set<Listener>>();
  const reconnects = new Set<() => void>();
  let lost = false;
  let importStops = 0;
  // one stream for every broadcast; the browser opens it again by itself when it drops, but not when it was answered
  // with an error (the launcher's, while this server restarts)
  const listen = () => {
    const events = new EventSource(`${apiUrl("/api/events")}?x-app=${encodeURIComponent(appName())}`);
    events.onerror = () => {
      lost = true;
      if (events.readyState === EventSource.CLOSED) setTimeout(listen, EVENTS_RETRY_MS);
    };
    events.onopen = () => {
      if (!lost) return;
      lost = false;
      reconnects.forEach((listener) => listener());
    };
    events.onmessage = (event: MessageEvent<string>) => {
      const {channel, args} = JSON.parse(event.data) as {channel: string; args: unknown[]};
      listeners.get(channel)?.forEach((listener) => listener(...args));
    };
  };
  listen();
  const post = async (path: string, init: RequestInit) => {
    await serverReady();
    return valueOf(await fetch(apiUrl(path), {method: "POST", ...init}));
  };
  return {
    kind: "web",
    invoke: (channel, ...args) => {
      if (channel === "abortImport") importStops++;
      return post(`/api/call/${channel}`, {
        headers: {...appHeaders(), "Content-Type": "application/json"},
        body: JSON.stringify(args),
      });
    },
    on: (channel, listener) => {
      const set = listeners.get(channel) ?? new Set();
      listeners.set(channel, set.add(listener));
      return () => void set.delete(listener);
    },
    onReconnect: (listener) => {
      reconnects.add(listener);
      return () => void reconnects.delete(listener);
    },
    pageUrl: (id) => apiUrl(idToPng(PAGES_ROUTE, id)),
    viewUrl: (id) => apiUrl(idToView(PAGES_ROUTE, id)),
    thumbUrl: (id) => apiUrl(idToThumbnail(PAGES_ROUTE, id)),
    importFiles: async (files, from = "file") => {
      const pages: Page[] = [];
      const stops = importStops;
      const release = holdPage(); // left or loaded again, it would send no more
      try {
        // one after another: the pages come in the files' order. The browser sends each from its disk as it goes.
        for (const file of files) {
          // each file is an import of its own to the service, which stops only the one it is at
          if (importStops !== stops) break;
          const path = `/api/import?name=${encodeURIComponent(file.name)}${from === "camera" ? "&from=camera" : ""}`;
          pages.push(...((await post(path, {headers: appHeaders(), body: file})) as Page[]));
        }
      } finally {
        release();
      }
      return pages;
    },
    exported: ({file}) => download(apiUrl(`/api/exports/${encodeURIComponent(file)}`), file),
  };
};

let current: Backend | undefined;

/** the backend this page works with (once `connect` has found it) */
export const backend = () => {
  if (!current) throw new Error("Not connected yet");
  return current;
};

/**
 * a page's image shown at `shown` device pixels per pixel of it as worked on (straightened, else as it came): its copy
 * for the screen when that is as sharp, then the image itself in case the copy is not made yet; else the image
 */
export const pageImageUrls = (page: Pick<Page, "id" | "original" | "perspective">, shown: number) =>
  viewFits(page, shown)
    ? {src: backend().viewUrl(page.id), fallbackSrc: backend().pageUrl(page.id)}
    : {src: backend().pageUrl(page.id)};

/** finds the backend, and the book as it is there */
export const connect = async () => {
  const bridge = window.kociukscan;
  if (bridge) {
    const came: {props?: InitProps} = {};
    current = electronBackend(bridge, () => {
      if (!came.props) throw new Error("Not connected yet");
      return came.props.tmpPath;
    });
    came.props = (await bridge.invoke("init")) as InitProps;
    return came.props;
  }
  watchServer(); // the server checked to be this app's (kit/client/server.ts) before any call
  current = webBackend();
  return (await current.invoke("init")) as InitProps;
};

/** an error the user has been told of already (a dialog): the action it stopped needs nothing more */
export class ToldError extends Error {}

/** what a call to the computer gives; what goes wrong is told to `onError`, then thrown as a ToldError */
export const telling = <T>(call: Promise<T>, onError: (message: string) => void) =>
  call.catch((e: unknown): never => {
    // Electron prefixes errors thrown in the main process with where they came from.
    const message = toError(e).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "");
    onError(message);
    throw new ToldError(message);
  });

/** the endpoints, typed; what goes wrong is told to `onError` */
export const invoke = (onError: (message: string) => void) =>
  genInvoke<MainEndpoints>((...args) => telling(backend().invoke(...args), onError));

export type InitProps = Awaited<ReturnType<MainEndpoints["init"]>>;
