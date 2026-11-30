import { useQuery } from "@tanstack/react-query";
import { shouldRetryApiRead } from "../api/http";
import { fetchPreviewSupport } from "../api/materials";
import type { Viewer } from "../api/viewer";

/** Whether the server can make PDF copies of Office files (D-078). Asked once, while needed. */
export function usePreviewSupport(viewer: Viewer, enabled: boolean) {
  return useQuery({
    queryKey: ["material-preview-support", viewer.role, viewer.id],
    queryFn: ({ signal }) => fetchPreviewSupport(viewer, signal),
    enabled,
    staleTime: 5 * 60_000,
    retry: shouldRetryApiRead,
  });
}
