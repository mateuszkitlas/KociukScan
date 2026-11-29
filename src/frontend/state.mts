import { Book, Color, Page } from "../native/types.mjs";
import { State } from "../native/state.mjs";
import { usePartialState } from "./react.mjs";
import { InitProps, invoke } from "./utils.mjs";
import { arrayGet, satisfies, validIndex } from "../native/utils.mjs";
import { useMemo } from "react";

export type StatePair = { state: X[0]; set: X[1] };
export type SetState = X[1];
type X = ReturnType<typeof useKociukState>;

const derive = (state: State) => {
  const fullPages = State.fullPages(state.book.pages, state.cPageIdx);
  return {
    fullPages,
    cPageFull: arrayGet(fullPages, state.cPageIdx),
  };
};

type Crop = { x: number; y: number; width: number; height: number };

export const useKociukState = (props: InitProps) => {
  const [state, set] = usePartialState(
    satisfies<State.Common>({
      allowPageResize: false,
      ...props,
    }),
    satisfies<State.Union>({ kind: "nothing" }),
    derive,
  );
  type SState = typeof state;
  return [
    state,
    useMemo(() => {
      const book = (arg: Partial<Book> | ((book: Book, state: SState) => Partial<Book>)) =>
        set(rs => ({
          book: { ...rs.book, ...(typeof arg === "function" ? arg(rs.book, rs) : arg) },
        }));
      const setPages = (f: (pages: Page[], state: SState) => Page[]) =>
        book((_, rs) => ({ pages: f(rs.book.pages, rs) }));
      /** Pages with new props for the current page, which then stops inheriting them. */
      const withCurrentProps = (rs: SState, f: (props: Page.Props) => Partial<Page.Props>) => {
        const page = rs.cPageFull;
        return page
          ? rs.book.pages.with(page.idx, {
              ...rs.book.pages[page.idx],
              props: { ...page.props, ...f(page.props) },
            })
          : rs.book.pages;
      };
      const duplicate = (pages: Page[], idx: number) => [
        ...pages.slice(0, idx + 1),
        ...pages.slice(idx),
      ];
      return Object.assign(set, {
        invoke: invoke(message => set({ modal: { kind: "error", message } })),
        current: {
          rotate: (deltaDeg: number) =>
            setPages((_, rs) => withCurrentProps(rs, p => ({ rotate: p.rotate + deltaDeg }))),
          move: (deltaX: number, deltaY: number) =>
            setPages((_, rs) => withCurrentProps(rs, p => ({ x: p.x + deltaX, y: p.y + deltaY }))),
          /** Moves the crop frame on the current page, and resizes it for the whole book. */
          crop: ({ x, y, width, height }: Partial<Crop>) =>
            book((b, rs) => ({
              width: width ?? b.width,
              height: height ?? b.height,
              pages: withCurrentProps(rs, p => ({ x: x ?? p.x, y: y ?? p.y })),
            })),
          nextPrevPage: (deltaIndex: number) =>
            set(rs => ({
              cPageIdx:
                rs.cPageIdx === undefined
                  ? undefined
                  : validIndex(rs.book.pages, rs.cPageIdx + deltaIndex),
            })),
          duplicate: () =>
            setPages((pages, rs) => (rs.cPageFull ? duplicate(pages, rs.cPageFull.idx) : pages)),
        },
        book: Object.assign(book, {
          color: (c: Partial<Color>) =>
            book(prevBook => ({ ...prevBook, color: { ...prevBook.color, ...c } })),
        }),
        pages: Object.assign(setPages, {
          del: (idx: number) => setPages(pages => pages.filter((_, i) => i !== idx)),
          duplicate: (idx: number) => setPages(pages => duplicate(pages, idx)),
        }),
      });
    }, [set]),
  ] as const;
};
