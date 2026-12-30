// The computer's scanner in the service (src/backend/service.ts), a script in the place of SANE's scanimage: one page,
// many until stopped, and one thing at a time.
import assert from "node:assert/strict";
import {chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {delimiter, join} from "node:path";
import {after, test} from "node:test";
import {setTimeout} from "node:timers/promises";
import sharp from "sharp";
import {createService} from "../../src/backend/service.ts";

const dir = mkdtempSync(join(tmpdir(), "kociukscan-scanning-"));
const path = process.env.PATH;
after(() => {
  process.env.PATH = path;
  rmSync(dir, {recursive: true, force: true});
});

const skip = process.platform !== "linux" && "scanimage is Linux's";

test(
  "many pages stopped: the scanner is busy until its last scan ends, that page not added",
  {skip, timeout: 20_000},
  async () => {
    const [bin, png, started, go] = ["bin", "page.png", "started", "go"].map((name) => join(dir, name));
    mkdirSync(bin);
    await sharp({create: {width: 20, height: 30, channels: 3, background: "#ffffff"}}).toFile(png);
    // a scan tells it has started, and ends once the test lets it
    writeFileSync(
      join(bin, "scanimage"),
      `#!/bin/sh\ntouch '${started}'\nwhile [ ! -e '${go}' ]; do sleep 0.02; done\nrm '${go}' '${started}'\ncat '${png}'\n`,
    );
    chmodSync(join(bin, "scanimage"), 0o755);
    process.env.PATH = `${bin}${delimiter}${path}`;

    const service = await createService({
      dataPath: join(dir, "book"),
      fontPath: "",
      send: () => {},
      exportTo: () => Promise.resolve(undefined),
    });
    const pages = async () => (await service.init()).book.pages.length;
    const scanStarted = async () => {
      while (!existsSync(started)) await setTimeout(10);
    };
    const finishScan = async () => {
      await scanStarted();
      writeFileSync(go, "");
      while (existsSync(started)) await setTimeout(10);
    };
    const {book, rev} = await service.init();
    service.setBook({...book, delay: 0}, "page", rev);

    const many = service.scanMany();
    await finishScan();
    await scanStarted();
    // a page opened meanwhile is told, so that it can stop it
    assert.equal((await service.init()).scanningMany, true);
    service.scanAbort();
    await assert.rejects(service.scanMany(), /busy/);
    await assert.rejects(service.scanOne(), /busy/);
    await finishScan();
    await many;
    assert.equal((await service.init()).scanningMany, false);
    assert.equal(await pages(), 1);

    const one = service.scanOne();
    await finishScan();
    await one;
    assert.equal(await pages(), 2);
    assert.equal(service.stats().total.scanned, 2);
    await service.saved();
  },
);

test("no scanimage on the computer: an error that says so, not the end of the process", {skip}, async () => {
  const was = process.env.PATH;
  process.env.PATH = dir;
  try {
    const service = await createService({
      dataPath: join(dir, "no-scanner"),
      fontPath: "",
      send: () => {},
      exportTo: () => Promise.resolve(undefined),
    });
    await assert.rejects(service.listDevices(), /sane-utils/);
    await assert.rejects(service.scanOne(), /sane-utils/);
    await service.saved();
  } finally {
    process.env.PATH = was;
  }
});
