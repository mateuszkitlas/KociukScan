// The main process as the page reaches it: through the preload's bridge (src/backend/preload.ts).
import type {MainEndpoints} from "../backend/endpoints.ts";
import type {Bridge} from "../backend/preload.ts";
import {genInvoke, toError} from "../native/utils.ts";

declare global {
  interface Window {
    kociukscan: Bridge;
  }
}

/** the main process's endpoints, typed; what goes wrong is also told to `onError` */
export const invoke = (onError: (message: string) => void) =>
  genInvoke<MainEndpoints>((...args) =>
    window.kociukscan.invoke(...args).catch((e) => {
      // Electron prefixes errors thrown in the main process with where they came from.
      onError(toError(e).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ""));
      throw e;
    }),
  );

export type InitProps = Awaited<ReturnType<MainEndpoints["init"]>>;
