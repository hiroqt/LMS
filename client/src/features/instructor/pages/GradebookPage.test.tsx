import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../test/axe";
import type { OfficialGrades, PeriodGrade } from "../api/officialGrades";
import GradebookPage from "./GradebookPage";

// Fictional classes and students. The numbers are the plan's worked example, as the server sends them.
const work = (percent: number | null, missing = 0) => ({ percent, counted: percent === null ? 0 : 1, missing, excused: 0 });
const period = (over: Partial<PeriodGrade>): PeriodGrade => ({
  termExam: work(80), quizzes: work(90), output: work(85), attendance: { percent: 95, daysPresent: 19, schoolDays: 20 }, character: 100,
  grade: 86, equivalent: "2.00", remarks: "PASSED", reasons: [], ...over,
});
const grades: OfficialGrades = {
  classId: "db-a",
  rules: { weights: { termExam: 30, quizzes: 15, output: 40, attendance: 10, character: 5 }, passingGrade: 75, conditionalGrade: 70, equivalents: [] },
  unplacedWork: 0,
  unplacedAttendance: 0,
  students: [
    {
      studentId: "s1", studentNo: "2026-0001", name: "Lia Abad",
      midterm: period({}),
      finals: period({ termExam: work(70), quizzes: work(80), output: work(78), attendance: { percent: 90, daysPresent: 18, schoolDays: 20 }, grade: 78, equivalent: "2.75" }),
      finalGrade: { grade: 82, equivalent: "2.25", remarks: "PASSED" },
    },
    {
      studentId: "s2", studentNo: null, name: "Max Bas",
      midterm: period({ quizzes: work(86.67), grade: 72, equivalent: "4.00", remarks: "CONDITIONAL" }),
      finals: period({
        termExam: work(null, 1), quizzes: work(null, 2), character: null, grade: null, equivalent: null, remarks: null,
        reasons: [{ code: "missing_scores", part: "term_exam", count: 1, work: [7] }, { code: "missing_scores", part: "quiz", count: 2, work: [4, 9] }, { code: "no_character" }],
      }),
      finalGrade: { grade: null, equivalent: null, remarks: null },
    },
  ],
};

const state = { query: { data: grades as OfficialGrades | undefined, isFetchedAfterMount: true, isError: false, error: null as unknown, refetch: vi.fn() }, asked: [] as string[] };
vi.mock("../hooks/useOfficialGrades", () => ({ useOfficialGrades: (classId: string) => { state.asked.push(classId); return state.query; } }));
vi.mock("../hooks/useInstructorWorkspace", () => ({
  useInstructorWorkspace: () => ({
    rooms: [{ id: "db-a", subjectId: "db", section: "Section A" }, { id: "db-b", subjectId: "db", section: "Section B" }],
    store: { subjects: [{ id: "db", code: "IT204", title: "Database Systems" }], exams: [{ id: "7" }] },
  }),
}));

function Where() {
  const location = useLocation();
  return <output aria-label="address">{location.pathname + location.search}</output>;
}

function setup(path = "/instructor/gradebook") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <GradebookPage />
      <Where />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((cell) => cell.textContent);
const rowOf = (table: HTMLElement, name: RegExp) => within(table).getByRole("row", { name });

beforeEach(() => {
  state.query = { data: grades, isFetchedAfterMount: true, isError: false, error: null, refetch: vi.fn() };
  state.asked = [];
});

