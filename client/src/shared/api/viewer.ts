import { authMode } from "../session/account";

/**
 * Who the client is "viewing as" (D-032). DEMO ONLY, NOT AUTHENTICATION: where the LMS API has no
 * sign-in (Development and Demo mode) it trusts these headers. Where it signs people in with ISMS
 * accounts (Phase B), the session cookie says who they are and these headers are not sent.
 */
export type ViewerRole = "instructor" | "student" | "admin";

export interface Viewer {
  id: string;
  role: ViewerRole;
}

/** Browser tests put a per-test id here so each test gets its own demo database. */
export const SANDBOX_KEY = "tmcc-demo-sandbox";

let current: Viewer | null = null;

export function setViewer(viewer: Viewer | null): void {
  current = viewer;
}

export function getViewer(): Viewer | null {
  return current;
}

function sandbox(): string | null {
  try {
    return localStorage.getItem(SANDBOX_KEY);
  } catch {
    return null;
  }
}

/** Headers for workspace calls: the viewer (demo only), plus the test sandbox when one is set. */
export function identityHeaders(viewer: Viewer | null = current): Record<string, string> {
  const headers: Record<string, string> = {};
  const box = sandbox();
  if (box) headers["X-Demo-Sandbox"] = box;
  if (viewer && authMode() !== "accounts") {
    headers["X-Demo-User-Id"] = viewer.id;
    headers["X-Demo-Role"] = viewer.role;
  }
  return headers;
}
