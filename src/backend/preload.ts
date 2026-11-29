// What the window's page may do with the main process, and nothing else (it has no Node of its own): call its
// endpoints (src/backend/endpoints.ts) and hear what it broadcasts (src/frontend/endpoints.ts).
import {contextBridge, ipcRenderer, webUtils, type IpcRendererEvent} from "electron";

const bridge = {
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> => ipcRenderer.invoke(channel, ...args),
  /** `listener` called with each broadcast on `channel`; the function returned stops it */
  on: (channel: string, listener: (...args: unknown[]) => void) => {
    const listen = (_event: IpcRendererEvent, ...args: unknown[]) => listener(...args);
    ipcRenderer.on(channel, listen);
    return () => void ipcRenderer.removeListener(channel, listen);
  },
  /** where a file dropped on the window is (empty: not a file on this computer) */
  pathOf: (file: File) => webUtils.getPathForFile(file),
};

export type Bridge = typeof bridge;

contextBridge.exposeInMainWorld("kociukscan", bridge);
