import { ArrowRight, ClipboardList, GraduationCap, Pencil, SpellCheck } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { cn } from "../../../../shared/lib/cn";
import { FilterChip, FilterChipGroup } from "../../../../shared/ui/FilterChip";
import { Badge } from "../../../../shared/ui/Badge";
import { Button } from "../../../../shared/ui/Button";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { useSpellingReview, waitingCount } from "../../api/grading";
import { classWork, gradedLabel, type WorkItem } from "../../api/selectors";
import { instructorPaths } from "../../paths";
import { dueLabel } from "./classUtils";
import { ListSearch, type ClassTabProps } from "./shared";

const FILTERS = [
  { id: "All", label: "All work" },
  { id: "Assignment", label: "Assignments" },
  { id: "Assessment", label: "Assessments" },
] as const;

/** "2 spelling answers to review" on an exam's row, once the spelling review list has any. */
function SpellingWaiting({ classId, examId }: { classId: string; examId: string }) {
  const count = waitingCount(useSpellingReview(classId, examId).data);
  if (!count) return null;
  return (
    <span className="flex items-center gap-1.5 text-body text-warning">
      <SpellCheck aria-hidden className="size-4 shrink-0" />
      {count} {count === 1 ? "spelling answer" : "spelling answers"} to review
    </span>
  );
}

export function ClassworkTab({ room, content, goTab }: ClassTabProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<(typeof FILTERS)[number]["id"]>("All");
  const work = classWork(content);
  const shown = work.filter((item) => (type === "All" || item.kind === type) && `${item.title} ${item.kind}`.toLowerCase().includes(query.toLowerCase()));
  const openItem = (item: WorkItem) =>
    navigate(item.kind === "Assignment" ? instructorPaths.assignmentGrading(room.id, item.id) : instructorPaths.examGrading(room.id, item.id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {/* Create is beside the class's tabs (D-084). */}
        <SectionHeading title="Coursework" description="Assignments and assessments" count={work.length} />
        <ListSearch label="Search classwork" placeholder="Search classwork" value={query} onChange={setQuery} />
      </div>
      <FilterChipGroup label="Filter classwork">
        {FILTERS.map((filter) => (
          <FilterChip key={filter.id} selected={type === filter.id} count={filter.id === "All" ? work.length : work.filter((item) => item.kind === filter.id).length} onClick={() => setType(filter.id)}>
            {filter.label}
          </FilterChip>
        ))}
      </FilterChipGroup>
      {shown.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-2 font-sans transition-colors hover:border-primary-300 hover:bg-primary-50">
              <button
                type="button"
                onClick={() => openItem(item)}
                className="flex min-h-touch min-w-0 flex-1 items-center gap-3 rounded-control p-2 text-left font-sans text-ink focus-visible:outline-3 focus-visible:outline-focus"
              >
                <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-control", item.kind === "Assignment" ? "bg-accent-100 text-accent-700" : "bg-info-soft text-info")}>
                  {item.kind === "Assignment" ? <ClipboardList className="size-5" /> : <GraduationCap className="size-5" />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="text-card-title font-semibold break-words">{item.title}</strong>
                  <span className="text-body text-muted">{item.kind} · Due {dueLabel(item.dueAt)} · {item.points} points</span>
                  <span className="text-body text-ink">{gradedLabel(item)}</span>
                  {item.kind === "Assessment" && <SpellingWaiting classId={room.id} examId={item.id} />}
                </span>
              </button>
              <div className="flex flex-wrap items-center gap-2 pr-2">
                <Badge tone={item.closed || item.draft ? "neutral" : "success"} className="shrink-0">{item.draft ? "Draft" : item.closed ? "Closed" : "Published"}</Badge>
                {item.draft ? (
                  <Button
                    variant="secondary"
                    aria-label={`Edit draft ${item.title}`}
                    onClick={() => navigate(item.kind === "Assignment" ? instructorPaths.assignmentEdit(room.id, item.id) : instructorPaths.assessmentEdit(room.id, item.id))}
                    icon={<Pencil aria-hidden className="size-4" />}
                  >
                    Edit draft
                  </Button>
                ) : (
                  /* Assignments can change after publishing (D-059); a closed one opens read-only. */
                  item.kind === "Assignment" && (
                    <Button variant="secondary" aria-label={`Edit ${item.title}`} onClick={() => navigate(instructorPaths.assignmentEdit(room.id, item.id))} icon={<Pencil aria-hidden className="size-4" />}>
                      Edit
                    </Button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<ClipboardList />}
          title={work.length ? "No classwork matches your search" : "No classwork yet"}
          action={<Button variant="secondary" onClick={() => goTab("Modules")}>Go to modules<ArrowRight aria-hidden className="size-4" /></Button>}
        />
      )}
    </div>
  );
}
