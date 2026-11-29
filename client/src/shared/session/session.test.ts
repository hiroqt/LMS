import { afterEach, describe, expect, it, vi } from "vitest";
import {
  endSession, IDLE_LIMIT_MS, parseSession, readSession, SESSION_KEY, sessionState, startSession, subscribeSession, takeEndedHere, touchSession,
} from "./session";

const T0 = Date.parse("2026-10-23T01:00:00Z");

afterEach(() => {
  endSession();
  takeEndedHere();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("the session record", () => {
  it("keeps the workspaces and the last activity, and nothing else", () => {
    startSession(["student", "instructor"], T0);
    expect(JSON.parse(localStorage.getItem(SESSION_KEY) ?? "")).toEqual({ roles: ["student", "instructor"], lastActive: T0 });
  });

  it("is active until 5 minutes without activity, then expired", () => {
    startSession(["student"], T0);
    expect(sessionState(T0 + IDLE_LIMIT_MS - 1)).toEqual({ kind: "active", session: { roles: ["student"], lastActive: T0 } });
    expect(sessionState(T0 + IDLE_LIMIT_MS)).toEqual({ kind: "expired" });
  });

  it("is none when missing or damaged", () => {
    expect(sessionState(T0)).toEqual({ kind: "none" });
    for (const raw of ["{oops", "null", '{"roles":[],"lastActive":1}', '{"roles":["teacher"],"lastActive":1}', '{"roles":["student"]}', '{"roles":["student"],"lastActive":"soon"}']) {
      expect(parseSession(raw), raw).toBeNull();
    }
    expect(parseSession('{"roles":["student","teacher"],"lastActive":5}')).toEqual({ roles: ["student"], lastActive: 5 });
  });

  it("moves the activity time forward only, and not once signed out", () => {
    startSession(["student"], T0);
    touchSession(T0 + 5_000);
    touchSession(T0 + 1_000);
    expect(readSession()?.lastActive).toBe(T0 + 5_000);
    endSession();
    touchSession(T0 + 9_000);
    expect(readSession()).toBeNull();
  });

  it("remembers why this tab ended it, once", () => {
    startSession(["student"], T0);
    endSession("idle");
    expect(takeEndedHere()).toBe("idle");
    expect(takeEndedHere()).toBeNull();
    endSession("manual");
    expect(takeEndedHere()).toBeNull(); // already signed out: nothing ended
  });

  it("tells listeners about changes here and in other tabs", () => {
    const listener = vi.fn();
    const stop = subscribeSession(listener);
    startSession(["student"], T0);
    expect(listener).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_KEY }));
    window.dispatchEvent(new StorageEvent("storage", { key: "something-else" }));
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    endSession();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("lives in this tab's memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    startSession(["instructor"], T0);
    expect(sessionState(T0 + 1_000)).toEqual({ kind: "active", session: { roles: ["instructor"], lastActive: T0 } });
  });
});