describe("GradebookPage (D-110)", () => {
  it("shows each student's five parts, grade, equivalent and remarks for Midterm, with no axe violations", async () => {
    setup();
    expect(screen.getByRole("heading", { level: 1, name: "Gradebook" })).toBeInTheDocument();
    expect(screen.getByText("Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%. Set by the school. Passing grade: 75.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Midterm grades" })).toBeInTheDocument();
    expect(screen.getByText(/^2 of 2 students have a Midterm grade\./)).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Midterm grades · Database Systems · Section A" });
    expect(within(table).getAllByRole("columnheader").map((item) => item.textContent)).toEqual(["Student", "Term exam", "Quizzes", "Output", "Attendance", "Character", "Grade", "Equivalent", "Remarks"]);
    expect(within(table).getAllByRole("rowheader").map((item) => item.textContent)).toEqual(["Lia AbadID 2026-0001", "Max Bas"]);
    expect(cells(rowOf(table, /^Lia Abad/))).toEqual(["80%", "90%", "85%", "95%", "100%", "86", "2.00", "Passed"]);
    expect(cells(rowOf(table, /^Max Bas/))).toEqual(["80%", "86.67%", "85%", "95%", "100%", "72", "4.00", "Conditional"]);
    // The table scrolls sideways on a phone, so its frame takes keyboard focus (C-013).
    expect(screen.getByRole("region", { name: "Midterm grades · Database Systems · Section A" })).toHaveAttribute("tabindex", "0");
    expect(await axeViolations()).toEqual([]);
  });

  it("has nothing to set: the weights and the passing score are the school's", () => {
    setup();
    expect(screen.queryAllByRole("spinbutton")).toEqual([]);
    expect(screen.queryAllByRole("textbox")).toEqual([]);
    expect(screen.queryByText(/weight/i)).not.toBeInTheDocument();
  });

  it("says what is missing instead of a grade, each a link to where it is entered", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Finals" }));
    expect(screen.getByRole("button", { name: "Finals" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status", { name: "address" })).toHaveTextContent("/instructor/gradebook?class=db-a&view=finals");
    expect(screen.getByText(/^1 of 2 students have a Finals grade\./)).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Finals grades · Database Systems · Section A" });
    expect(cells(rowOf(table, /^Lia Abad/))).toEqual(["70%", "80%", "78%", "90%", "100%", "78", "2.75", "Passed"]);
    const max = rowOf(table, /^Max Bas/);
    // No grade, equivalent or remarks while a part is blank: a dash to see, words to hear.
    expect(cells(max).slice(0, 7)).toEqual(["—None yet", "—None yet", "85%", "95%", "—None yet", "—None yet", "—None yet"]);
    const missing = within(max).getByRole("list", { name: "Missing for Max Bas" });
    expect(within(missing).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["1 term exam score", "/instructor/classes/db-a/assessments/7/grading"],
      ["2 quiz scores", "/instructor/classes/db-a/assignments/4/grading?student=s2"],
      ["a character score", "/instructor/classes/db-a?tab=People&view=character"],
    ]);
    expect(within(max).getAllByRole("cell").at(-1)).toHaveTextContent("Missing: 1 term exam score, 2 quiz scores, a character score");
    expect(await axeViolations()).toEqual([]);
  });

  it("shows the Final Grade from the two period grades, and which one is missing", async () => {
    const user = setup("/instructor/gradebook?class=db-a&view=final");
    expect(screen.getByRole("button", { name: "Final Grade" })).toHaveAttribute("aria-pressed", "true");
    const table = screen.getByRole("table", { name: "Final Grade · Database Systems · Section A" });
    expect(within(table).getAllByRole("columnheader").map((item) => item.textContent)).toEqual(["Student", "Midterm", "Finals", "Final Grade", "Equivalent", "Remarks"]);
    expect(cells(rowOf(table, /^Lia Abad/))).toEqual(["86", "78", "82", "2.25", "Passed"]);
    const max = rowOf(table, /^Max Bas/);
    expect(cells(max)).toEqual(["72", "—None yet", "—None yet", "—None yet", "Missing: the Finals grade"]);
    await user.click(within(max).getByRole("link", { name: "the Finals grade" }));
    expect(screen.getByRole("heading", { level: 2, name: "Finals grades" })).toBeInTheDocument();
  });

  it("keeps the class and the view in the URL, and reads the chosen class", async () => {
    const user = setup("/instructor/gradebook?class=db-b&view=finals");
    expect(screen.getByRole("combobox", { name: "Class" })).toHaveValue("db-b");
    expect(state.asked.at(-1)).toBe("db-b");
    await user.selectOptions(screen.getByRole("combobox", { name: "Class" }), "Database Systems · Section A");
    expect(screen.getByRole("status", { name: "address" })).toHaveTextContent("/instructor/gradebook?class=db-a&view=finals");
    expect(state.asked.at(-1)).toBe("db-a");
    await user.click(screen.getByRole("button", { name: "Midterm" }));
    expect(screen.getByRole("status", { name: "address" })).toHaveTextContent("/instructor/gradebook?class=db-a");
  });

  it("says when work or attendance holds grades back, and where to set it", () => {
    state.query.data = { ...grades, unplacedWork: 3, unplacedAttendance: 1 };
    setup();
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("3 pieces of work have no grading period or component, so the grades they could change are not shown.");
    expect(within(note).getByRole("link", { name: "Set them in Classwork, Grading" })).toHaveAttribute("href", "/instructor/classes/db-a?tab=Classwork&view=grading");
    expect(note).toHaveTextContent("1 attendance record has no grading period.");
    expect(within(note).getByRole("link", { name: "Choose it in People, Attendance" })).toHaveAttribute("href", "/instructor/classes/db-a?tab=People&view=attendance");
  });

  it("does not show grades kept from an earlier visit while the new ones load", () => {
    state.query.isFetchedAfterMount = false;
    setup();
    expect(screen.getByText("Loading the grades").closest("[role=status]")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says so when the grades cannot be loaded, with a retry", async () => {
    state.query = { ...state.query, data: undefined, isFetchedAfterMount: false, isError: true, error: new Error("offline") };
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.query.refetch).toHaveBeenCalled();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
