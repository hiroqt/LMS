import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/http";
import { applyAuthSession, currentAccount } from "./account";
import { postChooseAccount, postLogin, signInMessage, signOutOnServer } from "./authApi";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function stubFetch(response: () => Response) {
  const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  applyAuthSession({ mode: "demo", user: null });
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("sign-in calls (Phase B)", () => {
  it("sends the email and password to the LMS API only, with the cookie, and learns who signed in", async () => {
    const fetchMock = stubFetch(() => json({ status: "signedIn", user: { id: "EMP-7", role: "instructor", name: "Ben" } }));

    const reply = await postLogin("ben@tmcc.edu.ph", "secret");

    expect(reply.status).toBe("signedIn");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://localhost:5200/api/auth/login");
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(JSON.parse(String(init?.body))).toEqual({ email: "ben@tmcc.edu.ph", password: "secret" });
    expect(init?.headers).not.toHaveProperty("X-Demo-User-Id");
    expect(currentAccount()).toEqual({ id: "EMP-7", role: "instructor", name: "Ben" });
  });

  it("knows nobody yet while an account is being chosen, then the chosen one", async () => {
    stubFetch(() => json({ status: "chooseAccount", accounts: [{ key: "0", role: "student", name: "Ana", userName: "ana" }] }));
    await postLogin("ana@tmcc.edu.ph", "secret");
    expect(currentAccount()).toBeNull();

    stubFetch(() => json({ status: "signedIn", user: { id: "STU-1", role: "student", name: "Ana" } }));
    expect(await postChooseAccount("0")).toEqual({ id: "STU-1", role: "student", name: "Ana" });
    expect(currentAccount()?.id).toBe("STU-1");
  });

  it("rejects with the API's problem, and says it in the API's words", async () => {
    stubFetch(() => json({ title: "Wrong email or password.", detail: "Use the email and password you use for ISMS.", code: "invalid_credentials" }, 401));

    const error = await postLogin("ana@tmcc.edu.ph", "wrong").catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(signInMessage(error)).toBe("Wrong email or password. Use the email and password you use for ISMS.");
  });

  it("explains a server configuration problem and an unreachable API in plain words", () => {
    expect(signInMessage(new ApiError({ kind: "isms-auth", status: 502, url: "x", title: "ISMS rejected the LMS's credentials" })))
      .toMatch(/^The LMS API could not sign in to ISMS\./);
    expect(signInMessage(new ApiError({ kind: "network", status: 0, url: "x" }))).toMatch(/^(The LMS API is not running|You’re offline)\./);
  });

  it("signs out on the server quietly, even offline", async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
    await signOutOnServer();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("http://localhost:5200/api/auth/logout");

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(signOutOnServer()).resolves.toBeUndefined();
  });
});
