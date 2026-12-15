import { BookOpen, CalendarDays, ClipboardCheck, FileText, LayoutDashboard, Search, Settings, ShieldCheck, UsersRound } from "lucide-react";
import { Suspense, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import { HelpSupport } from "../../shared/components/HelpSupport";
import { IdleSignOut } from "../../shared/components/IdleSignOut";
import { LogoutButton } from "../../shared/components/LogoutButton";
import { NotificationsPopover, type NotificationItem } from "../../shared/components/NotificationsPopover";
import { ProfileSummary } from "../../shared/components/ProfileSummary";
import { TopbarSearch, type TopbarSearchResult } from "../../shared/components/TopbarSearch";
import { AppShell, type NavItem } from "../../shared/layout/AppShell";
import { endSession } from "../../shared/session/session";
import { Dialog, DialogContent, DialogTrigger } from "../../shared/ui/Dialog";
import { IconButton } from "../../shared/ui/IconButton";
import { Skeleton, SkeletonGroup } from "../../shared/ui/Skeleton";
import { Toaster } from "../../shared/ui/toast/Toaster";
import type { AdminIntegrations } from "./api/types";
import { useAdminIdentity } from "./hooks/useAdminIdentity";
import { useAdminIntegrations } from "./hooks/useAdminQueries";
import { adminPaths } from "./paths";
import OverviewPage from "./pages/OverviewPage";
import { lazyScreen } from "../../shared/lib/lazyScreen";

const UsersPage = lazyScreen(() => import("./pages/UsersPage"));
const CoursesPage = lazyScreen(() => import("./pages/CoursesPage"));
const RolesPage = lazyScreen(() => import("./pages/RolesPage"));
const AuditPage = lazyScreen(() => import("./pages/AuditPage"));
const ReportsPage = lazyScreen(() => import("./pages/ReportsPage"));
const TermsPage = lazyScreen(() => import("./pages/TermsPage"));
const SettingsPage = lazyScreen(() => import("./pages/SettingsPage"));

// Every destination is one click away under a plain section label (D-038).
// "admin navigation" keeps the classic landmark name (D-013).
const nav: (NavItem & { path: string })[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard />, path: adminPaths.overview },
  { id: "courses", label: "Course management", icon: <BookOpen />, group: "Courses", path: adminPaths.courses() },
  { id: "users", label: "User management", icon: <UsersRound />, group: "People and access", path: adminPaths.users() },
  { id: "roles", label: "Role management", icon: <ShieldCheck />, group: "People and access", path: adminPaths.roles },
  { id: "audit", label: "Audit logs", icon: <ClipboardCheck />, group: "Oversight", path: adminPaths.audit },
  { id: "reports", label: "System reports", icon: <FileText />, group: "Oversight", path: adminPaths.reports },
  { id: "terms", label: "Academic terms", icon: <CalendarDays />, group: "System", path: adminPaths.terms },
  { id: "settings", label: "System configuration", icon: <Settings />, group: "System", path: adminPaths.settings },
];

function sectionOf(pathname: string): string {
  const [, , section] = pathname.split("/");
  return nav.some((item) => item.id === section) ? (section as string) : "overview";
}

interface SearchResult extends TopbarSearchResult {
  path: string;
}

/**
 * The top-bar search opens a directory with the words already searched, so the matches are the
 * API's own (D-105): nothing is searched in the browser, where the school's records never are.
 * A page name also matches, e.g. "audit".
 */
function searchAdmin(query: string): SearchResult[] {
  const text = query.trim();
  if (!text) return [];
  const term = text.toLowerCase();
  return [
    { id: "students", kind: "Students", title: `matching “${text}”`, path: adminPaths.users("students", text) },
    { id: "staff", kind: "Staff", title: `matching “${text}”`, path: adminPaths.users("staff", text) },
    { id: "classes", kind: "Classes", title: `matching “${text}”`, path: adminPaths.courses("classes", text) },
    { id: "subjects", kind: "Subjects", title: `matching “${text}”`, path: adminPaths.courses("subjects", text) },
    ...nav.filter((item) => item.label.toLowerCase().includes(term)).map((item) => ({ id: item.id, kind: "Page", title: item.label, path: item.path })),
  ];
}

