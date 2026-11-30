import { useQuery } from "@tanstack/react-query";
import { shouldRetryApiRead } from "../../../shared/api/http";
import { fetchClassReport, fetchClassReports } from "../api/reports";
import { useInstructorSession } from "./useInstructorSession";

/** One class's report (D-078). */
export function useClassReport(classId: string) {
  const { instructorId } = useInstructorSession();
  return useQuery({
    queryKey: ["class-report", instructorId, classId],
    queryFn: ({ signal }) => fetchClassReport({ id: instructorId, role: "instructor" }, classId, signal),
    retry: shouldRetryApiRead,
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
