import { describe, expect, it } from "vitest";
import { handedInRate, percent, reportCsv, reportFileName, riskReasons, SPREAD_BANDS, type ClassReport, type StudentReport } from "./reports";

const student = (over: Partial<StudentReport>): StudentReport => ({ studentId: "s1", name: "Lia Abad", standing: null, missing: 0, attendance: null, reasons: [], ...over });

describe("class report helpers (D-078)", () => {
  it("writes percents, and a dash when there is nothing yet", () => {
    expect([percent(85), percent(76.66), percent(0), percent(null)]).toEqual(["85%", "76.7%", "0%", "—"]);
    expect(SPREAD_BANDS[0]).toBe("0–9%");
    expect(SPREAD_BANDS[9]).toBe("90–100%");
  });

  it("says why a student is at risk", () => {
    // Never "overall" or "grade": the standing is only what has a score so far (D-110).
    expect(riskReasons(student({ standing: 72.6, missing: 3, attendance: 74, reasons: ["below_passing", "missing_work", "low_attendance"] }), 75))
      .toEqual(["Standing so far 72.6%, below the passing grade of 75", "3 missing works", "Attendance 74%"]);
    expect(riskReasons(student({ missing: 1, reasons: ["missing_work"] }), 75)).toEqual(["1 missing work"]);
    expect(riskReasons(student({}), 75)).toEqual([]);
  });

  it("counts what was handed in of the work due so far", () => {
    expect(handedInRate({ turnedIn: 2, missing: 1 })).toBe(66.7);
    expect(handedInRate({ turnedIn: 0, missing: 0 })).toBeNull();
  });

  it("puts every table in one CSV, safe to open in a spreadsheet", () => {
    const report: ClassReport = {
      classId: "c1", passingGrade: 75, unplacedWork: 0,
      summary: { students: 2, average: 82.5, passRate: 100, completion: 75, attendanceRate: null, atRisk: 1 },
      work: [{ id: 1, type: "exam", title: "=Quiz 1", maxPoints: 10, dueAt: "2026-10-20T15:59:00Z", closed: false, graded: 2, average: 82.5, median: 82.5, highest: 90, lowest: 75, passRate: 100, spread: [0, 0, 0, 0, 0, 0, 0, 1, 0, 1], turnedIn: 2, late: 0, missing: 0, toGrade: 0, excused: 0, notDue: 0 }],
      students: [student({ name: "Bas, Mia", missing: 2, reasons: ["missing_work"] }), student({ name: "Noa Cruz", standing: 18, reasons: ["below_passing"] })],
      attendance: [{ year: 2026, month: 10, schoolDays: 20, rate: 86.7, recorded: 3 }],
    };
    const csv = reportCsv(report, "IT204 · Database Systems · Section A");
    expect(csv.startsWith("﻿Class report,IT204 · Database Systems · Section A\r\n")).toBe(true);
    expect(csv).toContain("Attendance (%),\r\n");
    expect(csv).toContain("'=Quiz 1,Assessment,2026-10-20,10,2,82.5,82.5,90,75,100,2,0,0,0,0,0\r\n");
    expect(csv).toContain("Class standing so far (%),82.5\r\nAt the passing grade or above so far (%),100\r\n");
    expect(csv).toContain("Passing grade,75\r\n");
    expect(csv).toContain("Student,Standing so far (%),Missing works,Attendance (%),At risk because\r\n");
    expect(csv).toContain('"Bas, Mia",,2,,2 missing works\r\n');
    expect(csv).toContain('Noa Cruz,18,0,,"Standing so far 18%, below the passing grade of 75"\r\n');
    expect(csv).not.toMatch(/overall|passing score/i);
    expect(csv).toContain("October 2026,20,3,86.7\r\n");
    expect(reportFileName("IT204 · Database Systems · Section A", new Date(2026, 10, 29))).toBe("it204-database-systems-section-a-report-2026-11-29.csv");
  });

  it("writes a due date as the day it is where the report is made, not the UTC date", () => {
    // 00:30 on Oct 21 in Manila is still Oct 20 in UTC.
    const dueAt = new Date(2026, 9, 21, 0, 30).toISOString();
    const report: ClassReport = {
      classId: "c1", passingGrade: 75, unplacedWork: 0,
      summary: { students: 0, average: null, passRate: null, completion: null, attendanceRate: null, atRisk: 0 },
      work: [{ id: 1, type: "assignment", title: "Lab 1", maxPoints: 10, dueAt, closed: false, graded: 0, average: null, median: null, highest: null, lowest: null, passRate: null, spread: Array(10).fill(0), turnedIn: 0, late: 0, missing: 0, toGrade: 0, excused: 0, notDue: 0 }],
      students: [],
      attendance: [],
    };
    expect(reportCsv(report, "IT204")).toContain("Lab 1,Assignment,2026-10-21,");
  });
});
