// This device's camera as the scanner (a phone's, in the launcher's page): its picture over the whole screen; a page
// taken with the shutter, or, for "many", one every `delay` seconds (the book's pause, as the scanner's Scan many:
// the page turned in between). Each photo goes to the computer as it is taken, the camera's own JPEG at its full
// resolution, and comes back as a page (the service adds it). The screen stays on meanwhile.
import {useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {keepAwake} from "../../kit/client/wakeLock.ts";
import {tell} from "../../kit/ui/ask.ts";
import {IconButton} from "../../kit/ui/Button.tsx";
import {useLatest} from "../../kit/ui/useLatest.ts";
import {toError} from "../native/utils.ts";
import {replacePage} from "./actions.ts";
import {beep} from "./endpoints.ts";
import type {StatePair} from "./state.ts";
import styles from "./Camera.module.css";

/** a photo at the camera's full resolution where the browser can take one (Chrome), else the picture's frame */
const photo = async (track: MediaStreamTrack, video: HTMLVideoElement): Promise<Blob> => {
  if (typeof ImageCapture === "function") {
    try {
      const capture = new ImageCapture(track);
      const {imageWidth, imageHeight} = await capture.getPhotoCapabilities();
      return await capture.takePhoto({imageWidth: imageWidth?.max, imageHeight: imageHeight?.max});
    } catch {
      // a frame of the picture instead
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d")?.drawImage(video, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The camera gave no picture"))),
      "image/jpeg",
      0.95,
    ),
  );
};

export const Camera = ({state, set}: StatePair) => {
  const camera = state.camera ?? {mode: "one"};
  const video = useRef<HTMLVideoElement>(null);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [auto, setAuto] = useState(camera.mode === "many");
  const [left, setLeft] = useState<number>();
  const [taken, setTaken] = useState(0);
  const [sending, setSending] = useState(0);
  const uploads = useRef(Promise.resolve());
  const close = useLatest(() => set({kind: "nothing", camera: undefined}));

  // the back camera, as sharp as it gives; the screen kept on
  useEffect(() => {
    let stream: MediaStream | undefined;
    let gone = false;
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: {facingMode: {ideal: "environment"}, width: {ideal: 4096}, height: {ideal: 4096}},
      })
      .then((opened) => {
        stream = opened;
        if (gone) return opened.getTracks().forEach((t) => t.stop());
        if (video.current) video.current.srcObject = opened;
        setTrack(opened.getVideoTracks()[0]);
      })
      .catch((e) => {
        void tell(`The camera did not open: ${toError(e).message}`, {title: "Camera"});
        close.current();
      });
    const awake = keepAwake("camera");
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
      awake();
    };
  }, [close]);

  const take = useLatest(async () => {
    if (!track || !video.current) return;
    beep();
    const file = new File([await photo(track, video.current)], `photo-${Date.now()}.jpg`, {type: "image/jpeg"});
    setTaken((n) => n + 1);
    setSending((n) => n + 1);
    // one after another, so the pages come in the order they were taken; the next photo is not held up meanwhile
    uploads.current = uploads.current.then(async () => {
      try {
        const [page] = await set.upload([file]);
        if (camera.replace !== undefined && page) replacePage(set, camera.replace, page);
      } catch {
        // told by upload
      } finally {
        setSending((n) => n - 1);
      }
    });
    if (camera.mode === "one") close.current();
  });

  // "many": a photo every `delay` seconds (at least one), counted down
  const delay = Math.max(1, state.book.delay);
  useEffect(() => {
    if (!auto || !track) return;
    let seconds = delay;
    const shown = setTimeout(() => setLeft(seconds));
    const timer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        void take.current();
        seconds = delay;
      }
      setLeft(seconds);
    }, 1000);
    return () => {
      clearTimeout(shown);
      clearInterval(timer);
    };
  }, [auto, track, delay, take]);
  const countdown = auto && track ? left : undefined;

  return createPortal(
    <div className={styles.camera} data-area="camera">
      <video ref={video} className={styles.picture} autoPlay playsInline muted />
      <div className={styles.bar}>
        <IconButton icon="close" title="Close the camera" onClick={() => close.current()} />
        <span className={styles.count}>
          {taken ? `${taken} taken` : camera.mode === "many" ? `One every ${delay} s` : "Take the page"}
          {sending > 0 && `, ${sending} sending`}
        </span>
        {camera.mode === "many" && (
          <IconButton
            icon={auto ? "pause" : "play"}
            title={auto ? "Pause: no photo until it goes on" : `Go on: a photo every ${delay} s`}
            pressed={auto}
            onClick={() => setAuto(!auto)}
          />
        )}
        <button
          type="button"
          className={styles.shutter}
          aria-label="Take a photo of the page"
          title="Take a photo of the page"
          disabled={!track}
          onClick={() => void take.current()}
        >
          {countdown !== undefined && <span>{countdown}</span>}
        </button>
      </div>
    </div>,
    document.body,
  );
};
