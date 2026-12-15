import { getFile, getJson, sendJson, shouldRetryApiRead, type QueryParams } from "../../../shared/api/http";
import type { Viewer } from "../../../shared/api/viewer";
import type {
  AdminActivity,
  AdminAnalytics,
  AdminAuditPage,
  AdminCourse,
  AdminCourseDetail,
  AdminIntegrations,
  AdminReport,
  AdminRoles,
  AdminSettings,
  AdminSettingValues,
  AdminSubjectPage,
  AdminSummary,
  AdminTerms,
  AdminUserPage,
  AuditFilters,
  ListFilters,
  Paged,
  UserKind,
} from "./types";

/**
 * Who Admin calls are sent as where the LMS API has no sign-in (Development and Demo mode, D-032):
 * a demo identity the API accepts only there. Where people sign in with ISMS accounts, the session
 * cookie says who the admin is and this is not sent (shared/api/viewer.ts).
 */
export const DEMO_ADMIN: Viewer = { id: "demo-admin", role: "admin" };

/** Every Admin query key starts with "admin", so signing out or a refresh clears them together. */
export const adminKeys = {
  all: ["admin"] as const,
  summary: () => ["admin", "summary"] as const,
  activity: (days: number) => ["admin", "activity", days] as const,
  analytics: () => ["admin", "analytics"] as const,
  integrations: () => ["admin", "integrations"] as const,
  users: (kind: UserKind, filters: ListFilters & { role?: string }) => ["admin", "users", kind, filters] as const,
  roles: () => ["admin", "roles"] as const,
  courses: (filters: ListFilters) => ["admin", "courses", filters] as const,
  course: (id: string) => ["admin", "course", id] as const,
  subjects: (filters: ListFilters) => ["admin", "subjects", filters] as const,
  terms: () => ["admin", "terms"] as const,
  audit: (filters: AuditFilters) => ["admin", "audit", filters] as const,
  settings: () => ["admin", "settings"] as const,
  reports: () => ["admin", "reports"] as const,
};

/** Live server reads: they run even when the browser reports offline, so the error state can say so. */
export const adminQueryOptions = { retry: shouldRetryApiRead, networkMode: "always" } as const;

const read = <T,>(path: string, signal?: AbortSignal, params?: QueryParams) =>
  getJson<T>(path, { signal, params, identity: true, viewer: DEMO_ADMIN });

export const fetchSummary = (signal?: AbortSignal) => read<AdminSummary>("/api/admin/summary", signal);
export const fetchActivity = (days: number, signal?: AbortSignal) => read<AdminActivity>("/api/admin/activity", signal, { days });
export const fetchAnalytics = (signal?: AbortSignal) => read<AdminAnalytics>("/api/admin/analytics", signal);
export const fetchIntegrations = (signal?: AbortSignal) => read<AdminIntegrations>("/api/admin/integrations", signal);
export const fetchUsers = (kind: UserKind, filters: ListFilters & { role?: string }, signal?: AbortSignal) =>
  read<AdminUserPage>("/api/admin/users", signal, { kind, ...filters });
export const fetchRoles = (signal?: AbortSignal) => read<AdminRoles>("/api/admin/roles", signal);
export const fetchCourses = (filters: ListFilters, signal?: AbortSignal) => read<Paged<AdminCourse>>("/api/admin/courses", signal, { ...filters });
export const fetchCourse = (id: string, signal?: AbortSignal) => read<AdminCourseDetail>(`/api/admin/courses/${encodeURIComponent(id)}`, signal);
export const fetchSubjects = (filters: ListFilters, signal?: AbortSignal) => read<AdminSubjectPage>("/api/admin/subjects", signal, { ...filters });
export const fetchTerms = (signal?: AbortSignal) => read<AdminTerms>("/api/admin/terms", signal);
export const fetchAudit = (filters: AuditFilters, signal?: AbortSignal) => read<AdminAuditPage>("/api/admin/audit", signal, { ...filters });
export const fetchSettings = (signal?: AbortSignal) => read<AdminSettings>("/api/admin/settings", signal);
export const fetchReports = (signal?: AbortSignal) => read<{ items: AdminReport[] }>("/api/admin/reports", signal);

export const saveSettings = (values: AdminSettingValues) =>
  sendJson<AdminSettings>("PUT", "/api/admin/settings", values, { viewer: DEMO_ADMIN });

/** A report as a CSV file, written by the API. The download itself is recorded in the audit log. */
export const fetchReportFile = (key: string, range: { from?: string; to?: string } = {}) =>
  getFile(`/api/admin/reports/${encodeURIComponent(key)}`, { params: range, viewer: DEMO_ADMIN });
