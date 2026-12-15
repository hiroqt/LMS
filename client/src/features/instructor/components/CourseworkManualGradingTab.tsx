import { ClipboardCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { cn } from "../../../shared/lib/cn";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Dialog, DialogClose, DialogContent } from "../../../shared/ui/Dialog";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { Field, Input } from "../../../shared/ui/Field";
import { useToast } from "../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../api/actions";
import { classContent, gradedLabel, notHandedInGrades, studentsWithoutWork, type WorkItem } from "../api/selectors";
import type { RoleStore, User } from "../api/types";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { GradeForm } from "../pages/class/SubmissionsTab";
import { instructorPaths } from "../paths";

function ManualStudentRow({ student, item, classroomId }: { student: User; item: Pick<WorkItem, "id" | "points">; classroomId: string }) {
  const toast = useToast();
  const actions = useInstructorActions();
  const [open, setOpen] = useState(false);
  const [points, setPoints] = useState("0");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const name = `${student.firstName} ${student.lastName}`.trim();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const value = Number(points);
    if (points.trim() === "" || Number.isNaN(value) || value < 0 || value > item.points) {
      setError(`Enter a score from 0 to ${item.points}.`);
      return;
    }
    setSaving(true);
    const result = await actions.gradeNotHandedIn(classroomId, item.id, student.id, value);
    setSaving(false);
    if (!result.ok) {
      toast.show({ title: "Could not save the grade", description: result.fieldErrors?.points?.[0] ?? result.message, tone: "danger" });
      return;
    }
    toast.show({ title: "Grade saved", description: `${name} · ${value} / ${item.points}`, tone: "success" });
    setOpen(false);
  };

  return (
    <li className="flex flex-col gap-2 rounded-control border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body font-medium">{name}</span>
        {!open && (
          <Button variant="secondary" onClick={() => { setPoints("0"); setError(""); setOpen(true); }} aria-label={`Grade ${name}`}>
            Grade
          </Button>
        )}
      </div>
      {open && (
        <form onSubmit={save} noValidate className="flex flex-wrap items-end gap-2">
          <Field label={`Points (0–${item.points})`} required error={error || undefined}>
            <Input type="number" inputMode="decimal" min={0} max={item.points} value={points} onChange={(event) => { setPoints(event.target.value); setError(""); }} />
          </Field>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving} aria-label={`Save grade for ${name}`}>Save grade</Button>
          </div>
        </form>
      )}
    </li>
  );
}

/**
 * Manual grading tab inside an assignment or assessment grading page:
 * shows pending submissions (if any) and students who have not handed in yet.
 */
