// The cameras a page scans with besides the computer's scanners, named as a scanner is (state.device): ":camera" this
// device's camera as the browser opens it (a phone's back one; a computer's first), ":camera:<id>" one camera by the
// browser's id for it (a computer's webcam, a phone used as one). The constraints each is opened with (Camera.tsx),
// and the cameras as the settings offer them (Settings.tsx).

/** this device's camera as the browser opens it */
export const CAMERA = ":camera";

/** a camera's source: this device's camera, or one by the browser's id */
export const isCamera = (device?: string) => device === CAMERA || !!device?.startsWith(`${CAMERA}:`);

/** one camera by the browser's id for it */
export const cameraDevice = (id: string) => `${CAMERA}:${id}`;

/** the browser's id of the camera a source names (none: this device's camera, as the browser opens it) */
export const cameraId = (device: string) =>
  device.startsWith(`${CAMERA}:`) ? device.slice(CAMERA.length + 1) : undefined;

// The camera's picture at the largest size it gives: a browser opens it small (640×480) unless asked, and cuts it
// down to what it was asked for, each side on its own (asked 4096×4096, a 4624×3472 camera gave 4096×3472). So it
// is asked for more than any side it has, the same both ways (a phone held upright turns the picture): the browser
// takes its largest picture, whole. Where a photo is a frame of the picture (Firefox, Safari), the frame is that big.

/** more than any camera's side (a 200 MP phone camera's is 16320) */
export const ASKED = 16384;

/** how a source's camera is opened: the one chosen, else the back one; at the largest it gives */
export const cameraConstraints = (device: string): MediaTrackConstraints => {
  const id = cameraId(device);
  return {
    ...(id ? {deviceId: {exact: id}} : {facingMode: {ideal: "environment"}}),
    width: {ideal: ASKED},
    height: {ideal: ASKED},
  };
};

/** a camera as the browser lists it (MediaDeviceInfo's) */
export type CameraInfo = {deviceId: string; label: string};

/** a camera offered in the settings */
export type CameraChoice = {value: string; label: string; description: string};

/**
 * a computer's cameras as the settings offer them: each by its name (the browser's, else "Camera 2"); while the
 * browser does not tell them apart (it names them only once one has been opened: their ids empty), the first one it
 * opens; none found, none. The one `chosen` is offered whatever is found (a camera unplugged since)
 */
export const cameraChoices = (found: readonly CameraInfo[], chosen?: string): CameraChoice[] => {
  const description = "A photo of each page: a webcam, or a phone used as a camera";
  const known = found.filter((camera) => camera.deviceId);
  const choices: CameraChoice[] = known.length
    ? known.map(({deviceId, label}, i) => ({
        value: cameraDevice(deviceId),
        label: label || `Camera ${i + 1}`,
        description,
      }))
    : found.length
      ? [{value: CAMERA, label: "This computer's camera", description}]
      : [];
  if (chosen && isCamera(chosen) && !choices.some((choice) => choice.value === chosen))
    choices.push(
      chosen === CAMERA
        ? {value: CAMERA, label: "This computer's camera", description}
        : {value: chosen, label: "A camera not found now", description: "Plugged in again, it is found again"},
    );
  return choices;
};
