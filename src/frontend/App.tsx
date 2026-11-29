import { useEffect } from "react";
import { MiniPage } from "./MiniPage.js";
import { Buttons } from "./toolbar.js";
import { CurrentPage } from "./page.js";
import { useMainPageSize, offset } from "./offset.mjs";
import { Modal, ModalYesNo } from "./modal.js";
import { Settings } from "./Settings/Settings.js";
import { ImportPages } from "./ImportPages.js";
import { InitProps } from "./utils.mjs";
import { registerRendererEndpoints } from "./endpoints.js";
import { StatePair, useKociukState } from "./state.mjs";
import { useKeyboardShortcuts } from "./keyboard.mjs";
import { Color } from "../native/types.mjs";

const Modals = ({ state, set }: StatePair) => {
  const statePair = { state, set };
  switch (state.modal?.kind) {
    case undefined:
      return null;
    case "deletePage": {
      const idx = state.modal.pageIdx;
      return (
        <ModalYesNo
          onYes={() => {
            set.pages.del(idx);
            set({ cPageIdx: undefined, modal: undefined });
          }}
          onClose={() => set({ modal: undefined })}
          children="Are you sure?"
        />
      );
    }
    case "error":
      return (
        <Modal
          title="Error"
          onClose={() => set({ modal: undefined })}
          children={state.modal.message}
        />
      );
    case "reScanPage": {
      const index = state.modal.pageIdx;
      return (
        <ModalYesNo
          onYes={async () => {
            set({ kind: "scanning one", modal: undefined });
            try {
              const page = await set.invoke("scanOne", state.device);
              set.pages(pages => pages.with(index, page));
            } finally {
              set({ kind: "nothing" });
            }
          }}
          onClose={() => set({ modal: undefined })}
          children="Are you sure you want to scan this page again?"
        />
      );
    }
    case "settings": {
      const modal = state.modal;
      const closeModalModal = () => set({ modal: { ...modal, modal: undefined } });
      switch (modal.modal?.kind) {
        case "deleteProject":
          return (
            <ModalYesNo
              onYes={() => set.book({ pages: [] })}
              onClose={closeModalModal}
              children="Are you sure?"
            />
          );
        case "importPages":
          return (
            <Modal onClose={closeModalModal} title="Import pages">
              <ImportPages {...statePair} />
            </Modal>
          );
        case undefined:
          return (
            <Modal title="Settings" onClose={() => set({ modal: undefined })}>
              <Settings {...statePair} modal={modal} />
            </Modal>
          );
      }
    }
  }
};

export const App = (props: InitProps) => {
  const [state, set] = useKociukState(props);
  const statePair = { state, set };
  useEffect(() => registerRendererEndpoints(set), [set]);
  useEffect(() => void set.invoke("setBook", state.book), [state.book, set]);
  useKeyboardShortcuts(set);
  const { book, tmpPath } = state;

  return (
    <>
      <Buttons {...statePair} />
      <div style={{ width: offset.x, height: useMainPageSize().height, overflowY: "scroll" }}>
        {state.fullPages.map(p => (
          <MiniPage
            key={`${p.id}-${p.idx}`}
            page={p}
            tmpPath={tmpPath}
            width={book.width}
            height={book.height}
            contrast={Color.merge(p, book).contrast}
            set={set}
          />
        ))}
      </div>
      <CurrentPage page={state.cPageFull} {...statePair} />
      <Modals {...statePair} />
    </>
  );
};
