import { ServerCrash } from "lucide-react";
import { describeApiError } from "../../../shared/api/http";
import { Button } from "../../../shared/ui/Button";
import { Skeleton, SkeletonGroup } from "../../../shared/ui/Skeleton";

/** Placeholder lines while a section's first answer is on its way. */
export function Loading({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <SkeletonGroup label={label} className="flex flex-1 flex-col gap-3">
      {Array.from({ length: lines }, (_, index) => <Skeleton key={index} className={index === 0 ? "h-6 w-2/3" : "h-6 w-full"} />)}
    </SkeletonGroup>
  );
}

/** One section's error: what failed in plain words, and a retry. Nothing is shown in its place (no stand-in figures). */
export function LoadError({ error, what, onRetry }: { error: unknown; what: string; onRetry: () => void }) {
  const { title, detail } = describeApiError(error);
  return (
    <div className="flex flex-col items-start gap-3 rounded-card border border-danger/30 bg-danger-soft p-4 font-sans">
      <p className="m-0 flex items-center gap-2 text-body-lg font-semibold text-danger">
        <ServerCrash aria-hidden className="size-5 shrink-0" />
        {title}
      </p>
      <p className="m-0 max-w-prose text-body text-ink">{what} could not be loaded. {detail}</p>
      <Button variant="secondary" onClick={onRetry}>Try again</Button>
    </div>
  );
}
