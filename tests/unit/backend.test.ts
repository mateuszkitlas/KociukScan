// The page's side of the launcher's server (src/frontend/backend.ts), with no browser: several files imported and
// stopped, a server made up in place of `fetch`.
import assert from "node:assert/strict";
import {after, mock, test} from "node:test";
import {backend, connect} from "../../src/frontend/backend.ts";

const sent: string[] = [];
let onImport = () => {};

// the page asks its server again and again, which would keep the test from ending
mock.timers.enable({apis: ["setInterval"]});

Object.assign(globalThis, {
  window: new EventTarget(),
  document: Object.assign(new EventTarget(), {visibilityState: "hidden"}),
  location: new URL("http://localhost/"),
  EventSource: class {},
  fetch: async (address: string | URL) => {
    const url = new URL(address, "http://localhost/");
    if (url.pathname === "/api/import") {
      sent.push(url.searchParams.get("name") ?? "");
      onImport();
      return Response.json({value: [{id: sent.length}]});
    }
    return Response.json({value: null});
  },
});

after(() => mock.timers.reset());

test("an import stopped sends none of the files left; the next import sends its own", async () => {
  await connect();
  const files = ["a.png", "b.png", "c.png"].map((name) => new File(["x"], name));
  onImport = () => void backend().invoke("abortImport");
  assert.equal((await backend().importFiles(files)).length, 1);
  assert.deepEqual(sent, ["a.png"]);
  onImport = () => {};
  assert.equal((await backend().importFiles(files)).length, 3);
  assert.deepEqual(sent, ["a.png", "a.png", "b.png", "c.png"]);
});
