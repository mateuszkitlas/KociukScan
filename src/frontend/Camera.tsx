// This device's camera as the scanner (a phone's, in the launcher's page). Each photo goes to the computer as it is
// taken, the camera's own JPEG at its full resolution, and comes back as a page (the service adds it).
//
// Where the page may use the camera itself (https: the tunnel; localhost): its picture over the whole screen, a page
// taken with the shutter, or, for "many", one every `delay` seconds (the book's pause, as the scanner's Scan many: the
// page turned in between); the screen stays on meanwhile. Where it may not (plain http: the launcher's address in
// the local network), each photo is taken in the phone's camera app, which a file field opens: the shutter here
// opens it, for "many" once per page.
import {useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {keepAwake} from "../../kit/client/wakeLock.ts";
import {tell} from "../../kit/ui/ask.ts";
import {IconButton} from "../../kit/ui/Button.tsx";
import {useLatest} from "../../kit/ui/useLatest.ts";
import {toError} from "../native/utils.ts";
import {canStream, replacePage} from "./actions.ts";
import {beep} from "./endpoints.ts";
import type {SetState, StatePair} from "./state.ts";
import styles from "./Camera.module.css";

type Mode = NonNullable<StatePair["state"]["camera"]>;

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

/** photos sent to the computer one after another (the pages come in the order they were taken), counted */
const useSend = (set: SetState, camera: Mode) => {
  const [taken, setTaken] = useState(0);
  const [sending, setSending] = useState(0);
  const uploads = useRef(Promise.resolve());
  const send = (file: File) => {
    beep();
    setTaken((n) => n + 1);
    setSending((n) => n + 1);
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
  };
  const counted = (idle: string) => `${taken ? `${taken} taken` : idle}${sending > 0 ? `, ${sending} sending` : ""}`;
  return {send, counted};
};

const Shutter = ({onClick, disabled, children}: {onClick: () => void; disabled?: boolean; children?: string}) => (
  <button
    type="button"
    className={styles.shutter}
    aria-label="Take a photo of the page"
    title="Take a photo of the page"
    disabled={disabled}
    onClick={onClick}
  >
    {children !== undefined && <span>{children}</span>}
  </button>
);

/** the camera's picture in the page */
const LiveCamera = ({state, set, close}: StatePair & {close: () => void}) => {
  const camera = state.camera ?? {mode: "one"};
  const video = useRef<HTMLVideoElement>(null);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [auto, setAuto] = useState(camera.mode === "many");
  const [left, setLeft] = useState<number>();
  const {send, counted} = useSend(set, camera);
  const done = useLatest(close);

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
        done.current();
      });
    const awake = keepAwake("camera");
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
      awake();
    };
  }, [done]);

  const take = useLatest(async () => {
    if (!track || !video.current) return;
    send(new File([await photo(track, video.current)], `photo-${Date.now()}.jpg`, {type: "image/jpeg"}));
    if (camera.mode === "one") done.current();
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

  return (
    <>
      <video ref={video} className={styles.picture} autoPlay playsInline muted />
      <div className={styles.bar}>
        <IconButton icon="close" title="Close the camera" onClick={close} />
        <span className={styles.count}>
          {counted(camera.mode === "many" ? `One every ${delay} s` : "Take the page")}
        </span>
        {camera.mode === "many" && (
          <IconButton
            icon={auto ? "pause" : "play"}
            title={auto ? "Pause: no photo until it goes on" : `Go on: a photo every ${delay} s`}
            pressed={auto}
            onClick={() => setAuto(!auto)}
          />
        )}
        <Shutter disabled={!track} onClick={() => void take.current()}>
          {countdown === undefined ? undefined : String(countdown)}
        </Shutter>
      </div>
    </>
  );
};

/** each photo taken in the phone's camera app (a page on plain http may not show the camera itself) */
const AppCamera = ({state, set, close}: StatePair & {close: () => void}) => {
  const camera = state.camera ?? {mode: "one"};
  const input = useRef<HTMLInputElement>(null);
  const {send, counted} = useSend(set, camera);
  const open = () => input.current?.click();
  // at once, in the press that opened this (a browser opens the camera app only for a press, and it is still one)
  useEffect(() => input.current?.click(), []);
  return (
    <>
      <div className={styles.away}>
        <p>
          {camera.mode === "many"
            ? "Each page in the camera app: the shutter below opens it again."
            : "The camera app takes the page."}
        </p>
        <p className={styles.why}>
          On this address (http, not https) the page cannot show the camera itself; through the tunnel (https) it can.
        </p>
      </div>
      <div className={styles.bar}>
        <IconButton icon="close" title={camera.mode === "many" ? "Done" : "Close the camera"} onClick={close} />
        <span className={styles.count}>{counted(camera.mode === "many" ? "Page by page" : "Take the page")}</span>
        <Shutter onClick={open} />
      </div>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          send(file);
          if (camera.mode === "one") close();
        }}
      />
    </>
  );
};

export const Camera = (props: StatePair) => {
  const close = () => props.set({kind: "nothing", camera: undefined});
  return createPortal(
    <div className={styles.camera} data-area="camera">
      {canStream() ? <LiveCamera {...props} close={close} /> : <AppCamera {...props} close={close} />}
    </div>,
    document.body,
  );
};
