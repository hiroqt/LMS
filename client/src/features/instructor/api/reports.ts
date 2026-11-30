import { getJson } from "../../../shared/api/http";
import type { Viewer } from "../../../shared/api/viewer";
import { toCsv } from "../../../shared/lib/csv";

/** A class's report (D-078), worked out by the server from the gradebook's rules. Percents are 0–100. */
export interface ReportSummary {
  students: number;
  average: number | null;
  passRate: number | null;
  /** Work due so far that was handed in. */
  completion: number | null;
  attendanceRate: number | null;
  atRisk: number;
}

export interface WorkReport {
  id: number;
  type: "assignment" | "exam";
  title: string;
  maxPoints: number;
  dueAt: string | null;
  closed: boolean;
  graded: number;
  average: number | null;
  median: number | null;
  highest: number | null;
  lowest: number | null;
  passRate: number | null;
  /** Students who scored 0–9%, 10–19%, … 90–100%. */
  spread: number[];
  turnedIn: number;
  late: number;
  missing: number;
  toGrade: number;
  excused: number;
  notDue: number;
}

export type RiskReason = "below_passing" | "missing_work" | "low_attendance";

export interface StudentReport {
  studentId: string;
  name: string;
  overall: number | null;
  missing: number;
  attendance: number | null;
  reasons: RiskReason[];
}

export interface MonthReport {
  year: number;
  month: number;
  schoolDays: number;
  rate: number | null;
  recorded: number;
}

export interface ClassReport {
  classId: string;
  passingScore: number;
  summary: ReportSummary;
  work: WorkReport[];
  students: StudentReport[];
  attendance: MonthReport[];
}

export interface ClassReportSummary {
  classId: string;
  subjectCode: string | null;
  subjectName: string;
  sectionName: string | null;
  passingScore: number;
  summary: ReportSummary;
}

export const fetchClassReport = (viewer: Viewer, classId: string, signal?: AbortSignal) =>
  getJson<ClassReport>(`/api/classes/${encodeURIComponent(classId)}/report`, { identity: true, viewer, signal });

export const fetchClassReports = (viewer: Viewer, signal?: AbortSignal) =>
  getJson<ClassReportSummary[]>("/api/me/class-reports", { identity: true, viewer, signal });

/** "85%", "76.7%", or "—" when there is nothing to count yet. */
export const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${Number.isInteger(value) ? value : value.toFixed(1)}%`;

/** "0–9%" … "90–100%": the score bands of a spread. */
export const SPREAD_BANDS = Array.from({ length: 10 }, (_, i) => (i === 9 ? "90–100%" : `${i * 10}–${i * 10 + 9}%`));

export const workTypeLabel = (type: WorkReport["type"]) => (type === "exam" ? "Assessment" : "Assignment");

/** "October 2026". */
export const monthLabel = (month: Pick<MonthReport, "year" | "month">) =>
  new Date(month.year, month.month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

/** Why a student is at risk, in words: "Overall 52%, below the passing score of 60%", "3 missing works", "Attendance 74%". */
export function riskReasons(student: StudentReport, passingScore: number): string[] {
  return student.reasons.map((reason) =>
    reason === "below_passing"
      ? `Overall ${percent(student.overall)}, below the passing score of ${passingScore}%`
      : reason === "missing_work"
        ? `${student.missing} missing ${student.missing === 1 ? "work" : "works"}`
        : `Attendance ${percent(student.attendance)}`,
  );
}

/** The share of work due so far that was handed in, for one piece of work; null before any is due. */
export function handedInRate(work: Pick<WorkReport, "turnedIn" | "missing">): number | null {
  const due = work.turnedIn + work.missing;
  return due === 0 ? null : Math.round((work.turnedIn / due) * 1000) / 10;
}

const cell = (value: number | null) => (value === null ? "" : value);

/** "2026-10-23" in the browser's time zone, as the page shows the day: not the UTC date. */
const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** The report's tables in one CSV file, one block after another (D-078). */
export function reportCsv(report: ClassReport, className: string): string {
  const s = report.summary;
  return toCsv([
    ["Class report", className],
    ["Students", s.students],
    ["Class average (%)", cell(s.average)],
    ["Pass rate (%)", cell(s.passRate)],
    ["Work handed in (%)", cell(s.completion)],
    ["Attendance (%)", cell(s.attendanceRate)],
    ["Students at risk", s.atRisk],
    ["Passing score (%)", report.passingScore],
    [],
    ["Work", "Type", "Due", "Points", "Graded", "Average (%)", "Median (%)", "Highest (%)", "Lowest (%)", "Pass rate (%)", "Turned in", "Late", "Missing", "To grade", "Excused", "Not due yet"],
    ...report.work.map((w) => [
      w.title, workTypeLabel(w.type), w.dueAt ? localDay(new Date(w.dueAt)) : "", w.maxPoints, w.graded,
      cell(w.average), cell(w.median), cell(w.highest), cell(w.lowest), cell(w.passRate),
      w.turnedIn, w.late, w.missing, w.toGrade, w.excused, w.notDue,
    ]),
    [],
    ["Student", "Overall (%)", "Missing works", "Attendance (%)", "At risk because"],
    ...report.students.map((st) => [st.name, cell(st.overall), st.missing, cell(st.attendance), riskReasons(st, report.passingScore).join("; ")]),
    [],
    ["Month", "School days", "Students recorded", "Attendance (%)"],
    ...report.attendance.map((m) => [monthLabel(m), m.schoolDays, m.recorded, cell(m.rate)]),
  ]);
}

/** "it204-database-systems-section-a-report-2026-11-29.csv" */
export function reportFileName(className: string, today: Date): string {
  const slug = className.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "class";
  return `${slug}-report-${localDay(today)}.csv`;
}
