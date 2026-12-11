import { Award, Check, ChevronRight, CircleAlert } from "lucide-react";
import { cn } from "../../../shared/lib/cn";
import { formatDue } from "../../../shared/lib/format";
import { Badge } from "../../../shared/ui/Badge";
import { formatPoints } from "../api/work";
import type { Assessment } from "../api/types";
import { toneFor } from "../../../shared/lib/tones";
import { AssessmentTypeIcon } from "./visuals";

export interface AssessmentRowProps {
  item: Assessment;
  courseIndex: number;
  /** Shown before the assessment type, e.g. "IT204 · Quiz". Omit inside a class page. */
  courseCode?: string;
  completed: boolean;
  missing?: boolean;
  /** Visible instructor grade when this work has been graded. */
  score?: number | null;
  onOpen: () => void;
}

export function AssessmentRow({ item, courseIndex, courseCode, completed, missing, score, onOpen }: AssessmentRowProps) {
  const hasScore = score !== undefined && score !== null;
  // Missing work is the status that needs action, so its badge carries an alert icon (D-100).
  const statuses = (
    <>
      {missing && <Badge tone="danger" className="font-semibold"><CircleAlert aria-hidden className="size-3.5" />Missing</Badge>}
      {item.closed && <Badge>Closed</Badge>}
      {item.excused && <Badge>Excused</Badge>}
      {completed && !hasScore && <Badge tone="success"><Check aria-hidden className="size-3.5" />Submitted</Badge>}
    </>
  );
  const hasStatus = Boolean(missing || item.closed || item.excused || (completed && !hasScore));
  const meta = [courseCode, item.type, item.kind === "activity" ? undefined : `${item.questionCount ?? 0} questions`, `${item.points} points`].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-center gap-4 rounded-card border border-line bg-surface p-4 text-left font-sans text-ink transition-colors hover:border-primary-300 hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus motion-reduce:transition-none"
    >
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-control ${toneFor(courseIndex)}`}>
        <AssessmentTypeIcon type={item.type} className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <strong className="text-card-title font-semibold">{item.title}</strong>
          {hasScore && (
            <Badge tone="success" className="font-semibold tabular-nums">
              <Award aria-hidden className="size-3.5" />
              {formatPoints(score)}/{formatPoints(item.points)} points
            </Badge>
          )}
        </span>
        {item.description && <span className="line-clamp-2 text-body text-muted">{item.description}</span>}
        <span className="text-body text-muted">{meta.join(" · ")}</span>
        <span className={cn("text-body sm:hidden", missing ? "font-semibold text-danger" : "text-muted")}>{item.dueAt ? `Due ${formatDue(item.dueAt)}` : "No due date"}</span>
        {/* Phones: under the due date, so the title keeps the row's width. */}
        {hasStatus && <span className="flex flex-wrap gap-2 pt-1 sm:hidden">{statuses}</span>}
      </span>
      <span className="hidden shrink-0 flex-col items-end gap-1 text-right sm:flex">
        <span className="text-body text-muted">Due</span>
        <strong className={cn("text-body font-semibold", missing && "text-danger")}>{item.dueAt ? formatDue(item.dueAt) : "No due date"}</strong>
      </span>
      {hasStatus && <span className="hidden shrink-0 items-center gap-2 sm:flex">{statuses}</span>}
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
    </button>
  );
}
