// Parts of the app's code loaded when first wanted, tried again after a load that failed. Apart from errors.ts, which
// the server imports: this one shows a notice (ui/notify.ts and its CSS, which Vite's config loading cannot bundle).
import {createElement, lazy, type ComponentType, type LazyExoticComponent, type ReactNode} from "react";
import {notify} from "../ui/notify.ts";
import {codeNotLoaded, reloadForCode} from "./errors.ts";

/**
 * a part of the app's code loaded when first wanted, kept once it came: one that did not come (a build replaced its
 * file, the tunnel dropped it) is not kept, so the next use tries again. Code that did not load reloads the page;
 * held (something plays), it offers the reload instead and the promise fails for its caller.
 *
 *   const host = importCode(() => import("./askHost.tsx"));
 *   void host().then(({mountAsks}) => …);
 */
export const importCode = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let kept: Promise<T> | null = null;
  return () =>
    (kept ??= load().catch((error: unknown) => {
      kept = null;
      return codeFailed(error);
    }));
};

/** what follows a load that failed: a reload when it is code missing (the page goes, the promise waits for it) */
const codeFailed = (error: unknown): Promise<never> => {
  if (!codeNotLoaded(error instanceof Error ? error.message : String(error))) return Promise.reject(error);
  if (reloadForCode()) return new Promise(() => {});
  notify("There is a new version: reload", {}, {icon: "loop", title: "Reload", run: () => location.reload()});
  return Promise.reject(error);
};

/**
 * React's `lazy` that a load which failed does not break for good (`lazy` keeps the failure and throws it at each
 * render): the code missing reloads the page as `importCode`; held, nothing is drawn and the next render tries again
 *
 *   const Editor = lazyCode(async () => ({default: (await import("./Editor.tsx")).Editor}));   // `.then` infers no props
 */
export const lazyCode = <P extends object>(
  load: () => Promise<{default: (props: P) => ReactNode}>,
): ComponentType<P> => {
  const nothing: ComponentType<P> = () => null;
  const make = (): LazyExoticComponent<ComponentType<P>> =>
    lazy<ComponentType<P>>(() =>
      load().catch((error: unknown) =>
        codeFailed(error).catch(() => {
          current = make();
          return {default: nothing};
        }),
      ),
    );
  let current = make();
  return (props: P) => createElement(current, props);
};
