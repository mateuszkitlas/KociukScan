// Who a request is, and the user that is: one list for every app of the kit (`kitUsersFile`:
// ~/.config/app-kit/users.json, beside the launcher's registry; APP_KIT_USERS another file — a test's). Through the
// tunnel: the address signed in with (ngrok's Google sign-in, its traffic policy's SIGNED_IN_HEADER: server/tunnel.ts;
// the launcher passes it on only for what came through the tunnel). Anything else (this computer,
// the home network: no sign-in there) is `local`'s address, or, with none set, "This computer", an admin. A user is a
// person: a name, the addresses they sign in with (one person may have several), admin or not; someone new is given
// an account of their own at once, named by their address. Each user's settings for a phone and for a desktop are kept
// by each app (its data/users/<id>.json), so a page at another address, whose device keeps nothing of it yet, takes
// them from there (client/users.ts). The launcher lets only an admin in through the tunnel (`isAdminEmail`); an app
// for its admins only puts `adminsOnly` before its routes (anyone else signed in through the tunnel refused).
//
//   GET  /api/me                  → Me
//   GET  /api/me/settings?kind=   → {at, values} (at null: none kept): the user's on a "mobile" or a "desktop"
//   PUT  /api/me/settings?kind=   ← {at, values}: kept when newer than what is kept → {at}
//   GET  /api/users               → UsersFile (an admin's)
//   PUT  /api/users               ← UsersFile, as an admin changed it (every address in one user only, an admin left)
import {randomBytes} from "node:crypto";
import {mkdirSync, statSync} from "node:fs";
import type {IncomingMessage} from "node:http";
import {homedir} from "node:os";
import {dirname, join} from "node:path";
import type {Route} from "./api.ts";
import {answer, readJsonBody, readJsonFile, writeJsonFile} from "./http.ts";
import {SIGNED_IN_HEADER, THROUGH_TUNNEL_HEADER} from "./tunnel.ts";

export type User = {
  id: string;
  name: string;
  /** the addresses they sign in with, in small letters */
  emails: string[];
  admin?: boolean;
  /** when they were last here (at most every few minutes), and with which address */
  seen?: string;
  seenAs?: string;
};
export type UsersFile = {
  /** the address a request from this computer or the home network is taken as (none: "This computer") */
  local?: string;
  users: User[];
};
/** who a page is */
export type Me = {id: string; name: string; admin: boolean; email: string | null};
/** a kind of device: a user's settings are kept for each */
export type DeviceKind = "mobile" | "desktop";
export type KeptSettings = {at: string | null; values?: unknown};

/** a request from this computer or the home network, with no `local` address set */
export const LOCAL_USER: User = {id: "local", name: "This computer", emails: [], admin: true};
/** a request through the tunnel with no address signed in with (the tunnel's policy not in force): nobody known */
export const UNKNOWN_USER: User = {id: "unknown", name: "Someone through the tunnel", emails: []};

const EMAIL = /^[^@\s]+@[^@\s]+$/;
/** how often a user's `seen` is written (each request would write the file) */
const SEEN_MS = 5 * 60_000;
/** the largest settings a user keeps for a kind of device */
const SETTINGS_LIMIT = 2 * 1024 * 1024;
/** what every page asks, whoever it is (who they are, the page's errors, the code's version): open past
 * `adminsOnly` */
const EVERY_PAGE_ASKS = new Set(["/api/me", "/api/me/settings", "/api/errors", "/api/version"]);

