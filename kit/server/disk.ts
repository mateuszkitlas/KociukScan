// How full the disk holding /home is (`GET /api/disk`, answered by every app's server: server/api.ts), for the status
// bar's item (client/disk.ts). The filesystem's own count (statfs), not a walk through the folder: that takes minutes.
import {statfs} from "node:fs/promises";

export type DiskUsage = {path: string; used: number; free: number; total: number};

/** bytes used, free to the user (what a non-root write may take) and in all, on the filesystem holding `path` */
export const diskUsage = async (path = "/home"): Promise<DiskUsage> => {
  const stats = await statfs(path);
  return {
    path,
    used: (stats.blocks - stats.bfree) * stats.bsize,
    free: stats.bavail * stats.bsize,
    total: stats.blocks * stats.bsize,
  };
};
