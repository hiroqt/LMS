import { getJson } from "../../../shared/api/http";
import type { Viewer } from "../../../shared/api/viewer";
import { PERIOD_LABELS, type GradeComponent, type GradingPeriod } from "../../../shared/lib/officialGrades";
import { instructorPaths, type GradeView } from "../paths";

/*
 * A class's official grades (D-109, D-110), worked out by the server from the school's rules. This
 * file only reads them and puts them into words: nothing here computes, rounds or passes a grade.
 */

export interface GradeRules {
  weights: { termExam: number; quizzes: number; output: number; attendance: number; character: number };
  passingGrade: number;
  conditionalGrade: number;
  equivalents: Array<{ from: number; to: number; equivalent: string; remarks: string }>;
}

/** One part made of work. `percent` is null until every piece that counts has a score. */
export interface WorkPart {
  percent: number | null;
  counted: number;
  missing: number;
  excused: number;
}

export interface AttendancePart {
  percent: number | null;
  daysPresent: number | null;
  schoolDays: number;
}

export type BlankCode = "unplaced_work" | "unplaced_attendance" | "nothing_to_count" | "missing_scores" | "no_attendance" | "attendance_missing" | "no_character";

/** Why a grade is not shown yet. `work` names the pieces of work a missing score is for. */
export interface BlankReason {
  code: BlankCode | (string & {});
  part?: GradeComponent | null;
  count?: number | null;
  work?: number[] | null;
}

export interface PeriodGrade {
  termExam: WorkPart;
  quizzes: WorkPart;
  output: WorkPart;
  attendance: AttendancePart;
  character: number | null;
  grade: number | null;
  equivalent: string | null;
  remarks: string | null;
  reasons: BlankReason[];
}

export interface FinalGrade {
  grade: number | null;
  equivalent: string | null;
  remarks: string | null;
}

export interface StudentGrades {
  studentId: string;
  /** The school ID number; null until ISMS sends one. */
  studentNo: string | null;
  name: string;
  midterm: PeriodGrade;
  finals: PeriodGrade;
  finalGrade: FinalGrade;
}

export interface OfficialGrades {
  classId: string;
  rules: GradeRules;
  /** Published or closed work with no grading period or no component. */
  unplacedWork: number;
  /** Attendance records with no grading period. */
  unplacedAttendance: number;
  students: StudentGrades[];
}

export const fetchOfficialGrades = (viewer: Viewer, classId: string, signal?: AbortSignal) =>
  getJson<OfficialGrades>(`/api/classes/${encodeURIComponent(classId)}/official-grades`, { identity: true, viewer, signal });

export const GRADE_VIEW_LABELS: Record<GradeView, string> = { ...PERIOD_LABELS, final: "Final Grade" };

/** "Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%. Set by the school. Passing grade: 75." */
export function rulesLine({ weights, passingGrade }: GradeRules): string {
  const parts = [["Term exam", weights.termExam], ["Quizzes", weights.quizzes], ["Output", weights.output], ["Attendance", weights.attendance], ["Character", weights.character]] as const;
  return `${parts.map(([label, weight]) => `${label} ${weight}%`).join(", ")}. Set by the school. Passing grade: ${passingGrade}.`;
}

/** A part or a score as the server sent it: "86.67%", or a dash while there is nothing to show. */
export const partPercent = (value: number | null | undefined) => (value === null || value === undefined ? "—" : `${value}%`);

/** The school's remarks in sentence case (C-019): "PASSED" is shown as "Passed". */
export function remarksLabel(remarks: string | null): { label: string; tone: "success" | "warning" | "danger" | "neutral" } | null {
  if (!remarks) return null;
  const label = remarks.charAt(0) + remarks.slice(1).toLowerCase();
  return { label, tone: remarks === "PASSED" ? "success" : remarks === "CONDITIONAL" ? "warning" : remarks === "FAILED" ? "danger" : "neutral" };
}

const PART_NAMES: Record<GradeComponent, { one: string; a: string }> = {
  term_exam: { one: "term exam", a: "a term exam" },
  quiz: { one: "quiz", a: "a quiz" },
  output: { one: "output", a: "an output" },
};

const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;

/**
 * What one reason says is missing, to read after "Missing:": "2 quiz scores", "a character score".
 * Short, because a row lists every one of them in a table cell.
 */
export function missingText(reason: BlankReason): string {
  const count = reason.count ?? 0;
  const part = reason.part ? PART_NAMES[reason.part] : undefined;
  switch (reason.code) {
    case "unplaced_work":
      return `a period or component for ${many(count, "piece of work", "pieces of work")}`;
    case "unplaced_attendance":
      return `a period for ${many(count, "attendance record", "attendance records")}`;
    case "nothing_to_count":
      return part?.a ?? "work to count";
    case "missing_scores":
      return many(count, `${part?.one ?? "work"} score`, `${part?.one ?? "work"} scores`);
    case "no_attendance":
      return "attendance";
    case "attendance_missing":
      return `attendance in ${many(count, "record", "records")}`;
    case "no_character":
      return "a character score";
    default:
      return "something else";
  }
}

/**
 * Where the thing a reason names is entered. A missing score opens the grading of the first
 * piece of work it is for, at that student when the work is an assignment.
 */
export function reasonLink(reason: BlankReason, classId: string, studentId: string, isAssessment: (workId: string) => boolean): string {
  switch (reason.code) {
    case "unplaced_work":
      return instructorPaths.classPage(classId, "Classwork", { view: "grading" });
    case "missing_scores": {
      const first = reason.work?.[0];
      if (first === undefined) return instructorPaths.classPage(classId, "Classwork");
      return isAssessment(String(first)) ? instructorPaths.examGrading(classId, String(first)) : instructorPaths.assignmentGrading(classId, first, { student: studentId });
    }
    case "unplaced_attendance":
    case "no_attendance":
    case "attendance_missing":
      return instructorPaths.classPage(classId, "People", { view: "attendance" });
    case "no_character":
      return instructorPaths.classPage(classId, "People", { view: "character" });
    default:
      return instructorPaths.classPage(classId, "Classwork");
  }
}

/** How many students have the grade a view shows. */
export function gradedCount(grades: OfficialGrades, view: GradeView): number {
  return grades.students.filter((student) => (view === "final" ? student.finalGrade.grade : student[view as GradingPeriod].grade) !== null).length;
}
