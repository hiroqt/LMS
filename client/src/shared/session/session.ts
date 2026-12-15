/**
 * The demo sign-in (D-078). DEMO ONLY, NOT AUTHENTICATION: until real accounts exist (ISMS plan,
 * Phase 4) this record only decides whether the Student and Instructor workspaces open, and when
 * they sign out after 5 minutes without activity. The LMS API still trusts the demo headers (D-032).
 *
 * One record in localStorage is shared by every tab: the account's workspaces and the time of the
 * last activity. Nothing else is kept, no email and no password. When storage is blocked, the
 * record lives in this tab's memory.
 */

export const SESSION_KEY = "tmcc-session";
/** Without activity for this long, the workspaces sign out. */
export const IDLE_LIMIT_MS = 5 * 60_000;
/** How long before the sign-out the warning shows. */
export const WARNING_MS = 60_000;
/** A tab writes its activity to the shared record at most this often. */
export const WRITE_EVERY_MS = 10_000;

export type SessionRole = "student" | "instructor" | "admin";

export interface Session {
  roles: SessionRole[];
  /** Epoch milliseconds of the last activity in any tab. */
  lastActive: number;
}

/** "active": signed in; "expired": signed in, but idle past the limit; "none": not signed in. */
export type SessionState = { kind: "active"; session: Session } | { kind: "expired" } | { kind: "none" };

const ROLES: readonly SessionRole[] = ["student", "instructor", "admin"];

let memory: string | null = null;
/** Why this tab ended the session, until the idle timer takes it (see takeEndedHere). */
let endedHere: SignOutReason | null = null;
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return memory;
  }
}

function writeRaw(value: string | null): void {
  memory = value;
  try {
    if (value === null) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, value);
  } catch {
    // Storage blocked: the record stays in this tab's memory.
  }
  for (const listener of listeners) listener();
}

/** The record as stored, or null when there is none or it is damaged. Does not look at the time. */
export function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Session>;
    const roles = Array.isArray(value.roles) ? value.roles.filter((role): role is SessionRole => ROLES.includes(role)) : [];
    if (!roles.length || typeof value.lastActive !== "number" || !Number.isFinite(value.lastActive)) return null;
    return { roles, lastActive: value.lastActive };
  } catch {
    return null;
  }
}

export function readSession(): Session | null {
  return parseSession(readRaw());
}

export function sessionState(now: number = Date.now()): SessionState {
  const session = readSession();
  if (!session) return { kind: "none" };
  return now - session.lastActive >= IDLE_LIMIT_MS ? { kind: "expired" } : { kind: "active", session };
}

/** Signing in: the account's workspaces, active from now. */
export function startSession(roles: readonly SessionRole[], now: number = Date.now()): void {
  endedHere = null;
  writeRaw(JSON.stringify({ roles: [...roles], lastActive: now } satisfies Session));
}

/** Records activity at `now`. Never moves the time back, and does nothing once signed out. */
export function touchSession(now: number = Date.now()): void {
  const session = readSession();
  if (!session || now <= session.lastActive) return;
  writeRaw(JSON.stringify({ ...session, lastActive: now } satisfies Session));
}

/**
 * Signs out every tab. Sign out only ends the session: the workspace's idle timer sees it end (in
 * this tab and the others) and goes to /login, so there is one way out.
 */
export function endSession(reason: SignOutReason = "manual"): void {
  if (readRaw() === null) return;
  endedHere = reason;
  writeRaw(null);
}

/** Why this tab ended the session, once; null when it ended in another tab. */
export function takeEndedHere(): SignOutReason | null {
  const reason = endedHere;
  endedHere = null;
  return reason;
}

/** Calls `listener` when the record changes in this tab or another one. */
export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    // A null key means another tab cleared all of storage.
    if (event.key === SESSION_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Why someone arrived at /login: carried in the router state. "ended": the API's session ended on
 * its own (30 minutes without a request, or 12 hours after sign-in; Phase B).
 */
export type SignOutReason = "idle" | "manual" | "ended";

export interface LoginState {
  signedOut?: SignOutReason;
  /** The page they asked for (path, query, and hash), opened again after signing in. */
  next?: string;
}
