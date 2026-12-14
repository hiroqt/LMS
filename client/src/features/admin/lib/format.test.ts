import { describe, expect, it } from "vitest";
import { categoryName, pageInfo, percent, plural } from "./format";

describe("admin formatting", () => {
  it("pages around the current one and never past the last", () => {
    expect(pageInfo(1, 0)).toEqual({ page: 1, pageCount: 1, pageNumbers: [1] });
    expect(pageInfo(1, 45)).toEqual({ page: 1, pageCount: 3, pageNumbers: [1, 2, 3] });
    expect(pageInfo(7, 400)).toEqual({ page: 7, pageCount: 20, pageNumbers: [5, 6, 7, 8, 9] });
    expect(pageInfo(20, 400).pageNumbers).toEqual([16, 17, 18, 19, 20]);
    // A page past the end (the list shrank) is shown as the last page.
    expect(pageInfo(9, 45).page).toBe(3);
  });

  it("shows a dash, not zero, when there is nothing to measure", () => {
    expect(percent(null)).toBe("—");
    expect(percent(0)).toBe("0%");
    expect(percent(82.46)).toBe("82.5%");
  });

  it("counts in words", () => {
    expect(plural(1, "class", "classes")).toBe("1 class");
    expect(plural(1840, "student")).toBe("1,840 students");
    expect(categoryName("auth")).toBe("Sign-ins");
    expect(categoryName("attendance")).toBe("Attendance");
  });
});
