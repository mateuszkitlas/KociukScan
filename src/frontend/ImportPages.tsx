import {useEffect, useRef, useState} from "react";
import {tell} from "../../kit/ui/ask.ts";
import {Button} from "../../kit/ui/Button.tsx";
import {toError} from "../native/utils.ts";
import type {StatePair} from "./state.ts";
import styles from "./ImportPages.module.css";

const isPdf = (file: File) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

/** Drop zone and file picker that adds images, or every page of a PDF, as pages. */
export const ImportPages = ({state, set}: StatePair) => {
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const cancelled = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  const addPages = async (pngs: ArrayBuffer[]) => {
    const pages = await set.invoke(
      "scanFromFiles",
      pngs.map((png) => new Uint8Array(png)),
    );
    set.pages((prev) => [...prev, ...pages]);
    return pages.length;
  };

  const addFiles = async (list: FileList) => {
    if (busy) return;
    const files = Array.from(list);
    setBusy(true);
    let added = 0;
    try {
      const images = files.filter((f) => !isPdf(f));
      if (images.length) {
        setStatus(`Importing ${images.length === 1 ? "1 image" : `${images.length} images`}…`);
        added += await addPages(await Promise.all(images.map((f) => f.arrayBuffer())));
      }
      const pdfs = files.filter(isPdf);
      if (pdfs.length) {
        // pdf.js is big: loaded the first time a PDF comes
        const {pdfToPngs} = await import("./pdfImport.ts");
        for (const pdf of pdfs) {
          for await (const {number, count, png} of pdfToPngs(await pdf.arrayBuffer(), state.book.dpi)) {
            if (cancelled.current) return;
            setStatus(`${pdf.name}: page ${number} of ${count}`);
            added += await addPages([png]);
          }
        }
      }
      if (!cancelled.current) setStatus(`Imported ${added === 1 ? "1 page" : `${added} pages`}.`);
    } catch (e) {
      if (cancelled.current) return;
      setStatus(undefined);
      void tell(toError(e).message, {title: "Import failed"});
    } finally {
      if (!cancelled.current) setBusy(false);
    }
  };

  return (
    <>
      <div
        className={styles.drop}
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void addFiles(e.dataTransfer.files);
        }}
      >
        {busy ? status : "Drop images or a PDF here"}
      </div>
      <div className={styles.pick}>
        <Button disabled={busy} onClick={() => picker.current?.click()}>
          Choose files
        </Button>
        <input
          ref={picker}
          hidden
          type="file"
          multiple
          accept="image/*,application/pdf,.pdf"
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {!busy && status}
      </div>
    </>
  );
};
