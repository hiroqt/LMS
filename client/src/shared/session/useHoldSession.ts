import { useEffect } from "react";
import { touchSession } from "./session";

/** While held, the session counts as active this often: well inside the 4 minutes before the warning. */
export const HOLD_EVERY_MS = 30_000;

/**
 * Keeps the session from timing out while `active` (D-078): someone in a live meeting, or waiting on
 * its page for it to start, is there even when they don't touch anything. The idle clock starts
 * again from the moment the hold ends.
 */
export function useHoldSession(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    touchSession();
    const id = setInterval(() => touchSession(), HOLD_EVERY_MS);
    return () => {
      clearInterval(id);
      touchSession();
    };
  }, [active]);
}
