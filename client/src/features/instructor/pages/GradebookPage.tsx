import { TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Loading, LoadError } from "../../../shared/components/LoadState";
import { SectionHeading } from "../../../shared/components/SectionHeading";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { Card } from "../../../shared/ui/Card";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { Field, Select } from "../../../shared/ui/Field";
import { SegmentedControl } from "../../../shared/ui/SegmentedControl";
import { GRADE_VIEW_LABELS, gradedCount, rulesLine, type OfficialGrades } from "../api/officialGrades";
import { subjectOf } from "../api/selectors";
import { OfficialGradesTable } from "../components/gradebook/OfficialGradesTable";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { useOfficialGrades } from "../hooks/useOfficialGrades";
import { GRADE_VIEWS, gradeViewOf, instructorPaths, type GradeView } from "../paths";

const VIEW_OPTIONS = GRADE_VIEWS.map((value) => ({ value, label: GRADE_VIEW_LABELS[value] }));
const noticeLink = "font-semibold text-warning underline focus-visible:outline-3 focus-visible:outline-focus";

/** Work or attendance the server could not place, so the grades it could change are held back. */
function Unplaced({ grades }: { grades: OfficialGrades }) {
  const { classId, unplacedWork: work, unplacedAttendance: attendance } = grades;
  if (work === 0 && attendance === 0) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-card border border-warning/30 bg-warning-soft p-3 text-body text-warning">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-col gap-1">
        {work > 0 && (
          <p className="m-0">
            {work} {work === 1 ? "piece of work has" : "pieces of work have"} no grading period or component, so the grades {work === 1 ? "it" : "they"} could change are not shown.{" "}
            <Link to={instructorPaths.classPage(classId, "Classwork", { view: "grading" })} className={noticeLink}>Set them in Classwork, Grading</Link>
          </p>
        )}
        {attendance > 0 && (
          <p className="m-0">
            {attendance} {attendance === 1 ? "attendance record has" : "attendance records have"} no grading period.{" "}
            <Link to={instructorPaths.classPage(classId, "People", { view: "attendance" })} className={noticeLink}>Choose it in People, Attendance</Link>
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The Gradebook (D-110): the school's official grade for each student of a class, for Midterm,
 * for Finals, or the Final Grade. The class and the view are in the URL. The server works every
 * number out (D-109); this page shows them and says what is still missing. Nothing is edited here.
 */
export default function GradebookPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { store, rooms } = useInstructorWorkspace();
  const urlClass = rooms.find((item) => item.id === params.get("class"))?.id ?? rooms[0]?.id ?? "";
  const urlView = gradeViewOf(params.get("view"));
  // Show the choice at once; the URL follows (L-028).
  const [pending, setPending] = useState<{ classId: string; view: GradeView } | null>(null);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- clears the optimistic choice once the URL catches up
    if (pending && pending.classId === urlClass && pending.view === urlView) setPending(null);
  }, [pending, urlClass, urlView]);
  const classId = pending?.classId ?? urlClass;
  const view = pending?.view ?? urlView;
  const grades = useOfficialGrades(classId);

  const header = <PageHeader title="Gradebook" description="The school's official grade for each student, worked out from the scores, attendance and character you record." />;
  const room = rooms.find((item) => item.id === classId);
  if (!room) return <>{header}<EmptyState title="No classes yet" description="Your classes appear here once the school assigns them to you." /></>;

  const show = (next: Partial<{ classId: string; view: GradeView }>) => {
    const target = { classId, view, ...next };
    setPending(target);
    navigate(instructorPaths.gradebook(target.classId, target.view), { replace: true });
  };
  const className = (item: typeof room) => [subjectOf(store, item)?.title, item.section].filter(Boolean).join(" · ");
  const title = view === "final" ? "Final Grade" : `${GRADE_VIEW_LABELS[view]} grades`;
  // A copy kept from an earlier visit is not shown: a score entered since would be missing from it (L-152).
  const data = grades.isFetchedAfterMount ? grades.data : undefined;

  return (
    <>
      {header}
      <Card className="flex flex-col gap-4 p-5 @2xl:flex-row @2xl:items-end @2xl:justify-between">
        <Field label="Class" className="w-full @2xl:max-w-xl">
          <Select value={classId} onChange={(event) => show({ classId: event.target.value })}>
            {rooms.map((item) => <option key={item.id} value={item.id}>{className(item)}</option>)}
          </Select>
        </Field>
        <SegmentedControl label="Grade shown" value={view} options={VIEW_OPTIONS} onChange={(next) => show({ view: next })} className="self-start @2xl:self-auto" />
      </Card>
      {data ? (
        <>
          <p className="m-0 text-body text-ink">{rulesLine(data.rules)}</p>
          <Unplaced grades={data} />
          {/* One landmark for the grades: the table's own frame, named by the view and the class. */}
          <section className="flex min-w-0 flex-col gap-3">
            <SectionHeading
              title={title}
              description={data.students.length ? `${gradedCount(data, view)} of ${data.students.length} students have ${view === "final" ? "a Final Grade" : `a ${GRADE_VIEW_LABELS[view]} grade`}. A grade shows once everything it is made of is recorded.` : undefined}
            />
            {data.students.length ? (
              <OfficialGradesTable
                grades={data}
                view={view}
                caption={`${title} · ${className(room)}`}
                isAssessment={(workId) => store.exams.some((exam) => exam.id === workId)}
              />
            ) : (
              <p className="m-0 rounded-card border border-dashed border-line-strong p-4 text-body text-muted">No students are on this class list yet.</p>
            )}
          </section>
        </>
      ) : grades.isError ? (
        <LoadError error={grades.error} what="The grades" onRetry={() => void grades.refetch()} />
      ) : (
        <Loading label="Loading the grades" lines={5} />
      )}
    </>
  );
}
