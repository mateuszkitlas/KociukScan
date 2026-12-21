// A Split's shares (ui/Split.tsx), pure for the unit tests.

/** shares with the line after place `index` moved by `delta` (a share of the whole): the two places beside it
 * trade, neither below `min` */
export const moveShare = (shares: readonly number[], index: number, delta: number, min: number): number[] => {
  const next = [...shares];
  const pair = shares[index] + shares[index + 1];
  const floor = Math.min(min, pair / 2);
  const first = Math.max(floor, Math.min(pair - floor, shares[index] + delta));
  next[index] = first;
  next[index + 1] = pair - first;
  return next;
};
