import { useQuery } from "@tanstack/react-query";
import { shouldRetryApiRead } from "../api/http";
import { fetchBirthdays, fetchSchoolAnnouncements } from "../api/schoolNews";
import type { Viewer } from "../api/viewer";

// Read apart from the workspace overview, so a slow or stopped ISMS never holds up a page (D-107).
const options = { retry: shouldRetryApiRead, networkMode: "always", staleTime: 5 * 60_000 } as const;

export function useSchoolAnnouncements(viewer: Viewer) {
  return useQuery({ queryKey: ["school-news", "announcements", viewer.role, viewer.id], queryFn: ({ signal }) => fetchSchoolAnnouncements(viewer, signal), ...options });
}

/** Instructors only. */
export function useBirthdays(viewer: Viewer) {
  return useQuery({ queryKey: ["school-news", "birthdays", viewer.id], queryFn: ({ signal }) => fetchBirthdays(viewer, signal), ...options });
}
