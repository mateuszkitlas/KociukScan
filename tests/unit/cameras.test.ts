// The cameras a page scans with (src/frontend/cameras.ts): a camera's source told from a scanner's, how each is
// opened, and a computer's cameras as the settings offer them, named or not yet.
import assert from "node:assert/strict";
import {test} from "node:test";
import {
  CAMERA,
  cameraChoices,
  cameraConstraints,
  cameraDevice,
  cameraId,
  isCamera,
} from "../../src/frontend/cameras.ts";

test("a camera's source, not a scanner's", () => {
  assert.equal(isCamera(CAMERA), true);
  assert.equal(isCamera(cameraDevice("abc")), true);
  assert.equal(isCamera("genesys:libusb:001:005"), false);
  assert.equal(isCamera("v4l:/dev/video0"), false, "SANE's name for a camera is a scanner's");
  assert.equal(isCamera(undefined), false);
  assert.equal(cameraId(cameraDevice("a:b")), "a:b");
  assert.equal(cameraId(CAMERA), undefined);
});

test("this device's camera opened as the back one, a computer's by its id, each at the largest", () => {
  const back = cameraConstraints(CAMERA);
  assert.deepEqual(back.facingMode, {ideal: "environment"});
  assert.equal(back.deviceId, undefined);
  const webcam = cameraConstraints(cameraDevice("cam-1"));
  assert.deepEqual(webcam.deviceId, {exact: "cam-1"});
  assert.equal(webcam.facingMode, undefined);
  for (const constraints of [back, webcam]) {
    assert.deepEqual(constraints.width, {ideal: 16384});
    assert.deepEqual(constraints.height, {ideal: 16384});
  }
});

test("a computer's cameras: by name once the browser tells them, the first one before, none without", () => {
  const named = cameraChoices([
    {deviceId: "a", label: "Integrated Camera"},
    {deviceId: "b", label: ""},
  ]);
  assert.deepEqual(
    named.map(({value, label}) => [value, label]),
    [
      [cameraDevice("a"), "Integrated Camera"],
      [cameraDevice("b"), "Camera 2"],
    ],
  );
  // before one has been opened, the browser lists one without an id
  assert.deepEqual(
    cameraChoices([{deviceId: "", label: ""}]).map(({value}) => value),
    [CAMERA],
  );
  assert.deepEqual(cameraChoices([]), []);
  // the one chosen stays offered: named since, or unplugged
  assert.deepEqual(
    cameraChoices([{deviceId: "a", label: "Integrated Camera"}], CAMERA).map(({value}) => value),
    [cameraDevice("a"), CAMERA],
  );
  assert.deepEqual(
    cameraChoices([], cameraDevice("gone")).map(({value, label}) => [value, label]),
    [[cameraDevice("gone"), "A camera not found now"]],
  );
  assert.deepEqual(cameraChoices([], "a scanner").length, 0);
});
