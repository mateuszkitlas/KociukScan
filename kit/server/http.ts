// What the server's routes share: ids, JSON answers, request bodies, JSON files written whole.
import {createHash} from "node:crypto";
import {readFileSync, renameSync, statSync, writeFileSync} from "node:fs";
import type {IncomingMessage, ServerResponse} from "node:http";
import {promisify} from "node:util";
import {gunzip} from "node:zlib";

/** an id in a path: letters, digits, - and _, so it is a file name and never a way out of its folder */
export const ID = /^[\w-]{1,64}$/;

/**
 * what an answer that is a file's bytes (a user's upload, a download) says besides its type (`type`): never a page of
 * the apps' origin (every app and the launcher share it) — opened by itself it is sandboxed (no script, an origin of
 * its own: an HTML or SVG file someone put there runs nothing of the apps'), its type never guessed from its bytes. A
 * PDF is left unsandboxed (a browser does not show a sandboxed one; its scripts never reach the page)
 */
export const fileHeaders = (type: string): Record<string, string> => ({
  "X-Content-Type-Options": "nosniff",
  ...(!/^application\/pdf\b/i.test(type) && {"Content-Security-Policy": "sandbox"}),
});

/** the answers never to be kept by the browser, whatever they are (a token: not on its disk) */
const secrets = new WeakSet<ServerResponse>();
/** this answer never kept by the browser (send's `no-store`, no ETag) */
export const neverKept = (response: ServerResponse) => void secrets.add(response);

/**
 * a JSON answer (none for 204 and the like). A GET's 200 has an ETag and is asked again each time (no-cache, kept by
 * this browser only): when it is what the page has already, 304 and no body — a page that asks every few seconds
 * while work goes on gets a few hundred bytes back instead of the whole listing each time (each byte through the
 * tunnel counts). Anything else is never kept, nor is what the route said must not be (`neverKept`: a token)
 */
export const send = (response: ServerResponse, status: number, value?: unknown) => {
  response.statusCode = status;
  if (value === undefined) {
    response.setHeader("Cache-Control", "no-store");
    response.end();
    return;
  }
  const body = JSON.stringify(value);
  response.setHeader("Content-Type", "application/json");
  const request = response.req as IncomingMessage | undefined;
  if (status !== 200 || request?.method !== "GET" || secrets.has(response)) {
    response.setHeader("Cache-Control", "no-store");
    response.end(body);
    return;
  }
  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  response.setHeader("Cache-Control", "private, no-cache");
  response.setHeader("ETag", etag);
  const known = String(request.headers["if-none-match"] ?? "");
  if (known.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag)) {
    response.statusCode = 304;
    response.removeHeader("Content-Type");
    response.end();
    return;
  }
  response.end(body);
};

/** an event stream begun (server-sent events, for as long as the page is open): no proxy buffering it nor changing it,
 * a page asking again 3 s after it broke, its first data when there is some */
export const startEventStream = (response: ServerResponse, first?: unknown) => {
  response.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  response.write(`retry: 3000\n${first === undefined ? "" : `data: ${JSON.stringify(first)}\n`}\n`);
};

/** sends a JSON answer and says the request is answered (a route's `true`) */
export const answer = (response: ServerResponse, status: number, value?: unknown): true => {
  send(response, status, value);
  return true;
};

const unzip = promisify(gunzip);

/** a request's body, up to `limit` bytes (past it: "too large", and the request is cut off). One sent compressed
 * (`Content-Encoding: gzip`: client/api.ts `apiRequest`'s `gzip`, a document saved from the phone) comes uncompressed,
 * `limit` its size uncompressed too */
export const readBody = async (request: IncomingMessage, limit: number): Promise<Buffer> => {
  const encoding = String(request.headers["content-encoding"] ?? "identity")
    .trim()
    .toLowerCase();
  if (encoding !== "identity" && encoding !== "gzip") {
    request.resume();
    throw new Error(`a body in ${encoding}: only gzip`);
  }
  const body = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too large"));
        request.destroy();
      } else chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
  if (encoding === "identity") return body;
  try {
    return await unzip(body, {maxOutputLength: limit});
  } catch (error) {
    throw new Error((error as {code?: string}).code === "ERR_BUFFER_TOO_LARGE" ? "too large" : "not gzip");
  }
};

/** a request's body as JSON ({} when empty); "not JSON" when it is not */
export const readJsonBody = async (request: IncomingMessage, limit: number): Promise<Record<string, unknown>> => {
  const text = (await readBody(request, limit)).toString("utf8");
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("not JSON");
  }
};

export const readJsonFile = <T>(path: string): T | null => {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
};

/** written whole or not at all: a temporary file, then renamed over the old one; who may read it as `mode` says, else
 * as the old one (a file with a token in it stays its owner's alone) */
export const writeJsonFile = (path: string, value: unknown, mode?: number) => {
  const temporary = `${path}.${process.pid}.tmp`;
  const kept = mode ?? statSync(path, {throwIfNoEntry: false})?.mode;
  writeFileSync(temporary, JSON.stringify(value), kept === undefined ? {} : {mode: kept & 0o777});
  renameSync(temporary, path);
};

/** text from a page (an error's message, a suggestion) made safe to print in a terminal: control characters (escape
 * sequences) and the marks that turn text round shown as �; new lines and tabs kept */
export const printable = (text: string): string =>
  text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "\uFFFD");