export function CourseworkManualGradingTab({
  classId,
  courseworkId,
  kind,
  store,
}: {
  classId: string;
  courseworkId: string;
  kind: "activity" | "exam";
  store: RoleStore;
}) {
  const toast = useToast();
  const actions = useInstructorActions();
  const navigate = useNavigate();
  const { queue } = useInstructorWorkspace();
  const items = queue.filter((item) => item.classroomId === classId && item.courseworkId === courseworkId && item.kind === kind);
  const [selectedId, setSelectedId] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [points, setPoints] = useState("0");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  const content = classContent(store, classId);
  const raw = kind === "activity"
    ? content.activities.find((entry) => entry.id === courseworkId)
    : content.exams.find((entry) => entry.id === courseworkId);
  const workItem: Omit<WorkItem, "gradingPeriod" | "gradeComponent"> | undefined = raw
    ? {
        id: raw.id,
        title: raw.title,
        kind: kind === "activity" ? "Assignment" : "Assessment",
        dueAt: raw.dueAt,
        points: "maxScore" in raw ? raw.maxScore : raw.totalMarks,
        status: raw.status,
        closed: Boolean(raw.closed),
        draft: Boolean(raw.draft),
        gradedCount: raw.gradedCount ?? 0,
        rosterCount: raw.rosterCount ?? 0,
      }
    : undefined;

  const missing = workItem ? studentsWithoutWork(store, workItem, content.students) : [];
  const given = workItem ? notHandedInGrades(store, workItem, content.students) : [];

  const giveAll = async () => {
    if (!workItem) return;
    const value = Number(points);
    if (points.trim() === "" || Number.isNaN(value) || value < 0 || value > workItem.points) {
      setError(`Enter a score from 0 to ${workItem.points}.`);
      return;
    }
    setSaving(true);
    const result = await actions.gradeEveryoneNotHandedIn(classId, workItem.id, value);
    setSaving(false);
    if (!result.ok) {
      toast.show({ title: "Could not save the grades", description: result.fieldErrors?.points?.[0] ?? result.message, tone: "danger" });
      return;
    }
    setConfirming(false);
    const skipped = result.waiting ? ` ${result.waiting} ${result.waiting === 1 ? "student still has" : "students still have"} time of their own and ${result.waiting === 1 ? "was" : "were"} skipped.` : "";
    toast.show({ title: "Grades saved", description: `${value} / ${workItem.points} for ${result.graded} ${result.graded === 1 ? "student" : "students"}.${skipped}`, tone: "success" });
  };

  if (!items.length && !missing.length && !given.length) {
    return (
      <EmptyState
        icon={<ClipboardCheck />}
        title="No students waiting for manual grading"
        description="Everyone in this class has handed in and been graded."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card className="self-start p-2">
            <ul aria-label="Submissions waiting for manual grading" className="m-0 flex list-none flex-col p-0">
              {items.map((item) => {
                const active = selected?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => setSelectedId(item.id)}
                      className={cn(
                        "flex min-h-touch w-full flex-col items-start justify-center gap-0.5 rounded-control border-0 px-3 py-2 text-left font-sans focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus",
                        active ? "bg-primary-100" : "bg-transparent hover:bg-primary-50",
                      )}
                    >
                      <strong className="text-body font-semibold text-ink">
                        {item.student?.firstName} {item.student?.lastName}
                      </strong>
                      <span className="text-body text-muted">Awaiting grade</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
          {selected && (
            <GradeForm
              key={selected.id}
              item={selected}
              onDone={() => setSelectedId(undefined)}
              // Rubric or late-penalty work is graded on the Submissions tab, which shows the sum (D-064).
              onOpenAssignmentGrading={kind === "activity" ? () => navigate(instructorPaths.assignmentGrading(classId, courseworkId, { student: selected.student?.id })) : undefined}
              byRubric={kind === "activity" && Boolean(store.activities.find((activity) => activity.id === courseworkId)?.rubricId)}
              latePenalty={
                kind === "activity" &&
                (selected.submission?.daysLate ?? 0) > 0 &&
                (store.activities.find((activity) => activity.id === courseworkId)?.latePenaltyPercentPerDay ?? 0) > 0
              }
            />
          )}
        </div>
      )}

      {workItem && (missing.length > 0 || given.length > 0) && (
        <section aria-labelledby="manual-not-handed-in" className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-5 font-sans">
          <h3 id="manual-not-handed-in" className="m-0 text-section font-semibold">Students without a submission</h3>
          <p className="m-0 text-body text-muted">{gradedLabel(workItem)} · {missing.length} {missing.length === 1 ? "student has" : "students have"} handed in nothing.</p>
          {missing.length > 0 && (
            <>
              <ul aria-label={`Didn't hand in ${workItem.title}`} className="m-0 flex list-none flex-col gap-2 p-0">
                {missing.map((student) => <ManualStudentRow key={`${workItem.id}-${student.id}`} student={student} item={workItem} classroomId={classId} />)}
              </ul>
              <Button variant="secondary" className="max-w-full shrink self-start whitespace-normal" onClick={() => { setPoints("0"); setError(""); setConfirming(true); }}>
                Give 0 to everyone who didn't hand in
              </Button>
            </>
          )}
          {given.length > 0 && (
            <div className="flex flex-col gap-1">
              <h4 className="m-0 text-card-title font-semibold">Graded as not handed in</h4>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-body">
                {given.map(({ student, score }) => (
                  <li key={student.id}>{student.firstName} {student.lastName} · Not handed in · {score ?? 0} / {workItem.points}</li>
                ))}
              </ul>
            </div>
          )}
          <Dialog open={confirming} onOpenChange={setConfirming}>
            {confirming && (
              <DialogContent
                title="Grade everyone who didn't hand in?"
                description={`${missing.length} ${missing.length === 1 ? "student" : "students"} with nothing handed in for “${workItem.title}” get this score. Work already handed in or started is not changed.`}
                footer={
                  <>
                    <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
                    <Button loading={saving} onClick={() => void giveAll()}>Give the grade</Button>
                  </>
                }
              >
                <Field label={`Points for each student (0–${workItem.points})`} required error={error || undefined}>
                  <Input type="number" inputMode="decimal" min={0} max={workItem.points} value={points} onChange={(event) => { setPoints(event.target.value); setError(""); }} />
                </Field>
              </DialogContent>
            )}
          </Dialog>
        </section>
      )}
    </div>
  );
}
