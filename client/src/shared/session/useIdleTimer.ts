import { useCallback, useEffect, useRef, useState } from "react";
import { endSession, IDLE_LIMIT_MS, readSession, subscribeSession, takeEndedHere, touchSession, WARNING_MS, WRITE_EVERY_MS, type SignOutReason } from "./session";

/**
 * What counts as someone being there (D-078). Scrolls inside any element reach the window while
 * capturing. `input` covers dictation and autofill, which type without keys.
 */
const ACTIVITY_EVENTS = ["mousemove", "pointerdown", "keydown", "input", "wheel", "touchstart", "scroll"] as const;

export interface IdleTimer {
  /** When the warning shows: the moment the sign-out happens. Null while there is no warning. */
  signOutAt: number | null;
  /** "Stay signed in": counts as activity now and closes the warning. */
  stay: () => void;
}

/**
 * The idle clock for this tab (D-078). Activity in any tab moves the shared record's time; the tab
 * keeps one timer for the next checkpoint and rereads the record when it fires, since another tab
 * may have been used. At 4 minutes it shows the warning, and at 5 it ends the session and calls
 * `onExpire("idle")`. A session ended any other way (Sign out here or in another tab) calls
 * `onExpire` too, with its reason.
 * While the warning shows, only `stay` counts as activity, so the warning can't vanish unread.
 */
export function useIdleTimer(onExpire: (reason: SignOutReason) => void): IdleTimer {
  const [signOutAt, setSignOutAt] = useState<number | null>(null);
  const expire = useRef(onExpire);
  const stayRef = useRef<() => void>(() => {});

  useEffect(() => {
    expire.current = onExpire;
  });

  useEffect(() => {
    const start = readSession()?.lastActive ?? Date.now();
    let local = start; // this tab's last activity
    let written = start; // the last time this tab wrote to the record
    let known = start; // the last activity this tab knew of, from any tab
    let warned = false;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let trailing: ReturnType<typeof setTimeout> | undefined;

    const finish = (reason: SignOutReason, end: boolean) => {
      done = true;
      clearTimeout(timer);
      clearTimeout(trailing);
      if (end) {
        endSession(reason);
        takeEndedHere();
      }
      expire.current(reason);
    };

    const schedule = () => {
      if (done) return;
      clearTimeout(timer);
      const now = Date.now();
      const session = readSession();
      if (!session) {
        // Ended by Sign out in this tab, or in another tab: by its idle clock when ours was near the
        // limit too, otherwise by Sign out.
        finish(takeEndedHere() ?? (warned || now - known >= IDLE_LIMIT_MS - WARNING_MS ? "idle" : "manual"), false);
        return;
      }
      known = Math.max(local, session.lastActive);
      const idle = now - known;
      if (idle >= IDLE_LIMIT_MS) {
        finish("idle", true);
      } else if (idle >= IDLE_LIMIT_MS - WARNING_MS) {
        warned = true;
        setSignOutAt(known + IDLE_LIMIT_MS);
        timer = setTimeout(schedule, known + IDLE_LIMIT_MS - now);
      } else {
        warned = false;
        setSignOutAt(null);
        timer = setTimeout(schedule, known + IDLE_LIMIT_MS - WARNING_MS - now);
      }
    };

    const write = (at: number) => {
      written = at;
      touchSession(at);
    };

    const record = () => {
      if (done || warned) return;
      const now = Date.now();
      local = now;
      if (now - written >= WRITE_EVERY_MS) write(now);
      // The last activity before a pause still reaches the record, so other tabs don't sign out early.
      else trailing ??= setTimeout(() => {
        trailing = undefined;
        if (!done && local > written) write(local);
      }, written + WRITE_EVERY_MS - now);
    };

    stayRef.current = () => {
      if (done) return;
      warned = false;
      local = Date.now();
      write(local);
      schedule();
    };

    const unsubscribe = subscribeSession(schedule);
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, record, { capture: true, passive: true });
    // Background tabs and a computer waking from sleep fire timers late: look again on return.
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      done = true;
      clearTimeout(timer);
      clearTimeout(trailing);
      unsubscribe();
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, record, { capture: true });
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);

  const stay = useCallback(() => stayRef.current(), []);
  return { signOutAt, stay };
}
