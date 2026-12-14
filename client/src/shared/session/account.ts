import { endSession } from "./session";

/**
 * Who is signed in (Phase B). The LMS API says how it signs people in
 * (GET /api/auth/session, server/README.md):
 * - "accounts": with their ISMS email and password. The API's session cookie decides who they are,
 *   and the workspaces show that account only.
 * - "demo": no sign-in (Development and Demo mode). The workspaces pick who they view as (D-032).
 * - "none": neither is set up on the server.
 *
 * Kept in memory for this tab; the server session is the record. The mode is also remembered on
 * this device, for the moment before the API has answered and for when it can't be reached.
 */
export type AuthMode = "accounts" | "demo" | "none";
export type AccountRole = "student" | "instructor" | "admin";

export interface Account {
  /** The ISMS reference id. */
  id: string;
  role: AccountRole;
  /** First name, as ISMS has it. */
  name: string;
}

export interface AuthSession {
  mode: AuthMode;
  user: Account | null;
}

export const MODE_KEY = "tmcc-auth-mode";
const MODES: readonly AuthMode[] = ["accounts", "demo", "none"];

let mode: AuthMode | null = null;
let account: Account | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** The mode the API last reported on this device; "demo" before it ever has. */
export function rememberedMode(): AuthMode {
  try {
    const value = localStorage.getItem(MODE_KEY) as AuthMode | null;
    return value && MODES.includes(value) ? value : "demo";
  } catch {
    return "demo";
  }
}

/** The API's mode: as reported in this tab, or else as remembered. */
export function authMode(): AuthMode {
  return mode ?? rememberedMode();
}

/** The signed-in account, in "accounts" mode only. */
export function currentAccount(): Account | null {
  return authMode() === "accounts" ? account : null;
}

/** What GET /api/auth/session (or a sign-in) said. */
export function applyAuthSession(session: AuthSession): void {
  mode = session.mode;
  try {
    localStorage.setItem(MODE_KEY, session.mode);
  } catch {
    // Remembering the mode is a convenience only.
  }
  account = session.mode === "accounts" ? session.user : null;
  emit();
}

/** Forgets the account in this tab (signed out). */
export function clearAccount(): void {
  if (!account) return;
  account = null;
  emit();
}

/**
 * The API answered 401 to a signed-in request: the server session ended (30 minutes without a
 * request, 12 hours after sign-in, or signed out elsewhere). Ends the workspace session, which
 * the idle timer turns into a trip to /login.
 */
export function sessionLost(): void {
  if (authMode() !== "accounts" || !account) return;
  account = null;
  emit();
  endSession("ended");
}

export function subscribeAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
