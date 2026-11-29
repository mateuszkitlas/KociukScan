import { webContents } from "electron";
import type { RendererEndpoints } from "../frontend/endpoints.js";
import { genBroadcast } from "../native/utils.mjs";

export const broadcast = genBroadcast<RendererEndpoints>((...args) =>
  webContents.getAllWebContents().forEach(wc => wc.send(...args)),
);
