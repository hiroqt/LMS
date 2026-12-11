import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Attempt } from "../api/student";
import { LeaveGuardProvider } from "../components/LeaveGuardProvider";
import QuizPage from "./QuizPage";

const mockAttempt: Attempt = {
  id: 1,
  attemptNumber: 1,
  status: "in_progress",
  startedAt: "2026-11-30T06:00:00Z",
  submittedAt: null,
  deadline: null,
  score: null,
  maxPoints: 2,
  feedback: null,
  questions: [
    {
      id: 1,
      type: "identification",
      prompt: "What does SQL stand for?",
      points: 2,
      options: [],
      timeLimitSeconds: 60,
    },
  ],
  answers: [],
};

vi.mock("../hooks/useStudentCatalog", () => ({
  useStudentViewer: () => ({ id: "student-1", name: "Student One" }),
  useRefreshStudent: () => vi.fn(),
  useStudentCatalog: () => ({
    courses: [{ id: "course-1", name: "Database Systems", section: "BSCS 3A", teacher: "Prof. Cruz" }],
    assessments: [
      {
        id: "exam-1",
        courseId: "course-1",
        kind: "exam",
        type: "Quiz",
        title: "Midterm Quiz",
        points: 2,
        dueAt: "2026-12-01T12:00:00Z",
        timeLimit: "1m",
        instructions: "Answer carefully.",
      },
    ],
    activitySubmissions: {},
    examGrades: {},
    attempts: {},
  }),
}));

vi.mock("../api/student", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/student")>();
  return {
    ...actual,
    startAttempt: vi.fn(async () => mockAttempt),
    saveAnswers: vi.fn(async () => undefined),
    submitAttempt: vi.fn(async () => undefined),
  };
});

vi.mock("../../../shared/ui/toast/useToast", () => ({
  useToast: () => ({ show: vi.fn() }),
}));

function renderQuiz() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/student/assessments/exam-1/take"]}>
        <Routes>
          <Route path="/student/assessments/:assessmentId/take" element={<QuizPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("QuizPage copy protection", () => {
  it("disables text selection and blocks copy, cut, contextmenu, and copy shortcuts while active", async () => {
    const view = renderQuiz();
    const prompt = await screen.findByText("What does SQL stand for?");
    const container = prompt.closest(".select-none");
    expect(container).not.toBeNull();

    const copyEvent = createEvent.copy(prompt);
    fireEvent(prompt, copyEvent);
    expect(copyEvent.defaultPrevented).toBe(true);

    const cutEvent = createEvent.cut(prompt);
    fireEvent(prompt, cutEvent);
    expect(cutEvent.defaultPrevented).toBe(true);

    const contextMenuEvent = createEvent.contextMenu(prompt);
    fireEvent(prompt, contextMenuEvent);
    expect(contextMenuEvent.defaultPrevented).toBe(true);

    const ctrlC = createEvent.keyDown(document, { key: "c", ctrlKey: true });
    fireEvent(document, ctrlC);
    expect(ctrlC.defaultPrevented).toBe(true);

    const ctrlX = createEvent.keyDown(document, { key: "x", ctrlKey: true });
    fireEvent(document, ctrlX);
    expect(ctrlX.defaultPrevented).toBe(true);

    const ctrlA = createEvent.keyDown(document, { key: "a", ctrlKey: true });
    fireEvent(document, ctrlA);
    expect(ctrlA.defaultPrevented).toBe(true);

    const input = screen.getByRole("textbox");
    const ctrlAInInput = createEvent.keyDown(input, { key: "a", ctrlKey: true });
    fireEvent(input, ctrlAInInput);
    expect(ctrlAInInput.defaultPrevented).toBe(false);

    view.unmount();
    const copyAfterUnmount = createEvent.copy(document.body);
    fireEvent(document.body, copyAfterUnmount);
    expect(copyAfterUnmount.defaultPrevented).toBe(false);
  });
});

function renderGuardedQuiz() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/student/assessments/exam-1/take"]}>
        <LeaveGuardProvider>
          <Routes>
            <Route path="/student/assessments/:assessmentId/take" element={<QuizPage />} />
            <Route path="/student/assessments/:assessmentId" element={<h1>Assessment details</h1>} />
          </Routes>
        </LeaveGuardProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("QuizPage leaving before submitting", () => {
  it("asks before Exit assessment leaves, and Keep working stays on the question", async () => {
    renderGuardedQuiz();
    await screen.findByText("What does SQL stand for?");

    fireEvent.click(screen.getByRole("button", { name: "Exit assessment" }));
    const dialog = await screen.findByRole("dialog", { name: "Exit this assessment?" });
    expect(dialog).toHaveTextContent("Your answers are saved. You can continue later.");

    fireEvent.click(within(dialog).getByRole("button", { name: "Keep working" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("What does SQL stand for?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Exit assessment" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Exit now" }));
    expect(await screen.findByRole("heading", { name: "Assessment details" })).toBeInTheDocument();
  });

  it("asks the browser before the tab reloads or closes, and stops once the quiz is gone", async () => {
    const view = renderGuardedQuiz();
    await screen.findByText("What does SQL stand for?");

    const during = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);

    view.unmount();
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
