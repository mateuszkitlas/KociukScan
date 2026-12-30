// Small helpers shared by the service, the server and the page, free of Node and the DOM so each host can import them:
// types, safe parsing, arrays reordered, the page files' names, the bridge's channels typed from the endpoints.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyFun = (...args: any[]) => any;
export type SRecord<T> = Record<string, T>;
export type URecord = SRecord<unknown>;
export const satisfies = <T>(t: T) => t;

export const safe =
  <F extends AnyFun, T>(f: F, onError: (err: Error) => T) =>
  (...args: Parameters<F>): ReturnType<F> | T => {
    try {
      return f(...args);
    } catch (e) {
      return onError(toError(e));
    }
  };

export function jsonSafeParse<T>(text: string): T | undefined;
export function jsonSafeParse<T>(text: string, defaultValue: T): T;
export function jsonSafeParse<T>(text: string, defaultValue?: T) {
  return safe(
    () => JSON.parse(text) as T,
    () => defaultValue,
  )();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const pick = <T extends SRecord<any>, K extends keyof T & string>(t: T, keys: K[]) =>
  Object.fromEntries(keys.filter((k) => k in t).map((k) => [k, t[k]] as [K, T[K]])) as Pick<T, K>;

export const arrayGet = <T>(arr: T[], index?: number) => (index === undefined ? undefined : arr[index]);

export const validIndex = (arr: unknown[], index: number) =>
  index < 0 ? 0 : arr.length <= index ? arr.length - 1 : index;

export const idToPng = (tmpPath: string, id: number) => `${tmpPath}/${id}.png`;
export const idToThumbnail = (tmpPath: string, id: number) => `${tmpPath}/${id}.thumb.jpg`;
export const idToView = (tmpPath: string, id: number) => `${tmpPath}/${id}.view.jpg`;

/** all a page's files: its image, its thumbnail, its copy for the screen */
export const pageFiles = (tmpPath: string, id: number) =>
  [idToPng, idToThumbnail, idToView].map((path) => path(tmpPath, id));

/** where the server gives the pages' files, by the names they have on its disk */
export const PAGES_ROUTE = "/api/pages";

/** a path on this computer as an address the page can load (Windows' too: C:\book → file:///C:/book) */
export const fileUrl = (path: string) => {
  const [, drive = "", rest] = path.match(/^([a-z]:)?(.*)$/is) as RegExpMatchArray;
  const parts = (drive ? rest.replaceAll("\\", "/") : rest).split("/");
  return `file://${drive && `/${drive}`}${parts.map(encodeURIComponent).join("/")}`;
};

export const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, 1000 * seconds));

interface TypeByTypeof {
  string: string;
  boolean: boolean;
  number: number;
  undefined: undefined;
  object: object;
}

export function has<K extends string, T extends keyof TypeByTypeof>(
  o: unknown,
  property: K,
  type: T,
): o is Record<K, TypeByTypeof[T]>;
export function has<K extends string>(o: unknown, property: K): o is Record<K, unknown>;
export function has<K extends string, T extends keyof TypeByTypeof>(
  o: unknown,
  property: K,
  type?: T,
): o is Record<K, TypeByTypeof[T]> {
  return (
    !!o && typeof o === "object" && property in o && (type ? typeof (o as Record<K, unknown>)[property] === type : true)
  );
}

export function toError(o: unknown): Error {
  return o instanceof Error
    ? o
    : typeof o === "string"
      ? new Error(o)
      : has(o, "message", "string")
        ? new Error(o.message)
        : has(o, "error")
          ? toError(o.error)
          : new Error(`Unknown error ${o}`);
}

/** Shallow equality of two objects' own enumerable properties. */
export const shallowEqual = <T extends object>(a: T, b: T) => {
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every((k) => Object.is(a[k], b[k]));
};

export const calcScale = (window: {width: number; height: number}, original: {width: number; height: number}) =>
  Math.min(window.width / original.width, window.height / original.height);

type ChannelFun<T> = (ch: string, ...args: unknown[]) => T;

export const genInvoke =
  <E extends SRecord<AnyFun>>(invoke: ChannelFun<Promise<unknown>>) =>
  <K extends string & keyof E>(channel: K, ...args: Parameters<E[K]>) =>
    invoke(channel, ...args) as Promise<Awaited<ReturnType<E[K]>>>;

export const genBroadcast =
  <E extends SRecord<AnyFun>>(broadcast: ChannelFun<void>) =>
  <K extends string & keyof E>(channel: K, ...args: Parameters<E[K]>) =>
    broadcast(channel, ...args);

export const registerEndpoints = ({
  add,
  endpoints,
  remove,
}: {
  add: (ch: string, listener: AnyFun) => void;
  remove?: (ch: string, listener: AnyFun) => void;
  endpoints: SRecord<AnyFun>;
}) => {
  const fs = Object.entries(endpoints).map(([k, v]) => [k, (_ev: unknown, ...args: unknown[]) => v(...args)] as const);
  fs.forEach((x) => add(...x));
  return () => remove && fs.forEach((x) => remove(...x));
};

/** the array with its item at `from` put at `to`, the ones between moved over (out of bounds: as it is) */
export const moveItem = <T>(arr: readonly T[], from: number, to: number): T[] => {
  if (from === to || !(from in arr) || !(to in arr)) return [...arr];
  const moved = arr.filter((_, i) => i !== from);
  moved.splice(to, 0, arr[from]);
  return moved;
};

/** where the item at `index` is once the one at `from` is put at `to` (moveItem) */
export const movedIndex = (index: number, from: number, to: number) =>
  index === from ? to : from < index && index <= to ? index - 1 : to <= index && index < from ? index + 1 : index;
