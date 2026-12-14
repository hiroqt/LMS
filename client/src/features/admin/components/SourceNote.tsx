import { Info } from "lucide-react";
import type { Sourced } from "../api/types";

/**
 * Says so when a list or total is not the whole school: ISMS could not answer, so the LMS shows
 * only what it has synced. Renders nothing when the data came from ISMS.
 */
export function SourceNote({ data }: { data: Sourced | undefined }) {
  if (!data || data.source === "isms") return null;
  return (
    <p role="note" className="m-0 flex items-start gap-2 rounded-control bg-info-soft p-3 font-sans text-body text-info">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span>{data.note ?? "This shows only what the LMS has synced from ISMS, not the whole school."}</span>
    </p>
  );
}
