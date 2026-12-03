// Only an admin uses the book and the scanners (vite.config.ts: the kit's `adminsOnly` before the routes): on a real HTTP server, the users in a file of
// their own, the book in a folder of its own; someone signed in through the tunnel who is not an admin is refused
// everything but who they are, the page's errors and the code's version.
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, before, test} from "node:test";
import {apiHandler, versionRoute} from "../../kit/server/api.ts";
import {SIGNED_IN_HEADER, THROUGH_TUNNEL_HEADER} from "../../kit/server/tunnel.ts";
import {usersOf} from "../../kit/server/users.ts";
import {kociukscanRoutes} from "../../src/server/routes.ts";

let base = "";
let close = () => {};
const dir = mkdtempSync(join(tmpdir(), "kociukscan-access-"));

before(async () => {
  const file = join(dir, "users.json");
  writeFileSync(
    file,
    JSON.stringify({users: [{id: "owner", name: "Owner", emails: ["owner@example.com"], admin: true}]}),
  );
  const users = usersOf({file, settingsDir: join(dir, "users")});
  const handler = apiHandler([
    users.adminsOnly,
    ...kociukscanRoutes(join(dir, "data"), join(process.cwd(), "static", "blank.ttf")),
    ...users.routes,
    versionRoute(),
  ]);
  const server = createServer((request, response) =>
    handler(request, response, () => {
      response.statusCode = 404;
      response.end("not the API");
    }),
  );
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => {
    server.closeAllConnections();
    server.close();
  };
});

after(() => {
  close();
  rmSync(dir, {recursive: true, force: true});
});

/** through the tunnel, signed in as `email` (none: nobody known) */
const tunnel = (email?: string): Record<string, string> => ({
  [THROUGH_TUNNEL_HEADER]: "1",
  ...(email && {[SIGNED_IN_HEADER]: email}),
});

const statuses = async (headers: Record<string, string>) => ({
  init: (await fetch(`${base}/api/call/init`, {method: "POST", headers, body: "[]"})).status,
  setBook: (await fetch(`${base}/api/call/setBook`, {method: "POST", headers, body: '[{"pages":[]}]'})).status,
  // the scanner, by what does nothing with it (an admin's scan would take a picture)
  scanAbort: (await fetch(`${base}/api/call/scanAbort`, {method: "POST", headers, body: "[]"})).status,
  page: (await fetch(`${base}/api/pages/1.png`, {headers})).status,
  upload: (await fetch(`${base}/api/import?name=a.png`, {method: "POST", headers, body: "x"})).status,
  download: (await fetch(`${base}/api/exports/Book.pdf`, {headers})).status,
  me: (await fetch(`${base}/api/me`, {headers})).status,
  version: (await fetch(`${base}/api/version`, {headers})).status,
});

test("someone through the tunnel who is not an admin: nothing of the book, the scanners, the imports", async () => {
  const refused = {
    init: 403,
    setBook: 403,
    scanAbort: 403,
    page: 403,
    upload: 403,
    download: 403,
    me: 200,
    version: 200,
  };
  assert.deepEqual(await statuses(tunnel("stranger@example.com")), refused);
  assert.deepEqual(await statuses(tunnel()), refused);
  assert.deepEqual(
    await (await fetch(`${base}/api/call/init`, {method: "POST", headers: tunnel(), body: "[]"})).json(),
    {error: "for admins only"},
  );
});

test("an admin through the tunnel, and this computer: the book (no page 1, no export yet)", async () => {
  for (const headers of [tunnel("owner@example.com"), {}]) {
    assert.equal((await fetch(`${base}/api/call/init`, {method: "POST", headers, body: "[]"})).status, 200);
    assert.equal((await fetch(`${base}/api/call/scanAbort`, {method: "POST", headers, body: "[]"})).status, 200);
    assert.equal((await fetch(`${base}/api/pages/1.png`, {headers})).status, 404);
    assert.equal((await fetch(`${base}/api/exports/Book.pdf`, {headers})).status, 404);
  }
});
