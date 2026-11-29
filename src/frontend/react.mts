import { MouseEventHandler, useCallback, useMemo, useState } from "react";
import { Falsy, SRecord, URecord, notFalsy } from "../native/utils.mjs";

/**
 * Like useState, but `set` merges a partial state, and the state carries values `derive` computes
 * from it. `derive` must be a pure function defined outside the component; `set` never changes.
 */
export function usePartialState<C extends URecord, U extends URecord, M extends URecord>(
  common: C,
  union: U,
  derive: (state: C & U) => M,
) {
  type X<A, B> = (Partial<A> & B) | Partial<A>;
  type SetPartialState = (arg: X<C, U> | ((prevState: C & U & M) => X<C, U>)) => void;
  const [state, setState] = useState(() => ({ ...common, ...union }));
  const set: SetPartialState = useCallback(
    arg =>
      setState(prevState => ({
        ...prevState,
        ...(typeof arg === "function" ? arg({ ...prevState, ...derive(prevState) }) : arg),
      })),
    [derive],
  );
  return [useMemo(() => ({ ...state, ...derive(state) }), [state, derive]), set] as const;
}

export const mouse =
  (f: () => void): MouseEventHandler =>
  ev => {
    ev.stopPropagation();
    f();
  };

export const className = (...args: (SRecord<boolean | Falsy> | string | Falsy)[]) => ({
  className: args
    .filter(notFalsy)
    .flatMap((x): string[] =>
      typeof x === "string"
        ? [x]
        : Object.entries(x)
            .filter(([_, v]) => v)
            .map(([k]) => k),
    )
    .join(" "),
});
