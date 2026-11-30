import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { sessionState, type LoginState } from "../../shared/session/session";
import { isLanding, isRole, matchRole, roleTitle, type Role } from "./roles";
import { useRoleNavigation } from "./useRoleNavigation";

// Each workspace loads on demand, so a visitor downloads only their own role's code (L-047).
const AdminApp = lazy(() => import("../../features/admin/AdminApp"));
const UnknownRolePage = lazy(() => import("./UnknownRolePage"));
const StudentApp = lazy(() => import("../../features/student/StudentApp"));
const InstructorApp = lazy(() => import("../../features/instructor/InstructorApp"));
const DesignSystemPage = lazy(() => import("../../features/design-system/DesignSystemPage"));
// First server-backed page (D-030): ISMS data through the LMS API. Reached by URL only.
const IsmsLinkPage = lazy(() => import("../../features/isms-link/IsmsLinkPage"));
// The sign-in page (D-044). Frontend only for now: it leads to the role workspaces.
const LoginPage = lazy(() => import("../../features/auth/LoginPage"));

/**
 * Shown while a workspace chunk downloads. Plain markup on purpose: importing
 * shared/ui here would put Radix and tailwind-merge into the entry bundle (L-013).
 */
function PageLoading() {
  const bar = "rounded-control bg-line transition-opacity delay-300 duration-150 starting:opacity-0";
  return (
    <div role="status" aria-busy="true" className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 font-sans">
      <span className="sr-only">Loading workspace</span>
      <div aria-hidden className={`h-8 w-1/3 ${bar}`} />
      <div aria-hidden className={`h-32 w-full ${bar}`} />
      <div aria-hidden className={`h-32 w-full ${bar}`} />
    </div>
  );
}

/**
 * Student and Instructor open only when signed in (D-078); Admin is unchanged. Read on every
 * location change. The workspace's idle timer handles a sign-out while it is open.
 */
function signedInAs(role: Role): { ok: true } | { ok: false; expired: boolean } {
  const state = sessionState();
  if (state.kind === "active") return state.session.roles.includes(role) ? { ok: true } : { ok: false, expired: false };
  return { ok: false, expired: state.kind === "expired" };
}

function RoleWorkspaceRoute() {
  const location = useLocation();
  const navigateRole = useRoleNavigation();
  const { role, unknownPath } = matchRole(location);

  // The landing page is sign-in (D-080); /student and the other role URLs open their workspace.
  if (isLanding(location)) return <Navigate to="/login" replace />;
  if (unknownPath) return <UnknownRolePage unknownPath={unknownPath} onNavigateRole={navigateRole} />;
  if (role === "admin") return <AdminApp />;
  const workspace = role ?? "student";
  const access = signedInAs(workspace);
  if (!access.ok) {
    const state: LoginState = { next: `${location.pathname}${location.search}${location.hash}`, ...(access.expired ? { signedOut: "idle" } : {}) };
    return <Navigate to="/login" replace state={state} />;
  }
  if (workspace === "instructor") return <InstructorApp onNavigateRole={navigateRole} />;
  return <StudentApp />;
}

const NOTICES = {
  idle: "You were signed out after 5 minutes without activity. Sign in to continue.",
  manual: "You signed out.",
} as const;

/**
 * After signing in, the page that sent someone here opens again when it belongs to the workspace
 * they chose; otherwise the workspace's home does. Arriving signed out clears the data cache, so
 * the next person at a shared computer sees nothing of the last one's work.
 */
function LoginRoute() {
  const navigateRole = useRoleNavigation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const state = (useLocation().state ?? {}) as LoginState;
  const signedOut = state.signedOut;

  useEffect(() => {
    if (signedOut) queryClient.clear();
  }, [signedOut, queryClient]);

  const open = (target: string) => {
    if (state.next && isRole(target) && matchRole(new URL(state.next, window.location.origin)).role === target) {
      navigate(state.next);
      document.title = roleTitle(target);
    } else navigateRole(target);
  };
  return <LoginPage onNavigateRole={open} {...(signedOut ? { notice: NOTICES[signedOut] } : {})} />;
}

/**
 * The catch-all route resolves the role exactly as the legacy router did, so
 * every old URL form still works (D-004); /ui-kit is the design-system
 * reference, /isms-link the ISMS connection check (D-030), and /login the sign-in
 * page (D-044), which is also where `/` lands (D-080). Since cutover (D-021),
 * Student and Instructor always use the rebuilt UI; a leftover ?ui= parameter
 * is ignored.
 */
export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/ui-kit" element={<DesignSystemPage />} />
          <Route path="/isms-link" element={<IsmsLinkPage />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/login.html" element={<LoginRoute />} />
          <Route path="*" element={<RoleWorkspaceRoute />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
