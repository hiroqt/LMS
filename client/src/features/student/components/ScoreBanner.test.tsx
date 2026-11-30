import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "../../../test/axe";
import { ScoreBanner } from "./ScoreBanner";

describe("ScoreBanner", () => {
  it("renders a prominent score, percentage, progressbar, and feedback when graded", async () => {
    render(
      <ScoreBanner
        score={18}
        maxPoints={20}
        headingId="activity-grade"
        feedback="Great analysis and clear structure."
      />,
    );
    const region = screen.getByRole("region", { name: "Your grade" });
    expect(region).toHaveTextContent("18");
    expect(region).toHaveTextContent("/ 20 points");
    expect(region).toHaveTextContent("90%");
    expect(region).toHaveTextContent("Great analysis and clear structure.");
    const bar = screen.getByRole("progressbar", { name: "Score 18 out of 20 points" });
    expect(bar).toHaveAttribute("aria-valuenow", "18");
    expect(bar).toHaveAttribute("aria-valuemax", "20");
    expect(await axeViolations()).toEqual([]);
  });

  it("shows a warning badge when graded without a submission", async () => {
    render(<ScoreBanner score={0} maxPoints={15} headingId="exam-grade" notHandedIn />);
    const region = screen.getByRole("region", { name: "Your grade" });
    expect(region).toHaveTextContent("Not handed in");
    expect(region).toHaveTextContent("0%");
    expect(await axeViolations()).toEqual([]);
  });
});
