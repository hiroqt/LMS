import { Check, ChevronRight, ClipboardCheck, Clock, ListChecks, Paperclip, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { Button } from "../../../../shared/ui/Button";
import { Card } from "../../../../shared/ui/Card";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { Field, Input, Textarea } from "../../../../shared/ui/Field";
import { useToast } from "../../../../shared/ui/toast/useToast";
import { useNavigate } from "react-router";
import { describeApiError } from "../../../../shared/api/http";
import { Skeleton, SkeletonGroup } from "../../../../shared/ui/Skeleton";
import { useInstructorActions } from "../../api/actions";
import { safeLink } from "../../api/assignmentGrading";
import type { Viewer } from "../../../../shared/api/viewer";
import { AttachedFile } from "../../../../shared/components/files/AttachedFile";
import { useInstructorSession } from "../../hooks/useInstructorSession";
import { moduleOriginState } from "../../hooks/useModuleOrigin";
import { isTypedAnswer, typeLabel, useRefreshGrading, useSubmissionDetail } from "../../api/grading";
import { AnswerBesideKey, QuestionPrompt } from "../../components/AnswerBesideKey";
import { MatchNoteLabel } from "../../components/MatchNoteLabel";
import { instructorPaths } from "../../paths";
import { type ReviewItem } from "../../api/selectors";
import type { RoleStore } from "../../api/types";

export interface GradeFormProps {
  item: ReviewItem;
  onDone: () => void;
  /** The saved feedback when an already graded attempt is corrected. */
  initialFeedback?: string;
  /** Exams: opens the exam's grading page (spelling review, item analysis, fixing the key). */
  onOpenExamGrading?: () => void;
  /** Assignments: opens the assignment's grading page (file viewer, versions, Return). */
  onOpenAssignmentGrading?: () => void;
  /** Assignments graded with a rubric take levels, not one score: they are graded on the grading page (D-064). */
  byRubric?: boolean;
  /** The work is late on an assignment that takes points off late work: the grading page shows the sum and can waive it. */
  latePenalty?: boolean;
}

const toPoints = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
const unscored = (points: number | null | undefined): points is null | undefined => points === null || points === undefined;

/**
 * Grades one submission. Assignments take one score. Exams show each answer beside the key:
 * essays need points, and typed answers (identification, enumeration, modified true or false)
 * can be overridden; both go through the grade endpoint's `answerPoints`.
 */
export function GradeForm({ item, onDone, initialFeedback = "", onOpenExamGrading, onOpenAssignmentGrading, byRubric = false, latePenalty = false }: GradeFormProps) {
  // This form takes one score and can't show what it becomes, so these two are graded on the assignment's own page.
  const elsewhere = item.kind === "activity" && (byRubric || latePenalty);
  const toast = useToast();
  const { instructorId } = useInstructorSession();
  const viewer: Viewer = { id: instructorId, role: "instructor" };
  const link = safeLink(item.submission?.link);
  const actions = useInstructorActions();
  const refreshGrading = useRefreshGrading();
  const attempt = useSubmissionDetail(item.classroomId, item.courseworkId, item.id, item.kind === "exam");
  const [score, setScore] = useState("");
  const [essayPoints, setEssayPoints] = useState<Record<string, string>>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState(initialFeedback);
  const [error, setError] = useState("");
  const [overrideError, setOverrideError] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const student = `${item.student?.firstName ?? "Student"} ${item.student?.lastName ?? ""}`.trim();
  const questions = attempt.data?.questions ?? [];
  const essays = questions.filter((question) => question.type === "essay");
  const answerOf = (questionId: number) => attempt.data?.answers.find((answer) => answer.questionId === questionId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || elsewhere) return;
    let answerPoints: Record<string, number> | undefined;
    let value = Number(score);
    if (item.kind === "activity") {
      if (score.trim() === "" || Number.isNaN(value) || value < 0 || value > item.maxScore) {
        setError(`Enter a score from 0 to ${item.maxScore}.`);
        return;
      }
    } else {
      answerPoints = {};
      for (const essay of essays) {
        const points = Number(essayPoints[essay.id] ?? "");
        if ((essayPoints[essay.id] ?? "").trim() === "" || Number.isNaN(points) || points < 0 || points > essay.points) {
          setError(`Score every essay from 0 to its points.`);
          return;
        }
        answerPoints[essay.id] = points;
      }
      const problems: Record<string, string> = {};
      for (const question of questions.filter((entry) => isTypedAnswer(entry.type))) {
        const typed = overrides[question.id];
        if (typed === undefined) continue;
        const points = toPoints(typed);
        if (Number.isNaN(points) || points < 0 || points > question.points) problems[question.id] = `Give 0 to ${question.points} points.`;
        else if (points !== answerOf(question.id)?.pointsAwarded) answerPoints[question.id] = points;
      }
      setOverrideError(problems);
      if (Object.keys(problems).length) return;
      // The total the server stores: each answer's points, with the essays and overrides given here.
      value = questions.reduce((sum, question) => sum + (answerPoints?.[question.id] ?? answerOf(question.id)?.pointsAwarded ?? 0), 0);
    }
    setSaving(true);
    const result = await actions.saveGrade(item, value, feedback, answerPoints);
    setSaving(false);
    if (!result.ok) {
      toast.show({ title: "Could not save the grade", description: result.message, tone: "danger" });
      return;
    }
    if (item.kind === "exam") await refreshGrading();
    toast.show({ title: "Grade saved", description: `${student} · ${Math.round(value * 100) / 100} / ${item.maxScore}`, tone: "success" });
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby="grading-title" className="@container flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h3 id="grading-title" className="m-0 font-sans text-section font-semibold">{item.title}</h3>
        <p className="m-0 text-body text-muted">{item.kind === "activity" ? "Assignment" : "Assessment"} · {student}</p>
        {onOpenExamGrading && (
          <Button variant="secondary" className="mt-1 max-w-full shrink self-start whitespace-normal" icon={<ListChecks aria-hidden className="size-4" />} onClick={onOpenExamGrading}>
            Spelling review and item analysis
          </Button>
        )}
      </div>
      {item.kind === "activity" ? (
        <>
          <dl className="m-0 flex min-w-0 flex-col gap-3 rounded-control bg-canvas p-3">
            {item.submission?.fileAttachmentUrl && (
              <div className="flex flex-col"><dt className="flex items-center gap-1.5 text-body text-muted"><Paperclip aria-hidden className="size-4" />File name typed before uploads</dt><dd className="m-0 text-body font-medium break-words">{item.submission.fileAttachmentUrl}</dd></div>
            )}
            <div className="flex min-w-0 flex-col gap-2">
              <dt className="flex items-center gap-1.5 text-body text-muted"><Paperclip aria-hidden className="size-4" />Files</dt>
              <dd className="m-0 flex min-w-0 flex-col gap-2">
                {item.submission?.files?.length
                  ? item.submission.files.map((file) => <AttachedFile key={file.id} file={file} viewer={viewer} note={file.sameAsAnotherStudent ? <span>Same file as another student</span> : undefined} />)
                  : <span className="text-body">No files</span>}
              </dd>
            </div>
            {item.submission?.link && (
              <div className="flex min-w-0 flex-col">
                <dt className="text-body text-muted">Link</dt>
                <dd className="m-0 text-body break-all">
                  {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="font-medium text-primary-700 underline">{link}<span className="sr-only"> (opens in a new tab)</span></a> : item.submission.link}
                </dd>
              </div>
            )}
            <div className="flex flex-col"><dt className="text-body text-muted">Student note</dt><dd className="m-0 text-body break-words whitespace-pre-wrap">{item.submission?.submissionText || "No note"}</dd></div>
          </dl>
          {onOpenAssignmentGrading && (
            <Button variant="secondary" className="max-w-full shrink self-start whitespace-normal" icon={<ListChecks aria-hidden className="size-4" />} onClick={onOpenAssignmentGrading}>
              Open the grading page
            </Button>
          )}
          {byRubric ? (
            <p className="m-0 rounded-control bg-canvas p-3 text-body">This assignment is graded with a rubric. Open the grading page to choose a level for each criterion.</p>
          ) : latePenalty ? (
            <p className="m-0 rounded-control bg-canvas p-3 text-body">This work is late, and this assignment takes points off late work. Open the grading page to see what the score becomes, or to waive the penalty.</p>
          ) : (
            <Field label={`Score (0–${item.maxScore})`} required error={error || undefined}>
              <Input type="number" inputMode="numeric" min={0} max={item.maxScore} value={score} onChange={(event) => setScore(event.target.value)} />
            </Field>
          )}
        </>
      ) : attempt.isPending ? (
        <SkeletonGroup label="Loading the attempt" className="flex flex-col gap-2"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-20 w-full" /></SkeletonGroup>
      ) : attempt.isError ? (
        <p role="alert" className="m-0 text-body text-danger">{describeApiError(attempt.error).title}. <button type="button" onClick={() => void attempt.refetch()} className="min-h-touch border-0 bg-transparent font-sans font-semibold text-primary-700 underline">Try again</button></p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-body">The server scored every question except essays. Score each essay below; you can also change the points of a typed answer. The total is added up for you.</p>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {questions.map((question, index) => {
              const answer = answerOf(question.id);
              const awarded = answer?.pointsAwarded;
              return (
                <li key={question.id} className="flex min-w-0 flex-col gap-2 rounded-control bg-canvas p-3 text-body">
                  <span className="font-semibold">{index + 1}. <QuestionPrompt question={question} /></span>
                  <span className="text-muted">{typeLabel(question.type)} · {question.points} {question.points === 1 ? "point" : "points"}</span>
                  <AnswerBesideKey question={question} answer={answer} />
                  <MatchNoteLabel note={answer?.matchNote} decision={answer?.decision} className="self-start" />
                  {question.type === "essay" ? (
                    <Field label={`Points for question ${index + 1} (0–${question.points})`} required error={error && !essayPoints[question.id] ? error : undefined}>
                      <Input type="number" inputMode="decimal" min={0} max={question.points} value={essayPoints[question.id] ?? ""} onChange={(event) => setEssayPoints((current) => ({ ...current, [question.id]: event.target.value }))} />
                    </Field>
                  ) : (
                    <>
                      <span className="flex items-center gap-2 text-muted">
                        {unscored(awarded) ? <Clock aria-hidden className="size-4 text-warning" /> : awarded >= question.points ? <Check aria-hidden className="size-4 text-success" /> : <X aria-hidden className="size-4 text-danger" />}
                        {unscored(awarded) ? `Not scored yet · ${question.points} possible` : `Scored ${awarded} of ${question.points}`}
                      </span>
                      {isTypedAnswer(question.type) && (
                        <Field label={`Points for question ${index + 1} (0–${question.points})`} hint="Change it to override the automatic score." error={overrideError[question.id]} className="max-w-xs">
                          <Input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={question.points}
                            value={overrides[question.id] ?? (unscored(awarded) ? "" : String(awarded))}
                            onChange={(event) => {
                              const next = event.target.value;
                              setOverrides((current) => ({ ...current, [question.id]: next }));
                            }}
                          />
                        </Field>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <Field label="Feedback" hint="Optional. Students see it with their grade.">
        <Textarea rows={3} value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Optional feedback" />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={saving || elsewhere}>Save grade</Button>
      </div>
    </form>
  );
}

export interface SubmissionsTabProps {
  items: ReviewItem[];
  store: RoleStore;
}

export function SubmissionsTab({ items, store }: SubmissionsTabProps) {
  const navigate = useNavigate();

  const openSubmission = (item: ReviewItem) => {
    const coursework = item.kind === "activity"
      ? store.activities.find((activity) => activity.id === item.courseworkId)
      : store.exams.find((exam) => exam.id === item.courseworkId);
    const mod = coursework?.moduleId ? store.modules.find((entry) => entry.id === coursework.moduleId) : undefined;
    const topMod = mod?.parentId ? store.modules.find((entry) => entry.id === mod.parentId) ?? mod : mod;
    const state = topMod ? moduleOriginState({ id: topMod.id, title: topMod.title }) : undefined;
    const path = item.kind === "activity"
      ? instructorPaths.assignmentGrading(item.classroomId, item.courseworkId, { student: item.student?.id })
      : instructorPaths.examGrading(item.classroomId, item.courseworkId);
    navigate(path, state ? { state } : undefined);
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading title="Submissions" description="Recent student submissions from this class." count={items.length} />
      {items.length ? (
        <Card className="p-2">
          <ul aria-label="Recent submissions" className="m-0 flex list-none flex-col gap-1 p-0">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => openSubmission(item)}
                  className="group flex min-h-touch w-full items-center justify-between gap-3 rounded-control border-0 bg-transparent px-3 py-2 text-left font-sans transition-colors hover:bg-primary-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <strong className="text-body font-semibold text-ink">{item.title}</strong>
                    <span className="text-body text-muted">
                      {item.student?.firstName} {item.student?.lastName} · {item.kind === "activity" ? "Assignment" : "Assessment"} · awaiting grade
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState icon={<ClipboardCheck />} title="No submissions waiting" description="New work from this class appears here after students submit." />
      )}
    </div>
  );
}
