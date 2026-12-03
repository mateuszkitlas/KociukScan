// `usePartialState`: React's state set a part at a time, with what is derived from it (the page's state: state.ts).
import {useCallback, useMemo, useState} from "react";
import type {URecord} from "../native/utils.ts";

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
  const [state, setState] = useState(() => ({...common, ...union}));
  const set: SetPartialState = useCallback(
    (arg) =>
      setState((prevState) => ({
        ...prevState,
        ...(typeof arg === "function" ? arg({...prevState, ...derive(prevState)}) : arg),
      })),
    [derive],
  );
  return [useMemo(() => ({...state, ...derive(state)}), [state, derive]), set] as const;
}
