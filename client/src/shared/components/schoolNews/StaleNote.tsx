import { CloudOff } from "lucide-react";
import { formatDateTime } from "../../lib/format";

/** Says that a list is the LMS's last copy because ISMS cannot be reached. Nothing otherwise. */
export function StaleNote({ data }: { data: { isStale: boolean; asOf: string | null } | undefined }) {
  if (!data?.isStale) return null;
  return (
    <p className="m-0 flex items-center gap-2 text-body text-muted">
      <CloudOff aria-hidden className="size-4 shrink-0" />
      ISMS can’t be reached. {data.asOf ? `This was read ${formatDateTime(data.asOf)}.` : "This is the last copy read."}
    </p>
  );
}
