import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../test/axe";
import type { Assessment } from "../api/types";
import { AssessmentRow } from "./AssessmentRow";

const sample: Assessment = {
  id: "a1",
  courseId: "c1",
  title: "Unit 1 Test",
  type: "Quiz",
  description: "Covers SQL joins",
  dueAt: "2026-11-10T23:59:00Z",
  points: 20,
  timeLimit: "20 min",
  instructions: "Answer all questions.",
  questionCount: 10,
};

describe("AssessmentRow", () => {
  it("shows the score badge directly on the card when graded", async () => {
    render(<AssessmentRow item={sample} courseIndex={0} completed score={18} onOpen={vi.fn()} />);
    const button = screen.getByRole("button", { name: /Unit 1 Test/i });
    expect(button).toHaveTextContent("18/20 points");
    expect(button).not.toHaveTextContent("Submitted");
    expect(await axeViolations()).toEqual([]);
  });

  it("marks missing work with an alert icon and a red due date (D-100)", async () => {
    render(<AssessmentRow item={sample} courseIndex={0} completed={false} missing onOpen={vi.fn()} />);
    const button = screen.getByRole("button", { name: /Unit 1 Test/i });
    expect(button).toHaveTextContent("Missing");
    // One copy under the title on phones, one on the right from sm up (CSS shows one).
    const badges = screen.getAllByText("Missing");
    expect(badges).toHaveLength(2);
    expect(badges.every((badge) => badge.querySelector("svg.lucide-circle-alert"))).toBe(true);
    expect(screen.getAllByText(/Nov/).every((date) => date.classList.contains("text-danger"))).toBe(true);
    expect(await axeViolations()).toEqual([]);
  });

  it("shows no Missing badge for work that isn't missing", () => {
    render(<AssessmentRow item={sample} courseIndex={0} completed={false} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Unit 1 Test/i })).not.toHaveTextContent("Missing");
  });

  it("shows Submitted when completed without a visible grade", async () => {
    render(<AssessmentRow item={sample} courseIndex={0} completed score={null} onOpen={vi.fn()} />);
    const button = screen.getByRole("button", { name: /Unit 1 Test/i });
    expect(button).toHaveTextContent("Submitted");
    expect(await axeViolations()).toEqual([]);
  });
});
