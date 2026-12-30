// The formats a book comes in and goes out (src/native/types.ts BOOK_FORMATS): what Import's picker takes, made of them.
import assert from "node:assert/strict";
import {test} from "node:test";
import {IMPORTED} from "../../src/frontend/actions.ts";
import {BOOK_FORMATS, isExportFormat} from "../../src/native/types.ts";

test("Import takes each format by its extensions and type, and images", () => {
  const accepted = [".pdf", "application/pdf", ".djvu", ".djv", "image/vnd.djvu", "image/*"];
  assert.deepEqual(IMPORTED.split(",").sort(), accepted.sort());
});

test("a format is one of them, its key the extension its export is given", () => {
  for (const [format, {extensions}] of Object.entries(BOOK_FORMATS)) {
    assert.ok(isExportFormat(format));
    assert.equal(extensions[0], format);
  }
  for (const other of ["toString", "djv", "pdf/../x", ["pdf"], undefined]) assert.equal(isExportFormat(other), false);
});
