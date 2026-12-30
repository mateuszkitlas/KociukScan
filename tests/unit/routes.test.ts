// The routes a page (the browser on the computer, a phone) reaches the book by (src/server/routes.ts): on a real HTTP
// server, the book in a folder of its own; an image imported and its page served; what is refused.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {existsSync, mkdtempSync, readdirSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Readable, Writable} from "node:stream";
import {pipeline} from "node:stream/promises";
import {after, before, test} from "node:test";
import {setTimeout as sleep} from "node:timers/promises";
import sharp from "sharp";
import {apiHandler} from "../../kit/server/api.ts";
import {
  answerLate,
  capped,
  deviceNamed,
  dpiNumbered,
  imageType,
  kociukscanRoutes,
  pagesNumbered,
} from "../../src/server/routes.ts";

let base = "";
let close = () => {};
const dir = mkdtempSync(join(tmpdir(), "kociukscan-routes-"));

before(async () => {
  const handler = apiHandler(kociukscanRoutes(dir, join(process.cwd(), "static", "blank.ttf")));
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

const call = (name: string, args: unknown[] = []) =>
  fetch(`${base}/api/call/${name}`, {method: "POST", body: JSON.stringify(args)});

test("a book's pages are numbered, a body past its limit stops, an image known by its first bytes", async () => {
  assert.equal(pagesNumbered({pages: [{id: 0}, {id: 12}]}), true);
  assert.equal(pagesNumbered({pages: [{id: "../x"}]}), false);
  assert.equal(pagesNumbered({pages: [{id: -1}]}), false);
  assert.equal(pagesNumbered({pages: [{id: 1.5}]}), false);
  assert.equal(pagesNumbered(null), false);

  assert.equal(dpiNumbered({dpi: 200}), true);
  assert.equal(dpiNumbered({}), true);
  for (const dpi of ['200"; calc; "', "200", ["200"], null]) assert.equal(dpiNumbered({dpi}), false);

  assert.equal(deviceNamed(undefined), true);
  assert.equal(deviceNamed("airscan:e0:Canon TS5300 series"), true);
  assert.equal(deviceNamed("hpaio:/usb/Deskjet?serial=X1"), true);
  assert.equal(deviceNamed('x" ; Remove-Item C:\\ ; "'), false);
  for (const quote of ["\u201c", "\u201d", "\u201e"]) assert.equal(deviceNamed(`x${quote} ; calc ; ${quote}`), false);
  assert.equal(deviceNamed("$(calc)"), false);
  assert.equal(deviceNamed("a\nb"), false);
  assert.equal(deviceNamed(5), false);

  await assert.rejects(
    pipeline(
      Readable.from([Buffer.alloc(6), Buffer.alloc(6)]),
      capped(10),
      new Writable({write: (_chunk, _encoding, done) => done()}),
    ),
    /too big/,
  );

  assert.equal(imageType(Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0])), "image/jpeg");
  assert.equal(imageType(Buffer.from("\x89PNG\r\n\x1a\n\0\0\0\0", "latin1")), "image/png");
  assert.equal(imageType(Buffer.from("RIFF\0\0\0\0WEBP", "latin1")), "image/webp");
  assert.equal(imageType(Buffer.from("not an image", "latin1")), undefined);
});

test("only the service's callable endpoints, by POST; a book whose pages are not numbered, a format not one, refused", async () => {
  assert.equal((await fetch(`${base}/api/call/init`)).status, 405);
  assert.equal((await call("importFiles", [["/etc/passwd"]])).status, 404);
  assert.equal((await call("setBook", [{pages: [{id: "../../x"}]}])).status, 400);
  assert.equal((await call("setBook", [{pages: [], dpi: '200"; calc; "'}])).status, 400);
  const init = await call("init");
  assert.equal(init.status, 200);
  assert.ok("value" in ((await init.json()) as object));
});