/** What needs an admin's attention: every integration that is not working, as the API reported it. */
function alertsFrom(integrations: AdminIntegrations | undefined): NotificationItem[] {
  return (integrations?.items ?? [])
    .filter((item) => item.status === "down" || item.status === "warning")
    .map((item) => ({ id: item.key, title: `${item.name}: ${item.status === "down" ? "not working" : "needs a check"}`, meta: item.detail }));
}

function ScreenLoading() {
  return (
    <SkeletonGroup label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-9 w-1/2" />
      <Skeleton className="h-28 w-full" />
    </SkeletonGroup>
  );
}

function Workspace() {
  const navigate = useNavigate();
  const location = useLocation();
  const identity = useAdminIdentity();
  const integrations = useAdminIntegrations();
  const [mobileSearch, setMobileSearch] = useState(false);
  const section = sectionOf(location.pathname);
  const alerts = alertsFrom(integrations.data);
  // Log out ends the session in every tab; IdleSignOut then opens /login (D-078, D-080).
  const handleLogout = () => endSession("manual");

  const searchField = (autoFocus = false) => (
    <TopbarSearch
      label="Search admin workspace"
      placeholder="Search people, classes, subjects"
      autoFocus={autoFocus}
      search={searchAdmin}
      onSelect={(result) => {
        setMobileSearch(false);
        navigate(result.path);
      }}
    />
  );

  return (
    <>
      <AppShell
        roleLabel="Admin"
        navLabel="admin navigation"
        nav={nav}
        activeId={section}
        onNavigate={(id) => navigate(nav.find((item) => item.id === id)?.path ?? adminPaths.overview)}
        mobileNav="drawer"
        pageKey={location.pathname}
        sidebarFooter={(collapsed) => (
          <>
            <HelpSupport collapsed={collapsed} />
            <LogoutButton collapsed={collapsed} onLogout={handleLogout} />
          </>
        )}
        topbarStart={
          <nav aria-label="Breadcrumb" className="hidden md:block">
            <ol className="m-0 flex list-none items-center gap-1 p-0 font-sans text-body">
              <li><button type="button" onClick={() => navigate(adminPaths.overview)} className="min-h-touch rounded-control border-0 bg-transparent px-2 text-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-focus">Workspace</button></li>
              <li aria-hidden className="text-muted">›</li>
              <li aria-current="page" className="font-semibold text-ink">{nav.find((item) => item.id === section)?.label}</li>
            </ol>
          </nav>
        }
        topbarActions={
          <>
            <div className="hidden w-80 md:block">{searchField()}</div>
            <Dialog open={mobileSearch} onOpenChange={setMobileSearch}>
              <DialogTrigger asChild>
                <IconButton label="Search" className="md:hidden"><Search /></IconButton>
              </DialogTrigger>
              <DialogContent title="Search">{searchField(true)}</DialogContent>
            </Dialog>
            <NotificationsPopover heading="System alerts" emptyText="Every integration is working." items={alerts} onSelect={() => navigate(adminPaths.overview)} />
            <ProfileSummary name={identity.name} subtitle={identity.subtitle} />
          </>
        }
      >
        <Suspense fallback={<ScreenLoading />}>
          <Routes>
            <Route path="admin/users" element={<UsersPage />} />
            <Route path="admin/courses" element={<CoursesPage />} />
            <Route path="admin/roles" element={<RolesPage />} />
            <Route path="admin/audit" element={<AuditPage />} />
            <Route path="admin/reports" element={<ReportsPage />} />
            <Route path="admin/terms" element={<TermsPage />} />
            <Route path="admin/settings" element={<SettingsPage />} />
            {/* /admin, ?role=admin, #/admin, /admin.html … land on Overview. */}
            <Route path="*" element={<OverviewPage />} />
          </Routes>
        </Suspense>
      </AppShell>
      {/* Admin signs in like every workspace and signs out after 5 minutes without activity (D-105). */}
      <IdleSignOut />
    </>
  );
}

/** Root of the Admin UI. Everything it shows is read from the LMS API (D-105); nothing is kept in the browser. */
export default function AdminApp() {
  return (
    <Toaster>
      <Workspace />
    </Toaster>
  );
}
