import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../test/axe";
import type { Birthday } from "../../../shared/api/schoolNews";
import { InstructorSessionContext } from "../instructorContext";
import { BirthdaysPanel } from "./BirthdaysPanel";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 9), toFake: ["Date"] });
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const answer = (items: Birthday[]) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ available: true, weekStart: "2026-12-28", weekEnd: "2027-01-03", items, asOf: "2026-12-31T01:00:00Z", isStale: false }), { status: 200 }));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <InstructorSessionContext.Provider value={{ instructorId: "instructor-1", setInstructorId: () => undefined }}>
        <BirthdaysPanel />
      </InstructorSessionContext.Provider>
    </QueryClientProvider>,
  );

describe("BirthdaysPanel (D-107)", () => {
  it("lists the week's birthdays across New Year and marks only today's", async () => {
    answer([
      { name: "Marco Villanueva", position: "Instructor", department: "Computer Studies", date: "2026-12-31" },
      { name: "Elena Domingo", position: null, department: "Registrar's Office", date: "2027-01-02" },
    ]);
    const { container } = show();
    const rows = within(await screen.findByRole("list", { name: "Birthdays this week" })).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("December 31, 2026");
    expect(rows[0]).toHaveTextContent("Instructor · Computer Studies");
    expect(rows[0]).toHaveTextContent("Today");
    expect(rows[1]).toHaveTextContent("January 2, 2027");
    expect(rows[1]).not.toHaveTextContent("Today");
    expect(screen.getByText("Dec 28 to Jan 3")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("says when nobody in the branch has a birthday this week", async () => {
    answer([]);
    show();
    expect(await screen.findByText("No birthdays in your branch this week.")).toBeInTheDocument();
  });
});
