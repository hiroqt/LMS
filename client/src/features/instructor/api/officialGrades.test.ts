import { describe, expect, it } from "vitest";
import { gradedCount, missingText, partPercent, reasonLink, remarksLabel, rulesLine, type GradeRules, type OfficialGrades, type PeriodGrade, type StudentGrades } from "./officialGrades";

const rules: GradeRules = {
  weights: { termExam: 30, quizzes: 15, output: 40, attendance: 10, character: 5 },
  passingGrade: 75,
  conditionalGrade: 70,
  equivalents: [],
};
const part = { percent: null, counted: 0, missing: 0, excused: 0 };
const blank: PeriodGrade = { termExam: part, quizzes: part, output: part, attendance: { percent: null, daysPresent: null, schoolDays: 0 }, character: null, grade: null, equivalent: null, remarks: null, reasons: [] };
const student = (id: string, midterm: number | null, finals: number | null, final: number | null): StudentGrades => ({
  studentId: id, studentNo: null, name: id,
  midterm: { ...blank, grade: midterm }, finals: { ...blank, grade: finals },
  finalGrade: { grade: final, equivalent: null, remarks: null },
});

describe("official grades in words (D-110)", () => {
  it("writes the school's rules from what the server sent, not from numbers kept here", () => {
    expect(rulesLine(rules)).toBe("Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%. Set by the school. Passing grade: 75.");
    expect(rulesLine({ ...rules, weights: { ...rules.weights, termExam: 35, output: 35 }, passingGrade: 80 })).toBe("Term exam 35%, Quizzes 15%, Output 35%, Attendance 10%, Character 5%. Set by the school. Passing grade: 80.");
  });

  it("shows a part as the server sent it, and a dash while there is none", () => {
    expect([partPercent(86.67), partPercent(90), partPercent(0), partPercent(null)]).toEqual(["86.67%", "90%", "0%", "—"]);
  });

  it("writes the remarks in sentence case, with a tone that is never the only signal", () => {
    expect(remarksLabel("PASSED")).toEqual({ label: "Passed", tone: "success" });
    expect(remarksLabel("CONDITIONAL")).toEqual({ label: "Conditional", tone: "warning" });
    expect(remarksLabel("FAILED")).toEqual({ label: "Failed", tone: "danger" });
    expect(remarksLabel(null)).toBeNull();
  });

  it("says what is missing for a grade, to read after \"Missing:\"", () => {
    expect(missingText({ code: "missing_scores", part: "quiz", count: 2 })).toBe("2 quiz scores");
    expect(missingText({ code: "missing_scores", part: "term_exam", count: 1 })).toBe("1 term exam score");
    expect(missingText({ code: "nothing_to_count", part: "output" })).toBe("an output");
    expect(missingText({ code: "nothing_to_count", part: "quiz" })).toBe("a quiz");
    expect(missingText({ code: "no_attendance" })).toBe("attendance");
    expect(missingText({ code: "attendance_missing", count: 1 })).toBe("attendance in 1 record");
    expect(missingText({ code: "attendance_missing", count: 2 })).toBe("attendance in 2 records");
    expect(missingText({ code: "no_character" })).toBe("a character score");
    expect(missingText({ code: "unplaced_work", count: 3 })).toBe("a period or component for 3 pieces of work");
    expect(missingText({ code: "unplaced_work", count: 1 })).toBe("a period or component for 1 piece of work");
    expect(missingText({ code: "unplaced_attendance", count: 1 })).toBe("a period for 1 attendance record");
    // A reason added on the server later still reads as part of the sentence.
    expect(missingText({ code: "something_new" })).toBe("something else");
  });

  it("links each reason to where it is entered", () => {
    const isAssessment = (id: string) => id === "7";
    const to = (reason: Parameters<typeof reasonLink>[0]) => reasonLink(reason, "it 101", "s 1", isAssessment);
    // An assignment opens at the student; an assessment opens its submissions.
    expect(to({ code: "missing_scores", part: "output", count: 2, work: [4, 9] })).toBe("/instructor/classes/it%20101/assignments/4/grading?student=s+1");
    expect(to({ code: "missing_scores", part: "quiz", count: 1, work: [7] })).toBe("/instructor/classes/it%20101/assessments/7/grading");
    expect(to({ code: "missing_scores", part: "quiz", count: 1 })).toBe("/instructor/classes/it%20101?tab=Classwork");
    expect(to({ code: "unplaced_work", count: 1 })).toBe("/instructor/classes/it%20101?tab=Classwork&view=grading");
    expect(to({ code: "nothing_to_count", part: "quiz" })).toBe("/instructor/classes/it%20101?tab=Classwork");
    for (const code of ["no_attendance", "attendance_missing", "unplaced_attendance"]) expect(to({ code })).toBe("/instructor/classes/it%20101?tab=People&view=attendance");
    expect(to({ code: "no_character" })).toBe("/instructor/classes/it%20101?tab=People&view=character");
  });

  it("counts the students who have the grade a view shows", () => {
    const grades: OfficialGrades = { classId: "c", rules, unplacedWork: 0, unplacedAttendance: 0, students: [student("a", 86, 78, 82), student("b", 84, null, null), student("c", null, null, null)] };
    expect([gradedCount(grades, "midterm"), gradedCount(grades, "finals"), gradedCount(grades, "final")]).toEqual([2, 1, 1]);
  });
});
