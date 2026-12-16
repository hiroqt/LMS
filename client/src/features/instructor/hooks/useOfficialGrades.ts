import { useQuery } from "@tanstack/react-query";
import { shouldRetryApiRead } from "../../../shared/api/http";
import { fetchOfficialGrades } from "../api/officialGrades";
import { useInstructorSession } from "./useInstructorSession";

/**
 * One class's official grades (D-110). Every score they are made of is entered on another page,
 * so they are read again each time the Gradebook opens: never the 30 seconds old copy (L-152).
 */
export function useOfficialGrades(classId: string) {
  const { instructorId } = useInstructorSession();
  return useQuery({
    queryKey: ["official-grades", instructorId, classId],
    queryFn: ({ signal }) => fetchOfficialGrades({ id: instructorId, role: "instructor" }, classId, signal),
    retry: shouldRetryApiRead,
    enabled: Boolean(classId),
    staleTime: 0,
    refetchOnMount: "always",
  });
}
