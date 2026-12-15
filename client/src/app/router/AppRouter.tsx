import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { useSchoolInfo } from "../../features/auth/hooks/useSchoolInfo";
import type { SignIn } from "../../features/auth/types";
import { clearAccount, currentAccount, rememberedMode, type AuthSession } from "../../shared/session/account";
import { endSession, sessionState, subscribeSession, takeEndedHere, type LoginState } from "../../shared/session/session";
import { authSessionKey, useAccount, useAuthSession } from "../../shared/session/useAuthSession";
import { isLanding, isRole, matchRole, roleTitle, type Role } from "./roles";
import { useRoleNavigation } from "./useRoleNavigation";
import { lazyScreen, loadPart } from "../../shared/lib/lazyScreen";

// Each workspace loads on demand, so a visitor downloads only their own role's code (L-047).
const AdminApp = lazyScreen(() => import("../../features/admin/AdminApp"));
const UnknownRolePage = lazyScreen(() => import("./UnknownRolePage"));
const StudentApp = lazyScreen(() => import("../../features/student/StudentApp"));
const InstructorApp = lazyScreen(() => import("../../features/instructor/InstructorApp"));
const DesignSystemPage = lazyScreen(() => import("../../features/design-system/DesignSystemPage"));
// First server-backed page (D-030): ISMS data through the LMS API. Reached by URL only.
const IsmsLinkPage = lazyScreen(() => import("../../features/isms-link/IsmsLinkPage"));
// The sign-in page (D-044). Frontend only for now: it leads to the role workspaces.
const LoginPage = lazyScreen(() => import("../../features/auth/LoginPage"));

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
 * Every workspace opens only when signed in (D-078; Admin too since D-105). Read on every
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
  const workspace = role ?? "student";
  const access = signedInAs(workspace);
  if (!access.ok) {
    const state: LoginState = { next: `${location.pathname}${location.search}${location.hash}`, ...(access.expired ? { signedOut: "idle" } : {}) };
    return <Navigate to="/login" replace state={state} />;
  }
  return (
    <AccountGate workspace={workspace}>
      {workspace === "admin" ? <AdminApp /> : workspace === "instructor" ? <InstructorApp onNavigateRole={navigateRole} /> : <StudentApp />}
    </AccountGate>
  );
}

/**
 * Where the LMS API signs people in with ISMS accounts (Phase B), a workspace opens only for the
 * account its session cookie names, and only in that account's own workspace. Where it has no
 * sign-in (Development and Demo mode), nothing changes (D-032). Plain markup, like PageLoading.
 */
function AccountGate({ workspace, children }: { workspace: Role; children: ReactNode }) {
  const auth = useAuthSession();
  const account = useAccount();
  const location = useLocation();
  // Before the API answers, a just-signed-in account is enough; when it can't answer, the mode last seen here.
  const mode = auth.data?.mode ?? (account ? "accounts" : auth.isError ? rememberedMode() : null);

  if (mode === null) return <PageLoading />;
  if (mode !== "accounts") return children;
  if (!account && auth.isError) {
    return (
      <div role="alert" className="mx-auto flex max-w-xl flex-col items-start gap-3 px-4 py-12 font-sans">
        <h1 className="text-page-mobile font-semibold text-ink">Can’t check your sign-in</h1>
        <p className="text-body-lg text-muted">The LMS did not answer. Check your connection, then try again.</p>
        <button type="button" onClick={() => void auth.refetch()} className="min-h-touch rounded-control bg-primary-700 px-4 font-semibold text-white focus-visible:outline-3 focus-visible:outline-focus">
          Try again
        </button>
      </div>
    );
  }
  if (!account || account.role !== workspace) {
    const state: LoginState = { signedOut: "ended", next: `${location.pathname}${location.search}${location.hash}` };
    return <Navigate to="/login" replace state={state} />;
  }
  return children;
}

/**
 * Keeps the API's session in step with the workspace session (Phase B, "accounts" mode only):
 * signing out here, in another tab, or after 5 idle minutes ends it on the server too; a server
 * session left from an earlier visit is ended when this device is signed out; and a different
 * person signing in drops the last one's cached data.
 */
function AuthSync() {
  const queryClient = useQueryClient();
  const auth = useAuthSession();
  const account = useAccount();
  const lastAccountId = useRef<string | null>(null);

  useEffect(() => {
    const endOnServer = () => {
      clearAccount();
      queryClient.setQueryData<AuthSession>(authSessionKey, (previous) => previous && { ...previous, user: null });
      void import("../../shared/session/authApi").then((api) => api.signOutOnServer());
    };
    if (auth.data?.user && sessionState().kind !== "active") endOnServer();
    return subscribeSession(() => {
      if (sessionState().kind !== "active" && currentAccount()) endOnServer();
    });
  }, [auth.data, queryClient]);

  useEffect(() => {
    if (!account) return;
    if (lastAccountId.current && lastAccountId.current !== account.id) queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
    lastAccountId.current = account.id;
  }, [account, queryClient]);

  return null;
}

/** Sign-in with ISMS accounts, loaded with the sign-in page rather than the entry bundle (C-009). */
const signInWithAccount: SignIn = async (credentials) => (await loadPart(() => import("../../features/auth/api/accountSignIn"))).accountSignIn(credentials);
const signInUnavailable: SignIn = async () => (await loadPart(() => import("../../features/auth/api/accountSignIn"))).unavailableSignIn();

const NOTICES = {
  idle: "You were signed out after 5 minutes without activity. Sign in to continue.",
  manual: "You signed out.",
  ended: "Your sign-in has ended. Sign in again to continue.",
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
  const mode = useAuthSession().data?.mode ?? rememberedMode();
  const school = useSchoolInfo();

  useEffect(() => {
    if (!signedOut) return;
    // Everything but how this server signs in and the school's public sign-in notice (D-105),
    // which this page still needs and which hold nothing of the last person's.
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" && query.queryKey[0] !== "lms" });
    // The API's session ended first; now the workspace session ends too.
    if (signedOut === "ended" && sessionState().kind === "active") {
      endSession("ended");
      takeEndedHere();
    }
  }, [signedOut, queryClient]);

  const open = (target: string) => {
    if (state.next && isRole(target) && matchRole(new URL(state.next, window.location.origin)).role === target) {
      navigate(state.next);
      document.title = roleTitle(target);
    } else navigateRole(target);
  };
  const signIn = mode === "accounts" ? signInWithAccount : mode === "none" ? signInUnavailable : undefined;
  return <LoginPage onNavigateRole={open} demo={mode === "demo"} {...(signIn ? { signIn } : {})} {...(signedOut ? { notice: NOTICES[signedOut] } : {})} {...(school ? { school } : {})} />;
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
      <AuthSync />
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
