import { afterEach, describe, expect, it, vi } from "vitest";
import { getJson } from "../api/http";
import { fetchPeople } from "../api/overview";
import { identityHeaders } from "../api/viewer";
import { applyAuthSession, authMode, currentAccount, MODE_KEY, rememberedMode, sessionLost } from "./account";
import { endSession, readSession, startSession, takeEndedHere } from "./session";

const ANA = { id: "STU-1", role: "student", name: "Ana" } as const;

afterEach(() => {
  applyAuthSession({ mode: "demo", user: null });
  endSession();
  takeEndedHere();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the signed-in account (Phase B)", () => {
  it("is known only where the API signs in with ISMS accounts, and the mode is remembered", () => {
    applyAuthSession({ mode: "demo", user: ANA });
    expect(currentAccount()).toBeNull();

    applyAuthSession({ mode: "accounts", user: ANA });
    expect(currentAccount()).toEqual(ANA);
    expect(authMode()).toBe("accounts");
    expect(localStorage.getItem(MODE_KEY)).toBe("accounts");
    expect(rememberedMode()).toBe("accounts");
  });

  it("remembers demo until the API has said otherwise, and ignores a damaged value", () => {
    localStorage.clear();
    expect(rememberedMode()).toBe("demo");
    localStorage.setItem(MODE_KEY, "admin");
    expect(rememberedMode()).toBe("demo");
  });

  it("sends no demo identity headers once the API signs people in", () => {
    const viewer = { id: "EMP-7", role: "instructor" } as const;
    expect(identityHeaders(viewer)).toEqual({ "X-Demo-User-Id": "EMP-7", "X-Demo-Role": "instructor" });

    applyAuthSession({ mode: "accounts", user: ANA });
    expect(identityHeaders(viewer)).toEqual({});
  });

  it("offers only the signed-in account to the workspaces, without asking the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    applyAuthSession({ mode: "accounts", user: ANA });

    expect(await fetchPeople()).toEqual({ instructors: [], students: [{ id: "STU-1", name: "Ana" }] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ends the workspace session when the API's session has ended", () => {
    applyAuthSession({ mode: "accounts", user: ANA });
    startSession(["student"]);

    sessionLost();

    expect(readSession()).toBeNull();
    expect(takeEndedHere()).toBe("ended");
    expect(currentAccount()).toBeNull();
  });

  it("does nothing in demo mode, where a 401 is not a sign-out", () => {
    startSession(["student"]);
    sessionLost();
    expect(readSession()).not.toBeNull();
  });

  it("a 401 to a signed-in request ends the session; a 401 elsewhere does not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ title: "Sign in to continue." }), { status: 401 })));
    applyAuthSession({ mode: "accounts", user: ANA });
    startSession(["student"]);

    await getJson("/api/auth/session").catch(() => undefined);
    expect(readSession()).not.toBeNull();

    await getJson("/api/me/overview", { identity: true }).catch(() => undefined);
    expect(readSession()).toBeNull();
  });

  it("sends the session cookie with workspace calls, and with every call once the API signs people in", async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await getJson("/api/me/overview", { identity: true });
    await getJson("/api/subjects");
    applyAuthSession({ mode: "accounts", user: ANA });
    await getJson("/api/subjects");
    expect(fetchMock.mock.calls.map((call) => call[1]?.credentials)).toEqual(["include", "same-origin", "include"]);
  });
});
