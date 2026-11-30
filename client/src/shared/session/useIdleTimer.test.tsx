import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endSession, IDLE_LIMIT_MS, readSession, SESSION_KEY, startSession, takeEndedHere, touchSession, WARNING_MS } from "./session";
import { useHoldSession } from "./useHoldSession";
import { useIdleTimer } from "./useIdleTimer";

const T0 = Date.parse("2026-10-23T01:00:00Z");
const WARN_AT = IDLE_LIMIT_MS - WARNING_MS;

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  startSession(["student", "instructor"], T0);
});

afterEach(() => {
  endSession();
  takeEndedHere();
  localStorage.clear();
  vi.useRealTimers();
});

function setup() {
  const onExpire = vi.fn();
  const view = renderHook(() => useIdleTimer(onExpire));
  return { onExpire, view };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const move = () => act(() => window.dispatchEvent(new MouseEvent("mousemove")));
/** Another tab wrote to the shared record; the browser tells this tab with a storage event. */
const otherTab = (change: () => void) =>
  act(() => {
    change();
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_KEY }));
  });

describe("useIdleTimer", () => {
  it("warns at 4 minutes and signs out at 5, ending the session", () => {
    const { onExpire, view } = setup();
    advance(WARN_AT - 1);
    expect(view.result.current.signOutAt).toBeNull();
    advance(1);
    expect(view.result.current.signOutAt).toBe(T0 + IDLE_LIMIT_MS);
    advance(WARNING_MS - 1);
    expect(onExpire).not.toHaveBeenCalled();
    advance(1);
    expect(onExpire).toHaveBeenCalledExactlyOnceWith("idle");
    expect(readSession()).toBeNull();
  });

  it("starts again from each activity, and writes it for the other tabs", () => {
    const { onExpire, view } = setup();
    advance(3 * 60_000);
    move();
    expect(readSession()?.lastActive).toBe(T0 + 3 * 60_000);
    advance(WARN_AT - 1);
    expect(view.result.current.signOutAt).toBeNull();
    advance(1);
    expect(view.result.current.signOutAt).toBe(T0 + 3 * 60_000 + IDLE_LIMIT_MS);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it("writes the last activity before a pause, so other tabs don't sign out early", () => {
    setup();
    advance(60_000);
    move(); // written at once
    advance(4_000);
    move(); // too soon to write
    expect(readSession()?.lastActive).toBe(T0 + 60_000);
    advance(6_000);
    expect(readSession()?.lastActive).toBe(T0 + 64_000);
  });

  it("ignores activity while warning; Stay signed in closes the warning and starts again", () => {
    const { onExpire, view } = setup();
    advance(WARN_AT);
    move();
    expect(view.result.current.signOutAt).toBe(T0 + IDLE_LIMIT_MS);
    act(() => view.result.current.stay());
    expect(view.result.current.signOutAt).toBeNull();
    expect(readSession()?.lastActive).toBe(T0 + WARN_AT);
    advance(WARNING_MS);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it("closes the warning when another tab is used", () => {
    const { onExpire, view } = setup();
    advance(WARN_AT + 10_000);
    expect(view.result.current.signOutAt).not.toBeNull();
    otherTab(() => touchSession(Date.now()));
    expect(view.result.current.signOutAt).toBeNull();
    advance(WARNING_MS);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it("follows a sign-out: here by its reason, in another tab by Sign out or by the idle clock", () => {
    const here = setup();
    act(() => endSession("manual"));
    expect(here.onExpire).toHaveBeenCalledExactlyOnceWith("manual");
    here.view.unmount();

    startSession(["student"], Date.now());
    const active = setup();
    advance(60_000);
    otherTab(() => localStorage.removeItem(SESSION_KEY));
    expect(active.onExpire).toHaveBeenCalledExactlyOnceWith("manual");
    active.view.unmount();

    startSession(["student"], Date.now());
    const idle = setup();
    advance(WARN_AT + 30_000);
    otherTab(() => localStorage.removeItem(SESSION_KEY));
    expect(idle.onExpire).toHaveBeenCalledExactlyOnceWith("idle");
  });

  it("signs out at once when the tab returns after the limit (a sleeping computer fires timers late)", () => {
    const { onExpire } = setup();
    // The clock jumps without the timers running, as when the computer sleeps.
    vi.setSystemTime(T0 + IDLE_LIMIT_MS + 60_000);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(onExpire).toHaveBeenCalledExactlyOnceWith("idle");
  });

  it("never times out while held, and counts from the end of the hold", () => {
    const { onExpire, view } = setup();
    const hold = renderHook(({ active }) => useHoldSession(active), { initialProps: { active: true } });
    advance(20 * 60_000);
    expect(view.result.current.signOutAt).toBeNull();
    expect(onExpire).not.toHaveBeenCalled();
    hold.rerender({ active: false });
    const released = Date.now();
    advance(WARN_AT);
    expect(view.result.current.signOutAt).toBe(released + IDLE_LIMIT_MS);
    advance(WARNING_MS);
    expect(onExpire).toHaveBeenCalledExactlyOnceWith("idle");
  });

  it("stops listening when unmounted", () => {
    const { onExpire, view } = setup();
    view.unmount();
    advance(IDLE_LIMIT_MS * 2);
    expect(onExpire).not.toHaveBeenCalled();
  });
});
