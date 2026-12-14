import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminKeys,
  adminQueryOptions,
  fetchActivity,
  fetchAnalytics,
  fetchAudit,
  fetchCourse,
  fetchCourses,
  fetchIntegrations,
  fetchReports,
  fetchRoles,
  fetchSettings,
  fetchSubjects,
  fetchSummary,
  fetchTerms,
  fetchUsers,
  saveSettings,
} from "../api/admin";
import type { AdminSettingValues, AuditFilters, ListFilters, UserKind } from "../api/types";

// Totals and figures are a minute fresh; a status is never served from cache.
const MINUTE = 60_000;

export const useAdminSummary = () =>
  useQuery({ queryKey: adminKeys.summary(), queryFn: ({ signal }) => fetchSummary(signal), ...adminQueryOptions, staleTime: MINUTE });

export const useAdminActivity = (days: number) =>
  useQuery({ queryKey: adminKeys.activity(days), queryFn: ({ signal }) => fetchActivity(days, signal), ...adminQueryOptions, staleTime: MINUTE, placeholderData: keepPreviousData });

export const useAdminAnalytics = () =>
  useQuery({ queryKey: adminKeys.analytics(), queryFn: ({ signal }) => fetchAnalytics(signal), ...adminQueryOptions, staleTime: MINUTE });

export const useAdminIntegrations = () =>
  useQuery({ queryKey: adminKeys.integrations(), queryFn: ({ signal }) => fetchIntegrations(signal), ...adminQueryOptions, staleTime: 0 });

/** One page of a directory. The page before stays on screen while the next one loads. */
export const useAdminUsers = (kind: UserKind, filters: ListFilters & { role?: string }) =>
  useQuery({ queryKey: adminKeys.users(kind, filters), queryFn: ({ signal }) => fetchUsers(kind, filters, signal), ...adminQueryOptions, staleTime: MINUTE, placeholderData: keepPreviousData });

export const useAdminRoles = () =>
  useQuery({ queryKey: adminKeys.roles(), queryFn: ({ signal }) => fetchRoles(signal), ...adminQueryOptions, staleTime: MINUTE });

export const useAdminCourses = (filters: ListFilters) =>
  useQuery({ queryKey: adminKeys.courses(filters), queryFn: ({ signal }) => fetchCourses(filters, signal), ...adminQueryOptions, staleTime: MINUTE, placeholderData: keepPreviousData });

export const useAdminCourse = (id: string | null) =>
  useQuery({ queryKey: adminKeys.course(id ?? ""), queryFn: ({ signal }) => fetchCourse(id ?? "", signal), ...adminQueryOptions, staleTime: MINUTE, enabled: Boolean(id) });

export const useAdminSubjects = (filters: ListFilters) =>
  useQuery({ queryKey: adminKeys.subjects(filters), queryFn: ({ signal }) => fetchSubjects(filters, signal), ...adminQueryOptions, staleTime: MINUTE, placeholderData: keepPreviousData });

export const useAdminTerms = () =>
  useQuery({ queryKey: adminKeys.terms(), queryFn: ({ signal }) => fetchTerms(signal), ...adminQueryOptions, staleTime: MINUTE });

export const useAdminAudit = (filters: AuditFilters) =>
  useQuery({ queryKey: adminKeys.audit(filters), queryFn: ({ signal }) => fetchAudit(filters, signal), ...adminQueryOptions, staleTime: 0, placeholderData: keepPreviousData });

export const useAdminSettings = () =>
  useQuery({ queryKey: adminKeys.settings(), queryFn: ({ signal }) => fetchSettings(signal), ...adminQueryOptions, staleTime: MINUTE });

export const useAdminReports = () =>
  useQuery({ queryKey: adminKeys.reports(), queryFn: ({ signal }) => fetchReports(signal), ...adminQueryOptions, staleTime: MINUTE });

/** Saves the LMS's own settings; the API records the change in the audit log. */
export function useSaveAdminSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AdminSettingValues) => saveSettings(values),
    onSuccess: (saved) => {
      queryClient.setQueryData(adminKeys.settings(), saved);
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "activity"] });
    },
  });
}
