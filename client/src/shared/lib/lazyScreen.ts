import { lazy, type ComponentType } from "react";

/** Long enough for a page that is being left to go away, and for `navigator.onLine` to catch up. */
const RETRY_AFTER_MS = 300;
const RELOADED_KEY = "tmcc-reloaded-for-update";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const online = () => new Promise<void>((resolve) => window.addEventListener("online", () => resolve(), { once: true }));

/**
 * Loads a part of the app that is split into its own file, and survives a failed load (L-147):
 * - it tries again after a moment, since a load can be cut off by leaving the page;
 * - offline, it waits for the connection. Reloading then would lose the page the reader still has;
 * - online and failing twice, the file is gone: a deploy replaced it under an open tab (L-033).
 *   The tab reloads once for the new version, and the promise stays open until it does.
 */
export async function loadPart<T>(load: () => Promise<T>, reload: () => void = () => window.location.reload()): Promise<T> {
  for (;;) {
    try {
      return await load();
    } catch {
      await wait(RETRY_AFTER_MS);
    }
    if (!navigator.onLine) {
      await online();
      continue;
    }
    try {
      return await load();
    } catch (error) {
      if (!navigator.onLine) continue;
      if (sessionStorage.getItem(RELOADED_KEY)) throw error;
      sessionStorage.setItem(RELOADED_KEY, "1");
      reload();
      return new Promise<T>(() => undefined);
    }
  }
}

/** `React.lazy` for every screen of the app: see `loadPart`. Its Suspense fallback shows meanwhile. */
// `any` as in React.lazy's own signature: a component of any props.
export const lazyScreen = <T extends ComponentType<any>>(load: () => Promise<{ default: T }>) => lazy(() => loadPart(load));
