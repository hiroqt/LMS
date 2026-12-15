import { useQuery } from "@tanstack/react-query";
import { getJson } from "../../../shared/api/http";

/** What an admin set under System configuration for the sign-in page (D-105). Empty strings mean "not set". */
export interface SchoolInfo {
  schoolName: string;
  supportEmail: string;
  signInNotice: string;
}

/**
 * Read without signing in. The sign-in page works the same without it: while it loads, or when
 * the API cannot answer, there is simply no notice.
 */
export function useSchoolInfo(): SchoolInfo | undefined {
  return useQuery({
    queryKey: ["lms", "info"],
    // No viewer: nobody is signed in here. `identity` still sends the browser tests' sandbox header,
    // so a test reads the settings of its own database.
    queryFn: ({ signal }) => getJson<SchoolInfo>("/api/lms/info", { signal, identity: true, viewer: null }),
    retry: false,
    networkMode: "always",
    staleTime: 5 * 60_000,
  }).data;
}
