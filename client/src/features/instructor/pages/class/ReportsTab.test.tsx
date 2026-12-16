import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../../test/axe";
import type { ClassReport, ClassReportSummary } from "../../api/reports";
import type { Classroom, RoleStore, Subject, User } from "../../api/types";
import type { ClassContent } from "../../api/selectors";
import { ReportsTab } from "./ReportsTab";

// Fictional class and students.
const report: ClassReport = {
  classId: "db-a",
  passingGrade: 75,
  unplacedWork: 0,
  summary: { students: 3, average: 63.7, passRate: 66.7, completion: 55.6, attendanceRate: 88.8, atRisk: 2 },
  work: [
    { id: 1, type: "assignment", title: "ER diagram", maxPoints: 20, dueAt: "2026-11-13T08:00:00Z", closed: false, graded: 2, average: 85, median: 85, highest: 90, lowest: 80, passRate: 100, spread: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1], turnedIn: 2, late: 1, missing: 1, toGrade: 0, excused: 0, notDue: 0 },
    { id: 2, type: "exam", title: "Quiz 1", maxPoints: 10, dueAt: "2026-11-15T08:00:00Z", closed: false, graded: 1, average: 40, median: 40, highest: 40, lowest: 40, passRate: 0, spread: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0], turnedIn: 2, late: 0, missing: 1, toGrade: 1, excused: 0, notDue: 0 },
  ],
  students: [
    { studentId: "s1", name: "Lia Abad", standing: 93.8, missing: 0, attendance: 100, reasons: [] },
    { studentId: "s2", name: "Mia Bas", standing: 79.3, missing: 1, attendance: 76.7, reasons: ["low_attendance"] },
    { studentId: "s3", name: "Noa Cruz", standing: 18, missing: 3, attendance: 90, reasons: ["below_passing", "missing_work"] },
  ],
  attendance: [{ year: 2026, month: 10, schoolDays: 20, rate: 86.7, recorded: 3 }],
};
const sections: ClassReportSummary[] = [
  { classId: "db-a", subjectCode: "IT204", subjectName: "Database Systems", sectionName: "Section A", passingGrade: 75, summary: report.summary },
  { classId: "db-b", subjectCode: "IT204", subjectName: "Database Systems", sectionName: "Section B", passingGrade: 75, summary: { students: 30, average: 78.5, passRate: 80, completion: 90, attendanceRate: 95, atRisk: 4 } },
];
const state = { report: { isPending: false, isError: false, data: report as ClassReport | undefined, error: null, refetch: vi.fn() }, sections: { isPending: false, isError: false, data: sections, error: null } };
vi.mock("../../hooks/useClassReport", () => ({ useClassReport: () => state.report, useClassReports: () => state.sections }));

const goTab = vi.fn();

function setup(data: ClassReport = report) {
  state.report.data = data;
  render(
    <ReportsTab
      store={{} as RoleStore}
      room={{ id: "db-a", section: "Section A" } as Classroom}
      subject={{ id: "s-db", code: "IT204", title: "Database Systems" } as Subject}
      instructor={{ id: "i1" } as User}
      content={{} as ClassContent}
      goTab={goTab}
    />,
  );
  return userEvent.setup();
}

describe("ReportsTab (D-078)", () => {
  it("shows the summary, each table, and who is at risk and why, with no axe violations", async () => {
    setup();
    const summary = screen.getByRole("list", { name: "Class summary" });
    expect(within(summary).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("63.7%"), expect.stringContaining("55.6%"), expect.stringContaining("88.8%"), expect.stringContaining("2"),
    ]);
    // Where the class stands is never called an average, an overall or a grade (D-110).
    expect(within(summary).getAllByRole("listitem")[0]).toHaveTextContent("63.7% Class standing so far 3 students · 66.7% at 75 or above");
    expect(screen.getByText(/Passing grade 75, set by the school\./)).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    const scores = screen.getByRole("table", { name: "Scores per assessment" });
    expect(within(scores).getByRole("rowheader", { name: /ER diagram · Assignment/ })).toBeInTheDocument();
    expect(within(within(scores).getAllByRole("row")[2]!).getAllByRole("cell").map((c) => c.textContent)).toEqual([expect.any(String), "1", "40%", "40%", "40%", "40%", "0%"]);
    const completion = screen.getByRole("table", { name: "Completion" });
    expect(within(within(completion).getAllByRole("row")[1]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["2", "1", "1", "0", "0", "0"]);
    const risk = screen.getByRole("list", { name: "Students at risk (2)" });
    expect(within(risk).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Mia BasAttendance 76.7%", "Noa CruzStanding so far 18%, below the passing grade of 75 · 3 missing works"]);
    expect(screen.getByText("Under 80%: Mia Bas (76.7%).")).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it("shows the spread of the chosen assessment", async () => {
    const user = setup();
    expect(screen.getByText("How the scores of ER diagram spread (2 graded)")).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Show how the scores spread for" }), "Quiz 1");
    const spread = screen.getByRole("table", { name: "How the scores of Quiz 1 spread" });
    expect(within(spread).getByRole("row", { name: "40–49% 1" })).toBeInTheDocument();
  });

  it("says when work is left out of the standing, and opens where it is set", async () => {
    const user = setup({ ...report, unplacedWork: 2 });
    expect(screen.getByRole("note")).toHaveTextContent("2 pieces of work have no grading period or component. Work with no component is left out of the standing so far.");
    await user.click(screen.getByRole("button", { name: "Open Classwork, Grading" }));
    expect(goTab).toHaveBeenCalledWith("Classwork", { view: "grading" });
  });

  it("compares the instructor's sections, marking this one", () => {
    setup();
    const compare = screen.getByRole("table", { name: "Your classes side by side" });
    expect(within(compare).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Class", "Students", "Standing so far", "At 75 or above", "Work handed in", "Attendance", "At risk"]);
    expect(within(compare).getAllByRole("rowheader").map((r) => r.textContent)).toEqual([
      "IT204 · Database Systems · Section A (this class)", "IT204 · Database Systems · Section B",
    ]);
  });

  it("downloads the report as CSV", async () => {
    const user = setup();
    const created = vi.fn<(blob: Blob) => string>(() => "blob:report");
    URL.createObjectURL = created;
    URL.revokeObjectURL = vi.fn();
    await user.click(screen.getByRole("button", { name: "Download CSV" }));
    const blob = created.mock.calls[0]![0];
    expect(await blob.text()).toContain("ER diagram,Assignment");
  });
});