test("an image imported: a page of the book, its image served; another path not", async () => {
  const png = await sharp({create: {width: 40, height: 60, channels: 3, background: "#ffffff"}})
    .png()
    .toBuffer();
  const imported = await fetch(`${base}/api/import?name=photo.png`, {method: "POST", body: png});
  assert.equal(imported.status, 200, await imported.clone().text());
  const book = (await (await call("init")).json()) as {value: {book?: {pages: {id: number}[]}; pages?: {id: number}[]}};
  const pages = book.value.book?.pages ?? book.value.pages ?? [];
  assert.equal(pages.length, 1);
  const page = await fetch(`${base}/api/pages/${pages[0].id}.png`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type") ?? "", /^image\//);
  assert.match(page.headers.get("cache-control") ?? "", /^private,.*immutable/);
  // its copy for the screen, a JPEG the page shows when it is as sharp as the image would be
  const view = await fetch(`${base}/api/pages/${pages[0].id}.view.jpg`);
  assert.equal(view.status, 200);
  assert.equal(view.headers.get("content-type"), "image/jpeg");
  const {width, height} = await sharp(Buffer.from(await view.arrayBuffer())).metadata();
  assert.deepEqual({width, height}, {width: 40, height: 60});
  assert.equal((await fetch(`${base}/api/pages/${pages[0].id}.thumb.jpg`)).status, 200);
  assert.equal((await fetch(`${base}/api/pages/${pages[0].id}.jpg`)).status, 404);
  assert.equal((await fetch(`${base}/api/pages/NaN.png`)).status, 404);
  assert.equal((await fetch(`${base}/api/pages/999999.png`)).status, 404);
  assert.equal((await fetch(`${base}/api/pages/..%2Fbook.json`)).status, 404);
  assert.equal((await fetch(`${base}/api/exports/..%2Fbook%2Fbook.json`)).status, 404);
  // a book with a page, so only the format refuses it: Book.<format> written outside exports/ otherwise
  assert.equal((await call("exportBook", ["pdf/../../outside"])).status, 400);
  assert.equal((await call("exportBook", ["toString"])).status, 400);
  assert.equal(existsSync(join(dir, "outside")), false);
  // exported, told by its name alone, and downloaded by it
  const {value} = (await (await call("exportBook", ["pdf"])).json()) as {value: {file: string}};
  assert.deepEqual(Object.keys(value), ["file", "bytes", "pages"]);
  const exported = await fetch(`${base}/api/exports/${value.file}`);
  assert.equal(exported.status, 200);
  assert.equal(exported.headers.get("content-type"), "application/pdf");
  assert.equal((await fetch(`${base}/api/exports/Book.djvu`)).status, 404);
  assert.equal((await fetch(`${base}/api/exports/Book.toString`)).status, 404);
});

test("a file whose import is stopped while it comes is not imported; a camera's photo is", async () => {
  const png = await sharp({create: {width: 40, height: 60, channels: 3, background: "#ffffff"}})
    .png()
    .toBuffer();
  const pagesOf = async (query: string) => {
    let finish = () => {};
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(png.subarray(0, 50));
        finish = () => {
          controller.enqueue(png.subarray(50));
          controller.close();
        };
      },
    });
    const sending = fetch(`${base}/api/import?name=a.png${query}`, {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);
    while (!existsSync(join(dir, "uploads")) || !readdirSync(join(dir, "uploads")).length) await sleep(5);
    await call("abortImport");
    finish();
    return ((await (await sending).json()) as {value: unknown[]}).value.length;
  };
  assert.equal(await pagesOf(""), 0);
  assert.equal(await pagesOf("&from=camera"), 1);
});

test("an answer that takes long is begun before it is known: its value, or its error", async () => {
  const works: Record<string, () => Promise<unknown>> = {
    "/value": () => sleep(60).then(() => [1]),
    "/error": () => sleep(60).then(() => Promise.reject(new Error("no scanner"))),
    "/soon": () => Promise.reject(new Error("no scanner")),
  };
  const server = createServer((request, response) => {
    answerLate(response, works[request.url ?? ""](), 10).catch(() => {
      response.statusCode = 400;
      response.end("{}");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const get = async (path: string) => {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    const text = await response.text();
    return {status: response.status, late: text.startsWith(" "), body: JSON.parse(text) as unknown};
  };
  assert.deepEqual(await get("/value"), {status: 200, late: true, body: {value: [1]}});
  assert.deepEqual(await get("/error"), {status: 200, late: true, body: {error: "no scanner"}});
  assert.deepEqual(await get("/soon"), {status: 400, late: false, body: {}});
  server.closeAllConnections();
  server.close();
});
