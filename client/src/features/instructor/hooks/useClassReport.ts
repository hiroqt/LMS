import { useQuery } from "@tanstack/react-query";
import { shouldRetryApiRead } from "../../../shared/api/http";
import { fetchClassReport, fetchClassReports } from "../api/reports";
import { useInstructorSession } from "./useInstructorSession";

/**
 * One class's report (D-078). Read again each time the tab opens: what it counts is changed on
 * other tabs and pages, and its notice sends the instructor to one of them (L-152).
 */
export function useClassReport(classId: string) {
  const { instructorId } = useInstructorSession();
  return useQuery({
    queryKey: ["class-report", instructorId, classId],
    queryFn: ({ signal }) => fetchClassReport({ id: instructorId, role: "instructor" }, classId, signal),
    retry: shouldRetryApiRead,
    staleTime: 0,
  });
}

/** Every current class of the instructor, side by side (D-078). */
export function useClassReports() {
  const { instructorId } = useInstructorSession();
  return useQuery({
    queryKey: ["class-reports", instructorId],
    queryFn: ({ signal }) => fetchClassReports({ id: instructorId, role: "instructor" }, signal),
    retry: shouldRetryApiRead,
  });
}
