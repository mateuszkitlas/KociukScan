// A call to the server's JSON API (kit/server/api.ts and the app's routes): JSON in, the response out (`apiJson`: what
// it says, read as JSON), an error for any status but 2xx (with what the server said; `apiRequest`: any answer given
// back as it is, for a caller that reads a 409 itself, as the sync does), and a time limit so a server that went away
// does not hang the page.
// `path` is the API's ("/api/session"): it goes to the address in use, under the app's prefix, and only where this
// app answers (kit/client/server.ts: WrongServerError where another app does).
import {WrongServerError, apiUrl, appHeaders, mayCall, noteAnswer, serverReady} from "./server.ts";

/** a body this big or bigger is worth compressing (`gzip`) */
const GZIP_FROM = 16 * 1024;

/** a text compressed (gzip), where the browser can (null: it cannot) */
const gzipped = async (text: string): Promise<ArrayBuffer | null> => {
  if (typeof CompressionStream === "undefined") return null;
  try {
    return await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  } catch {
    return null;
  }
};

/** the server's answer whatever its status (no answer at all, another app there: an error). `gzip`: a big body sent
 * compressed (the server's routes read it as it was: server/http.ts `readBody`) — a whole document saved from the
 * phone */
export const apiRequest = async (
  method: string,
  path: string,
  value?: unknown,
  timeoutMs = 15_000,
  {gzip = false}: {gzip?: boolean} = {},
) => {
  const server = await serverReady();
  if (!mayCall(server)) throw new WrongServerError(server);
  const text = value === undefined ? undefined : JSON.stringify(value);
  const packed = gzip && text !== undefined && text.length >= GZIP_FROM ? await gzipped(text) : null;
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      ...appHeaders(),
      ...(text === undefined ? {} : {"Content-Type": "application/json"}),
      ...(packed && {"Content-Encoding": "gzip"}),
    },
    body: packed ?? text,
    signal: AbortSignal.timeout(timeoutMs),
  });
  noteAnswer(response);
  return response;
};

/** the server's answer, an error for any status but 2xx ("409 {…}": its status and what it said) */
export const apiCall = async (method: string, path: string, value?: unknown, timeoutMs = 15_000) => {
  const response = await apiRequest(method, path, value, timeoutMs);
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response;
};

/** what the server answers, read as JSON (taken to be a T: the app's own types of its routes); an error as `apiCall` */
export const apiJson = async <T>(method: string, path: string, value?: unknown, timeoutMs = 15_000): Promise<T> =>
  (await (await apiCall(method, path, value, timeoutMs)).json()) as T;
