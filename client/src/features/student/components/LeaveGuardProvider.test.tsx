import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { useLeaveGuard } from "../hooks/useLeaveGuard";
import { useLeaveGuardedNavigate } from "../hooks/useLeaveGuardedNavigate";
import type { LeavePrompt } from "../leaveGuard";
import { LeaveGuardProvider } from "./LeaveGuardProvider";

const PROMPT: LeavePrompt = { title: "Exit this assessment?", description: "Your answers are saved.", stay: "Keep working", leave: "Exit now" };

/** A page that holds the prompt, like an assessment attempt. */
function Attempt() {
  useLeaveGuard(PROMPT);
  const navigate = useLeaveGuardedNavigate();
  return <button type="button" onClick={() => navigate("/student/assessments/a1")}>Exit assessment</button>;
}

function Workspace({ attempt }: { attempt: boolean }) {
  return (
    <MemoryRouter>
      <LeaveGuardProvider>{attempt ? <Attempt /> : <p>Result</p>}</LeaveGuardProvider>
    </MemoryRouter>
  );
}

describe("LeaveGuardProvider (D-097)", () => {
  it("closes the dialog when the page that asked is gone", async () => {
    // A timer submits the attempt (or browser Back leaves it) while the dialog is open.
    const { rerender } = render(<Workspace attempt />);
    await userEvent.click(screen.getByRole("button", { name: "Exit assessment" }));
    expect(screen.getByRole("dialog", { name: "Exit this assessment?" })).toBeVisible();

    rerender(<Workspace attempt={false} />);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Result")).toBeVisible();
  });

  it("keeps the dialog open while the page that asked is still there", async () => {
    const { rerender } = render(<Workspace attempt />);
    await userEvent.click(screen.getByRole("button", { name: "Exit assessment" }));
    rerender(<Workspace attempt />);
    await Promise.resolve();
    expect(screen.getByRole("dialog", { name: "Exit this assessment?" })).toBeVisible();
  });

  it("puts focus back on the control that asked after Keep working", async () => {
    render(<Workspace attempt />);
    const exit = screen.getByRole("button", { name: "Exit assessment" });
    await userEvent.click(exit);
    await userEvent.click(screen.getByRole("button", { name: "Keep working" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(exit).toHaveFocus();
  });
});
