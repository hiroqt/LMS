import { describe, expect, it } from "vitest";
import type { AdminDay } from "../api/types";
import { barsOf, totalOf } from "./bars";

const day = (date: string, submissions: number): AdminDay => ({ date, materials: 0, coursework: 0, announcements: 0, submissions, studentsSubmitting: 0, comments: 0, signIns: 0, changes: 0 });

describe("activity bars", () => {
  it("draws one bar per day for a week, named by the school's day", () => {
    const bars = barsOf([day("2026-11-15", 2), day("2026-11-16", 5)], (d) => d.submissions);
    expect(bars).toEqual([
      { label: "Sun", name: "Sunday, November 15", count: 2 },
      { label: "Mon", name: "Monday, November 16", count: 5 },
    ]);
  });

  it("adds a longer period up in weeks counted back from today and loses nothing", () => {
    const series = Array.from({ length: 30 }, (_, index) => day(`2026-11-${String(index + 1).padStart(2, "0")}`, 1));
    const bars = barsOf(series, (d) => d.submissions);
    expect(bars.map((bar) => bar.count)).toEqual([2, 7, 7, 7, 7]);
    expect(bars.at(-1)).toMatchObject({ label: "Nov 24", name: "Nov 24 to Nov 30" });
    expect(bars.reduce((sum, bar) => sum + bar.count, 0)).toBe(totalOf(series, (d) => d.submissions));
  });
});