/** the address a request was signed in with through the tunnel (small letters), or null */
export const signedInEmail = (request: IncomingMessage): string | null => {
  const value = request.headers[SIGNED_IN_HEADER];
  const email = (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase();
  return email && EMAIL.test(email) ? email : null;
};

/** what is wrong with the users as given (null: nothing): each with an id and a name, addresses that are addresses,
 * each address in one user only, an admin among them */
export const usersProblem = (value: unknown): string | null => {
  const file = value as UsersFile | null;
  if (!file || typeof file !== "object" || !Array.isArray(file.users)) return "not {users: [...]}";
  if (file.local !== undefined && (typeof file.local !== "string" || !EMAIL.test(file.local)))
    return "local is not an address";
  const seen = new Map<string, string>();
  const ids = new Set<string>();
  for (const user of file.users) {
    if (!user || typeof user.id !== "string" || !user.id || ids.has(user.id)) return "a user without an id of its own";
    ids.add(user.id);
    if (typeof user.name !== "string" || !user.name.trim()) return `${user.id}: no name`;
    if (!Array.isArray(user.emails)) return `${user.name}: no addresses`;
    for (const email of user.emails) {
      if (typeof email !== "string" || !EMAIL.test(email)) return `${user.name}: not an address: ${String(email)}`;
      const other = seen.get(email.toLowerCase());
      if (other) return `${email} is both ${other}'s and ${user.name}'s`;
      seen.set(email.toLowerCase(), user.name);
    }
  }
  if (file.users.length && !file.users.some((user) => user.admin)) return "nobody would be an admin";
  return null;
};

/** the users as kept: addresses in small letters */
const tidy = (file: UsersFile): UsersFile => ({
  ...(file.local && {local: file.local.toLowerCase()}),
  users: file.users.map((user) => ({...user, emails: user.emails.map((email) => email.toLowerCase())})),
});

/** the users of every app: ~/.config/app-kit/users.json (XDG_CONFIG_HOME's), or APP_KIT_USERS */
export const kitUsersFile = (env: Record<string, string | undefined> = process.env) =>
  env.APP_KIT_USERS || join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "app-kit", "users.json");

/** whether an address is an admin's in the users' file (the launcher's door through the tunnel) */
export const isAdminEmail = (email: string | null, file = kitUsersFile()): boolean => {
  if (!email) return false;
  const value = readJsonFile<UsersFile>(file);
  if (!value || usersProblem(value)) return false;
  const address = email.trim().toLowerCase();
  return value.users.some((user) => user.admin && user.emails.some((e) => e.toLowerCase() === address));
};

