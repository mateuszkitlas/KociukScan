// What the server knows of the launcher's tunnel (an ngrok address behind Google sign-in): the hosts it comes in by, and
// the headers that say who signed in, so the app knows who it is (server/users.ts).
import {existsSync, readFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";

export type TunnelConfig = {url: string; emails: string[]};

type Env = Record<string, string | undefined>;

/** the launcher's registry, the one place the tunnel's address and accounts are kept: no app holds them */
export const registryFile = (env: Env = process.env) =>
  env.APP_KIT_LAUNCHER_CONFIG || join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "app-kit", "launcher.json");

/** the registry's "tunnel" as read; undefined when it has none, an error when it is not {"url", "emails"} */
export const parseTunnel = (value: unknown): TunnelConfig | undefined => {
  if (value === undefined) return undefined;
  const tunnel = value as {url?: unknown; emails?: unknown} | null;
  if (typeof tunnel?.url !== "string" || !Array.isArray(tunnel.emails))
    throw new Error(`"tunnel" is {"url", "emails"}`);
  return {url: tunnel.url, emails: tunnel.emails.map(String)};
};

/** the registry's whole content ({} without one) */
const registry = (file: string): Record<string, unknown> => {
  if (!existsSync(file)) return {};
  const value = JSON.parse(readFileSync(file, "utf8")) as unknown;
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
};

/** the hosts a tunnel straight to a dev server comes in by: the registry's tunnel and every ngrok account's address
 * (none when it cannot be read) */
export const tunnelHosts = (file = registryFile()): string[] => {
  try {
    const content = registry(file);
    const accounts = Array.isArray(content.ngrokAccounts) ? (content.ngrokAccounts as {url?: unknown}[]) : [];
    const urls = [parseTunnel(content.tunnel)?.url, ...accounts.map((account) => account?.url)];
    return [...new Set(urls.filter((url) => typeof url === "string").map((url) => new URL(url).hostname))];
  } catch {
    return [];
  }
};

/** the request's header with the Google address it was signed in with, put there by ngrok; the
 * launcher takes it out of what does not come through the tunnel (a request from the home network) */
export const SIGNED_IN_HEADER = "x-signed-in-email";
/** the launcher's word that a request came through the tunnel ("1"; taken out of any other): one through it without
 * an address signed in with is nobody the app knows, never this computer's own user */
export const THROUGH_TUNNEL_HEADER = "x-through-tunnel";
