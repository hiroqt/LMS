import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import ResultPage from "./ResultPage";

vi.mock("../hooks/useStudentCatalog", () => ({
  useStudentViewer: () => ({ id: "student-1", name: "Student One" }),
  useStudentCatalog: () => ({
    me: { firstName: "Student" },
    courses: [{ id: "course-1", name: "Database Systems", section: "BSCS 3A", teacher: "Prof. Cruz" }],
    assessments: [{ id: "exam-1", courseId: "course-1", kind: "exam", type: "Quiz", title: "Midterm Quiz", points: 2 }],
    attempts: { "exam-1": { used: 1, latestId: 7 } },
  }),
}));

vi.mock("../api/student", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/student")>();
  return { ...actual, fetchAttempt: vi.fn(async () => Promise.reject(new Error("The server refused the request."))) };
});

describe("ResultPage", () => {
  it("offers a way back when the result can't load, since the page has no navigation (D-099)", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/student/assessments/exam-1/result"]}>
          <Routes>
            <Route path="/student/assessments/:assessmentId/result" element={<ResultPage />} />
            <Route path="/student/assessments/:assessmentId" element={<h1>Assessment details</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Your result could not load")).toBeInTheDocument();
    expect(screen.getByText("The server refused the request.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to the assessment" }));
    expect(await screen.findByRole("heading", { name: "Assessment details" })).toBeInTheDocument();
  });
});
