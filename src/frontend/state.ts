// The page's state and what changes it (`useKociukState`): the book and its pages (put in another order), the page
// shown (turned, moved, cropped, duplicated, deleted), the colour, the scanner; what goes on (scanning, importing,
// exporting). The book is sent to the service as it changes (endpoints.ts).
import type {Book, Color, Page, PageProps, Perspective} from "../native/types.ts";
import {fullPages as toFullPages, type State, type StateCommon, type StateUnion} from "../native/state.ts";
import {usePartialState} from "./react.ts";
import {backend, type InitProps, invoke, ToldError} from "./backend.ts";
import {arrayGet, movedIndex, moveItem, satisfies, toError, validIndex} from "../native/utils.ts";
import {useMemo} from "react";
import {tell} from "../../kit/ui/ask.ts";
import {isPhone} from "../../kit/ui/device.ts";
import {hasCamera} from "./actions.ts";
import {CAMERA} from "./cameras.ts";
import type {ImportSource} from "../native/stats.ts";

export type StatePair = {state: X[0]; set: X[1]};
export type SetState = X[1];
type X = ReturnType<typeof useKociukState>;

const derive = (state: State) => {
  const fullPages = toFullPages(state.book.pages, state.cPageIdx);
  return {
    fullPages,
    cPageFull: arrayGet(fullPages, state.cPageIdx),
  };
};

type Crop = {x: number; y: number; width: number; height: number};

export const useKociukState = (props: InitProps) => {
  const [state, set] = usePartialState(
    satisfies<StateCommon>({
      allowPageResize: false,
      // a phone scans with its camera
      device: isPhone() && hasCamera() ? CAMERA : undefined,
      ...props,
    }),
    satisfies<StateUnion>({kind: "nothing"}),
    derive,
  );
  type SState = typeof state;
  return [
    state,
    useMemo(() => {
      const book = (arg: Partial<Book> | ((book: Book, state: SState) => Partial<Book>)) =>
        set((rs) => ({
          book: {...rs.book, ...(typeof arg === "function" ? arg(rs.book, rs) : arg)},
        }));
      const setPages = (f: (pages: Page[], state: SState) => Page[]) =>
        book((_, rs) => ({pages: f(rs.book.pages, rs)}));
      /** Pages with new props for the current page, which then stops inheriting them. */
      const withCurrentProps = (rs: SState, f: (props: PageProps) => Partial<PageProps>) => {
        const page = rs.cPageFull;
        return page
          ? rs.book.pages.with(page.idx, {
              ...rs.book.pages[page.idx],
              props: {...page.props, ...f(page.props)},
            })
          : rs.book.pages;
      };
      const duplicate = (pages: Page[], idx: number) => [...pages.slice(0, idx + 1), ...pages.slice(idx)];
      const report = (message: string) => void tell(message, {title: "Error"});
      return Object.assign(set, {
        invoke: invoke(report),
        /** files' pages imported (picked, dropped, photographed); what goes wrong is told */
        upload: (files: File[], from?: ImportSource) =>
          backend()
            .importFiles(files, from)
            .catch((e) => {
              const message = toError(e).message;
              report(message);
              throw new ToldError(message);
            }),
        current: {
          rotate: (deltaDeg: number) =>
            setPages((_, rs) => withCurrentProps(rs, (p) => ({rotate: p.rotate + deltaDeg}))),
          move: (deltaX: number, deltaY: number) =>
            setPages((_, rs) => withCurrentProps(rs, (p) => ({x: p.x + deltaX, y: p.y + deltaY}))),
          /** Moves the crop frame on the current page, and resizes it for the whole book. */
          crop: ({x, y, width, height}: Partial<Crop>) =>
            book((b, rs) => ({
              width: width ?? b.width,
              height: height ?? b.height,
              pages: withCurrentProps(rs, (p) => ({x: x ?? p.x, y: y ?? p.y})),
            })),
          nextPrevPage: (deltaIndex: number) =>
            set((rs) => ({
              cPageIdx: rs.cPageIdx === undefined ? undefined : validIndex(rs.book.pages, rs.cPageIdx + deltaIndex),
            })),
          duplicate: () => setPages((pages, rs) => (rs.cPageFull ? duplicate(pages, rs.cPageFull.idx) : pages)),
          /** the current page straightened (none: as it came); its own, not inherited, and the marking done */
          straighten: (perspective?: Perspective) =>
            set((rs) => {
              const page = rs.cPageFull;
              if (!page) return {perspective: false};
              const kept: Page = {...rs.book.pages[page.idx], perspective};
              if (!perspective) delete kept.perspective;
              const pages = rs.book.pages.with(page.idx, kept);
              return {book: {...rs.book, pages}, perspective: false};
            }),
        },
        book: Object.assign(book, {
          color: (c: Partial<Color>) => book((prevBook) => ({...prevBook, color: {...prevBook.color, ...c}})),
        }),
        pages: Object.assign(setPages, {
          del: (idx: number) => setPages((pages) => pages.filter((_, i) => i !== idx)),
          duplicate: (idx: number) => setPages((pages) => duplicate(pages, idx)),
          /** the page at `from` put at `to` (dragged in the page list), the page shown still shown */
          move: (from: number, to: number) =>
            set((rs) => ({
              book: {...rs.book, pages: moveItem(rs.book.pages, from, to)},
              cPageIdx: rs.cPageIdx === undefined ? undefined : movedIndex(rs.cPageIdx, from, to),
            })),
        }),
      });
    }, [set]),
  ] as const;
};
