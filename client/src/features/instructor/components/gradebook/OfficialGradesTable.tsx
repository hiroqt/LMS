import type { ReactNode } from "react";
import { Link } from "react-router";
import { PERIOD_LABELS, type GradingPeriod } from "../../../../shared/lib/officialGrades";
import { Badge } from "../../../../shared/ui/Badge";
import { missingText, partPercent, reasonLink, remarksLabel, type OfficialGrades, type StudentGrades } from "../../api/officialGrades";
import { instructorPaths, type GradeView } from "../../paths";

const link = "rounded-control font-medium text-primary-700 underline focus-visible:outline-3 focus-visible:outline-focus";
const numeric = "px-3 py-3 text-right tabular-nums whitespace-nowrap";

/** A dash to look at, and words to hear, where there is nothing to show yet. */
function Blank() {
  return (
    <>
      <span aria-hidden>—</span>
      <span className="sr-only">None yet</span>
    </>
  );
}

const shown = (text: string | null) => (text === null ? <Blank /> : text);

function Remarks({ remarks, children }: { remarks: string | null; children: ReactNode }) {
  const known = remarksLabel(remarks);
  return <td className="min-w-56 px-3 py-3">{known ? <Badge tone={known.tone}>{known.label}</Badge> : children}</td>;
}

/**
 * What is still missing for a grade, each a link to where it is entered. One sentence that wraps,
 * not a line each: a row with everything missing stays about as tall as a row with a grade.
 */
function Missing({ name, items }: { name: string; items: Array<{ key: string; text: string; to: string }> }) {
  return (
    <p className="m-0 leading-7">
      <span className="text-muted">Missing: </span>
      <span role="list" aria-label={`Missing for ${name}`}>
        {items.map((item, index) => (
          <span role="listitem" key={item.key}>
            <Link to={item.to} className={link}>{item.text}</Link>
            {index < items.length - 1 ? ", " : ""}
          </span>
        ))}
      </span>
    </p>
  );
}

function Student({ student }: { student: StudentGrades }) {
  return (
    <th scope="row" className="min-w-40 px-3 py-3 font-semibold">
      {student.name}
      {student.studentNo && <span className="block font-normal whitespace-nowrap text-muted">ID {student.studentNo}</span>}
    </th>
  );
}

export interface OfficialGradesTableProps {
  grades: OfficialGrades;
  view: GradeView;
  /** Names the table and its scroll frame: the view and the class. */
  caption: string;
  /** Whether a piece of work is an assessment, so a missing score opens the right grading page. */
  isAssessment: (workId: string) => boolean;
}

/**
 * A class's official grades as the server worked them out (D-110): one row per student, with
 * the five parts of a grading period or the two period grades of the Final Grade. A row with
 * no grade says what is missing instead, each a link to where it is entered. Shows only.
 * Sized to fit a laptop without scrolling sideways; on a phone it scrolls inside its frame.
 * The frame is `relative` so the hidden "None yet" labels scroll with it (L-058).
 */
export function OfficialGradesTable({ grades, view, caption, isAssessment }: OfficialGradesTableProps) {
  const period = view === "final" ? null : (view satisfies GradingPeriod);
  const head = period ? ["Student", "Term exam", "Quizzes", "Output", "Attendance", "Character", "Grade", "Equivalent", "Remarks"] : ["Student", "Midterm", "Finals", "Final Grade", "Equivalent", "Remarks"];
  const last = head.length - 1;

  return (
    <div role="region" aria-label={caption} tabIndex={0} className="relative overflow-x-auto rounded-card border border-line bg-surface focus-visible:outline-3 focus-visible:outline-focus">
      <table className={`w-full border-collapse text-left font-sans text-body ${period ? "min-w-[56rem]" : "min-w-[40rem]"}`}>
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-canvas text-muted">
          <tr>
            {head.map((label, index) => (
              <th key={label} scope="col" className={`px-3 py-3 font-medium whitespace-nowrap ${index === 0 || index === last ? "" : "text-right"}`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grades.students.map((student) => {
            if (period) {
              const grade = student[period];
              return (
                <tr key={student.studentId} className="border-t border-line align-top">
                  <Student student={student} />
                  <td className={numeric}>{shown(grade.termExam.percent === null ? null : partPercent(grade.termExam.percent))}</td>
                  <td className={numeric}>{shown(grade.quizzes.percent === null ? null : partPercent(grade.quizzes.percent))}</td>
                  <td className={numeric}>{shown(grade.output.percent === null ? null : partPercent(grade.output.percent))}</td>
                  <td className={numeric}>{shown(grade.attendance.percent === null ? null : partPercent(grade.attendance.percent))}</td>
                  <td className={numeric}>{shown(grade.character === null ? null : partPercent(grade.character))}</td>
                  <td className={`${numeric} font-semibold`}>{shown(grade.grade === null ? null : String(grade.grade))}</td>
                  <td className={numeric}>{shown(grade.equivalent)}</td>
                  <Remarks remarks={grade.remarks}>
                    <Missing
                      name={student.name}
                      items={grade.reasons.map((reason) => ({
                        key: `${reason.code}-${reason.part ?? ""}`,
                        text: missingText(reason),
                        to: reasonLink(reason, grades.classId, student.studentId, isAssessment),
                      }))}
                    />
                  </Remarks>
                </tr>
              );
            }
            const waiting = (["midterm", "finals"] as const).filter((item) => student[item].grade === null);
            return (
              <tr key={student.studentId} className="border-t border-line align-top">
                <Student student={student} />
                <td className={numeric}>{shown(student.midterm.grade === null ? null : String(student.midterm.grade))}</td>
                <td className={numeric}>{shown(student.finals.grade === null ? null : String(student.finals.grade))}</td>
                <td className={`${numeric} font-semibold`}>{shown(student.finalGrade.grade === null ? null : String(student.finalGrade.grade))}</td>
                <td className={numeric}>{shown(student.finalGrade.equivalent)}</td>
                <Remarks remarks={student.finalGrade.remarks}>
                  <Missing
                    name={student.name}
                    items={waiting.map((item) => ({ key: item, text: `the ${PERIOD_LABELS[item]} grade`, to: instructorPaths.gradebook(grades.classId, item) }))}
                  />
                </Remarks>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