/** `file`: the users (every app's, by default); `settingsDir`: this app's users' settings (its data/users) */
export const usersOf = ({
  file = kitUsersFile(),
  settingsDir,
  now = Date.now,
}: {
  file?: string;
  settingsDir: string;
  now?: () => number;
}) => {
  let cache: {mtime: number; value: UsersFile; broken: boolean} | null = null;

  /** the users as kept; a file that is not right (edited by hand) read as none, and never written over by itself */
  const readFile = () => {
    let mtime = -1;
    try {
      mtime = statSync(file).mtimeMs;
    } catch {
      return {value: {users: []}, broken: false};
    }
    if (cache?.mtime === mtime) return cache;
    const value = readJsonFile<UsersFile>(file);
    const problem = value ? usersProblem(value) : "not JSON";
    if (problem) console.error(`${file}: ${problem}; read as no users until it is put right`);
    cache = {mtime, value: problem ? {users: []} : tidy(value!), broken: Boolean(problem)};
    return cache;
  };
  const read = (): UsersFile => readFile().value;
  const write = (value: UsersFile) => {
    if (readFile().broken) return;
    mkdirSync(dirname(file), {recursive: true});
    writeJsonFile(file, value);
    cache = null;
  };

  /** the user a request is, with the address it came as (null: this computer, none set); someone new given an
   * account, and when a user was last here noted */
  const userOf = (request: IncomingMessage): User & {email: string | null} => {
    const data = read();
    const signedIn = signedInEmail(request);
    // through the tunnel, never this computer's own (the launcher says so)
    if (!signedIn && request.headers[THROUGH_TUNNEL_HEADER] === "1") return {...UNKNOWN_USER, email: null};
    const email = signedIn ?? data.local ?? null;
    if (!email) return {...LOCAL_USER, email: null};
    const at = new Date(now()).toISOString();
    const known = data.users.find((user) => user.emails.includes(email));
    if (!known) {
      const user: User = {
        id: `u-${randomBytes(4).toString("hex")}`,
        name: email,
        emails: [email],
        seen: at,
        seenAs: email,
      };
      write({...data, users: [...data.users, user]});
      return {...user, email};
    }
    if (known.seenAs !== email || !known.seen || now() - Date.parse(known.seen) > SEEN_MS) {
      const user = {...known, seen: at, seenAs: email};
      write({...data, users: data.users.map((other) => (other.id === known.id ? user : other))});
      return {...user, email};
    }
    return {...known, email};
  };

  const meOf = (request: IncomingMessage): Me => {
    const {id, name, admin, email} = userOf(request);
    return {id, name, admin: Boolean(admin), email};
  };

  const isAdmin = (request: IncomingMessage) => Boolean(userOf(request).admin);

  /** an app for its admins only (what is in it nobody else may see or change: the computer's scanners, students'
   * names): a route put before all others, refusing (403) whoever is not an admin all but what every page asks.
   * The tunnel lets in every address on its list, and someone new there is a user of their own, not an admin */
  const adminsOnly: Route = (request, response, url) =>
    EVERY_PAGE_ASKS.has(url.pathname) || isAdmin(request) ? false : answer(response, 403, {error: "for admins only"});

  // ---------- each user's settings, a desktop's and a phone's ----------

  const settingsFile = (id: string) => join(settingsDir, `${id.replace(/[^\w-]/g, "_")}.json`);
  const settingsOf = (id: string) => readJsonFile<Partial<Record<DeviceKind, KeptSettings>>>(settingsFile(id)) ?? {};

  const kindOf = (url: URL): DeviceKind | null => {
    const kind = url.searchParams.get("kind");
    return kind === "mobile" || kind === "desktop" ? kind : null;
  };

  const me: Route = async (request, response, url) => {
    if (url.pathname === "/api/me") return answer(response, 200, meOf(request));
    if (url.pathname !== "/api/me/settings") return false;
    const kind = kindOf(url);
    if (!kind) return answer(response, 400, {error: "kind: mobile or desktop"});
    const user = userOf(request);
    const kept = settingsOf(user.id);
    if (request.method === "GET") return answer(response, 200, kept[kind] ?? {at: null});
    if (request.method !== "PUT") return answer(response, 405, {error: "GET or PUT"});
    const input = (await readJsonBody(request, SETTINGS_LIMIT)) as KeptSettings;
    if (typeof input.at !== "string" || Number.isNaN(Date.parse(input.at)) || input.values === undefined)
      return answer(response, 400, {error: "{at, values}"});
    const current = kept[kind];
    // an older one (a device that was away) does not undo a newer
    if (current?.at && current.at >= input.at) return answer(response, 200, {at: current.at});
    mkdirSync(settingsDir, {recursive: true});
    writeJsonFile(settingsFile(user.id), {...kept, [kind]: {at: input.at, values: input.values}});
    return answer(response, 200, {at: input.at});
  };

  const users: Route = async (request, response, url) => {
    if (url.pathname !== "/api/users") return false;
    if (!isAdmin(request)) return answer(response, 403, {error: "an admin's"});
    if (request.method === "GET") return answer(response, 200, read());
    if (request.method !== "PUT") return answer(response, 405, {error: "GET or PUT"});
    const input = await readJsonBody(request, 1024 * 1024);
    const problem = usersProblem(input);
    if (problem) return answer(response, 400, {error: problem});
    write(tidy(input as UsersFile));
    return answer(response, 200, read());
  };

  return {userOf, meOf, isAdmin, adminsOnly, read, routes: [me, users]};
};

export type Users = ReturnType<typeof usersOf>;
