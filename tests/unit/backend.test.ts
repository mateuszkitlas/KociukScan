// The page's side of the launcher's server (src/frontend/backend.ts), with no browser: several files imported and
// stopped, a server made up in place of `fetch`.
import assert from "node:assert/strict";
import {after, mock, test} from "node:test";
import {backend, connect, telling, ToldError} from "../../src/frontend/backend.ts";

const sent: string[] = [];
let onImport = () => {};
/** an answer whose status was sent before it was known */
let late: object | undefined;
const streams: {readyState: number; onerror: () => void; onopen: () => void}[] = [];

// the page asks its server again and again, which would keep the test from ending
mock.timers.enable({apis: ["setInterval", "setTimeout"]});

Object.assign(globalThis, {
  window: new EventTarget(),
  document: Object.assign(new EventTarget(), {visibilityState: "hidden"}),
  location: new URL("http://localhost/"),
  EventSource: class {
    static CLOSED = 2;
    readyState = 0;
    onerror = () => {};
    onopen = () => {};
    constructor() {
      streams.push(this);
    }
  },
  fetch: async (address: string | URL) => {
    const url = new URL(address, "http://localhost/");
    if (url.pathname === "/api/import") {
      sent.push(url.searchParams.get("name") ?? "");
      onImport();
      return Response.json(late ?? {value: [{id: sent.length}]});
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

test("an error that came after its status is an error all the same", async () => {
  late = {error: "a.pdf has no pages."};
  await assert.rejects(backend().importFiles([new File(["x"], "a.pdf")]), /has no pages/);
  late = undefined;
});

test("what goes wrong is told without Electron's own words before it", async () => {
  const told: string[] = [];
  const call = Promise.reject(new Error("Error invoking remote method 'importFiles': Error: a.pdf has no pages."));
  await assert.rejects(
    telling(call, (message) => told.push(message)),
    ToldError,
  );
  assert.deepEqual(told, ["a.pdf has no pages."]);
});

test("the stream refused (the server restarting) is asked for again, and what was missed asked for", () => {
  let reconnected = 0;
  backend().onReconnect(() => reconnected++);
  const asked = streams.length;
  const last = streams[asked - 1];
  last.onerror(); // dropped: the browser opens it again by itself
  mock.timers.tick(10_000);
  assert.equal(streams.length, asked);
  last.readyState = 2;
  last.onerror();
  mock.timers.tick(10_000);
  assert.equal(streams.length, asked + 1);
  streams[asked].onopen();
  assert.equal(reconnected, 1);
});
