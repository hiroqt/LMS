/*
 * The school's official grade (D-108): Term exam 30%, Quizzes 15%, Output 40%, Attendance 10% and
 * Character 5%, for Midterm and for Finals; the Final Grade is the average of the two. This file
 * only names what each piece of work counts toward; the server works the grade out (D-109).
 */

export type GradingPeriod = "midterm" | "finals";
export type GradeComponent = "term_exam" | "quiz" | "output";

export const PERIOD_LABELS: Record<GradingPeriod, string> = { midterm: "Midterm", finals: "Finals" };
export const COMPONENT_LABELS: Record<GradeComponent, string> = { term_exam: "Term exam", quiz: "Quizzes", output: "Output" };

export const GRADING_PERIODS = Object.keys(PERIOD_LABELS) as GradingPeriod[];
export const GRADE_COMPONENTS = Object.keys(COMPONENT_LABELS) as GradeComponent[];

export const otherPeriod = (period: GradingPeriod): GradingPeriod => (period === "midterm" ? "finals" : "midterm");

/** A value from the API as a period or component; "" when none is chosen, as the forms keep it. */
export const periodOf = (value: string | null | undefined): GradingPeriod | "" => GRADING_PERIODS.find((item) => item === value) ?? "";
export const componentOf = (value: string | null | undefined): GradeComponent | "" => GRADE_COMPONENTS.find((item) => item === value) ?? "";

/** The component an assessment's label suggests, "" when it does not say. The server applies the same rule. */
export function suggestComponent(category: string): GradeComponent | "" {
  switch (category.trim().toLowerCase()) {
    case "exam":
      return "term_exam";
    case "quiz":
    case "long quiz":
      return "quiz";
    default:
      return "";
  }
}

/** A character score field: 0 to 100 with at most 2 decimals. Empty means "no score yet". */
export function characterScoreError(text: string): string | undefined {
  const value = text.trim();
  if (value === "") return undefined;
  return /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100 ? undefined : "Enter a score from 0 to 100, with at most 2 decimals.";
}
