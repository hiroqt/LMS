import { useEffect } from "react";
import { ApiError, apiUrl, describeApiError, getJson, isApiError } from "../api/http";
import { applyAuthSession, authMode, sessionLost, type Account, type AccountRole, type AuthSession } from "./account";
import { readSession } from "./session";

/**
 * Sign-in calls to the LMS API (Phase B). The browser only ever talks to the LMS API; the API checks
 * the email and password with the school's gateway and answers with an HttpOnly session cookie.
 * Loaded on demand, so the entry bundle does not carry the API client (L-013).
 */

/** One of the accounts an email has, to pick from after signing in. `key` is the API's handle for it. */
export interface AccountOption {
  key: string;
  role: AccountRole;
  name: string;
  userName: string;
}

export type SignInReply = { status: "signedIn"; user: Account } | { status: "chooseAccount"; accounts: AccountOption[] };

export const fetchAuthSession = (signal?: AbortSignal) => getJson<AuthSession>("/api/auth/session", { signal });

async function post<T>(path: string, body?: unknown): Promise<T> {
  const url = apiUrl(path);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    throw new ApiError({ kind: "network", status: 0, url, cause });
  }
  if (response.status === 204) return undefined as T;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = (await response.json()) as Record<string, unknown>;
  } catch {
    // No body: the status says enough.
  }
  if (!response.ok) {
    const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
    throw new ApiError({
      kind: response.status === 503 ? "isms-unavailable" : response.status === 502 ? "isms-auth" : "http",
      status: response.status,
      url,
      title: text(parsed.title),
      detail: text(parsed.detail),
      fieldErrors: parsed.errors && typeof parsed.errors === "object" ? (parsed.errors as Record<string, string[]>) : undefined,
      problem: parsed,
    });
  }
  return parsed as T;
}

/** What the person reads when a sign-in call fails: the API's own words when it sent some. */
export function signInMessage(error: unknown): string {
  if (isApiError(error) && error.status > 0 && error.status !== 502 && error.title) {
    return error.detail ? `${error.title} ${error.detail}` : error.title;
  }
  const { title, detail } = describeApiError(error);
  return `${title}. ${detail}`;
}

/** Signs in; when the reply names one account, this tab now knows who is signed in. */
export async function postLogin(email: string, password: string): Promise<SignInReply> {
  const reply = await post<SignInReply>("/api/auth/login", { email, password });
  if (reply.status === "signedIn") applyAuthSession({ mode: "accounts", user: reply.user });
  return reply;
}

/** Picks one of the accounts `postLogin` offered. */
export async function postChooseAccount(key: string): Promise<Account> {
  const reply = await post<SignInReply>("/api/auth/choose", { key });
  if (reply.status !== "signedIn") throw new Error("The LMS API did not sign you in. Try again.");
  applyAuthSession({ mode: "accounts", user: reply.user });
  return reply.user;
}

/** Ends this browser's session on the server. Failing quietly is fine: the session ends on its own. */
export async function signOutOnServer(): Promise<void> {
  try {
    await post<void>("/api/auth/logout");
  } catch {
    // Offline or already ended.
  }
}

/** How often a workspace in use tells the API the person is still there. Well inside its 30 minutes. */
export const KEEP_ALIVE_MS = 10 * 60_000;

/**
 * Keeps the server session alive while the person is active but the page sends nothing (reading a
 * long material, a meeting): the API ends a session after 30 minutes without a request, the
 * workspace after 5 minutes without activity (D-078). Finds out, too, when the server session has
 * ended, and signs the workspace out.
 */
export function useServerKeepAlive(): void {
  useEffect(() => {
    if (authMode() !== "accounts") return;
    const id = setInterval(() => {
      const session = readSession();
      if (!session || Date.now() - session.lastActive > KEEP_ALIVE_MS) return;
      fetchAuthSession().then(
        (reply) => (reply.user ? undefined : sessionLost()),
        () => undefined, // Offline: try again next time.
      );
    }, KEEP_ALIVE_MS);
    return () => clearInterval(id);
  }, []);
}
