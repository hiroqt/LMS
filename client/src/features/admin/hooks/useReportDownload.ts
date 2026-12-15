import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { saveBlob } from "../../../shared/api/assignments";
import { describeApiError } from "../../../shared/api/http";
import { useToast } from "../../../shared/ui/toast/useToast";
import { fetchReportFile } from "../api/admin";

/**
 * Downloads one report as the CSV file the API wrote. `busy` is the key of the report on its way,
 * so its button can say so. The API records every download, so the audit log is refreshed after.
 */
export function useReportDownload() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const download = async (key: string, name: string, range: { from?: string; to?: string } = {}) => {
    if (busy) return;
    setBusy(key);
    try {
      const file = await fetchReportFile(key, range);
      saveBlob(file.blob, file.fileName ?? `lms-${key}.csv`);
      toast.show({ title: `${name} downloaded`, tone: "success" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    } catch (error) {
      const { title, detail } = describeApiError(error);
      toast.show({ title: `${name} could not be downloaded`, description: `${title}. ${detail}`, tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  return { busy, download };
}
