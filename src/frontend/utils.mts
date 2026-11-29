import { genInvoke, toError } from "../native/utils.mjs";
import type { MainEndpoints } from "../backend/endpoints.mjs";
import { ipcRenderer } from "electron";

export const invoke = (onError: (message: string) => void) =>
  genInvoke<MainEndpoints>((...args) =>
    ipcRenderer.invoke(...args).catch(e => {
      // Electron prefixes errors thrown in the main process with where they came from.
      onError(toError(e).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ""));
      throw e;
    }),
  );
export type InitProps = Awaited<ReturnType<MainEndpoints["init"]>>;
