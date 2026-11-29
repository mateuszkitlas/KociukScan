import {webContents} from "electron";
import type {RendererEndpoints} from "../frontend/endpoints.ts";
import {genBroadcast} from "../native/utils.ts";

export const broadcast = genBroadcast<RendererEndpoints>((...args) =>
  webContents.getAllWebContents().forEach((wc) => wc.send(...args)),
);
